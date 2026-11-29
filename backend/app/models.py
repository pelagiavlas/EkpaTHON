"""Database tables. Everything stays on the student's device and belongs to them.

No diagnosis or label about the person is stored anywhere: only the settings
they chose and a support level per SECTION that moves both ways, always with
the student's approval. Rows marked `simulated` come from the demo script.
"""

from datetime import date, datetime

from sqlmodel import Field, SQLModel


class Profile(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    settings_json: str = "{}"  # accessibility settings: never changed by a support level


class Course(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    name: str
    icon: str = "book"
    ekpa_id: str | None = Field(default=None, index=True)  # the university's id, when it comes from eClass
    created_at: datetime = Field(default_factory=datetime.now)


class Document(SQLModel, table=True):
    """One uploaded PDF = one chapter."""

    id: int | None = Field(default=None, primary_key=True)
    course_id: int = Field(foreign_key="course.id", index=True)
    filename: str
    title: str = ""
    sha256: str = Field(default="", index=True)
    path: str = ""  # local file under storage/ ("" for simulated chapters)
    simulated: bool = False
    source: str = "upload"  # "upload" (by the student) or "eclass" (posted by the teacher)
    ekpa_id: str | None = Field(default=None, index=True)
    seen_at: datetime | None = None  # first time the student opened it (for "Νέο υλικό")
    uploaded_at: datetime = Field(default_factory=datetime.now)


class Section(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    document_id: int = Field(foreign_key="document.id", index=True)
    position: int
    number: str | None = None  # "3.2" when the heading is numbered
    title: str
    paragraphs_json: str  # original text, one entry per paragraph
    concepts_json: str = "[]"  # concepts its questions check (for "Ξέρεις ήδη 3 από τις 5 έννοιες")


class SectionSupport(SQLModel, table=True):
    """Support level of one section. Every section starts at level 1."""

    section_id: int = Field(foreign_key="section.id", primary_key=True)
    level: int = 1
    proposal_to: int | None = None  # a level waiting for the student's yes/no
    proposal_reason: str | None = None  # fading_up | fading_down | easy_use | same_topic
    pending_since: datetime | None = None  # unused (an older version applied changes by itself); kept for old databases
    # Only answers and visits after the last decision count for new proposals.
    window_start: datetime = Field(default_factory=datetime.now)


class ContentCache(SQLModel, table=True):
    """Easy-to-Read version of a section, so a provider is asked only once."""

    section_id: int = Field(foreign_key="section.id", primary_key=True)
    easy_json: str
    # A person (a supporter, from the review queue) read the automatic text next to the original.
    reviewed_by: str | None = None
    reviewed_at: datetime | None = None


class Question(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    section_id: int = Field(foreign_key="section.id", index=True)
    level: int
    position: int
    content_json: str  # QuestionContent incl. answer and hints: never sent as a whole


class Attempt(SQLModel, table=True):
    """One student working on one question (or on the key points, at level 4)."""

    id: int | None = Field(default=None, primary_key=True)
    question_id: int | None = Field(default=None, foreign_key="question.id")
    section_id: int | None = Field(default=None, foreign_key="section.id", index=True)
    course_id: int = Field(foreign_key="course.id", index=True)
    document_id: int | None = Field(default=None, foreign_key="document.id")
    level: int
    mode: str = "question"  # question | keypoints | exam (exam never changes the level)
    concept: str | None = None  # the concept the question checks (for knowledge tracing)
    shown_options: int = 0  # 2 or 3 choices, 0 = open question (sets the BKT guess chance)
    hints_used: int = 0  # hints that explain (0-4)
    search_steps: int = 0  # levels 3-4: hints that point into the original (0-3)
    wrong_picks: int = 0
    found_sentence: bool = False
    fell_back: bool = False  # levels 3-4: went back to the hints that explain
    wrong_tries: int = 0
    correct: bool | None = None  # None while still open
    self_checked: bool = False
    awaiting_self_check: bool = False
    opened_section: bool = False
    listened: bool = False
    started_at: datetime = Field(default_factory=datetime.now)
    finished_at: datetime | None = None
    simulated: bool = False


class ConceptMastery(SQLModel, table=True):
    """Bayesian Knowledge Tracing: estimated probability that a concept is known, per course.
    Internal only: the student sees words ("Το μαθαίνεις", ...), never this number."""

    id: int | None = Field(default=None, primary_key=True)
    course_id: int = Field(foreign_key="course.id", index=True)
    concept: str = Field(index=True)
    p_known: float
    observations: int = 0
    updated_at: datetime = Field(default_factory=datetime.now)
    simulated: bool = False


class Visit(SQLModel, table=True):
    """One time the student opened a section to read it."""

    id: int | None = Field(default=None, primary_key=True)
    section_id: int = Field(foreign_key="section.id", index=True)
    level: int
    used_easy: bool = False  # opened the Easy-to-Read text during this visit
    created_at: datetime = Field(default_factory=datetime.now)


class LevelChange(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    section_id: int = Field(foreign_key="section.id", index=True)
    from_level: int
    to_level: int
    reason: str  # fading_up | fading_down | easy_use | same_topic | manual
    accepted: bool = True  # False = the student said "not now"
    created_at: datetime = Field(default_factory=datetime.now)
    simulated: bool = False


class StrategyNote(SQLModel, table=True):
    """Answer to "Τι σε βοήθησε;" (level 3)."""

    id: int | None = Field(default=None, primary_key=True)
    course_id: int = Field(foreign_key="course.id", index=True)
    choice: str  # "listen" | "image" | "example"
    created_at: datetime = Field(default_factory=datetime.now)


class SectionNote(SQLModel, table=True):
    """Level 4: key points the student wrote, or a question of their own."""

    id: int | None = Field(default=None, primary_key=True)
    section_id: int = Field(foreign_key="section.id", index=True)
    kind: str  # "keypoints" | "question"
    text: str
    created_at: datetime = Field(default_factory=datetime.now)


class Milestone(SQLModel, table=True):
    """A calm "first time" message, shown once."""

    key: str = Field(primary_key=True)
    section_id: int | None = None
    seen: bool = False
    created_at: datetime = Field(default_factory=datetime.now)
    simulated: bool = False


class SupporterAccess(SQLModel, table=True):
    """Read-only access to progress per course, given and revoked by the student."""

    id: int | None = Field(default=None, primary_key=True)
    name: str
    token: str = Field(index=True, unique=True)
    created_at: datetime = Field(default_factory=datetime.now)
    revoked_at: datetime | None = None


class TimetableSlot(SQLModel, table=True):
    """Weekly timetable from eClass."""

    id: int | None = Field(default=None, primary_key=True)
    course_id: int = Field(foreign_key="course.id", index=True)
    weekday: int  # 0 = Monday
    start: str  # "HH:MM"
    end: str
    room: str = ""
    building: str = ""
    floor: str = ""
    access_json: str = "[]"  # how to get in: "step_free", "ramp", "elevator", "stairs"


class SyllabusUnit(SQLModel, table=True):
    """The teaching plan: units in order, each with its planned week."""

    id: int | None = Field(default=None, primary_key=True)
    course_id: int = Field(foreign_key="course.id", index=True)
    position: int
    number: str | None = None
    title: str
    week: int


class ClassConfirmation(SQLModel, table=True):
    """What the student says was taught in a class. Can be corrected any time."""

    id: int | None = Field(default=None, primary_key=True)
    course_id: int = Field(foreign_key="course.id", index=True)
    class_date: date = Field(index=True)
    unit_id: int | None = Field(default=None, foreign_key="syllabusunit.id")
    status: str = "done"  # "done" | "unknown" ("Δεν ξέρω": asked again calmly another day)
    asked_on: date | None = None
    created_at: datetime = Field(default_factory=datetime.now)
    simulated: bool = False


class ContentReport(SQLModel, table=True):
    """«Κάτι δεν μου φαίνεται σωστό»: the student thinks some content is wrong. A person checks it."""

    id: int | None = Field(default=None, primary_key=True)
    section_id: int = Field(foreign_key="section.id", index=True)
    question_id: int | None = Field(default=None, foreign_key="question.id")
    about: str  # "easy" | "question" | "picture" | "other"
    text: str = ""
    created_at: datetime = Field(default_factory=datetime.now)
    resolved_at: datetime | None = None  # a supporter checked it (review queue)


class UnknownWord(SQLModel, table=True):
    """«Δεν ξέρω αυτή τη λέξη». Words with no explanation yet wait for a person to add one."""

    id: int | None = Field(default=None, primary_key=True)
    section_id: int = Field(foreign_key="section.id", index=True)
    word: str
    gloss: str | None = None  # the explanation found when the student asked, or written by a supporter
    created_at: datetime = Field(default_factory=datetime.now)
    resolved_at: datetime | None = None  # a supporter wrote the explanation (review queue)
    hidden: bool = False  # the student removed it from «Οι λέξεις μου» (an explanation stays usable)


class Notification(SQLModel, table=True):
    """Something that happened for the student: a word explained, a report checked, a reply.
    Shown once on «Σήμερα», then kept in «Ειδοποιήσεις». Only inside the app: no push, no email."""

    id: int | None = Field(default=None, primary_key=True)
    kind: str  # "word" | "report" | "reply"
    text: str
    link: str  # a path inside the app, e.g. /sections/3
    created_at: datetime = Field(default_factory=datetime.now)
    read_at: datetime | None = None


class ForumThread(SQLModel, table=True):
    """A question from the student to the people they trust, optionally about one section."""

    id: int | None = Field(default=None, primary_key=True)
    section_id: int | None = Field(default=None, foreign_key="section.id")
    title: str
    created_at: datetime = Field(default_factory=datetime.now)


class ForumPost(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    thread_id: int = Field(foreign_key="forumthread.id", index=True)
    author: str  # "student" | "supporter"
    author_name: str | None = None  # the supporter's name; the student is "you"
    text: str
    created_at: datetime = Field(default_factory=datetime.now)



class CommunityPost(SQLModel, table=True):
    """«Κοινότητα»: works ONLY in demo mode (see app/routers/community.py).

    On purpose there is no field that links a post to the profile, the progress or a milestone:
    only the pseudonym the student typed, and the text.
    """

    id: int | None = Field(default=None, primary_key=True)
    parent_id: int | None = Field(default=None, foreign_key="communitypost.id", index=True)  # a reply's post
    pseudonym: str
    text: str  # at most 500 characters
    kind: str = "post"  # post | reply | milestone
    status: str = "pending"  # pending | approved | rejected: nothing is shown to others before a moderator approves
    reports: int = 0  # «Ανέφερε»: hidden from the reporter, back to the moderator
    created_at: datetime = Field(default_factory=datetime.now)
    simulated: bool = False  # demo posts from seed_demo
