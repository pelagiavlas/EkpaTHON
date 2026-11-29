"""Who checked a section's content, shown to the student as a label next to it.

- "reviewed": content written and checked by a person (the fixtures), or an automatic text
  that a supporter read next to the original in the review queue.
- "auto": simplified by the rules or (later) the LLM; nobody has checked it yet.
- "reported": the student said «Κάτι δεν μου φαίνεται σωστό» and a person has not looked yet.
"""

from sqlmodel import Session, select

from app.models import ContentCache, ContentReport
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
    cache = session.get(ContentCache, section_id)
    checked = source == "fixture" or (cache is not None and cache.reviewed_at is not None)
    status = "reported" if reported else "reviewed" if checked else "auto"
    return ReviewOut(status=status, label=LABELS[status])
