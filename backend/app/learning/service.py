"""Glue between the learning rules and the database. Support levels live per section."""

import json
from collections import defaultdict
from datetime import date, datetime, timedelta

from sqlmodel import Session, select

from app.config import load_config
from app.learning import bkt
from app.learning.fading import (
    LEVEL_NAMES, MAX_LEVEL, MIN_LEVEL, SEARCH_FROM_LEVEL, Outcome, change_message, easy_text_proposal, propose,
    step, valid,
)
from app.models import (
    Attempt, ConceptMastery, Course, Document, LevelChange, Milestone, Section, SectionSupport, Visit,
)
from app.schemas import (
    ChangeOut,
    ChapterLevels, ConceptOut, ConceptProgress, CourseProgress, CourseSummary, DayPoint, KnownStartOut, LevelStep,
    MilestoneOut, SectionLevel, SupportOut, WeekPoint,
)

MILESTONES = {
    "first_original": "Πρώτη ενότητα που διάβασες από το πρωτότυπο κείμενο.",
    "first_no_help": "Πρώτη σωστή απάντηση χωρίς καμία βοήθεια.",
    "first_found_sentence": "Πρώτη φορά που βρήκες την πρόταση στο κείμενο χωρίς εξήγηση.",
    "first_level3": "Πρώτη ενότητα που μελετάς «Από το πρωτότυπο».",  # old level, only for saved milestones
    "first_level4": "Πρώτη ενότητα που μελετάς «Αυτόνομα».",
    "first_exam": "Πρώτη εξάσκηση σαν στις εξετάσεις.",
}


def section_label(s: Section) -> str:
    return f"{s.number} {s.title}" if s.number else s.title


def is_intro(s: Section) -> bool:
    """The text before the first numbered heading: its title is the chapter's own title."""
    return s.number is None and s.position == 0


def place_label(s: Section) -> str:
    """How progress names a section: the intro is «Εισαγωγή», not the chapter's title again."""
    return "Εισαγωγή" if is_intro(s) else section_label(s)


def chapter_name(doc: Document) -> str:
    """ "Κεφάλαιο 2: Δειγματοληψία" -> "Κεφάλαιο 2" (without a colon, the whole title in quotes)."""
    head, sep, _ = doc.title.partition(":")
    return head.strip() if sep else f"«{doc.title}»"


def _and(items: list[str]) -> str:
    return items[0] if len(items) == 1 else ", ".join(items[:-1]) + " και " + items[-1]


def _section_ref(s: Section, doc: Document) -> str:
    """After "στην"/"την": "ενότητα 2.2", "Εισαγωγή (Κεφάλαιο 3)", "ενότητα «Σύνοψη»"."""
    if is_intro(s):
        return f"Εισαγωγή ({chapter_name(doc)})"
    return f"ενότητα {s.number}" if s.number else f"ενότητα «{s.title}»"


# --- support level per section ------------------------------------------------

def support(session: Session, section_id: int) -> SectionSupport:
    """Every section starts at level 1: no placement, no test before first use."""
    sup = session.get(SectionSupport, section_id)
    if sup is None:
        sup = SectionSupport(section_id=section_id)
        session.add(sup)
        session.flush()
    return sup


AUTO_REASONS = ("bkt_up", "bkt_down", "rules_up", "rules_down", "hints_down", "easy_use", "known_start")


def change_out(session: Session, section_id: int, today: date) -> ChangeOut | None:
    """The automatic change of today, if any, with its explanation."""
    row = session.exec(
        select(LevelChange).where(LevelChange.section_id == section_id, LevelChange.reason.in_(AUTO_REASONS))
        .order_by(LevelChange.created_at.desc(), LevelChange.id.desc())
    ).first()
    if row is None or row.created_at.date() != today:
        return None
    return ChangeOut(reason=row.reason, from_level=row.from_level, to_level=row.to_level,
                     message=change_message(row.reason, row.from_level, row.to_level))


