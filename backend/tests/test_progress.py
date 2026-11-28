"""The «Πρόοδος» pages: a short overview (/progress) and the details of one course
(/progress/{course_id}). Words instead of percentages or decimals (WCAG 3.1.5)."""

import re
from datetime import datetime, timedelta

import pytest
from sqlmodel import Session

from app.learning.service import progress_message
from app.models import Attempt, ConceptMastery, Milestone
from scripts.make_demo_pdf import CHAPTER
from scripts.pdfgen import build_pdf
from scripts.seed_demo import seed

PDF = build_pdf(CHAPTER)
DECIMAL_OR_PERCENT = re.compile(r"%|\d[,.]\d")


@pytest.fixture
def stats(client):
    course = client.post("/api/courses", json={"name": "Στατιστική", "icon": "chart"}).json()
    doc = client.post(f"/api/courses/{course['id']}/documents", files={"file": ("k3.pdf", PDF, "application/pdf")}).json()
    return course, {s["number"]: s["id"] for s in doc["sections"]}


def add_attempt(engine, course_id, section_id, days_ago=0, hints=0, concept=None, correct=True):
    with Session(engine) as s:
        s.add(Attempt(course_id=course_id, section_id=section_id, level=1, concept=concept, hints_used=hints,
                      correct=correct, finished_at=datetime.now() - timedelta(days=days_ago)))
        s.commit()


# --- the comparison in words ----------------------------------------------------------

@pytest.mark.parametrize("previous, current, words", [
    (2.0, 0.6, "πολύ λιγότερη βοήθεια"),
    (2.0, 0.8, "πολύ λιγότερη βοήθεια"),
    (2.0, 1.0, "περίπου τη μισή βοήθεια"),
    (2.0, 1.3, "περίπου τη μισή βοήθεια"),
    (2.0, 1.6, "λίγο λιγότερη βοήθεια"),
    (2.0, 1.8, "λίγο λιγότερη βοήθεια"),
    (2.0, 2.0, "περίπου την ίδια βοήθεια"),
    (2.0, 2.1, "περίπου την ίδια βοήθεια"),
    (2.0, 2.2, "λίγο περισσότερη βοήθεια"),
    (2.0, 6.0, "λίγο περισσότερη βοήθεια"),
    (0.0, 0.0, "περίπου την ίδια βοήθεια"),
    (0.0, 1.0, "λίγο περισσότερη βοήθεια"),
])
def test_the_weeks_are_compared_in_words(previous, current, words):
    message = progress_message(previous, current, 5)
    assert words in message
    assert not DECIMAL_OR_PERCENT.search(message), message


def test_no_week_before_means_no_comparison_yet():
    assert "Την επόμενη εβδομάδα θα δεις τη σύγκριση" in progress_message(None, 1.0, 5)


def test_the_overview_says_it_is_about_all_courses_and_each_card_about_its_course(client, engine, stats):
    course, sections = stats
    add_attempt(engine, course["id"], sections["3.1"], days_ago=9, hints=2)
    add_attempt(engine, course["id"], sections["3.1"], days_ago=1, hints=1)
    progress = client.get("/api/progress").json()
    assert progress["message"] == "Σε όλα τα μαθήματα, αυτή την εβδομάδα χρειάστηκες περίπου τη μισή βοήθεια από την προηγούμενη."
    assert progress["courses"][0]["message"].startswith("Σε αυτό το μάθημα, αυτή την εβδομάδα χρειάστηκες")


# --- the overview -------------------------------------------------------------------------

def test_the_overview_is_short(client, engine, stats):
    course, _ = stats
    with Session(engine) as s:
        s.add(ConceptMastery(course_id=course["id"], concept="δείγμα", p_known=0.97, observations=6))
        s.commit()
    card = client.get("/api/progress").json()["courses"][0]
    assert set(card) == {"id", "name", "icon", "message", "concepts_known", "concepts_total"}
    assert (card["concepts_known"], card["concepts_total"]) == (1, 6)


def test_milestones_come_newest_first(client, engine):
    with Session(engine) as s:
        s.add(Milestone(key="first_no_help", created_at=datetime(2026, 11, 1)))
        s.add(Milestone(key="first_exam", created_at=datetime(2026, 11, 20)))
        s.commit()
    assert [m["key"] for m in client.get("/api/progress").json()["milestones"]] == ["first_exam", "first_no_help"]


# --- the details of one course ----------------------------------------------------------

def test_details_of_a_missing_course_is_404(client):
    assert client.get("/api/progress/999").status_code == 404


def test_untouched_sections_say_not_started_and_the_intro_is_called_intro(client, engine, stats):
    course, sections = stats
    details = client.get(f"/api/progress/{course['id']}").json()
    first = details["chapters"][0]["sections"]
    assert first[0]["label"] == "Εισαγωγή"
    assert not any(s["started"] for s in first)
    add_attempt(engine, course["id"], sections["3.1"])
    started = {s["label"]: s["started"] for s in client.get(f"/api/progress/{course['id']}").json()["chapters"][0]["sections"]}
    assert started["3.1 Σημειακή εκτίμηση και δειγματοληπτικό σφάλμα"] is True
    assert started["3.2 Η έννοια του διαστήματος εμπιστοσύνης"] is False


def test_the_level_history_calls_the_intro_intro(client, stats):
    course, sections = stats
    client.post(f"/api/sections/{sections[None]}/level", json={"level": 2, "reason": "manual"})
    history = client.get(f"/api/progress/{course['id']}").json()["level_history"]
    assert history[0]["section"] == "Εισαγωγή"


