"""Mentor feedback: «Κάτι δεν μου φαίνεται σωστό», «Δεν ξέρω αυτή τη λέξη»,
«Χρειάζομαι να μιλήσω με κάποιον». Everything stays on the device."""

from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select

from app.config import load_config
from app.content.rules import load_glossary, strip_accents
from app.db import get_session
from app.models import ContentReport, Question, Section, SupporterAccess, UnknownWord
from app.routers.courses import get_or_404
from app.routers.study import easy_read
from app.schemas import HelpContact, HelpOut, ReportIn, ReportOut, WordIn, WordOut

router = APIRouter(tags=["feedback & help"])

REPORT_THANKS = "Ευχαριστούμε. Θα το ελέγξει άνθρωπος."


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
    return ReportOut(id=row.id, message=REPORT_THANKS)


def _gloss(session: Session, section: Section, word: str) -> str | None:
    """The section's own glossary first, then every form of the general glossary."""
    key = strip_accents(word)
    for entry in easy_read(session, section).glossary:
        if strip_accents(entry.term) == key:
            return entry.gloss
    for entry in load_glossary():
        if any(strip_accents(form) == key for form in entry["forms"]):
            return entry["gloss"]
    return None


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
    supporters = session.exec(
        select(SupporterAccess.name).where(SupporterAccess.revoked_at == None).order_by(SupporterAccess.created_at)  # noqa: E711
    ).all()
    return HelpOut(contacts=[HelpContact(**c) for c in load_config().help_contacts], supporters=list(supporters))
