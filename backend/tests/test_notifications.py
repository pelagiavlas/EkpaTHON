"""Notifications: one place for "something happened for you", shown on «Σήμερα» and kept in a list."""

from sqlmodel import Session

from app.notify import notify


def test_new_notifications_are_unread_and_newest_first(client, engine):
    with Session(engine) as session:
        notify(session, "word", "Η λέξη «α» έχει εξήγηση.", "/sections/1")
        notify(session, "report", "Ελέγχθηκε η αναφορά σου.", "/sections/2")
        session.commit()
    news = client.get("/api/notifications").json()
    assert [n["kind"] for n in news] == ["report", "word"]
    assert all(n["read"] is False for n in news)


def test_reading_marks_them_read_and_keeps_them_in_the_list(client, engine):
    with Session(engine) as session:
        notify(session, "word", "Η λέξη «α» έχει εξήγηση.", "/sections/1")
        session.commit()
    assert client.post("/api/notifications/read").status_code == 204
    assert client.get("/api/notifications").json() == []
    everything = client.get("/api/notifications", params={"all": True}).json()
    assert len(everything) == 1 and everything[0]["read"] is True


def test_a_link_is_only_inside_the_app(engine):
    import pytest

    with Session(engine) as session, pytest.raises(ValueError):
        notify(session, "word", "x", "https://example.com")
