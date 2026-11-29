"""«Κοινότητα»: a community of students that works ONLY in demo mode (?demo=true or DEMO_MODE=true).

It sits next to «Ρώτα κάποιον» (app/routers/forum.py: questions to the people the student trusts,
which works normally). The community is the other half: students talking to each other.

FEATURE_FORUM in config.toml stays false: a real forum needs what docs/future-features.md lists
(trained moderators, response times, DPIA, consent, protection from exploitation, an audit log).
Outside demo mode every endpoint here answers 403, so the table stays empty.

- Every new post or reply is "pending": only its author sees it, until a moderator approves it.
- No private messages. Text only, at most 500 characters.
- A post has a pseudonym and text, and nothing that links it to the profile or the progress.
- The app is local, one student per device: "own" posts are the ones not made by seed_demo.
  «Ανέφερε» hides a post on this device and sends it back to the moderator.
"""

from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session, select

from app.db import get_session
from app.ekpa.clock import demo_enabled
from app.forum.safety import contact_details
from app.forum.sharing import SHARE_TEXT
from app.learning.service import MILESTONES
from app.models import CommunityPost, Milestone
from app.routers.courses import get_or_404

router = APIRouter(tags=["community (demo only)"])

MAX_TEXT = 500
NOT_ACTIVE = "Η κοινότητα δεν είναι ενεργή. Υπάρχει μόνο ως δοκιμή, για την παρουσίαση."
CONTACT_WARNING = "Σίγουρα θες να το μοιραστείς; Όλοι στην κοινότητα θα το δουν."


def require_demo(demo: bool) -> None:
    if not demo_enabled(demo):
        raise HTTPException(403, NOT_ACTIVE)


class PostIn(BaseModel):
    pseudonym: str
    text: str
    parent_id: int | None = None
    confirm_contact: bool = False  # "yes, share it" after the contact-details warning


class ShareIn(BaseModel):
    pseudonym: str
    confirm: bool = False  # the student saw the preview and pressed «Ναι, μοιράσου το»


class PostOut(BaseModel):
    id: int
    pseudonym: str
    text: str
    kind: str
    status: str
    created_at: datetime
    own: bool
    replies: list["PostOut"] = []


class MilestoneShareOut(BaseModel):
    key: str
    text: str  # what the student sees in «Η πρόοδός μου»
    share_text: str  # what the others would see: no numbers, study modes or concepts


class ReviewPostOut(BaseModel):
    id: int
    pseudonym: str
    text: str
    kind: str
    reports: int
    created_at: datetime
    parent_text: str | None


def post_out(p: CommunityPost, replies: list[CommunityPost] = ()) -> PostOut:
    return PostOut(id=p.id, pseudonym=p.pseudonym, text=p.text, kind=p.kind, status=p.status,
                   created_at=p.created_at, own=not p.simulated, replies=[post_out(r) for r in replies])


def visible(p: CommunityPost) -> bool:
    """Others see approved posts; the author also sees their own pending or rejected ones."""
    if p.reports:
        return False
    return p.status == "approved" or not p.simulated


def clean_pseudonym(value: str) -> str:
    name = " ".join(value.split())
    if not 2 <= len(name) <= 30:
        raise HTTPException(422, "Το ψευδώνυμο θέλει από 2 μέχρι 30 χαρακτήρες.")
    if contact_details(name):
        raise HTTPException(422, "Το ψευδώνυμο δεν μπορεί να έχει τηλέφωνο, email ή διεύθυνση.")
    return name


@router.get("/community/posts", response_model=list[PostOut])
def list_posts(demo: bool = False, session: Session = Depends(get_session)):
    require_demo(demo)
    rows = session.exec(select(CommunityPost).order_by(CommunityPost.created_at, CommunityPost.id)).all()
    replies: dict[int, list[CommunityPost]] = {}
    for r in rows:
        if r.parent_id is not None and visible(r):
            replies.setdefault(r.parent_id, []).append(r)
    posts = [p for p in rows if p.parent_id is None and visible(p)]
    return [post_out(p, replies.get(p.id, [])) for p in reversed(posts)]


@router.post("/community/posts", response_model=PostOut, status_code=201)
def add_post(body: PostIn, demo: bool = False, session: Session = Depends(get_session)):
    require_demo(demo)
    pseudonym = clean_pseudonym(body.pseudonym)
    text = body.text.strip()
    if not text:
        raise HTTPException(422, "Γράψε κάτι πριν το στείλεις.")
    if len(text) > MAX_TEXT:
        raise HTTPException(422, f"Το κείμενο θέλει μέχρι {MAX_TEXT} χαρακτήρες.")
    if body.parent_id is not None:
        parent = get_or_404(session, CommunityPost, body.parent_id, "Δεν βρέθηκε η ανάρτηση")
        if parent.parent_id is not None or parent.status != "approved":
            raise HTTPException(422, "Μπορείς να απαντήσεις μόνο σε ανάρτηση που φαίνεται στην κοινότητα.")
    found = contact_details(text)
    if found and not body.confirm_contact:
        raise HTTPException(409, f"Το κείμενο μοιάζει να έχει {', '.join(found)}. {CONTACT_WARNING}")
    post = CommunityPost(parent_id=body.parent_id, pseudonym=pseudonym, text=text,
                     kind="reply" if body.parent_id else "post")
    session.add(post)
    session.commit()
    session.refresh(post)
    return post_out(post)