@pytest.mark.parametrize("days, enough", [(3, False), (4, True)])
def test_the_chart_needs_four_days(client, engine, stats, days, enough):
    course, sections = stats
    for d in range(days):
        add_attempt(engine, course["id"], sections["3.1"], days_ago=d, hints=1)
    details = client.get(f"/api/progress/{course['id']}").json()
    assert len(details["days"]) == days and details["enough_days"] is enough


def test_a_known_concept_says_where_it_was_learned(client, engine, stats):
    course, sections = stats
    with Session(engine) as s:
        s.add(ConceptMastery(course_id=course["id"], concept="διάστημα εμπιστοσύνης", p_known=0.97, observations=6))
        s.add(ConceptMastery(course_id=course["id"], concept="δείγμα", p_known=0.4, observations=2))
        s.commit()
    add_attempt(engine, course["id"], sections["3.2"], concept="διάστημα εμπιστοσύνης")
    add_attempt(engine, course["id"], sections["3.1"], concept="δείγμα")
    concepts = {c["concept"]: c for c in client.get(f"/api/progress/{course['id']}").json()["concepts"]}
    assert concepts["διάστημα εμπιστοσύνης"]["learned_in"] == "στην ενότητα 3.2"
    assert concepts["δείγμα"]["learned_in"] is None  # not known yet: no line


def test_details_have_no_percentages_or_decimals_outside_the_numbers(client, engine, stats):
    course, sections = stats
    add_attempt(engine, course["id"], sections["3.1"], days_ago=8, hints=3)
    add_attempt(engine, course["id"], sections["3.1"], days_ago=1, hints=1)
    details = client.get(f"/api/progress/{course['id']}").json()
    assert not DECIMAL_OR_PERCENT.search(details["message"])


def test_a_supporter_sees_the_details_in_plural_until_access_stops(client, engine, stats):
    course, sections = stats
    add_attempt(engine, course["id"], sections["3.1"], days_ago=8, hints=2)
    add_attempt(engine, course["id"], sections["3.1"], days_ago=1, hints=2)
    supporter = client.post("/api/supporters", json={"name": "Ελένη"}).json()
    shared = client.get(f"/api/shared/{supporter['token']}/progress/{course['id']}")
    assert shared.status_code == 200 and "χρειάστηκε " in shared.json()["message"]
    assert client.get(f"/api/shared/{supporter['token']}").json()["courses"][0]["concepts_total"] == 6
    client.delete(f"/api/supporters/{supporter['id']}")
    assert client.get(f"/api/shared/{supporter['token']}/progress/{course['id']}").status_code == 404


# --- a new chapter: start with what is already known ---------------------------------------

@pytest.fixture
def new_chapter(client, engine, monkeypatch):
    """The demo story: Chapter 2 is known; Chapter 3 arrives."""
    with Session(engine) as session:
        seed(session)
    course = next(c for c in client.get("/api/courses").json() if c["name"] == "Στατιστική")
    return client.post(f"/api/courses/{course['id']}/documents",
                       files={"file": ("k3.pdf", PDF, "application/pdf")}).json()


def test_a_new_chapter_says_what_is_already_known_and_from_where(new_chapter):
    offer = new_chapter["known_start"]
    assert offer["message"] == (
        "Ξέρεις ήδη τις έννοιες «δείγμα», «δειγματοληπτικό σφάλμα», «διάστημα εμπιστοσύνης» και "
        "«επίπεδο εμπιστοσύνης» από το Κεφάλαιο 2. Θες να ξεκινήσεις τις ενότητες 3.1 και 3.2 με λιγότερη υποστήριξη;"
    )
    assert {s["level"] for s in new_chapter["sections"]} == {1}  # nothing applied before the student says yes


def test_yes_starts_those_sections_with_less_support(client, new_chapter):
    doc = client.post(f"/api/documents/{new_chapter['id']}/known-start", json={"accept": True}).json()
    levels = {s["number"]: s["level"] for s in doc["sections"]}
    assert (levels["3.1"], levels["3.2"], levels["3.3"], levels["3.4"]) == (2, 2, 1, 1)
    assert doc["known_start"] is None


def test_no_keeps_everything_as_it_is(client, new_chapter):
    doc = client.post(f"/api/documents/{new_chapter['id']}/known-start", json={"accept": False}).json()
    assert {s["level"] for s in doc["sections"]} == {1}
    assert not any(s["has_proposal"] for s in doc["sections"]) and doc["known_start"] is None
    assert client.get(f"/api/documents/{new_chapter['id']}").json()["known_start"] is None


def test_the_details_page_does_not_name_the_course_again(client, engine, stats):
    course, sections = stats
    add_attempt(engine, course["id"], sections["3.1"], days_ago=9, hints=2)
    add_attempt(engine, course["id"], sections["3.1"], days_ago=1, hints=1)
    message = client.get(f"/api/progress/{course['id']}").json()["message"]
    assert message == "Αυτή την εβδομάδα χρειάστηκες περίπου τη μισή βοήθεια από την προηγούμενη."


def test_the_easy_text_is_called_smart_text():
    from app.learning.fading import PROPOSAL_MESSAGES

    assert "Έξυπνο κείμενο" in PROPOSAL_MESSAGES["easy_use"] and "Εύκολο" not in PROPOSAL_MESSAGES["easy_use"]