def support_out(sup: SectionSupport, milestones: list[MilestoneOut] | None = None,
                change: ChangeOut | None = None) -> SupportOut:
    return SupportOut(section_id=sup.section_id, level=sup.level, level_name=LEVEL_NAMES[sup.level],
                      change=change, new_milestones=milestones or [])


def _set_pending(sup: SectionSupport, direction: int, reason: str, since: datetime | None = None) -> None:
    """Always ONE step from the current level (1 <-> 2 <-> 4)."""
    to = step(sup.level, direction)
    if to == sup.level:
        return
    if (sup.proposal_to, sup.proposal_reason) != (to, reason):
        sup.pending_since = since or datetime.now()
    sup.proposal_to, sup.proposal_reason = to, reason


def _clear_pending(sup: SectionSupport) -> None:
    sup.proposal_to = sup.proposal_reason = sup.pending_since = None


def apply_pending(session: Session, section_id: int, now: datetime) -> list[MilestoneOut]:
    """At the start of a visit: a pending change from an EARLIER day is applied, one step,
    at most one change per section per day. Never during a visit (the evidence of today waits)."""
    sup = support(session, section_id)
    if sup.proposal_to is None or sup.pending_since is None or sup.pending_since.date() >= now.date():
        return []
    last = session.exec(
        select(LevelChange).where(LevelChange.section_id == section_id, LevelChange.accepted == True)  # noqa: E712
        .order_by(LevelChange.created_at.desc())
    ).first()
    if last is not None and last.created_at.date() == now.date():
        return []
    return set_level(session, section_id, step(sup.level, 1 if sup.proposal_to > sup.level else -1),
                     sup.proposal_reason or "", now)


# --- knowledge tracing (BKT) per concept ----------------------------------------

def mastery(session: Session, course_id: int, concept: str, create: bool = True) -> ConceptMastery | None:
    row = session.exec(
        select(ConceptMastery).where(ConceptMastery.course_id == course_id, ConceptMastery.concept == concept)
    ).first()
    if row is None and create:
        row = ConceptMastery(course_id=course_id, concept=concept, p_known=load_config().bkt.p_init)
        session.add(row)
        session.flush()
    return row


def record_evidence(session: Session, attempt: Attempt) -> None:
    """Update the concept's P(known) after a finished attempt (standard BKT)."""
    if attempt.concept is None or attempt.mode == "keypoints" or attempt.correct is None:
        return
    cfg = load_config().bkt
    ev = bkt.evidence(bool(attempt.correct), attempt.wrong_tries, help_used(attempt), attempt.self_checked,
                      attempt.shown_options, cfg)
    if ev is None:  # self-check: the student judged it, not evidence of knowledge
        return
    row = mastery(session, attempt.course_id, attempt.concept)
    row.p_known = bkt.update(row.p_known, ev.correct, ev.guess, cfg)
    row.observations += 1
    row.updated_at = attempt.finished_at or datetime.now()  # when the evidence happened (simulated data is in the past)
    session.add(row)


def section_concepts(section: Section) -> list[str]:
    return json.loads(section.concepts_json or "[]")


def _bkt_direction(session: Session, sup: SectionSupport, section: Section, course_id: int,
                   concept: str | None) -> str | None:
    """All concepts of the section above the threshold -> up. The concept being worked on
    below the low threshold (after enough answers) -> down."""
    cfg = load_config().bkt
    concepts = section_concepts(section)
    if not concepts:
        return None
    rows = {c: mastery(session, course_id, c, create=False) for c in concepts}
    if sup.level < MAX_LEVEL and all(r is not None and r.p_known > cfg.up_threshold for r in rows.values()):
        return "up"
    current = rows.get(concept) if concept else None
    if concept and current is None:
        current = mastery(session, course_id, concept, create=False)
    low = current is not None and current.observations >= cfg.min_observations and current.p_known < cfg.down_threshold
    if sup.level > MIN_LEVEL and low:
        return "down"
    return None


