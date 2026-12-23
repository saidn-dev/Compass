"""Rules for study goals: days left, the nearest goal, and how it is worded.

"Today" always comes from the caller (the dashboard's date), never the clock here.
"""
from datetime import date

from app.focus import duration_text
from app.models import StudyGoal

PASSED_GRACE_DAYS = 7


def days_left(date_key: str, today: str) -> int:
    """Whole days from today to the date: today is 0, tomorrow 1, yesterday -1."""
    return (date.fromisoformat(date_key) - date.fromisoformat(today)).days


def when_text(days: int) -> str:
    if days < 0:
        return "date passed"
    if days == 0:
        return "today"
    if days == 1:
        return "tomorrow"
    return f"in {days} days"


def nearest_goal(goals: list[StudyGoal], today: str) -> StudyGoal | None:
    """The closest goal on or after today; else the latest one passed within 7 days."""
    dated = [(days_left(g.date, today), g) for g in goals if g.date]
    upcoming = [(d, g) for d, g in dated if d >= 0]
    if upcoming:
        return min(upcoming, key=lambda p: p[0])[1]
    recent = [(d, g) for d, g in dated if d >= -PASSED_GRACE_DAYS]
    if recent:
        return max(recent, key=lambda p: p[0])[1]
    return None


def card_goal(goals: list[StudyGoal], today: str) -> dict | None:
    """What the Study card shows: the nearest goal and its countdown, or an undated goal's name."""
    goal = nearest_goal(goals, today)
    if goal is not None:
        d = days_left(goal.date, today)
        return {"name": goal.name, "date": goal.date, "days_left": d,
                "text": f"{goal.name} · {when_text(d)}"}
    undated = next((g for g in goals if g.date is None), None)
    if undated is not None:
        return {"name": undated.name, "date": None, "days_left": None, "text": undated.name}
    return None


def study_line(goals: list[StudyGoal], today: str, plan: dict | None = None) -> tuple[str, dict, bool] | None:
    """The brief's sentence about the nearest goal, its fact, and whether it is still to come.

    plan: today's exam plan (app/exam_plan.py). The goal's share for today goes in the sentence, so
    Home can't call a deadline fine while the Study page says it is slipping.
    """
    goal = nearest_goal(goals, today)
    if goal is None:
        return None
    d = days_left(goal.date, today)
    upcoming = d >= 0
    text = f"{goal.name} is {when_text(d)}." if upcoming else f"The date for {goal.name} has passed."
    share = next((p for p in (plan or {}).get("items", []) if p["name"] == goal.name and p["share"]), None)
    if upcoming and share:
        text = (f"{goal.name} is {when_text(d)}: {duration_text(share['left'])} more today keeps it on track."
                if share["left"] else f"{goal.name} is {when_text(d)}, and today's share is done.")
    fact = {"area_id": "study", "kind": "deadline", "name": goal.name, "date": goal.date, "days_left": d}
    return text, fact, upcoming


def renamed_goal(old: list[StudyGoal], new: list[StudyGoal]) -> tuple[str, str] | None:
    """(old name, new name) when a save only renamed one goal, else None.

    Sessions belong to a goal by its name, so a rename has to be carried over to them.
    """
    if len(old) != len(new):
        return None
    changed = [(a.name, b.name) for a, b in zip(old, new) if a.name != b.name]
    if len(changed) != 1:
        return None
    before, after = changed[0]
    # Swapped or reused names would mix two goals' time.
    if before in {g.name for g in new} or after in {g.name for g in old}:
        return None
    return before, after


def goal_sessions(name: str, days: list[dict]) -> tuple[int, int]:
    """(minutes, count) of the Study focus sessions whose task is this goal's name."""
    minutes = [s["minutes"] for d in days for s in d.get("sessions", [])
               if s.get("area") == "study" and s.get("task") == name]
    return sum(minutes), len(minutes)
