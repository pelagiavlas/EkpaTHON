"""«Κοινότητα»: only in demo mode, moderator first, nothing shared without asking."""

import re

import pytest
from sqlmodel import Session, func, select

from app.forum.safety import contact_details
from app.forum.sharing import SHARE_TEXT
from app.learning.fading import LEVEL_NAMES
from app.models import CommunityPost, Milestone
from app.routers.community import CONTACT_WARNING

DEMO = {"demo": True}


@pytest.fixture(autouse=True)
def no_demo_env(monkeypatch):
    monkeypatch.delenv("DEMO_MODE", raising=False)


def add(engine, **fields) -> int:
    with Session(engine) as session:
        row = CommunityPost(**{"pseudonym": "Ανεμώνη", "text": "Καλημέρα", "simulated": True, **fields})
        session.add(row)
        session.commit()
        return row.id


def ids(client):
    return [p["id"] for p in client.get("/api/community/posts", params=DEMO).json()]


def test_everything_is_off_outside_demo(client, engine):
    calls = [
        client.get("/api/community/posts"),
        client.post("/api/community/posts", json={"pseudonym": "Ανεμώνη", "text": "Γεια"}),
        client.post("/api/community/posts/1/report"),
        client.get("/api/community/milestones"),
        client.post("/api/community/milestones/first_no_help/share", json={"pseudonym": "Ανεμώνη", "confirm": True}),
        client.get("/api/community/moderation"),
        client.post("/api/community/moderation/1/approve"),
        client.post("/api/community/moderation/1/reject"),
    ]
    assert [c.status_code for c in calls] == [403] * len(calls)
    with Session(engine) as session:
        assert session.exec(select(func.count()).select_from(CommunityPost)).one() == 0
    features = client.get("/api/features").json()
    assert features["community"] is False  # the student community is demo only
    assert features["forum"] is True  # «Οι άνθρωποί μου» (trusted people) is always there
    assert client.get("/api/features", params=DEMO).json()["community"] is True


def test_new_post_waits_for_the_moderator(client, engine):
    mine = client.post("/api/community/posts", params=DEMO, json={"pseudonym": "  Πεύκο  ", "text": " Πώς διαβάζεις; "}).json()
    assert mine["status"] == "pending" and mine["own"] and mine["pseudonym"] == "Πεύκο" and mine["text"] == "Πώς διαβάζεις;"
    assert mine["id"] in ids(client)  # the author sees it
    other = add(engine, status="pending")  # someone else's pending post: nobody else sees it
    assert other not in ids(client)
    queue = client.get("/api/community/moderation", params=DEMO).json()
    assert [p["id"] for p in queue["pending"]] == [mine["id"], other]
    client.post(f"/api/community/moderation/{other}/approve", params=DEMO)
    assert other in ids(client)
    rejected = client.post(f"/api/community/moderation/{mine['id']}/reject", params=DEMO).json()
    assert rejected["status"] == "rejected"
    shown = {p["id"]: p["status"] for p in client.get("/api/community/posts", params=DEMO).json()}
    assert shown[mine["id"]] == "rejected"  # the author still sees it, marked as not published


def test_replies_go_under_visible_posts_only(client, engine):
    post = add(engine, status="approved")
    hidden = add(engine, status="pending")
    reply = client.post("/api/community/posts", params=DEMO,
                        json={"pseudonym": "Πεύκο", "text": "Κι εγώ το ίδιο.", "parent_id": post}).json()
    assert reply["kind"] == "reply" and reply["status"] == "pending"
    listed = next(p for p in client.get("/api/community/posts", params=DEMO).json() if p["id"] == post)
    assert [r["id"] for r in listed["replies"]] == [reply["id"]]
    assert client.post("/api/community/posts", params=DEMO,
                       json={"pseudonym": "Πεύκο", "text": "Γεια", "parent_id": hidden}).status_code == 422
    assert client.post("/api/community/posts", params=DEMO,
                       json={"pseudonym": "Πεύκο", "text": "Γεια", "parent_id": reply["id"]}).status_code == 422


def test_text_and_pseudonym_limits(client):
    send = lambda **kw: client.post("/api/community/posts", params=DEMO, json={"pseudonym": "Πεύκο", "text": "Γεια", **kw})
    assert send(text="α" * 500).status_code == 201
    assert send(text="α" * 501).status_code == 422
    assert send(text="   ").status_code == 422
    assert send(pseudonym="Π").status_code == 422
    assert send(pseudonym="maria@gmail.com").status_code == 422


