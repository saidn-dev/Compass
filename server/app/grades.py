"""The grade calculator: where each course stands, and what is needed for the grade you want.

A course is made of parts (coursework, exam) with a weight each. Parts with a mark count as
they are; the rest, and any weight not listed yet, is what you still have to play for.
"""
import math

from app.brief import _fmt
from app.models import Course


def _pct(value: float) -> str:
    return f"{_fmt(round(value, 1))}%"


def _names(names: list[str]) -> str:
    return names[0] if len(names) == 1 else f"{', '.join(names[:-1])} and {names[-1]}"


def standing(course: Course) -> dict:
    """{"standing", "secured", "needed", "state", "text", ...} for one course.

    standing: the average over what is marked (None before the first mark). secured: points out
    of 100 already banked. needed: the average needed on the rest, rounded up so it is enough.
    state: "open", "reached" (the target is safe), "out" (it can't be reached) or "final".
    """
    marked = [p for p in course.parts if p.mark is not None]
    unmarked = [p.name for p in course.parts if p.mark is None]
    weight = sum(p.weight for p in marked)
    secured = sum(p.weight * p.mark for p in marked) / 100
    rest = 100 - weight
    average = secured / weight * 100 if weight else None
    listed = sum(p.weight for p in course.parts)
    missing = round(100 - listed, 1)

    needed = None
    target = _pct(course.target)
    if rest < 0.05:
        state = "final"
        gap = round(course.target - secured, 1)
        text = (f"Final grade {_pct(secured)}, " +
                (f"{_fmt(gap)} points under your {target} target." if gap > 0 else f"your {target} target is reached."))
    else:
        needed = (course.target - secured) / rest * 100
        where = _names(unmarked) if unmarked else "the parts not listed yet"
        average_of = "an average of " if len(unmarked) > 1 or (unmarked and missing > 0) else ""
        if needed <= 0:
            state, text = "reached", f"Your {target} target is safe, whatever happens on {where}."
        elif needed > 100:
            state = "out"
            text = f"{target} is out of reach now. Full marks from here would give {_pct(secured + rest)}."
        else:
            state = "open"
            needed = math.ceil(round(needed, 6) * 10) / 10
            text = f"You need {average_of}{_pct(needed)} on {where} to finish on {target}."
    return {
        "name": course.name, "target": course.target, "state": state, "text": text,
        "standing": None if average is None else round(average, 1), "secured": round(secured, 1),
        "marked_weight": round(weight, 1), "needed": needed if state == "open" else None,
        "missing": missing if missing >= 0.1 else 0,
        "parts": [p.model_dump() for p in course.parts],
    }
