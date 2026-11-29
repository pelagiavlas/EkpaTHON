"""The practice text and question of «Ρύθμιση μαζί με κάποιον».

Only for practice: no session, nothing stored, no effect on the support level, the knowledge
tracing or the progress.
"""

from fastapi import APIRouter

from app.learning import practice
from app.schemas import PracticeAnswerIn, PracticeAnswerOut, PracticeOut, PracticeQuestionOut

router = APIRouter(tags=["practice"])


@router.get("/practice", response_model=PracticeOut)
def practice_text():
    return PracticeOut(
        title=practice.TITLE, blocks=practice.BLOCKS, glossary=practice.GLOSSARY,
        question=PracticeQuestionOut(prompt=practice.PROMPT, options=practice.OPTIONS, hints=practice.HINTS),
    )


@router.post("/practice/answer", response_model=PracticeAnswerOut)
def practice_answer(body: PracticeAnswerIn):
    correct, message = practice.check(body.option)
    return PracticeAnswerOut(correct=correct, message=message)
