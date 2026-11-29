"""Mentor feedback: «Κάτι δεν μου φαίνεται σωστό», «Δεν ξέρω αυτή τη λέξη»,
«Χρειάζομαι να μιλήσω με κάποιον». Everything stays on the device."""

import json
from collections import Counter
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlmodel import Session, select

from app.config import load_config
from app.content.rules import load_glossary, strip_accents
from app.content.schema import EasyRead
from app.db import get_session
from app.models import ContentCache, ContentReport, Notification, Question, Section, SupporterAccess, UnknownWord
from app.notify import notify
from app.routers.courses import get_or_404
from app.routers.study import easy_read
from app.schemas import (
    ExplainIn, HelpContact, HelpOut, MyWordOut, NotificationOut, QueueOut, QueueReportOut, QueueTextOut, QueueWordOut, ReportIn,
    ReportOut, SummaryRowOut, WordIn, WordOut,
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
    if not same or row.hidden:
        row.hidden = False  # asked again: back in «Οι λέξεις μου»
        session.add(row)
        session.commit()
        session.refresh(row)
    return WordOut(id=row.id, word=row.word, gloss=gloss)


@router.get("/sections/{section_id}/unknown-words", response_model=list[WordOut])
def unknown_words(section_id: int, session: Session = Depends(get_session)):
    get_or_404(session, Section, section_id, "Δεν βρέθηκε η ενότητα")
    rows = session.exec(select(UnknownWord).where(UnknownWord.section_id == section_id).order_by(UnknownWord.created_at))
    return [WordOut(id=w.id, word=w.word, gloss=w.gloss) for w in rows]


@router.get("/unknown-words", response_model=list[MyWordOut])
def my_words(session: Session = Depends(get_session)):
    """«Οι λέξεις μου»: every word the student asked about, newest first, each word once."""
    rows = session.exec(select(UnknownWord).where(UnknownWord.hidden == False)  # noqa: E712
                        .order_by(UnknownWord.created_at.desc(), UnknownWord.id.desc())).all()
    seen: set[str] = set()
    out = []
    for w in rows:
        key = strip_accents(w.word)
        if key in seen:
            continue
        seen.add(key)
        gloss = w.gloss or next((o.gloss for o in rows if o.gloss and strip_accents(o.word) == key), None)
        out.append(MyWordOut(id=w.id, word=w.word, gloss=gloss, section_id=w.section_id,
                             section_label=_label(session.get(Section, w.section_id))))
    return out


@router.delete("/unknown-words/{word_id}", status_code=204)
def hide_word(word_id: int, session: Session = Depends(get_session)):
    """Remove a word from «Οι λέξεις μου» (every time it was asked). Nothing else changes."""
    word = get_or_404(session, UnknownWord, word_id, "Δεν βρέθηκε η λέξη")
    key = strip_accents(word.word)
    for w in session.exec(select(UnknownWord)).all():
        if strip_accents(w.word) == key:
            w.hidden = True
            session.add(w)
    session.commit()
    return Response(status_code=204)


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
    """What waits for a person: reports not checked yet, words with no explanation yet,
    automatic texts nobody has read yet. Plus the anonymous summary for the teacher."""
    _supporter(session, token)
    reports = session.exec(select(ContentReport).where(ContentReport.resolved_at == None)  # noqa: E711
                           .order_by(ContentReport.created_at)).all()
    words = session.exec(select(UnknownWord).where(UnknownWord.gloss == None)  # noqa: E711
                         .order_by(UnknownWord.created_at)).all()
    min_count = load_config().aggregate_min_count

    def question_prompt(r: ContentReport) -> str | None:
        q = session.get(Question, r.question_id) if r.question_id else None
        return json.loads(q.content_json)["prompt"] if q else None

    return QueueOut(
        reports=[QueueReportOut(id=r.id, section_id=r.section_id, section_label=_label(session.get(Section, r.section_id)),
                                about_label=ABOUT_LABELS[r.about], question_prompt=question_prompt(r), text=r.text,
                                created_at=r.created_at) for r in reports],
        words=[QueueWordOut(id=w.id, section_id=w.section_id, section_label=_label(session.get(Section, w.section_id)),
                            word=w.word, created_at=w.created_at) for w in words],
        texts=_texts_to_check(session),
        summary=_summary(session, min_count),
        summary_min=min_count,
    )


def _texts_to_check(session: Session) -> list[QueueTextOut]:
    out = []
    for cache in session.exec(select(ContentCache).where(ContentCache.reviewed_at == None)).all():  # noqa: E711
        easy = EasyRead.model_validate_json(cache.easy_json)
        if easy.source == "fixture":
            continue  # written and checked by a person already
        section = session.get(Section, cache.section_id)
        lines = [b.text or b.formula or b.alt or "" for b in easy.blocks]
        out.append(QueueTextOut(section_id=section.id, section_label=_label(section),
                                original=json.loads(section.paragraphs_json), easy=[t for t in lines if t]))
    return out


def _summary(session: Session, min_count: int) -> list[SummaryRowOut]:
    """Counts only. A section with fewer than min_count reports is not shown, so nobody is identified."""
    counts = Counter(session.exec(select(ContentReport.section_id)).all())
    return [SummaryRowOut(section_label=_label(session.get(Section, sid)), reports=n)
            for sid, n in counts.most_common() if n >= min_count]


@router.post("/shared/{token}/texts/{section_id}/approve", status_code=204)
def approve_text(token: str, section_id: int, session: Session = Depends(get_session)):
    """«Το διάβασα, είναι σωστό»: the automatic text gets the label «Ελέγχθηκε από άνθρωπο»."""
    access = _supporter(session, token)
    cache = get_or_404(session, ContentCache, section_id, "Δεν βρέθηκε το κείμενο")
    cache.reviewed_by, cache.reviewed_at = access.name, datetime.now()
    session.add(cache)
    session.commit()
    return Response(status_code=204)


@router.post("/shared/{token}/reports/{report_id}/resolve", status_code=204)
def resolve_report(token: str, report_id: int, session: Session = Depends(get_session)):
    _supporter(session, token)
    report = get_or_404(session, ContentReport, report_id, "Δεν βρέθηκε η αναφορά")
    if report.resolved_at is None:
        report.resolved_at = datetime.now()
        section = session.get(Section, report.section_id)
        notify(session, "report", f"Ελέγχθηκε αυτό που είπες για «{ABOUT_LABELS[report.about]}» στην ενότητα {_label(section)}.",
               f"/sections/{section.id}")
    session.add(report)
    session.commit()
    return Response(status_code=204)


@router.post("/shared/{token}/words/{word_id}/explain", status_code=204)
def explain_word(token: str, word_id: int, body: ExplainIn, session: Session = Depends(get_session)):
    _supporter(session, token)
    word = get_or_404(session, UnknownWord, word_id, "Δεν βρέθηκε η λέξη")
    word.gloss = body.gloss
    word.resolved_at = datetime.now()
    session.add(word)
    notify(session, "word", f"Η λέξη «{word.word}»: {word.gloss}", f"/sections/{word.section_id}")
    session.commit()
    return Response(status_code=204)


# --- notifications («Σήμερα» and «Ειδοποιήσεις») ---------------------------------------

@router.get("/notifications", response_model=list[NotificationOut])
def notifications(all: bool = False, session: Session = Depends(get_session)):
    query = select(Notification).order_by(Notification.created_at.desc(), Notification.id.desc())
    if not all:
        query = query.where(Notification.read_at == None)  # noqa: E711
    return [NotificationOut(id=n.id, kind=n.kind, text=n.text, link=n.link, created_at=n.created_at,
                            read=n.read_at is not None) for n in session.exec(query)]


@router.post("/notifications/read", status_code=204)
def notifications_read(session: Session = Depends(get_session)):
    now = datetime.now()
    for n in session.exec(select(Notification).where(Notification.read_at == None)):  # noqa: E711
        n.read_at = now
        session.add(n)
    session.commit()
    return Response(status_code=204)
