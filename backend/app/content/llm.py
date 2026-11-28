"""LLMProvider: the same interface as MockProvider, with Claude (Anthropic API) behind it.

Turned on only with CONTENT_PROVIDER=llm and ANTHROPIC_API_KEY in backend/.env (never in code,
never in the frontend). The default stays CONTENT_PROVIDER=mock: no network at all.

What is sent: ONLY the course text of one section (SectionInput) and the kind of question wanted
(two or three choices, or written answers). Never a name, a setting, a support level of the
person, or a diagnosis. The prompts are here, next to the calls, so the team can review them.

Every reply is JSON constrained by a schema (structured outputs) and validated again with the
Pydantic models of app/content/schema.py. Formulas of the original must come back exactly as
they are (app/pdf/sections.is_verbatim finds them). An invalid reply is asked again ONCE, saying
what was wrong; then LLMError, which the API turns into a calm 503 for the student.
"""

import json
import logging
from collections.abc import Callable
from typing import TypeVar

from pydantic import ValidationError

from app.content.provider import ContentProvider, SectionInput
from app.content.schema import Block, EasyRead, GlossaryEntry, Hint, Option, QuestionContent, Symbol
from app.pdf.sections import is_verbatim

log = logging.getLogger(__name__)

MODEL = "claude-opus-5-5"
MAX_TOKENS = 16000
EFFORT = "high"  # content is made once per section and cached, so quality matters more than cost
# A refusal is retried on another model by the API itself (opt-in, routed by category).
BETAS = ["server-side-fallback-2026-07-01"]

STUDENT_MESSAGE = "Η απλοποίηση δεν έγινε αυτή τη φορά. Δοκίμασε ξανά αργότερα ή δες το πρωτότυπο κείμενο."


class LLMError(Exception):
    """The content could not be made. The message is shown to the student as it is."""


# --- prompts --------------------------------------------------------------------------

COMMON = """You write study material in Greek for university students with intellectual disability and
learning difficulties. You receive the text of ONE section of a course. Use only that text.
Write in Greek. Reply only with JSON in the requested shape."""

SIMPLIFY = COMMON + """

Rewrite the section in Easy-to-Read Greek (European Easy-to-Read guidelines):
- Short sentences, at most 10-12 words. One idea per paragraph. Active voice. No metaphors.
- Keep every concept and definition of the original; do not add new facts.
- Keep each academic term and mark it as [[term]] (or [[shown form|term]] when the term is inflected),
  and give it a simple explanation in "glossary".
- Copy every formula of the original EXACTLY, character by character, into a block of type "formula",
  and explain each symbol in "symbols". Never rewrite, merge or solve a formula.
- Add one everyday example (type "example", with a short "title") that shows the main idea.
- End with the most important point in one sentence (type "key").
- For blocks that are not formulas, set "formula" to null and "symbols" to []."""

QUESTIONS = COMMON + """

Write 2-3 comprehension questions about the main ideas of the section.
- options[0] is ALWAYS the right answer; the other options are plausible but wrong. {options}
- "accept": groups of word stems (without accents, lowercase) that a right written answer contains,
  e.g. [["στεν"], ["μικρ", "διαστημ"]].
- "key_point": the right idea in one Easy-to-Read sentence; it is shown only after the student tries.
- "source_sentence": the sentence of the original that answers the question, copied exactly, or null.
- "concept": the idea the question checks, in 1-3 Greek words.
- Never ask about something the section does not say."""

OPTIONS_BY_KIND = {
    "two": "Give exactly 2 options.",
    "three": "Give exactly 3 options.",
    "open": "The student writes the answer; still give 2 options (used only as a later hint).",
}

HINTS = COMMON + """

Write the 4 hint steps for the question below. They help the student find the answer alone.
1. Where to look in the section.
2. A guiding question.
3. A choice between two possibilities, said in words.
4. The same idea with ANOTHER everyday example.
NEVER give the answer itself, in any step."""


# --- JSON schemas for structured outputs --------------------------------------------------

def _obj(properties: dict, required: list[str] | None = None) -> dict:
    return {"type": "object", "properties": properties, "required": required or list(properties),
            "additionalProperties": False}


_STR = {"type": "string"}
_STR_OR_NULL = {"anyOf": [{"type": "string"}, {"type": "null"}]}

EASY_SCHEMA = _obj({
    "blocks": {"type": "array", "items": _obj({
        "type": {"type": "string", "enum": ["text", "example", "formula", "key"]},
        "text": _STR,
        "title": _STR_OR_NULL,
        "formula": _STR_OR_NULL,
        "symbols": {"type": "array", "items": _obj({"symbol": _STR, "meaning": _STR})},
    })},
    "glossary": {"type": "array", "items": _obj({"term": _STR, "gloss": _STR})},
})

