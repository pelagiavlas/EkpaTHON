"""Request and response bodies of the API."""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.content.schema import Block, GlossaryEntry

ICONS = ("chart", "book", "flask", "calculator", "brain", "globe", "scale", "code")


# --- settings -------------------------------------------------------------

class Settings(BaseModel):
    """Accessibility settings. Only what the student chose: no diagnosis.
    A support level NEVER changes these."""

    fontScale: float = Field(1.0, ge=1.0, le=2.0)
    lineSpacing: float = Field(1.6, ge=1.4, le=2.4)
    highContrast: bool = False  # overrides the colour theme
    colorTheme: Literal["light", "soft", "dark"] = "light"  # WCAG 1.4.8: colours chosen by the student
    reducedMotion: bool = False
    readAloud: bool = True
    autoRead: bool = False  # never talks over a screen reader unless asked (WCAG 1.4.2)
    voiceRate: float = Field(0.9, ge=0.5, le=1.5)
    onboarded: bool = False  # the one-time "you can change this in Settings" tip was closed


# --- milestones and support levels ---------------------------------------

class MilestoneOut(BaseModel):
    key: str
    text: str
    created_at: datetime


class ProposalOut(BaseModel):
    reason: str
    from_level: int
    to_level: int
    message: str


class SupportOut(BaseModel):
    section_id: int
    level: int
    level_name: str
    proposal: ProposalOut | None
    new_milestones: list[MilestoneOut] = []


class LevelIn(BaseModel):
    level: Literal[1, 2, 4]  # «Από το πρωτότυπο» (3) was removed
    reason: Literal["proposal", "manual"] = "manual"


# --- courses and chapters -------------------------------------------------

class CourseIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    icon: Literal[ICONS] = "book"  # type: ignore[valid-type]


class CourseOut(BaseModel):
    id: int
    name: str
    icon: str
    chapters: int
    proposals: int  # sections with a proposal waiting for an answer
    from_eclass: bool = False
    teaching: str | None = None  # "Στο μάθημα: 3.4 ... (εβδομάδα 9)"
    studied: int = 0  # sections with material the student has opened or answered
    with_material: int = 0
    next_section_id: int | None = None
    next_text: str | None = None  # "Θες να δεις την ενότητα 3.3...;"


class SectionSummary(BaseModel):
    id: int
    number: str | None
    title: str
    level: int
    level_name: str
    has_proposal: bool


class KnownStartOut(BaseModel):
    message: str


class KnownStartIn(BaseModel):
    accept: bool


class DocumentOut(BaseModel):
    id: int
    course_id: int
    title: str
    filename: str
    uploaded_at: datetime
    sections: list[SectionSummary]
    concepts_known: int = 0  # "Ξέρεις ήδη 3 από τις 5 έννοιες αυτού του κεφαλαίου"
    concepts_total: int = 0
    known_start: KnownStartOut | None = None  # an offer to start with less support; the student decides


# --- study ----------------------------------------------------------------

class ReviewOut(BaseModel):
    """Who checked this content, in words the student sees next to it."""

    status: Literal["reviewed", "auto", "reported"]
    label: str


class EasyOut(BaseModel):
    blocks: list[Block]
    glossary: list[GlossaryEntry]
    source: str


class StudyOut(BaseModel):
    id: int
    number: str | None
    title: str
    document_id: int
    document_title: str
    course_id: int
    course_name: str
    support: SupportOut
    position: int  # 1-based
    total: int
    prev_id: int | None
    next_id: int | None
    original: list[str]
    easy: EasyOut
    demo: bool  # DEMO_MODE=true: the level preview for the presentation is offered
    review: ReviewOut


class VisitOut(BaseModel):
    visit_id: int


# --- questions ------------------------------------------------------------

class OptionOut(BaseModel):
    id: int
    text: str
    image: str | None


class QuestionOut(BaseModel):
    id: int
    prompt: str
    image: str | None
    image_alt: str | None
    mode: Literal["choice", "open"]
    options: list[OptionOut]  # empty for open questions


class LastStrategy(BaseModel):
    choice: str
    label: str


class QuestionsOut(BaseModel):
    section_id: int
    course_id: int
    level: int
    exam: bool
    questions: list[QuestionOut]
    ask_strategy: bool  # level 3: ask "Τι σε βοήθησε;" at the end
    last_strategy: LastStrategy | None
    review: ReviewOut


class AttemptOut(BaseModel):
    attempt_id: int
    new_milestones: list[MilestoneOut] = []


class HintOut(BaseModel):
    kind: Literal["explain", "search"]
    step: int  # explain: 1-4, search: 1-3
    text: str
    action: Literal["open_section", "replay_example", "open_original", "highlight_paragraph", "pick_sentence"] | None
    section_id: int | None
    paragraph: int | None = None  # index in the original paragraphs (search steps 2-3)
    sentences: list[str] = []  # search step 3: the sentences of that paragraph, each one a button
    choices: list[OptionOut] = []  # explain step 3: two choices
    example: Block | None = None  # "replay_example": the everyday example to hear again
    fell_back: bool = False  # the first explaining hint after searching


