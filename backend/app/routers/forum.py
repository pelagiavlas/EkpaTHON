"""Forum: the student asks the people they gave access to (supporters); they answer from their
own link. No accounts and no other students: everything stays on the device, and only people
with an active link can read it. A supporter's answer becomes a notification for the student."""

from fastapi import APIRouter, Depends
from sqlmodel import Session, select

from app.db import get_session
from app.models import ForumPost, ForumThread, Section
from app.notify import notify
from app.routers.courses import get_or_404
from app.routers.feedback import _active_supporters, _label, _supporter
from app.schemas import PostIn, PostOut, ThreadCreatedOut, ThreadIn, ThreadOut, ThreadSummaryOut

router = APIRouter(tags=["forum"])


def _section_label(session: Session, section_id: int | None) -> str | None:
    section = session.get(Section, section_id) if section_id else None
    return _label(section) if section else None


def _posts(session: Session, thread_id: int) -> list[ForumPost]:
    return list(session.exec(select(ForumPost).where(ForumPost.thread_id == thread_id).order_by(ForumPost.id)))


def _summaries(session: Session) -> list[ThreadSummaryOut]:
    out = []
    for t in session.exec(select(ForumThread)):
        posts = _posts(session, t.id)
        last = posts[-1]
        out.append(ThreadSummaryOut(id=t.id, title=t.title, section_id=t.section_id,
                                    section_label=_section_label(session, t.section_id), posts=len(posts),
                                    last_at=last.created_at, last_from=last.author))
    return sorted(out, key=lambda s: s.last_at, reverse=True)


def _thread(session: Session, thread_id: int) -> ThreadOut:
    t = get_or_404(session, ForumThread, thread_id, "Δεν βρέθηκε η ερώτηση")
    posts = [PostOut(id=p.id, author=p.author, author_name=p.author_name, text=p.text, created_at=p.created_at)
             for p in _posts(session, t.id)]
    return ThreadOut(id=t.id, title=t.title, section_id=t.section_id,
                     section_label=_section_label(session, t.section_id), posts=posts)


# --- the student -----------------------------------------------------------------------

@router.post("/forum/threads", response_model=ThreadCreatedOut, status_code=201)
def new_thread(body: ThreadIn, session: Session = Depends(get_session)):
    if body.section_id is not None:
        get_or_404(session, Section, body.section_id, "Δεν βρέθηκε η ενότητα")
    thread = ForumThread(section_id=body.section_id, title=body.title)
    session.add(thread)
    session.flush()
    session.add(ForumPost(thread_id=thread.id, author="student", text=body.text))
    session.commit()
    return ThreadCreatedOut(id=thread.id, seen_by=_active_supporters(session))


@router.get("/forum/threads", response_model=list[ThreadSummaryOut])
def threads(session: Session = Depends(get_session)):
    return _summaries(session)


@router.get("/forum/threads/{thread_id}", response_model=ThreadOut)
def thread(thread_id: int, session: Session = Depends(get_session)):
    return _thread(session, thread_id)


@router.post("/forum/threads/{thread_id}/posts", response_model=PostOut, status_code=201)
def student_post(thread_id: int, body: PostIn, session: Session = Depends(get_session)):
    get_or_404(session, ForumThread, thread_id, "Δεν βρέθηκε η ερώτηση")
    post = ForumPost(thread_id=thread_id, author="student", text=body.text)
    session.add(post)
    session.commit()
    session.refresh(post)
    return PostOut(id=post.id, author="student", author_name=None, text=post.text, created_at=post.created_at)


# --- a supporter, from their own link -------------------------------------------------------

@router.get("/shared/{token}/forum", response_model=list[ThreadSummaryOut])
def supporter_threads(token: str, session: Session = Depends(get_session)):
    _supporter(session, token)
    return _summaries(session)


@router.get("/shared/{token}/forum/{thread_id}", response_model=ThreadOut)
def supporter_thread(token: str, thread_id: int, session: Session = Depends(get_session)):
    _supporter(session, token)
    return _thread(session, thread_id)


@router.post("/shared/{token}/forum/{thread_id}/posts", response_model=PostOut, status_code=201)
def supporter_post(token: str, thread_id: int, body: PostIn, session: Session = Depends(get_session)):
    access = _supporter(session, token)
    t = get_or_404(session, ForumThread, thread_id, "Δεν βρέθηκε η ερώτηση")
    post = ForumPost(thread_id=t.id, author="supporter", author_name=access.name, text=body.text)
    session.add(post)
    notify(session, "reply", f"{access.name} απάντησε στην ερώτησή σου «{t.title}».", f"/forum/{t.id}")
    session.commit()
    session.refresh(post)
    return PostOut(id=post.id, author="supporter", author_name=access.name, text=post.text, created_at=post.created_at)
