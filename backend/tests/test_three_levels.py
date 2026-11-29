"""Three ways to study: «Βήμα - Βήμα καθοδήγηση» (1), «Με μειωμένη εξωτερική καθοδήγηση» (2) and «Αυτοκατευθυνόμενη μάθηση» (4).
«Από το πρωτότυπο» (3) is gone: never proposed, never chosen; old sections at 3 move to 2."""

from sqlmodel import Session

from app.db import init_db
from app.learning.fading import LEVEL_NAMES, step
from app.models import SectionSupport
from scripts.make_demo_pdf import CHAPTER
from scripts.pdfgen import build_pdf

import pytest

PDF = build_pdf(CHAPTER)


@pytest.fixture
def sections(client):
    course = client.post("/api/courses", json={"name": "Στατιστική", "icon": "chart"}).json()
    doc = client.post(f"/api/courses/{course['id']}/documents", files={"file": ("k3.pdf", PDF, "application/pdf")}).json()
    return {s["number"]: s["id"] for s in doc["sections"]}


def test_there_are_three_ways_to_study():
    assert LEVEL_NAMES == {1: "Βήμα - Βήμα καθοδήγηση", 2: "Με μειωμένη εξωτερική καθοδήγηση", 4: "Αυτοκατευθυνόμενη μάθηση"}
    assert (step(1, +1), step(2, +1), step(4, +1)) == (2, 4, 4)
    assert (step(4, -1), step(2, -1), step(1, -1)) == (2, 1, 1)


def test_the_old_level_cannot_be_chosen(client, sections):
    r = client.post(f"/api/sections/{sections['3.4']}/level", params={"demo": True}, json={"level": 3, "reason": "demo"})
    assert r.status_code == 422


def _pending(engine, section_id):
    with Session(engine) as s:
        sup = s.get(SectionSupport, section_id)
        return sup.proposal_to, sup.proposal_reason


def test_less_support_after_level_2_is_autonomous(client, sections, rules_engine, engine):
    client.post(f"/api/sections/{sections['3.1']}/level", params={"demo": True}, json={"level": 2, "reason": "demo"})
    last = None
    for i in (0, 1, 0):
        data = client.get(f"/api/sections/{sections['3.1']}/questions").json()
        attempt = client.post(f"/api/questions/{data['questions'][i]['id']}/attempts").json()["attempt_id"]
        last = client.post(f"/api/attempts/{attempt}/answer", json={"option_id": 0}).json()
    assert "proposal" not in last
    assert _pending(engine, sections["3.1"]) == (4, "rules_up")


def test_easy_text_used_often_when_autonomous_brings_level_2(client, sections, engine):
    client.post(f"/api/sections/{sections['3.3']}/level", params={"demo": True}, json={"level": 4, "reason": "demo"})
    support = None
    for used in (True, False, True):
        visit = client.post(f"/api/sections/{sections['3.3']}/visits").json()["visit_id"]
        if used:
            support = client.post(f"/api/visits/{visit}/easy").json()
    assert support["level"] == 4 and _pending(engine, sections["3.3"]) == (2, "easy_use")


def test_the_strategy_question_is_asked_at_level_2(client, sections):
    client.post(f"/api/sections/{sections['3.4']}/level", params={"demo": True}, json={"level": 2, "reason": "demo"})
    assert client.get(f"/api/sections/{sections['3.4']}/questions").json()["ask_strategy"] is True


def test_no_milestone_for_the_old_level(client, sections):
    r = client.post(f"/api/sections/{sections['3.4']}/level", params={"demo": True}, json={"level": 4, "reason": "demo"}).json()
    assert [m["key"] for m in r["new_milestones"]] == ["first_level4"]


def test_sections_saved_at_the_old_level_move_to_level_2(engine, sections):
    with Session(engine) as s:
        sup = s.get(SectionSupport, sections["3.2"])
        sup.level, sup.proposal_to, sup.proposal_reason = 3, 3, "fading_up"
        other = s.get(SectionSupport, sections["3.3"])
        other.level, other.proposal_to, other.proposal_reason = 2, 3, "fading_up"
        s.add_all([sup, other])
        s.commit()
    init_db(engine)
    with Session(engine) as s:
        sup, other = s.get(SectionSupport, sections["3.2"]), s.get(SectionSupport, sections["3.3"])
        assert (sup.level, sup.proposal_to) == (2, None)
        assert (other.level, other.proposal_to) == (2, 4)  # a waiting "less support" now means autonomous