class PickIn(BaseModel):
    sentence: int = Field(ge=0)


class PickOut(BaseModel):
    correct: bool
    message: str
    fallback_hint: HintOut | None = None
    new_milestones: list[MilestoneOut] = []


class AnswerIn(BaseModel):
    option_id: int | None = None
    text: str | None = Field(None, max_length=2000)


class SelfCheckIn(BaseModel):
    close: bool


class FlagsIn(BaseModel):
    listened: bool | None = None
    opened_section: bool | None = None


class AnswerOut(BaseModel):
    outcome: Literal["correct", "try_again", "self_check", "explained", "not_yet"]
    message: str
    key_point: str | None  # only after the student has tried
    done: bool
    proposal: ProposalOut | None = None
    new_milestones: list[MilestoneOut] = []
    offer_help: bool = False  # «Πάμε να το δούμε μαζί»: help appears only after a wrong answer


class StrategyIn(BaseModel):
    choice: Literal["listen", "image", "example"]


class NoteIn(BaseModel):
    text: str = Field(min_length=1, max_length=2000)


class NoteOut(BaseModel):
    id: int
    kind: str
    text: str
    created_at: datetime


class KeyPointsOut(BaseModel):
    """Level 4: shown only after the student has written their own key points."""

    attempt_id: int
    key_points: list[str]


# --- progress -------------------------------------------------------------

class DayPoint(BaseModel):
    day: date
    questions: int
    hints_per_question: float


class WeekPoint(BaseModel):
    label: str
    start: date
    end: date
    questions: int
    hints_per_question: float | None


class ConceptOut(BaseModel):
    """How well a concept is known, in words only. The probability itself never leaves the server."""

    concept: str
    label_key: Literal["learning", "almost", "known"]
    label: str


class ConceptProgress(ConceptOut):
    learned_in: str | None = None  # "στην ενότητα 2.2", only for concepts that are known


class SectionLevel(BaseModel):
    id: int
    label: str
    level: int
    level_name: str
    started: bool = False  # no attempt yet: "Δεν ξεκίνησε ακόμα", not a support level


class ChapterLevels(BaseModel):
    title: str
    sections: list[SectionLevel]


class LevelStep(BaseModel):
    at: datetime
    section: str
    from_level: int
    to_level: int


class CourseSummary(BaseModel):
    """One card on the overview: a sentence, how many concepts are known, a link to the details."""

    id: int
    name: str
    icon: str
    message: str
    concepts_known: int
    concepts_total: int


class ProgressOut(BaseModel):
    simulated: bool
    message: str  # "Σε όλα τα μαθήματα, ..."
    courses: list[CourseSummary]
    milestones: list[MilestoneOut]  # newest first


class CourseProgress(BaseModel):
    """The details of one course (/progress/{course_id})."""

    id: int
    name: str
    icon: str
    simulated: bool
    message: str
    days: list[DayPoint]
    enough_days: bool  # at least 4 days with answers, else no chart
    concepts: list[ConceptProgress]
    chapters: list[ChapterLevels]
    level_history: list[LevelStep]


# --- supporter ------------------------------------------------------------

class SupporterIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)


class SupporterOut(BaseModel):
    id: int
    name: str
    token: str
    created_at: datetime
    active: bool


# --- eClass and "Σήμερα" -------------------------------------------------------

class NextClassOut(BaseModel):
    course_id: int
    course_name: str
    day: date
    weekday: str
    is_today: bool
    start: str
    end: str
    room: str
    building: str = ""
    floor: str = ""
    access: list[Literal["step_free", "ramp", "elevator", "stairs"]] = []
    phase: Literal["before", "during", "later"]


class BeforeClassOut(BaseModel):
    course_id: int
    course_name: str
    unit_id: int
    unit_title: str
    section_id: int | None  # None: the material is not on eClass yet
    minutes: int | None


class UnitChoice(BaseModel):
    unit_id: int
    title: str


class AfterClassOut(BaseModel):
    course_id: int
    course_name: str
    class_date: date
    when: str  # "Σήμερα" or "Την Τρίτη"
    predicted: UnitChoice | None
    units: list[UnitChoice]


class NewMaterialOut(BaseModel):
    document_id: int
    course_name: str
    title: str
    added_on: date


class EkpaCourseOut(BaseModel):
    ekpa_id: str
    name: str
    icon: str
    added: bool
    course_id: int | None


class CoursePick(BaseModel):
    ekpa_id: str
    icon: Literal[ICONS] = "book"  # type: ignore[valid-type]


class CoursePicksIn(BaseModel):
    courses: list[CoursePick] = Field(min_length=1)


class DaySummaryOut(BaseModel):
    minutes: int
    questions: int
    sections: int


class TodayOut(BaseModel):
    now: datetime
    demo: bool
    simulated_eclass: bool
    next_class: NextClassOut | None
    before: BeforeClassOut | None
    after: AfterClassOut | None
    new_material: list[NewMaterialOut]