@pytest.mark.parametrize("text, kinds", [
    ("Πάρε με στο 6912345678", ["τηλέφωνο"]),
    ("τηλ. 210 123 4567", ["τηλέφωνο"]),
    ("+30 697 123 4567", ["τηλέφωνο"]),
    ("γράψε μου στο maria.k@gmail.com", ["email"]),
    ("Μένω στην οδό Πανεπιστημίου 30", ["διεύθυνση"]),
    ("Λεωφ. Αλεξάνδρας 12, ΤΚ 114 73", ["διεύθυνση"]),
    ("Ρωτάς 10 φίλους: 2 καφέδες, από 1,5 μέχρι 2,5", []),
    ("επίπεδο 95% ή 99%, κεφάλαιο 3.4", []),
    ("εξετάσεις στις 28/11/2026, έτος 2025-2026", []),
    ("Η πλατεία ήταν γεμάτη", []),
])
def test_contact_details_are_found(text, kinds):
    assert contact_details(text) == kinds


def test_contact_details_need_a_second_yes(client):
    body = {"pseudonym": "Πεύκο", "text": "Αν θες, πάρε με στο 6912345678."}
    warned = client.post("/api/community/posts", params=DEMO, json=body)
    assert warned.status_code == 409 and warned.json()["detail"].endswith(CONTACT_WARNING)
    assert "τηλέφωνο" in warned.json()["detail"]
    assert ids(client) == []  # nothing stored before the second yes
    assert client.post("/api/community/posts", params=DEMO, json={**body, "confirm_contact": True}).status_code == 201


def test_sharing_a_milestone_needs_the_preview_and_a_yes(client, engine):
    with Session(engine) as session:
        session.add(Milestone(key="first_level4"))
        session.commit()
    [m] = client.get("/api/community/milestones", params=DEMO).json()
    assert m["key"] == "first_level4" and m["share_text"] == SHARE_TEXT["first_level4"]
    url = "/api/community/milestones/first_level4/share"
    assert client.post(url, params=DEMO, json={"pseudonym": "Πεύκο"}).status_code == 422
    assert ids(client) == []  # never shared automatically
    shared = client.post(url, params=DEMO, json={"pseudonym": "Πεύκο", "confirm": True}).json()
    assert shared["kind"] == "milestone" and shared["text"] == m["share_text"] and shared["status"] == "pending"
    not_earned = "/api/community/milestones/first_exam/share"
    assert client.post(not_earned, params=DEMO, json={"pseudonym": "Πεύκο", "confirm": True}).status_code == 404


def test_shared_milestones_have_no_numbers_or_study_modes():
    for text in SHARE_TEXT.values():
        assert not re.search(r"\d", text)
        assert not any(name in text for name in LEVEL_NAMES.values())


def test_report_hides_the_post_and_sends_it_to_the_moderator(client, engine):
    post = add(engine, status="approved")
    add(engine, status="approved", parent_id=post, kind="reply")
    assert post in ids(client)
    assert client.post(f"/api/community/posts/{post}/report", params=DEMO).status_code == 204
    assert post not in ids(client)
    assert [p["id"] for p in client.get("/api/community/moderation", params=DEMO).json()["reported"]] == [post]
    client.post(f"/api/community/moderation/{post}/approve", params=DEMO)  # «Μένει»
    assert post in ids(client)
    client.post(f"/api/community/posts/{post}/report", params=DEMO)
    client.post(f"/api/community/moderation/{post}/reject", params=DEMO)  # «Αφαιρείται»
    assert post not in ids(client)
    assert client.get("/api/community/moderation", params=DEMO).json()["reported"] == []


def test_the_demo_seed_has_a_moderated_community(client, engine):
    from sqlmodel import Session
    from scripts.seed_demo import seed

    with Session(engine) as session:
        seed(session)
    posts = client.get("/api/community/posts", params=DEMO).json()
    assert posts and all(p["status"] == "approved" and not p["own"] for p in posts)
    assert len(client.get("/api/community/moderation", params=DEMO).json()["pending"]) == 1
    assert client.get("/api/community/posts").status_code in (403, 404)  # never outside demo