def update_pending(session: Session, section_id: int, concept: str | None = None) -> SectionSupport:
    """After a finished answer: decide (never apply now) a one-step change for THIS section.
    engine = "bkt": up when every concept is known, down when the concept being worked on is not;
    also down when hints are needed often. engine = "rules": the simple rules of [fading]."""
    config = load_config()
    sup = support(session, section_id)
    attempts = session.exec(
        select(Attempt).where(
            Attempt.section_id == section_id, Attempt.correct != None, Attempt.mode == "question",  # noqa: E711
            Attempt.finished_at >= sup.window_start,
        ).order_by(Attempt.finished_at)
    ).all()
    outcomes = [
        Outcome(a.hints_used, bool(a.correct), a.wrong_tries, search=a.level >= SEARCH_FROM_LEVEL,
                fell_back=a.fell_back, self_checked=a.self_checked)
        for a in attempts
    ]
    rules = propose(sup.level, outcomes, config.fading)
    if config.engine == "bkt":
        section = session.get(Section, section_id)
        course_id = session.get(Document, section.document_id).course_id
        # After a change, wait for a few new answers before deciding again.
        enough = len(attempts) >= config.bkt.min_observations
        direction = _bkt_direction(session, sup, section, course_id, concept) if enough else None
        reason = {"up": "bkt_up", "down": "bkt_down"}.get(direction or "")
        if direction is None and rules == "down":  # hints needed often
            direction, reason = "down", "hints_down"
    else:
        direction = rules
        reason = {"up": "rules_up", "down": "rules_down"}.get(direction or "")
    if direction:
        _set_pending(sup, 1 if direction == "up" else -1, reason)
    elif sup.proposal_reason in ("bkt_up", "bkt_down", "rules_up", "rules_down", "hints_down"):
        _clear_pending(sup)  # the evidence is gone
    session.add(sup)
    return sup


def check_easy_use(session: Session, section_id: int) -> SectionSupport:
    """Level 4: the Easy-to-Read text is used often -> one level back, at the next visit on a new day."""
    fading = load_config().fading
    sup = support(session, section_id)
    visits = session.exec(
        select(Visit).where(Visit.section_id == section_id, Visit.level == sup.level, Visit.created_at >= sup.window_start)
        .order_by(Visit.created_at)
    ).all()
    if sup.proposal_to is None and easy_text_proposal(sup.level, [v.used_easy for v in visits], fading):
        _set_pending(sup, -1, "easy_use")
        session.add(sup)
    return sup


def propose_known_concepts(session: Session, section: Section, course_id: int) -> None:
    """New section whose concepts the student already knows (from earlier chapters): one step,
    1 -> 2, never a jump. The evidence is from earlier days, so it applies at the first visit.
    After that, the usual rules move the level on as the student manages in this section."""
    cfg = load_config().bkt
    concepts = section_concepts(section)
    if not concepts:
        return
    rows = [mastery(session, course_id, c, create=False) for c in concepts]
    if not all(r is not None and r.p_known > cfg.up_threshold for r in rows):
        return
    sup = support(session, section.id)
    if sup.level != MIN_LEVEL:
        return
    _set_pending(sup, +1, "known_start", since=max(r.updated_at for r in rows))
    session.add(sup)


def concept_summary(session: Session, course_id: int, concepts: list[str]) -> tuple[int, int]:
    """(known, total) for "Ξέρεις ήδη 3 από τις 5 έννοιες"."""
    cfg = load_config().bkt
    unique = list(dict.fromkeys(concepts))
    known = 0
    for c in unique:
        row = mastery(session, course_id, c, create=False)
        known += row is not None and row.p_known >= cfg.label_known
    return known, len(unique)


def concept_out(row: ConceptMastery) -> ConceptOut:
    key = bkt.label_key(row.p_known, load_config().bkt)
    return ConceptOut(concept=row.concept, label_key=key, label=bkt.LABELS[key])