class ConfirmIn(BaseModel):
    course_id: int
    class_date: date
    unit_id: int | None = None
    status: Literal["done", "unknown"] = "done"


class ConfirmOut(BaseModel):
    status: str
    unit_title: str | None
    section_id: int | None  # for "Θες 2 ερωτήσεις...;"
    has_questions: bool


class PlanUnitOut(BaseModel):
    unit_id: int
    title: str
    week: int
    taught: bool
    section_id: int | None
    studied: bool


class NextStepOut(BaseModel):
    section_id: int
    text: str


class PlanOut(BaseModel):
    teaching: dict | None
    teaching_from: Literal["confirmed", "plan"]
    week: int
    units: list[PlanUnitOut]
    studied: int
    with_material: int
    next: NextStepOut | None
    simulated_eclass: bool


class TeachingIn(BaseModel):
    unit_id: int


# --- mentor feedback: reports, unknown words, help -----------------------------

class ReportIn(BaseModel):
    about: Literal["easy", "question", "picture", "other"]
    question_id: int | None = None
    text: str = Field("", max_length=500)


class ReportOut(BaseModel):
    id: int
    message: str


class WordIn(BaseModel):
    word: str = Field(min_length=1, max_length=60)

    @field_validator("word")
    @classmethod
    def not_blank(cls, word: str) -> str:
        if not word.strip():
            raise ValueError("Γράψε τη λέξη.")
        return word.strip()


class WordOut(BaseModel):
    id: int
    word: str
    gloss: str | None  # None: no explanation yet, a person will add one


class PracticeQuestionOut(BaseModel):
    prompt: str
    options: list[str]
    hints: list[str]


class PracticeOut(BaseModel):
    """The practice text and question: written by hand, the same for everyone, never stored."""
    title: str
    blocks: list[Block]
    glossary: list[GlossaryEntry]
    question: PracticeQuestionOut


class PracticeAnswerIn(BaseModel):
    option: str = Field(min_length=1, max_length=200)


class PracticeAnswerOut(BaseModel):
    correct: bool
    message: str


class MyWordOut(BaseModel):
    """«Οι λέξεις μου»: one row per word, the latest time it was asked."""
    id: int
    word: str
    gloss: str | None
    section_id: int
    section_label: str


class HelpContact(BaseModel):
    name: str
    about: str = ""
    phone: str = ""
    email: str = ""
    url: str = ""


class HelpOut(BaseModel):
    contacts: list[HelpContact]
    supporters: list[str]  # names of people the student gave access to


# --- step 7: review queue (a supporter) and answers for the student ---------------

class QueueReportOut(BaseModel):
    id: int
    section_id: int
    section_label: str
    about_label: str
    question_prompt: str | None
    text: str
    created_at: datetime


class QueueWordOut(BaseModel):
    id: int
    section_id: int
    section_label: str
    word: str
    created_at: datetime


class QueueTextOut(BaseModel):
    """An automatic Easy-to-Read text nobody has checked yet, next to its original."""
    section_id: int
    section_label: str
    original: list[str]
    easy: list[str]


class SummaryRowOut(BaseModel):
    section_label: str
    reports: int


class QueueOut(BaseModel):
    reports: list[QueueReportOut]
    words: list[QueueWordOut]
    texts: list[QueueTextOut] = []
    # For the teacher: sections with many «Κάτι δεν μου φαίνεται σωστό». Counts only, no names,
    # and a section only from summary_min reports up.
    summary: list[SummaryRowOut] = []
    summary_min: int = 5


class ExplainIn(BaseModel):
    gloss: str = Field(min_length=1, max_length=300)

    @field_validator("gloss")
    @classmethod
    def not_blank(cls, gloss: str) -> str:
        if not gloss.strip():
            raise ValueError("Γράψε την εξήγηση.")
        return gloss.strip()


class NotificationOut(BaseModel):
    id: int
    kind: str
    text: str
    link: str
    created_at: datetime
    read: bool


# --- forum: questions to the people the student trusts ---------------------------

def _not_blank(value: str) -> str:
    if not value.strip():
        raise ValueError("Γράψε κάτι.")
    return value.strip()


class ThreadIn(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    text: str = Field(min_length=1, max_length=2000)
    section_id: int | None = None

    _title = field_validator("title")(_not_blank)
    _text = field_validator("text")(_not_blank)


class PostIn(BaseModel):
    text: str = Field(min_length=1, max_length=2000)

    _text = field_validator("text")(_not_blank)


class ThreadCreatedOut(BaseModel):
    id: int
    seen_by: list[str]  # who can read it: empty means nobody yet


class PostOut(BaseModel):
    id: int
    author: Literal["student", "supporter"]
    author_name: str | None
    text: str
    created_at: datetime


class ThreadSummaryOut(BaseModel):
    id: int
    title: str
    section_id: int | None
    section_label: str | None
    posts: int
    last_at: datetime
    last_from: Literal["student", "supporter"]


class ThreadOut(BaseModel):
    id: int
    title: str
    section_id: int | None
    section_label: str | None
    posts: list[PostOut]

