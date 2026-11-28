"""LLMProvider with a fake Anthropic client: no network, no API key, no cost."""

import json
from types import SimpleNamespace

import pytest

from app.content.llm import MODEL, LLMError, LLMProvider
from app.content.provider import SectionInput

SECTION = SectionInput(
    number="3.3",
    title="Διάστημα εμπιστοσύνης για τη μέση τιμή",
    paragraphs=["Το διάστημα εμπιστοσύνης δίνεται από τον τύπο:", "x̄ ± z · σ / √n", "Όσο μεγαλώνει το n, στενεύει."],
)

EASY_OK = {
    "blocks": [
        {"type": "text", "text": "Ρωτάμε λίγους. Αυτοί είναι το [[δείγμα]].", "title": None, "formula": None, "symbols": []},
        {"type": "formula", "text": "", "title": None, "formula": "x̄ ± z · σ / √n",
         "symbols": [{"symbol": "n", "meaning": "πόσους ρωτάμε"}]},
        {"type": "example", "text": "Ρωτάς 10 φίλους για τον καφέ.", "title": "Παράδειγμα", "formula": None, "symbols": []},
    ],
    "glossary": [{"term": "δείγμα", "gloss": "οι λίγοι που ρωτάμε"}],
}
EASY_WITHOUT_FORMULA = {**EASY_OK, "blocks": [EASY_OK["blocks"][0]]}

QUESTIONS_OK = {"questions": [{
    "key": "q1", "concept": "μέγεθος δείγματος", "prompt": "Τι γίνεται όταν ρωτάμε περισσότερους;",
    "options": [{"text": "Το διάστημα στενεύει"}, {"text": "Το διάστημα φαρδαίνει"}],
    "accept": [["στεν"], ["μικρ"]], "key_point": "Με περισσότερους ανθρώπους το διάστημα στενεύει.",
    "source_sentence": "Όσο μεγαλώνει το n, στενεύει.", "source_hint": None,
}]}
HINTS_OK = {"hints": [
    {"step": 1, "text": "Κοίτα την τελευταία πρόταση της ενότητας."},
    {"step": 2, "text": "Τι γίνεται με το n;"},
    {"step": 3, "text": "Στενεύει ή φαρδαίνει;"},
    {"step": 4, "text": "Με 100 φίλους ξέρεις πιο σίγουρα από ό,τι με 10."},
]}


def reply(payload, stop_reason="end_turn"):
    text = payload if isinstance(payload, str) else json.dumps(payload, ensure_ascii=False)
    return SimpleNamespace(stop_reason=stop_reason, content=[SimpleNamespace(type="text", text=text)], stop_details=None)


class FakeClient:
    """Answers with the given replies in order and keeps every request."""

    def __init__(self, *replies):
        self.replies = list(replies)
        self.requests = []
        self.beta = SimpleNamespace(messages=SimpleNamespace(create=self._create))

    def _create(self, **request):
        self.requests.append(request)
        return self.replies.pop(0)


def sent_text(request) -> str:
    return request["system"] + "\n" + json.dumps(request["messages"], ensure_ascii=False)


def test_simplify_sends_only_the_course_text_and_returns_validated_content():
    client = FakeClient(reply(EASY_OK))
    easy = LLMProvider(client=client).simplify(SECTION)
    assert easy.source == "llm" and easy.blocks[1].formula == "x̄ ± z · σ / √n"
    request = client.requests[0]
    assert request["model"] == MODEL == "claude-opus-5-5"
    assert request["output_config"]["format"]["type"] == "json_schema"
    assert request["fallbacks"] == "default" and "server-side-fallback-2026-07-01" in request["betas"]
    user = json.dumps(request["messages"], ensure_ascii=False)
    for paragraph in SECTION.paragraphs:
        assert json.dumps(paragraph, ensure_ascii=False)[1:-1] in user
    # nothing about the student: no settings, level names, names or diagnoses
    for private in ("fontScale", "highContrast", "Επίπεδο", "διάγνωση", "onboarded"):
        assert private not in user


def test_a_formula_that_was_changed_or_dropped_is_asked_again_once():
    client = FakeClient(reply(EASY_WITHOUT_FORMULA), reply(EASY_OK))
    easy = LLMProvider(client=client).simplify(SECTION)
    assert len(client.requests) == 2 and any(b.formula == "x̄ ± z · σ / √n" for b in easy.blocks)
    assert "x̄ ± z · σ / √n" in sent_text(client.requests[1])  # the retry says what was missing


def test_an_invalid_reply_twice_is_an_error_not_bad_content():
    client = FakeClient(reply("όχι json"), reply({"blocks": "λάθος"}))
    with pytest.raises(LLMError):
        LLMProvider(client=client).simplify(SECTION)
    assert len(client.requests) == 2


def test_a_refusal_is_an_error():
    client = FakeClient(reply("", stop_reason="refusal"), reply("", stop_reason="refusal"))
    with pytest.raises(LLMError):
        LLMProvider(client=client).simplify(SECTION)


def test_questions_and_hints_are_validated():
    provider = LLMProvider(client=FakeClient(reply(QUESTIONS_OK), reply(HINTS_OK)))
    questions = provider.make_questions(SECTION, level=2)
    assert questions[0].options[0].text == "Το διάστημα στενεύει" and questions[0].key_point
    hints = provider.make_hints(questions[0])
    assert [h.step for h in hints] == [1, 2, 3, 4]


def test_hints_must_be_the_four_steps():
    three = {"hints": HINTS_OK["hints"][:3]}
    provider = LLMProvider(client=FakeClient(reply(QUESTIONS_OK), reply(three), reply(three)))
    question = provider.make_questions(SECTION, level=2)[0]
    with pytest.raises(LLMError):
        provider.make_hints(question)


def test_choosing_the_llm_needs_no_network_until_content_is_asked(monkeypatch):
    from app.content import get_provider

    monkeypatch.setenv("CONTENT_PROVIDER", "llm")
    assert isinstance(get_provider(), LLMProvider)


def test_when_the_llm_fails_the_student_gets_a_clear_message(client, monkeypatch):
    """No 500: the study screen shows a calm error and the original stays one tap away."""
    from scripts.make_demo_pdf import PSYCHOLOGY_CHAPTER
    from scripts.pdfgen import build_pdf

    course = client.post("/api/courses", json={"name": "Ψυχολογία", "icon": "brain"}).json()
    doc = client.post(f"/api/courses/{course['id']}/documents",
                      files={"file": ("p.pdf", build_pdf(PSYCHOLOGY_CHAPTER), "application/pdf")}).json()
    section = next(s["id"] for s in doc["sections"] if s["number"])

    class Broken(LLMProvider):
        def simplify(self, section):
            raise LLMError("Η απλοποίηση δεν έγινε αυτή τη φορά.")

    monkeypatch.setattr("app.routers.study.get_provider", lambda: Broken(client=FakeClient()))
    out = client.get(f"/api/sections/{section}/study")
    assert out.status_code == 503 and "απλοποίηση" in out.json()["detail"]


def test_the_app_says_which_content_provider_it_uses(client, monkeypatch):
    assert client.get("/api/about").json() == {"content_provider": "mock"}
    monkeypatch.setenv("CONTENT_PROVIDER", "llm")
    assert client.get("/api/about").json() == {"content_provider": "llm"}