def set_level(session: Session, section_id: int, level: int, reason: str,
              now: datetime | None = None) -> list[MilestoneOut]:
    """Internal only (automatic changes, demo preview, seed). The student never chooses a level."""
    sup = support(session, section_id)
    level = valid(min(MAX_LEVEL, level))
    now = now or datetime.now()
    if level != sup.level:
        session.add(LevelChange(section_id=section_id, from_level=sup.level, to_level=level, reason=reason,
                                created_at=now))
    sup.level = level
    _clear_pending(sup)
    sup.window_start = now
    session.add(sup)
    new = []
    if level == 4:
        new += award(session, "first_level4", section_id)
    return new


# --- milestones ---------------------------------------------------------------

def milestone_out(m: Milestone) -> MilestoneOut:
    return MilestoneOut(key=m.key, text=MILESTONES[m.key], created_at=m.created_at)


def award(session: Session, key: str, section_id: int | None = None) -> list[MilestoneOut]:
    """A milestone is given once. Returns it only the first time."""
    if session.get(Milestone, key) is not None:
        return []
    m = Milestone(key=key, section_id=section_id)
    session.add(m)
    session.flush()
    return [milestone_out(m)]


# --- progress -------------------------------------------------------------------

def finished_attempts(session: Session, course_id: int | None = None) -> list[Attempt]:
    query = select(Attempt).where(Attempt.correct != None, Attempt.mode != "exam")  # noqa: E711
    if course_id is not None:
        query = query.where(Attempt.course_id == course_id)
    return list(session.exec(query.order_by(Attempt.finished_at)))


def help_used(a: Attempt) -> int:
    return a.hints_used + a.search_steps


# The comparison of two weeks in words (WCAG 3.1.5): r = help this week / help the week before.
HELP_SCALE = [
    (0.4, "πολύ λιγότερη βοήθεια από την προηγούμενη."),
    (0.65, "περίπου τη μισή βοήθεια από την προηγούμενη."),
    (0.9, "λίγο λιγότερη βοήθεια από την προηγούμενη."),
]
SAME = "περίπου την ίδια βοήθεια με την προηγούμενη."
MORE = "λίγο περισσότερη βοήθεια από την προηγούμενη. Αυτό είναι φυσικό με καινούργια ύλη."


def help_change(previous: float, current: float) -> str:
    if previous == 0:
        return SAME if current == 0 else MORE
    r = current / previous
    for limit, words in HELP_SCALE:
        if r <= limit:
            return words
    return SAME if r < 1.1 else MORE


def progress_message(previous: float | None, current: float | None, current_count: int,
                     impersonal: bool = False, scope: str | None = None) -> str:
    """`scope` ("Σε όλα τα μαθήματα", "Σε αυτό το μάθημα") says what the sentence is about."""
    needed = "χρειάστηκε" if impersonal else "χρειάστηκες"
    if current is None and previous is None:
        return "Όταν απαντηθούν μερικές ερωτήσεις, εδώ θα φαίνεται πώς αλλάζει η βοήθεια." if impersonal else \
            "Όταν απαντήσεις μερικές ερωτήσεις, εδώ θα βλέπεις πώς αλλάζει η βοήθεια που χρειάζεσαι."
    if current is None:
        text = "Αυτή την εβδομάδα δεν υπάρχουν ακόμα απαντήσεις." if impersonal else \
            "Αυτή την εβδομάδα δεν έχεις απαντήσει ακόμα ερωτήσεις. Μπορείς να συνεχίσεις όποτε θέλεις."
    elif previous is None:
        text = f"Αυτή την εβδομάδα απαντήθηκαν {current_count} ερωτήσεις." if impersonal else \
            f"Αυτή την εβδομάδα απάντησες {current_count} ερωτήσεις. Την επόμενη εβδομάδα θα δεις τη σύγκριση."
    else:
        text = f"Αυτή την εβδομάδα {needed} {help_change(previous, current)}"
    return f"{scope}, {text[0].lower()}{text[1:]}" if scope else text


