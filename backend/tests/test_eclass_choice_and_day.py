"""The student chooses which eClass courses come into the app (each with a symbol);
the next class says building, floor and how to get in; «Σταματάω για σήμερα» sums up the day."""

from datetime import datetime, timedelta

import pytest
from sqlmodel import Session

from app.models import Attempt, Visit


@pytest.fixture
def demo(client, monkeypatch):
    monkeypatch.delenv("DEMO_DATE", raising=False)
    monkeypatch.delenv("EKPA_PROVIDER", raising=False)
    return client


def choose(client, *picks):
    return client.post("/api/ekpa/courses", params={"demo": True},
                       json={"courses": [{"ekpa_id": e, "icon": i} for e, i in picks]})


# --- courses from eClass ------------------------------------------------------------------------

def test_the_ekpa_courses_are_a_list_to_choose_from_nothing_is_added_by_itself(demo):
    listed = demo.get("/api/ekpa/courses", params={"demo": True}).json()
    assert len(listed) >= 3 and {c["name"] for c in listed} >= {"Στατιστική", "Κοινωνική Ψυχολογία"}
    assert not any(c["added"] for c in listed)
    demo.get("/api/today", params={"demo": True})  # a visit to «Σήμερα» syncs, but adds no course
    assert demo.get("/api/courses").json() == []


def test_chosen_courses_come_in_with_the_chosen_symbol_and_their_material(demo):
    out = choose(demo, ("stat101", "globe"))
    assert out.status_code == 200
    courses = demo.get("/api/courses").json()
    assert [(c["name"], c["icon"], c["from_eclass"]) for c in courses] == [("Στατιστική", "globe", True)]
    docs = demo.get(f"/api/courses/{courses[0]['id']}/documents").json()
    assert docs and docs[0]["title"] == "Κεφάλαιο 3: Διάστημα εμπιστοσύνης"
    listed = {c["ekpa_id"]: c for c in demo.get("/api/ekpa/courses", params={"demo": True}).json()}
    assert listed["stat101"]["added"] and not listed["psy210"]["added"]


def test_choosing_again_adds_nothing_twice_and_an_unknown_course_is_refused(demo):
    choose(demo, ("stat101", "chart"))
    choose(demo, ("stat101", "chart"))
    assert len(demo.get("/api/courses").json()) == 1
    assert choose(demo, ("nope", "chart")).status_code == 404
    assert choose(demo, ("psy210", "not-a-symbol")).status_code == 422


def test_a_removed_course_can_be_chosen_again(demo):
    choose(demo, ("stat101", "chart"))
    course = demo.get("/api/courses").json()[0]
    demo.delete(f"/api/courses/{course['id']}")
    listed = {c["ekpa_id"]: c for c in demo.get("/api/ekpa/courses", params={"demo": True}).json()}
    assert not listed["stat101"]["added"]


# --- where the next class is ---------------------------------------------------------------------

def test_the_next_class_says_building_floor_and_access(demo):
    choose(demo, ("stat101", "chart"), ("psy210", "brain"))
    nc = demo.get("/api/today", params={"demo": True, "moment": "before"}).json()["next_class"]
    assert nc["room"] == "Αμφιθέατρο Α2"
    assert nc["building"] and nc["floor"]
    assert nc["access"] and set(nc["access"]) <= {"step_free", "ramp", "elevator", "stairs"}


# --- «Σταματάω για σήμερα» ------------------------------------------------------------------------

def test_the_day_summary_counts_today_only(client, engine):
    course = client.post("/api/courses", json={"name": "Στατιστική", "icon": "chart"}).json()
    now = datetime.now()
    with Session(engine) as s:
        for minutes_ago in (30, 20, 10):  # three answers, ten minutes apart
            s.add(Attempt(course_id=course["id"], level=1, correct=True,
                          started_at=now - timedelta(minutes=minutes_ago + 2), finished_at=now - timedelta(minutes=minutes_ago)))
        s.add(Attempt(course_id=course["id"], level=1, correct=True, started_at=now - timedelta(days=1),
                      finished_at=now - timedelta(days=1)))  # yesterday: not today
        s.add(Attempt(course_id=course["id"], level=1, correct=None, started_at=now))  # still open: not done
        s.commit()
    day = client.get("/api/today/summary").json()
    assert day["questions"] == 3 and day["sections"] == 0
    assert 20 <= day["minutes"] <= 35


def test_a_long_pause_is_not_study_time(client, engine):
    course = client.post("/api/courses", json={"name": "Στατιστική", "icon": "chart"}).json()
    now = datetime.now().replace(hour=20, minute=0)
    with Session(engine) as s:
        for at in (now - timedelta(hours=5), now):  # two answers, five hours apart
            s.add(Attempt(course_id=course["id"], level=1, correct=True, started_at=at - timedelta(minutes=3), finished_at=at))
        s.commit()
    assert client.get("/api/today/summary").json()["minutes"] <= 10


def test_an_empty_day(client):
    assert client.get("/api/today/summary").json() == {"minutes": 0, "questions": 0, "sections": 0}
