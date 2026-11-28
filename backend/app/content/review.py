"""Who checked a section's content, shown to the student as a label next to it.

- "reviewed": content written and checked by a person (the fixtures).
- "auto": simplified by the rules or (later) the LLM; nobody has checked it yet.
- "reported": the student said «Κάτι δεν μου φαίνεται σωστό» and a person has not looked yet.
"""

from sqlmodel import Session, select

from app.models import ContentReport
from app.schemas import ReviewOut

LABELS = {
    "reviewed": "Ελέγχθηκε από άνθρωπο.",
    "auto": "Φτιάχτηκε αυτόματα. Δεν το έχει ελέγξει ακόμα άνθρωπος.",
    "reported": "Είπες ότι κάτι δεν είναι σωστό. Θα το ελέγξει άνθρωπος.",
}


def review_of(session: Session, section_id: int, source: str) -> ReviewOut:
    reported = session.exec(
        select(ContentReport.id).where(ContentReport.section_id == section_id, ContentReport.resolved_at == None)  # noqa: E711
    ).first()
    status = "reported" if reported else "reviewed" if source == "fixture" else "auto"
    return ReviewOut(status=status, label=LABELS[status])
