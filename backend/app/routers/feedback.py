"""Mentor feedback: «Κάτι δεν μου φαίνεται σωστό», «Δεν ξέρω αυτή τη λέξη»,
«Χρειάζομαι να μιλήσω με κάποιον». Everything stays on the device."""

import json
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlmodel import Session, select

from app.config import load_config
from app.content.rules import load_glossary, strip_accents
from app.db import get_session
from app.models import ContentReport, Question, Section, SupporterAccess, UnknownWord
from app.routers.courses import get_or_404
from app.routers.study import easy_read
from app.schemas import (
    AnswerNewsOut, ExplainIn, HelpContact, HelpOut, QueueOut, QueueReportOut, QueueWordOut, ReportIn, ReportOut, WordIn,
    WordOut,
)

router = APIRouter(tags=["feedback & help"])

ABOUT_LABELS = {"easy": "Το εύκολο κείμενο", "question": "Η ερώτηση", "picture": "Μια εικόνα", "other": "Κάτι άλλο"}
NO_ONE_YET = ("Το σημειώσαμε. Για να το ελέγξει κάποιος, δώσε πρόσβαση σε έναν άνθρωπο που εμπιστεύεσαι, "
              "στις Ρυθμίσεις → Υποστηρικτής.")


def _active_supporters(session: Session) -> list[str]:
    return list(session.exec(
        select(SupporterAccess.name).where(SupporterAccess.revoked_at == None).order_by(SupporterAccess.created_at)  # noqa: E711
    ).all())


def _thanks(session: Session) -> str:
    """Promise a person only when there is one: the review queue is opened by a supporter."""
    names = _active_supporters(session)
    return f"Ευχαριστούμε. Θα το ελέγξει {' ή '.join(names)}." if names else NO_ONE_YET


def _label(section: Section) -> str:
    return f"{section.number} {section.title}" if section.number else section.title


@router.post("/sections/{section_id}/reports", response_model=ReportOut, status_code=201)
def report(section_id: int, body: ReportIn, session: Session = Depends(get_session)):
    get_or_404(session, Section, section_id, "Δεν βρέθηκε η ενότητα")
    if body.question_id is not None:
        question = session.get(Question, body.question_id)
        if question is None or question.section_id != section_id:
            raise HTTPException(422, "Αυτή η ερώτηση δεν είναι σε αυτή την ενότητα.")
    row = ContentReport(section_id=section_id, question_id=body.question_id, about=body.about, text=body.text.strip())
    session.add(row)
    session.commit()
    session.refresh(row)
    return ReportOut(id=row.id, message=_thanks(session))


def _gloss(session: Session, section: Section, word: str) -> str | None:
    """The section's own glossary, every form of the general glossary, then words a supporter explained."""
    key = strip_accents(word)
    for entry in easy_read(session, section).glossary:
        if strip_accents(entry.term) == key:
            return entry.gloss
    for entry in load_glossary():
        if any(strip_accents(form) == key for form in entry["forms"]):
            return entry["gloss"]
    explained = session.exec(select(UnknownWord).where(UnknownWord.resolved_at != None)).all()  # noqa: E711
    return next((w.gloss for w in explained if strip_accents(w.word) == key), None)


@router.post("/sections/{section_id}/unknown-words", response_model=WordOut, status_code=201)
def unknown_word(section_id: int, body: WordIn, session: Session = Depends(get_session)):
    section = get_or_404(session, Section, section_id, "Δεν βρέθηκε η ενότητα")
    gloss = _gloss(session, section, body.word)
    key = strip_accents(body.word)
    same = [w for w in session.exec(select(UnknownWord).where(UnknownWord.section_id == section_id)).all()
            if strip_accents(w.word) == key]
    row = same[0] if same else UnknownWord(section_id=section_id, word=body.word, gloss=gloss)
    if not same:
        session.add(row)
        session.commit()
        session.refresh(row)
    return WordOut(id=row.id, word=row.word, gloss=gloss)


@router.get("/sections/{section_id}/unknown-words", response_model=list[WordOut])
def unknown_words(section_id: int, session: Session = Depends(get_session)):
    get_or_404(session, Section, section_id, "Δεν βρέθηκε η ενότητα")
    rows = session.exec(select(UnknownWord).where(UnknownWord.section_id == section_id).order_by(UnknownWord.created_at))
    return [WordOut(id=w.id, word=w.word, gloss=w.gloss) for w in rows]


