"""Tonight's bedtime, and the plan that pays back sleep debt.

Every page that names a bedtime for tonight reads it from here (the brief, the Sleep page,
Insights, the last coffee, the wind-down reminder), so they can't disagree. The plan the user
started comes first, then a bedtime moved earlier after short nights, then the schedule.
Sleep is logged on the day you wake up, so tonight is saved on tomorrow's date.
"""
import math
from datetime import date, timedelta

from app.models import Settings, SleepPlan
from app.settings_rules import target_for
from app.sleep import last_coffee, minutes_late, time_minus_hours

GUIDANCE_NIGHTS = 3
GUIDANCE_MIN_MINUTES = 30
GUIDANCE_MAX_MINUTES = 60

PLAN_MIN_DEBT = 45            # minutes behind before a plan is worth offering
PLAN_STEPS = (15, 30, 45, 60)  # how much earlier to go to bed; never more than an hour
PLAN_GOOD_NIGHTS = 7          # the gentlest step that clears the debt within a week is used
PLAN_MAX_NIGHTS = 14
PLAN_GRACE_MINUTES = 15       # in bed up to this long after the plan's bedtime still counts


def plan_night(plan: SleepPlan | None, today: str) -> int | None:
    """Which night of the plan tonight is (1, 2, ...), or None when no plan covers tonight."""
    if plan is None:
        return None
    night = (date.fromisoformat(today) - date.fromisoformat(plan.start)).days + 1
    return night if 1 <= night <= plan.nights else None


def tonight_bedtime(settings: Settings, window: list[dict]) -> tuple[str, int, int] | None:
    """Tonight's bedtime for someone with a sleep schedule: (time, minutes short, nights).

    window ends on today. The running plan's bedtime; else the planned one, moved earlier (by
    15 minutes at a time, an hour at most) when the last 3 logged nights fell short of the
    sleep target by half an hour or more.
    """
    schedule = settings.sleep_schedule
    if schedule is None:
        return None
    if window and plan_night(settings.sleep_plan, max(d["date"] for d in window)):
        return settings.sleep_plan.bedtime, 0, 0
    nights = [d["sleep_hours"] for d in sorted(window, key=lambda d: d["date"], reverse=True)
              if d.get("sleep_hours") is not None][:GUIDANCE_NIGHTS]
    if nights:
        short = (target_for(settings, "sleep").target - sum(nights) / len(nights)) * 60
        if short >= GUIDANCE_MIN_MINUTES:
            earlier = min(GUIDANCE_MAX_MINUTES, round(short / 15) * 15)
            return time_minus_hours(schedule.bedtime, earlier / 60), round(short / 15) * 15, len(nights)
    return schedule.bedtime, 0, len(nights)


def tonight_card(settings: Settings, window: list[dict]) -> dict | None:
    """The Tonight panel: {"bedtime", "planned", "earlier", "last_coffee"}, or None without a schedule.

    earlier: the minutes tonight's bedtime sits before the planned one, 0 when it didn't move.
    The last coffee protects tonight's bedtime, not the usual one.
    """
    tonight = tonight_bedtime(settings, window)
    if tonight is None:
        return None
    bedtime, planned = tonight[0], settings.sleep_schedule.bedtime
    return {"bedtime": bedtime, "planned": planned, "earlier": max(0, -minutes_late(bedtime, planned)),
            "last_coffee": last_coffee(bedtime)}


def sleep_tip(settings: Settings, window: list[dict], fallback: str) -> str:
    """The one thing to do about sleep: tonight's bedtime, or the general tip without a schedule."""
    tonight = tonight_bedtime(settings, window)
    return f"Be in bed by {tonight[0]} tonight." if tonight else fallback


def plan_offer(settings: Settings, window: list[dict], debt: dict | None) -> dict | None:
    """The plan that would clear the sleep debt, or None (no schedule, little debt, one running).

    {"start", "bedtime", "nights", "debt"} are the fields to save when it is started. "paid" is
    the minutes it pays back and "clears" whether that is all of them. The bedtime matches
    tonight's when short nights already moved it.
    """
    schedule = settings.sleep_schedule
    if schedule is None or settings.sleep_plan is not None or not debt or debt["minutes"] < PLAN_MIN_DEBT:
        return None
    behind = debt["minutes"]
    bedtime, short, _ = tonight_bedtime(settings, window)
    if short:
        earlier = -minutes_late(bedtime, schedule.bedtime)
    else:
        earlier = next((s for s in PLAN_STEPS if math.ceil(behind / s) <= PLAN_GOOD_NIGHTS), PLAN_STEPS[-1])
        bedtime = time_minus_hours(schedule.bedtime, earlier / 60)
    nights = min(PLAN_MAX_NIGHTS, math.ceil(behind / earlier))
    paid = nights * earlier
    return {"start": max(d["date"] for d in window), "bedtime": bedtime, "nights": nights, "debt": behind,
            "clears": paid >= behind, "paid": paid}


def plan_progress(settings: Settings, by_date: dict[str, dict], today: str, debt: dict | None) -> dict | None:
    """The running or finished plan, night by night, or None without one.

    A night is "kept" (in bed by the plan's bedtime, give or take 15 minutes), "late", a "gap"
    (no bedtime logged), "open" (last night, not logged yet) or "ahead". debt_before is the
    minutes behind when it started, debt_now the minutes behind today (None with no nights logged).
    """
    plan = settings.sleep_plan
    if plan is None or settings.sleep_schedule is None:
        return None
    first = date.fromisoformat(plan.start) + timedelta(days=1)
    nights = []
    for i in range(plan.nights):
        key = (first + timedelta(days=i)).isoformat()
        bedtime = by_date.get(key, {}).get("bedtime")
        if key > today:
            state = "ahead"
        elif bedtime:
            state = "kept" if minutes_late(bedtime, plan.bedtime) <= PLAN_GRACE_MINUTES else "late"
        else:
            state = "open" if key == today else "gap"
        nights.append({"date": key, "state": state})

    kept = sum(n["state"] == "kept" for n in nights)
    night = plan_night(plan, today)
    return {"bedtime": plan.bedtime, "nights": nights, "kept": kept, "night": night,
            "finished": night is None, "debt_before": plan.debt, "debt_now": debt["minutes"] if debt else None}