QUESTIONS_SCHEMA = _obj({"questions": {"type": "array", "items": _obj({
    "key": _STR,
    "concept": _STR_OR_NULL,
    "prompt": _STR,
    "options": {"type": "array", "items": _obj({"text": _STR})},
    "accept": {"type": "array", "items": {"type": "array", "items": _STR}},
    "key_point": _STR,
    "source_sentence": _STR_OR_NULL,
    "source_hint": _STR_OR_NULL,
})}})

HINTS_SCHEMA = _obj({"hints": {"type": "array", "items": _obj({"step": {"type": "integer"}, "text": _STR})}})


# --- the provider -----------------------------------------------------------------------

T = TypeVar("T")


def _section_text(section: SectionInput) -> str:
    title = f"{section.number} {section.title}" if section.number else section.title
    return f"Ενότητα: {title}\n\n" + "\n\n".join(section.paragraphs)


def _kind(level: int) -> str:
    return "two" if level <= 1 else "three" if level == 2 else "open"


class LLMProvider(ContentProvider):
    def __init__(self, client=None):
        self._client = client  # created on first use, so choosing the provider needs no network

    @property
    def client(self):
        if self._client is None:
            import anthropic

            self._client = anthropic.Anthropic()  # ANTHROPIC_API_KEY from backend/.env
        return self._client

    def _ask(self, system: str, user: str, schema: dict, parse: Callable[[dict], T]) -> T:
        """One request, validated; if the reply is invalid, ask once more saying why."""
        messages: list[dict] = [{"role": "user", "content": user}]
        problem = "no reply"
        for _ in range(2):
            try:
                response = self.client.beta.messages.create(
                    model=MODEL,
                    max_tokens=MAX_TOKENS,
                    system=system,
                    messages=messages,
                    output_config={"effort": EFFORT, "format": {"type": "json_schema", "schema": schema}},
                    betas=BETAS,
                    fallbacks="default",
                )
            except Exception as err:  # network, key, rate limit: the student only needs to know it did not work
                log.warning("LLM request failed: %s", err)
                raise LLMError(STUDENT_MESSAGE) from err
            if response.stop_reason == "refusal":
                problem = f"refusal ({getattr(response.stop_details, 'category', None)})"
                continue
            text = next((b.text for b in response.content if b.type == "text"), "")
            try:
                return parse(json.loads(text))
            except (json.JSONDecodeError, ValidationError, ValueError, TypeError, KeyError) as err:
                problem = str(err)[:500]
                messages += [
                    {"role": "assistant", "content": text or "(empty)"},
                    {"role": "user", "content": f"That reply was not valid: {problem}\nReply again with the whole JSON."},
                ]
        log.warning("LLM reply rejected twice: %s", problem)
        raise LLMError(STUDENT_MESSAGE)

    def simplify(self, section: SectionInput) -> EasyRead:
        originals = [p.strip() for p in section.paragraphs if is_verbatim(p)]

        def parse(data: dict) -> EasyRead:
            blocks = [Block(type=b["type"], text=b["text"], title=b["title"], formula=b["formula"],
                            symbols=[Symbol(**s) for s in b["symbols"]]) for b in data["blocks"]]
            kept = {(b.formula or "").strip() for b in blocks if b.type == "formula"}
            missing = [f for f in originals if f not in kept]
            if missing:
                raise ValueError("these formulas must be copied exactly, unchanged: " + " | ".join(missing))
            return EasyRead(blocks=blocks, glossary=[GlossaryEntry(**g) for g in data["glossary"]], source="llm")

        return self._ask(SIMPLIFY, _section_text(section), EASY_SCHEMA, parse)

    def make_questions(self, section: SectionInput, level: int) -> list[QuestionContent]:
        def parse(data: dict) -> list[QuestionContent]:
            questions = [QuestionContent(
                key=q["key"], concept=q["concept"], section_number=section.number, prompt=q["prompt"],
                options=[Option(text=o["text"]) for o in q["options"]], accept=q["accept"], key_point=q["key_point"],
                source_sentence=q["source_sentence"], source_hint=q["source_hint"], levels=[level],
            ) for q in data["questions"]]
            if not questions:
                raise ValueError("at least one question is needed")
            return questions

        system = QUESTIONS.format(options=OPTIONS_BY_KIND[_kind(level)])
        return self._ask(system, _section_text(section), QUESTIONS_SCHEMA, parse)

    def make_hints(self, question: QuestionContent) -> list[Hint]:
        def parse(data: dict) -> list[Hint]:
            hints = [Hint(step=h["step"], text=h["text"]) for h in data["hints"]]
            if [h.step for h in hints] != [1, 2, 3, 4]:
                raise ValueError("the hints must be exactly the 4 steps 1, 2, 3, 4 in order")
            return hints

        about = {"question": question.prompt, "right_answer": question.options[0].text, "key_point": question.key_point}
        return self._ask(HINTS, json.dumps(about, ensure_ascii=False), HINTS_SCHEMA, parse)