@router.post("/community/posts/{post_id}/report", status_code=204)
def report_post(post_id: int, demo: bool = False, session: Session = Depends(get_session)):
    """«Ανέφερε»: the post is hidden here and goes back to the moderator."""
    require_demo(demo)
    post = get_or_404(session, CommunityPost, post_id, "Δεν βρέθηκε η ανάρτηση")
    post.reports += 1
    session.add(post)
    session.commit()


@router.get("/community/milestones", response_model=list[MilestoneShareOut])
def my_milestones(demo: bool = False, session: Session = Depends(get_session)):
    require_demo(demo)
    rows = session.exec(select(Milestone).order_by(Milestone.created_at)).all()
    return [MilestoneShareOut(key=m.key, text=MILESTONES[m.key], share_text=SHARE_TEXT[m.key])
            for m in rows if m.key in SHARE_TEXT]


@router.post("/community/milestones/{key}/share", response_model=PostOut, status_code=201)
def share_milestone(key: str, body: ShareIn, demo: bool = False, session: Session = Depends(get_session)):
    """Never automatic: only after the preview and «Ναι, μοιράσου το». Only the fixed share text is posted."""
    require_demo(demo)
    if not body.confirm:
        raise HTTPException(422, "Πρώτα δες την προεπισκόπηση και πάτησε «Ναι, μοιράσου το».")
    get_or_404(session, Milestone, key, "Δεν βρέθηκε αυτό το ορόσημο")
    if key not in SHARE_TEXT:
        raise HTTPException(404, "Δεν βρέθηκε αυτό το ορόσημο")
    post = CommunityPost(pseudonym=clean_pseudonym(body.pseudonym), text=SHARE_TEXT[key], kind="milestone")
    session.add(post)
    session.commit()
    session.refresh(post)
    return post_out(post)


# --- moderator (/community/moderation) ---------------------------------------------------

@router.get("/community/moderation")
def review_queue(demo: bool = False, session: Session = Depends(get_session)) -> dict[str, list[ReviewPostOut]]:
    require_demo(demo)
    rows = session.exec(select(CommunityPost).order_by(CommunityPost.created_at, CommunityPost.id)).all()
    texts = {p.id: p.text for p in rows}

    def out(p: CommunityPost) -> ReviewPostOut:
        return ReviewPostOut(id=p.id, pseudonym=p.pseudonym, text=p.text, kind=p.kind, reports=p.reports,
                             created_at=p.created_at, parent_text=texts.get(p.parent_id))

    return {
        "pending": [out(p) for p in rows if p.status == "pending"],
        "reported": [out(p) for p in rows if p.status == "approved" and p.reports > 0],
    }


@router.post("/community/moderation/{post_id}/approve", response_model=PostOut)
def approve_post(post_id: int, demo: bool = False, session: Session = Depends(get_session)):
    """Approve a new post, or keep a reported one («Μένει»)."""
    require_demo(demo)
    post = get_or_404(session, CommunityPost, post_id, "Δεν βρέθηκε η ανάρτηση")
    post.status, post.reports = "approved", 0
    session.add(post)
    session.commit()
    return post_out(post)


@router.post("/community/moderation/{post_id}/reject", response_model=PostOut)
def reject_post(post_id: int, demo: bool = False, session: Session = Depends(get_session)):
    """Reject a new post, or remove a reported one («Αφαιρείται»)."""
    require_demo(demo)
    post = get_or_404(session, CommunityPost, post_id, "Δεν βρέθηκε η ανάρτηση")
    post.status = "rejected"
    session.add(post)
    session.commit()
    return post_out(post)


# --- which parts are on (asked once per tab by the frontend) ---------------------------------

@router.get("/features")
def features(demo: bool = False) -> dict[str, bool]:
    on = demo_enabled(demo)
    return {
        "help_now": True,   # «Μίλα με κάποιον»: information only
        "alerts": False,    # automatic alerts: NOT active (docs/future-features.md)
        "forum": True,      # «Ρώτα κάποιον»: questions to the people the student trusts
        "review": False,
        "demo": on,
        "community": on,    # «Κοινότητα»: demo only
    }
