"""Forum: questions from the student to the people they trust (supporters), who answer from
their own link. Everything stays on the device; only people with access can read it."""

import pytest

from scripts.make_demo_pdf import CHAPTER
from scripts.pdfgen import build_pdf


@pytest.fixture
def section(client):
    course = client.post("/api/courses", json={"name": "Στατιστική", "icon": "chart"}).json()
    doc = client.post(f"/api/courses/{course['id']}/documents",
                      files={"file": ("k.pdf", build_pdf(CHAPTER), "application/pdf")}).json()
    return next(s["id"] for s in doc["sections"] if s["number"] == "3.4")


@pytest.fixture
def maria(client):
    return client.post("/api/supporters", json={"name": "Μαρία"}).json()


def ask(client, section=None, title="Τι είναι το δείγμα;", text="Δεν κατάλαβα την πρώτη παράγραφο."):
    return client.post("/api/forum/threads", json={"title": title, "text": text, "section_id": section})


def test_a_question_says_who_will_see_it(client, section, maria):
    out = ask(client, section)
    assert out.status_code == 201 and out.json()["seen_by"] == ["Μαρία"]
    threads = client.get("/api/forum/threads").json()
    assert threads[0]["title"] == "Τι είναι το δείγμα;" and threads[0]["section_label"].startswith("3.4")
    assert threads[0]["posts"] == 1 and threads[0]["last_from"] == "student"


def test_without_a_supporter_nobody_sees_it_and_the_app_says_so(client):
    assert ask(client).json()["seen_by"] == []


@pytest.mark.parametrize("body", [
    {"title": " ", "text": "κάτι"}, {"title": "κάτι", "text": " "}, {"title": "α" * 121, "text": "κάτι"},
])
def test_a_question_is_checked(client, body):
    assert client.post("/api/forum/threads", json=body).status_code == 422


def test_a_question_about_a_missing_section_is_refused(client):
    assert ask(client, section=999).status_code == 404


def test_a_supporter_answers_and_the_student_is_notified(client, section, maria):
    thread = ask(client, section).json()["id"]
    listed = client.get(f"/api/shared/{maria['token']}/forum").json()
    assert [t["id"] for t in listed] == [thread]
    reply = client.post(f"/api/shared/{maria['token']}/forum/{thread}/posts", json={"text": "Δείγμα είναι όσοι ρωτάμε."})
    assert reply.status_code == 201
    posts = client.get(f"/api/forum/threads/{thread}").json()["posts"]
    assert [(p["author"], p["author_name"]) for p in posts] == [("student", None), ("supporter", "Μαρία")]
    news = client.get("/api/notifications").json()
    assert news[0]["kind"] == "reply" and news[0]["link"] == f"/forum/{thread}" and "Μαρία" in news[0]["text"]


def test_the_student_can_answer_back(client, maria):
    thread = ask(client).json()["id"]
    assert client.post(f"/api/forum/threads/{thread}/posts", json={"text": "Ευχαριστώ!"}).status_code == 201
    assert client.get("/api/forum/threads").json()[0]["posts"] == 2


def test_only_a_valid_supporter_link_reads_or_answers(client, maria):
    thread = ask(client).json()["id"]
    assert client.get("/api/shared/wrong/forum").status_code == 404
    client.delete(f"/api/supporters/{maria['id']}")
    assert client.get(f"/api/shared/{maria['token']}/forum").status_code == 404
    assert client.post(f"/api/shared/{maria['token']}/forum/{thread}/posts", json={"text": "x"}).status_code == 404


def test_a_missing_thread_is_404(client, maria):
    assert client.get("/api/forum/threads/999").status_code == 404
    assert client.post(f"/api/shared/{maria['token']}/forum/999/posts", json={"text": "x"}).status_code == 404