@router.get("/help", response_model=HelpOut)
def help_people(session: Session = Depends(get_session)):
    return HelpOut(contacts=[HelpContact(**c) for c in load_config().help_contacts], supporters=_active_supporters(session))


# --- review queue: opened with a supporter's link --------------------------------------

def _supporter(session: Session, token: str) -> SupporterAccess:
    access = session.exec(select(SupporterAccess).where(SupporterAccess.token == token)).first()
    if access is None or access.revoked_at is not None:
        raise HTTPException(404, "Αυτή η πρόσβαση δεν ισχύει πια.")
    return access


@router.get("/shared/{token}/review", response_model=QueueOut)
def review_queue(token: str, session: Session = Depends(get_session)):
    """What waits for a person: reports not checked yet, words with no explanation yet."""
    _supporter(session, token)
    reports = session.exec(select(ContentReport).where(ContentReport.resolved_at == None)  # noqa: E711
                           .order_by(ContentReport.created_at)).all()
    words = session.exec(select(UnknownWord).where(UnknownWord.gloss == None)  # noqa: E711
                         .order_by(UnknownWord.created_at)).all()

    def question_prompt(r: ContentReport) -> str | None:
        q = session.get(Question, r.question_id) if r.question_id else None
        return json.loads(q.content_json)["prompt"] if q else None

    return QueueOut(
        reports=[QueueReportOut(id=r.id, section_id=r.section_id, section_label=_label(session.get(Section, r.section_id)),
                                about_label=ABOUT_LABELS[r.about], question_prompt=question_prompt(r), text=r.text,
                                created_at=r.created_at) for r in reports],
        words=[QueueWordOut(id=w.id, section_id=w.section_id, section_label=_label(session.get(Section, w.section_id)),
                            word=w.word, created_at=w.created_at) for w in words],
    )


@router.post("/shared/{token}/reports/{report_id}/resolve", status_code=204)
def resolve_report(token: str, report_id: int, session: Session = Depends(get_session)):
    _supporter(session, token)
    report = get_or_404(session, ContentReport, report_id, "Δεν βρέθηκε η αναφορά")
    report.resolved_at = report.resolved_at or datetime.now()
    session.add(report)
    session.commit()
    return Response(status_code=204)


@router.post("/shared/{token}/words/{word_id}/explain", status_code=204)
def explain_word(token: str, word_id: int, body: ExplainIn, session: Session = Depends(get_session)):
    _supporter(session, token)
    word = get_or_404(session, UnknownWord, word_id, "Δεν βρέθηκε η λέξη")
    word.gloss = body.gloss
    word.resolved_at = datetime.now()
    word.seen = False
    session.add(word)
    session.commit()
    return Response(status_code=204)


# --- answers from people, for «Σήμερα» --------------------------------------------------

def _news(session: Session) -> tuple[list[ContentReport], list[UnknownWord]]:
    reports = session.exec(select(ContentReport).where(ContentReport.resolved_at != None, ContentReport.seen == False)).all()  # noqa: E711, E712
    words = session.exec(select(UnknownWord).where(UnknownWord.resolved_at != None, UnknownWord.seen == False)).all()  # noqa: E711, E712
    return list(reports), list(words)


@router.get("/answers", response_model=list[AnswerNewsOut])
def answers_from_people(session: Session = Depends(get_session)):
    reports, words = _news(session)
    out = [AnswerNewsOut(kind="word", section_id=w.section_id, section_label=_label(session.get(Section, w.section_id)),
                         word=w.word, gloss=w.gloss) for w in words]
    out += [AnswerNewsOut(kind="report", section_id=r.section_id, section_label=_label(session.get(Section, r.section_id)),
                          about_label=ABOUT_LABELS[r.about]) for r in reports]
    return out


@router.post("/answers/seen", status_code=204)
def answers_seen(session: Session = Depends(get_session)):
    reports, words = _news(session)
    for row in [*reports, *words]:
        row.seen = True
        session.add(row)
    session.commit()
    return Response(status_code=204)
