"""One way to tell the student that something happened for them (notifications infrastructure).

Callers add a row in their own session and commit with the rest of their change, so a
notification exists only if the thing it talks about was saved too.
"""

from app.models import Notification

KINDS = ("word", "report", "reply")


def notify(session, kind: str, text: str, link: str) -> Notification:
    if kind not in KINDS:
        raise ValueError(f"unknown notification kind: {kind}")
    if not link.startswith("/") or link.startswith("//"):
        raise ValueError("a notification links only to a page inside the app")
    row = Notification(kind=kind, text=text, link=link)
    session.add(row)
    return row
