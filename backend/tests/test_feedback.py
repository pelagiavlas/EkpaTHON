"""Mentor feedback: who checked the content, «Κάτι δεν μου φαίνεται σωστό»,
«Δεν ξέρω αυτή τη λέξη» and «Χρειάζομαι να μιλήσω με κάποιον»."""

import pytest

from scripts.make_demo_pdf import CHAPTER, PSYCHOLOGY_CHAPTER
from scripts.pdfgen import build_pdf


@pytest.fixture
def sections(client):
    """Statistics comes with content checked by a person (fixture); psychology is simplified by rules."""
    out = {}
    for name, chapter in (("stats", CHAPTER), ("psych", PSYCHOLOGY_CHAPTER)):
        course = client.post("/api/courses", json={"name": name, "icon": "book"}).json()
        doc = client.post(f"/api/courses/{course['id']}/documents",
                          files={"file": (f"{name}.pdf", build_pdf(chapter), "application/pdf")}).json()
        out[name] = [s["id"] for s in doc["sections"] if s["number"]]
    return out


# --- review status and its label ---------------------------------------------------------

def test_content_checked_by_a_person_says_so(client, sections):
    review = client.get(f"/api/sections/{sections['stats'][0]}/study").json()["review"]
    assert review["status"] == "reviewed"
    assert "άνθρωπο" in review["label"]


def test_automatic_content_says_no_person_has_checked_it_yet(client, sections):
    review = client.get(f"/api/sections/{sections['psych'][0]}/study").json()["review"]
    assert review["status"] == "auto"
    assert "αυτόματα" in review["label"]


def test_questions_carry_the_same_label(client, sections):
    section = sections["stats"][0]
    assert client.get(f"/api/sections/{section}/questions").json()["review"]["status"] == "reviewed"


# --- «Κάτι δεν μου φαίνεται σωστό» -------------------------------------------------------

def test_a_report_is_kept_and_changes_the_label(client, sections):
    section = sections["stats"][0]
    sent = client.post(f"/api/sections/{section}/reports", json={"about": "easy", "text": "Η δεύτερη πρόταση μπερδεύει."})
    assert sent.status_code == 201
    review = client.get(f"/api/sections/{section}/study").json()["review"]
    assert review["status"] == "reported" and "άνθρωπος" in review["label"]


def test_a_report_about_a_question_must_be_about_this_section(client, sections):
    stats, psych = sections["stats"][0], sections["psych"][0]
    question = client.get(f"/api/sections/{stats}/questions").json()["questions"][0]["id"]
    ok = client.post(f"/api/sections/{stats}/reports", json={"about": "question", "question_id": question})
    assert ok.status_code == 201
    wrong = client.post(f"/api/sections/{psych}/reports", json={"about": "question", "question_id": question})
    assert wrong.status_code == 422


@pytest.mark.parametrize("body", [{"about": "everything"}, {"about": "other", "text": "α" * 501}])
def test_a_report_is_checked(client, sections, body):
    assert client.post(f"/api/sections/{sections['stats'][0]}/reports", json=body).status_code == 422


def test_a_report_needs_a_real_section(client):
    assert client.post("/api/sections/999/reports", json={"about": "easy"}).status_code == 404


# --- «Δεν ξέρω αυτή τη λέξη» -------------------------------------------------------------

def test_a_known_word_is_explained_right_away_in_any_form(client, sections):
    section = sections["stats"][0]
    for word in ("δείγμα", "ΔΕΙΓΜΑΤΟΣ", " δειγματος "):
        out = client.post(f"/api/sections/{section}/unknown-words", json={"word": word}).json()
        assert out["gloss"] and "πληθυσμού" in out["gloss"], word


def test_an_unknown_word_is_noted_for_a_person_to_explain(client, sections):
    section = sections["stats"][0]
    out = client.post(f"/api/sections/{section}/unknown-words", json={"word": "ετερογένεια"}).json()
    assert out["gloss"] is None
    listed = client.get(f"/api/sections/{section}/unknown-words").json()
    assert [w["word"] for w in listed] == ["ετερογένεια"]


def test_an_empty_word_is_refused(client, sections):
    assert client.post(f"/api/sections/{sections['stats'][0]}/unknown-words", json={"word": "  "}).status_code == 422


# --- «Χρειάζομαι να μιλήσω με κάποιον» ---------------------------------------------------

def test_help_lists_people_to_talk_to(client):
    client.post("/api/supporters", json={"name": "Μαρία"})
    gone = client.post("/api/supporters", json={"name": "Νίκος"}).json()
    client.delete(f"/api/supporters/{gone['id']}")
    help_ = client.get("/api/help").json()
    assert help_["contacts"] and all(c["name"] for c in help_["contacts"])
    assert help_["supporters"] == ["Μαρία"]  # only people who still have access
