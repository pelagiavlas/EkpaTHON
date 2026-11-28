"""The demo data tells the story we promise in the presentation."""

from datetime import date

from fastapi.testclient import TestClient
from sqlmodel import Session, select

from app.models import Course, Document, ForumPost, Profile, Section, SectionSupport
from app.routers.progress import build_progress
from scripts.make_demo_pdf import CHAPTER
from scripts.pdfgen import build_pdf
from scripts.seed_demo import seed


def test_demo_story(engine, tmp_path, monkeypatch):
    monkeypatch.setattr("app.routers.courses.STORAGE_DIR", tmp_path)
    with Session(engine) as session:
        seed(session)
        progress = build_progress(session, date.today())
    stats = next(c for c in progress.courses if c.name == "Στατιστική")
    psych = next(c for c in progress.courses if c.name == "Κοινωνική Ψυχολογία")

    assert progress.simulated is True
    levels = {s.label: s.level for ch in stats.chapters for s in ch.sections}
    assert levels["2.1 Σημειακή εκτίμηση και δειγματοληπτικό σφάλμα"] == 3
    assert {s.level for ch in psych.chapters for s in ch.sections} == {1}
    assert len(stats.level_history) == 6
    before, now = stats.weeks
    assert now.hints_per_question < before.hints_per_question
    assert "λιγότερη βοήθεια" in stats.message
    with Session(engine) as session:
        posts = session.exec(select(ForumPost)).all()
    assert all(p.simulated for p in posts)
    with Session(engine) as session:
        waiting = session.get(SectionSupport, stats_section_id(session, "1.1"))
        assert (waiting.level, waiting.proposal_to, waiting.proposal_reason) == (2, 3, "bkt_up")
        assert waiting.pending_since.date() < date.today()  # applied at the next visit
    assert sorted(p.status for p in posts) == ["approved"] * 6 + ["pending"]


def test_live_upload_after_demo_starts_known_topics_one_step_up(client, engine, monkeypatch):
    monkeypatch.setenv("DEMO_MODE", "true")
    with Session(engine) as session:
        seed(session)
    course = next(c for c in client.get("/api/courses").json() if c["name"] == "Στατιστική")
    doc = client.post(f"/api/courses/{course['id']}/documents",
                      files={"file": ("k3.pdf", build_pdf(CHAPTER), "application/pdf")}).json()
    by_number = {s["number"]: s for s in doc["sections"]}
    assert {by_number[n]["level"] for n in ("3.1", "3.2", "3.3", "3.4")} == {1}  # nothing before a visit
    assert (doc["concepts_known"], doc["concepts_total"]) == (4, 6)
    # Chapter 2 reached level 3, but a new section always starts one step up: 1 -> 2, explained.
    support = client.get(f"/api/sections/{by_number['3.2']['id']}/study").json()["support"]
    assert support["level"] == 2 and support["change"]["reason"] == "known_start"
    assert client.get(f"/api/sections/{by_number['3.4']['id']}/study").json()["support"]["level"] == 1
    assert client.get(f"/api/sections/{by_number['3.4']['id']}/study").json()["demo"] is True


def stats_section_id(session, number):
    return session.exec(select(Section.id).join(Document, Document.id == Section.document_id)
                        .join(Course, Course.id == Document.course_id)
                        .where(Section.number == number, Course.name == "Στατιστική")).one()


def test_fresh_start_leaves_first_use_open(engine, tmp_path, monkeypatch):
    monkeypatch.setattr("app.routers.courses.STORAGE_DIR", tmp_path)
    with Session(engine) as session:
        seed(session, fresh_start=True)
        profile = session.get(Profile, 1)
        assert profile.needs_done is False and profile.start_choice is None


def test_default_seed_skips_the_needs_questions(engine, tmp_path, monkeypatch):
    monkeypatch.setattr("app.routers.courses.STORAGE_DIR", tmp_path)
    with Session(engine) as session:
        seed(session)
        assert session.get(Profile, 1).needs_done is True