def _week(attempts: list[Attempt], start: date, end: date, label: str) -> WeekPoint:
    inside = [a for a in attempts if start <= a.finished_at.date() <= end]
    hpq = round(sum(help_used(a) for a in inside) / len(inside), 2) if inside else None
    return WeekPoint(label=label, start=start, end=end, questions=len(inside), hints_per_question=hpq)


def weeks_for(attempts: list[Attempt], today: date) -> list[WeekPoint]:
    """Two rolling weeks: the last 7 days and the 7 days before."""
    this_start = today - timedelta(days=6)
    prev_start = this_start - timedelta(days=7)
    return [
        _week(attempts, prev_start, this_start - timedelta(days=1), "Προηγούμενη εβδομάδα"),
        _week(attempts, this_start, today, "Αυτή την εβδομάδα"),
    ]


def days_for(attempts: list[Attempt], today: date, span: int = 14) -> list[DayPoint]:
    by_day = defaultdict(list)
    for a in attempts:
        by_day[a.finished_at.date()].append(a)
    first = today - timedelta(days=span - 1)
    return [
        DayPoint(day=d, questions=len(items), hints_per_question=round(sum(help_used(a) for a in items) / len(items), 2))
        for d, items in sorted(by_day.items())
        if first <= d <= today
    ]


def _docs(session: Session, course_id: int) -> list[Document]:
    return list(session.exec(select(Document).where(Document.course_id == course_id).order_by(Document.uploaded_at)))


def _sections(session: Session, doc: Document) -> list[Section]:
    return list(session.exec(select(Section).where(Section.document_id == doc.id).order_by(Section.position)))


def chapter_levels(session: Session, course_id: int) -> list[ChapterLevels]:
    chapters = []
    for doc in _docs(session, course_id):
        levels = []
        for s in _sections(session, doc):
            sup = session.get(SectionSupport, s.id)
            level = sup.level if sup else 1
            started = session.exec(select(Attempt.id).where(Attempt.section_id == s.id)).first() is not None
            levels.append(SectionLevel(id=s.id, label=place_label(s), level=level, level_name=LEVEL_NAMES[level],
                                       started=started))
        chapters.append(ChapterLevels(title=doc.title, sections=levels))
    return chapters


def learned_where(session: Session, course_id: int, concept: str) -> tuple[Section, Document] | None:
    """The first section (in chapter order) where the student answered this concept right."""
    rows = session.exec(
        select(Section, Document).join(Attempt, Attempt.section_id == Section.id)
        .join(Document, Document.id == Section.document_id)
        .where(Attempt.course_id == course_id, Attempt.concept == concept, Attempt.correct == True)  # noqa: E712
        .order_by(Document.uploaded_at, Section.position)
    ).first()
    return tuple(rows) if rows else None


def concept_progress(session: Session, row: ConceptMastery) -> ConceptProgress:
    out = concept_out(row)
    learned_in = None
    if out.label_key == "known" and (where := learned_where(session, row.course_id, row.concept)):
        learned_in = "στην " + _section_ref(*where)
    return ConceptProgress(**out.model_dump(), learned_in=learned_in)


def course_concepts(session: Session, course_id: int) -> list[str]:
    return [c for doc in _docs(session, course_id) for s in _sections(session, doc) for c in section_concepts(s)]


def _course_message(session: Session, course: Course, today: date, impersonal: bool, scope: str | None = None) -> str:
    weeks = weeks_for(finished_attempts(session, course.id), today)
    return progress_message(weeks[0].hints_per_question, weeks[1].hints_per_question, weeks[1].questions,
                            impersonal, scope=scope)


def course_summary(session: Session, course: Course, today: date, impersonal: bool = False) -> CourseSummary:
    known, total = concept_summary(session, course.id, course_concepts(session, course.id))
    return CourseSummary(id=course.id, name=course.name, icon=course.icon,
                         message=_course_message(session, course, today, impersonal, scope="Σε αυτό το μάθημα"),
                         concepts_known=known, concepts_total=total)


