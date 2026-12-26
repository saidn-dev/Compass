"""The exam plan: the hours a study goal still needs, split over the days left.

Nothing about the plan is saved. It is worked out again from the goal's date and hours and the
focus sessions on it, so a missed day spreads over the days that are left by itself.
"""
import math
from datetime import date, timedelta

from app.focus import duration_text
from app.models import Settings, StudyGoal
from app.study import days_left, nearest_goal

STEP_MINUTES = 5           # shares are rounded up to the next 5 minutes
MAX_SHARE_MINUTES = 6 * 60  # more than this a day gets a warning


def _share(minutes: float, days: int) -> int:
    return math.ceil(minutes / days / STEP_MINUTES) * STEP_MINUTES


def _day_text(key: str) -> str:
    d = date.fromisoformat(key)
    return f"{d.strftime('%a')} {d.day} {d.strftime('%b')}"


def goal_minutes(name: str, days: list[dict]) -> dict[str, int]:
    """Minutes of Study sessions on the goal, by date."""
    minutes: dict[str, int] = {}
    for d in days:
        for s in d.get("sessions", []):
            if s.get("area") == "study" and s.get("task") == name:
                minutes[d["date"]] = minutes.get(d["date"], 0) + s["minutes"]
    return minutes


def goal_plan(goal: StudyGoal, days: list[dict], today: str, resting: bool = False) -> dict | None:
    """Today's share of one goal, or None without a date still to come and an hours estimate.

    The exam day itself is not a study day, unless it is today. On a rest day the share moves to
    the days after it (when there are any). note is a replan after a missed day; warning says the
    share is over the daily limit.
    """
    if not goal.date or not goal.hours:
        return None
    left = days_left(goal.date, today)
    if left < 0:
        return None
    by_day = goal_minutes(goal.name, days)
    done_today = by_day.get(today, 0)
    need = goal.hours * 60 - sum(m for k, m in by_day.items() if k < today)
    plan = {"name": goal.name, "date": goal.date, "days_left": left, "done": done_today,
            "share": 0, "left": 0, "finished": need <= done_today, "resting": False, "note": None, "warning": None}
    if plan["finished"]:
        return {**plan, "text": f"All {duration_text(round(goal.hours * 60))} done."}

    study_days = max(1, left)
    if resting and study_days > 1:
        after = _share(need, study_days - 1)
        return {**plan, "resting": True,
                "text": f"Rest day. {duration_text(after)} a day from tomorrow gets you there."}

    share = _share(need, study_days)
    last_day = (date.fromisoformat(goal.date) - timedelta(days=1)).isoformat()
    if done_today >= share:
        text = f"Today's {duration_text(share)} is done."
    elif done_today:
        text = f"Today: {duration_text(done_today)} of {duration_text(share)} done."
    else:
        text = f"Today: {duration_text(share)}."
    if study_days > 1:
        text += f" The same each day until {_day_text(last_day)} gets you to {duration_text(round(goal.hours * 60))}."

    note = warning = None
    yesterday = (date.fromisoformat(today) - timedelta(days=1)).isoformat()
    planned = _share(need + by_day.get(yesterday, 0), study_days + 1)
    started = any(k < yesterday for k in by_day)  # a goal added today has no yesterday to miss
    if share > MAX_SHARE_MINUTES:
        warning = f"That's over {duration_text(MAX_SHARE_MINUTES)} a day. Cut the hours, or pick the parts that matter most."
    elif started and by_day.get(yesterday, 0) < planned and share > planned:
        note = f"Replanned after yesterday: {duration_text(share - planned)} more each day."
    return {**plan, "share": share, "left": max(0, share - done_today), "text": text, "note": note, "warning": warning}


def study_plan(settings: Settings, days: list[dict], today: str) -> dict | None:
    """Every dated goal's share for today, soonest exam first, or None with nothing to plan.

    {"items", "share", "left"}: the minutes for today in all, and how many are still to do.
    """
    if "study" not in settings.modules:
        return None
    resting = any(d["date"] == today and d.get("rest") is True for d in days)
    plans = [p for g in settings.study_goals if (p := goal_plan(g, days, today, resting))]
    items = sorted((p for p in plans if not p["finished"]), key=lambda p: p["days_left"])
    if not items:
        return None
    return {"items": items, "share": sum(p["share"] for p in items), "left": sum(p["left"] for p in items)}


def next_deadline(settings: Settings, plan: dict | None, today: str) -> dict | None:
    """The nearest dated study goal while today's plan gives it nothing to do.

    None when the Study module is off, there is no goal still to come, or its share is in the
    plan already (so Home does not show the same deadline twice).
    """
    if "study" not in settings.modules:
        return None
    goal = nearest_goal(settings.study_goals, today)
    if goal is None:
        return None
    left = days_left(goal.date, today)
    if left < 0:
        return None
    share = next((p.get("share", 0) for p in (plan or {}).get("items", []) if p["name"] == goal.name), 0)
    if share > 0:
        return None
    return {"name": goal.name, "days_left": left}
