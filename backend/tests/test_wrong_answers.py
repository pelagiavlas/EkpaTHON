"""A wrong answer: kind words, and help only after it («Πάμε να το δούμε μαζί»).
The first wrong answer of the day: «Σχεδόν το βρήκες!». Every later one: «Δεν πειράζει!» + help."""

import pytest

from app.learning.answers import NEARLY, NEVER_MIND
from scripts.make_demo_pdf import CHAPTER
from scripts.pdfgen import build_pdf

PDF = build_pdf(CHAPTER)


@pytest.fixture
def sections(client):
    course = client.post("/api/courses", json={"name": "Στατιστική", "icon": "chart"}).json()
    doc = client.post(f"/api/courses/{course['id']}/documents", files={"file": ("k3.pdf", PDF, "application/pdf")}).json()
    return {s["number"]: s["id"] for s in doc["sections"]}


def start(client, section_id, index=0):
    q = client.get(f"/api/sections/{section_id}/questions").json()["questions"][index]
    return q, client.post(f"/api/questions/{q['id']}/attempts").json()["attempt_id"]


def wrong_choice(client, section_id, index=0):
    q, attempt = start(client, section_id, index)
    wrong = next(o for o in q["options"] if o["id"] != 0)
    return attempt, client.post(f"/api/attempts/{attempt}/answer", json={"option_id": wrong["id"]}).json()


def test_the_messages():
    assert NEARLY == "Σχεδόν το βρήκες! Ήσουν τόσο κοντά. Δοκίμασε ξανά."
    assert NEVER_MIND == "Δεν πειράζει! Κάθε προσπάθεια σε βοηθάει να το καταλάβεις καλύτερα."


def test_the_first_wrong_answer_of_the_day_is_nearly_without_help(client, sections):
    _, first = wrong_choice(client, sections["3.4"])
    assert first["outcome"] == "try_again" and first["message"] == NEARLY and first["offer_help"] is False


def test_a_later_wrong_answer_in_another_question_offers_help(client, sections):
    wrong_choice(client, sections["3.4"], 0)
    _, later = wrong_choice(client, sections["3.4"], 1)
    assert later["message"] == NEVER_MIND and later["offer_help"] is True


def test_a_second_wrong_answer_in_the_same_question_offers_help(client, sections):
    q, attempt = start(client, sections["3.4"])
    wrong = [o["id"] for o in q["options"] if o["id"] != 0]
    client.post(f"/api/attempts/{attempt}/answer", json={"option_id": wrong[0]})
    again = client.post(f"/api/attempts/{attempt}/answer", json={"option_id": wrong[-1]}).json()
    assert again["message"] == NEVER_MIND and again["offer_help"] is True


def test_a_written_answer_gets_two_more_tries_before_the_key_point(client, sections):
    client.post(f"/api/sections/{sections['3.4']}/level", json={"level": 4, "reason": "manual"})
    _, attempt = start(client, sections["3.4"])
    first = client.post(f"/api/attempts/{attempt}/answer", json={"text": "δεν ξέρω"}).json()
    assert (first["outcome"], first["message"], first["key_point"]) == ("try_again", NEARLY, None)
    second = client.post(f"/api/attempts/{attempt}/answer", json={"text": "κάτι άλλο"}).json()
    assert (second["outcome"], second["offer_help"]) == ("try_again", True)
    third = client.post(f"/api/attempts/{attempt}/answer", json={"text": "πάλι κάτι"}).json()
    assert third["outcome"] == "self_check" and third["key_point"]


def test_a_right_answer_is_still_right(client, sections):
    _, attempt = start(client, sections["3.4"])
    right = client.post(f"/api/attempts/{attempt}/answer", json={"option_id": 0}).json()
    assert right["outcome"] == "correct" and right["offer_help"] is False