MIN_CHART_DAYS = 4  # fewer days: a sentence instead of a chart that says nothing yet


def course_progress(session: Session, course: Course, today: date, impersonal: bool = False) -> CourseProgress:
    days = days_for(finished_attempts(session, course.id), today)
    changes = session.exec(
        select(LevelChange, Section).join(Section, Section.id == LevelChange.section_id)
        .join(Document, Document.id == Section.document_id)
        .where(Document.course_id == course.id, LevelChange.accepted == True)  # noqa: E712
        .order_by(LevelChange.created_at)
    ).all()
    return CourseProgress(
        id=course.id,
        name=course.name,
        icon=course.icon,
        simulated=has_simulated_data(session),
        message=_course_message(session, course, today, impersonal),
        days=days,
        enough_days=len(days) >= MIN_CHART_DAYS,
        chapters=chapter_levels(session, course.id),
        level_history=[
            LevelStep(at=c.created_at, section=place_label(s), from_level=c.from_level, to_level=c.to_level)
            for c, s in changes
        ],
        concepts=[concept_progress(session, r) for r in session.exec(
            select(ConceptMastery).where(ConceptMastery.course_id == course.id, ConceptMastery.observations > 0)
            .order_by(ConceptMastery.concept)
        )],
    )


def overall_message(session: Session, today: date, impersonal: bool = False) -> str:
    weeks = weeks_for(finished_attempts(session), today)
    return progress_message(weeks[0].hints_per_question, weeks[1].hints_per_question, weeks[1].questions,
                            impersonal, scope="Σε όλα τα μαθήματα")


# --- a new chapter: start with what is already known -------------------------------------

def known_start_sections(session: Session, doc: Document) -> list[tuple[Section, SectionSupport]]:
    out = []
    for s in _sections(session, doc):
        sup = session.get(SectionSupport, s.id)
        if sup and sup.proposal_reason == "known_start" and sup.proposal_to not in (None, sup.level):
            out.append((s, sup))
    return out


def known_start_offer(session: Session, doc: Document) -> KnownStartOut | None:
    """ "Ξέρεις ήδη την έννοια «…» από το Κεφάλαιο 2. Γι' αυτό η ενότητα 3.2 θα ξεκινήσει με λίγο λιγότερη υποστήριξη."
    Information only: the change is automatic (one step, at the first visit). Nothing is asked."""
    pending = known_start_sections(session, doc)
    if not pending:
        return None
    concepts = list(dict.fromkeys(c for s, _ in pending for c in section_concepts(s)))
    chapters = []
    for c in concepts:
        where = learned_where(session, doc.course_id, c)
        if where and where[1].id != doc.id and chapter_name(where[1]) not in chapters:
            chapters.append(chapter_name(where[1]))
    quoted = [f"«{c}»" for c in concepts]
    what = f"την έννοια {quoted[0]}" if len(quoted) == 1 else f"τις έννοιες {_and(quoted)}"
    source = "από " + _and([f"το {ch}" for ch in chapters]) if chapters else "από προηγούμενα κεφάλαια"
    refs = [_section_ref(s, doc) for s, _ in pending]
    if len(refs) == 1:
        which = f"η {refs[0]}"
    elif all(r.startswith("ενότητα ") for r in refs):
        which = "οι ενότητες " + _and([r.removeprefix("ενότητα ") for r in refs])
    else:
        which = "οι " + _and(refs)
    verb = "θα ξεκινήσει" if len(refs) == 1 else "θα ξεκινήσουν"
    return KnownStartOut(message=f"Ξέρεις ήδη {what} {source}. Γι' αυτό {which} {verb} με λίγο λιγότερη υποστήριξη. "
                                 "Αν δυσκολευτείς, η βοήθεια επιστρέφει μόνη της.")


def has_simulated_data(session: Session) -> bool:
    return session.exec(select(Attempt).where(Attempt.simulated == True)).first() is not None  # noqa: E712
