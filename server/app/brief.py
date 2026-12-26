"""The daily brief: one action from your last 7 days, with the numbers behind it.

The area picked to improve first gives the action while it is behind its target; otherwise the
area furthest from its target does. Supportive tone adds a gentle limit;
Direct sends none. A low-sleep warning shows whenever sleep averages under five hours,
whichever area is furthest behind. Also returns the numbers it used, including the bedtime
fact with a sleep schedule and the nearest study deadline.
"""
from datetime import date

from app.areas import Area, area_value, effective_target, last_n_dates
from app.models import Settings
from app.settings_rules import AREAS_BY_ID, target_for
from app.sleep import LATE_GRACE_MINUTES, minutes_late
from app.study import deadline_fact
from app.tonight import sleep_tip
from app.work import work_tip

FIRST_BRIEF = "Log today's numbers to get your first brief."
MIN_BEDTIME_NIGHTS = 4
LOW_SLEEP_HOURS = 5
LOW_SLEEP_LINE = (
    "Sleeping under five hours a night all week is hard on you; "
    "if it keeps happening, talk to a doctor."
)
WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


def round_value(area: Area, value: float) -> float:
    """Round the way it is shown, so facts and sentences carry the same number."""
    return round(value, 1)


def _fmt(value: float) -> str:
    return str(int(value)) if value == int(value) else str(value)


# The gentle limit after the action, Supportive tone only: how much is enough.
GENTLE_LIMITS = {
    "sleep": "Even 15 minutes earlier helps.",
    "up": "No need to make up the whole week today.",
    "limit": "Stopping on time matters more than finishing the list.",
}


def _behind_by(value: float, target: float, mode: str) -> float:
    return (target - value) / target if mode == "up" else (value - target) / target


def bedtime_fact(window: list[dict], planned: str) -> dict | None:
    """The bedtime fact for sleep with a schedule, or None with fewer than 4 bedtimes.
    Up to 30 minutes after it still counts as on time, as on the Sleep page's ring."""
    bedtimes = [d["bedtime"] for d in window if d.get("bedtime")]
    if len(bedtimes) < MIN_BEDTIME_NIGHTS:
        return None
    late = sum(minutes_late(b, planned) > LATE_GRACE_MINUTES for b in bedtimes)
    n = len(bedtimes)
    return {"area_id": "sleep", "kind": "bedtime", "value": late, "nights": n, "bedtime": planned}


def expects_log(area: Area, day: dict, settings: Settings, today: str) -> bool:
    """Whether a blank on this day is a missed log."""
    if day.get("date", today) == today:
        return False
    if area.aggregate == "sum" and day.get("rest") is True:
        return False
    if area.id == "work" and settings.work.schedule is not None:
        return date.fromisoformat(day["date"]).weekday() in settings.work.schedule.days
    return True


def build_brief(days: list[dict], settings: Settings, today: str) -> dict:
    """days: the last 7 days. Returns the one action, a limit (Supportive only), the low-sleep
    warning, and the facts behind them."""
    dates = last_n_dates(today, 7)
    by_date = {d["date"]: d for d in days if d["date"] in dates}
    window = [by_date.get(k, {"date": k}) for k in dates]

    rows = []  # (area, value, target, mode)
    for area_id in settings.modules:
        area = AREAS_BY_ID[area_id]
        value = area_value(area, window)
        if value is None:
            continue
        t = target_for(settings, area_id)
        target = effective_target(area, t.target, window)
        if target <= 0:
            continue  # a whole week of rest asks for nothing
        rows.append((area, round_value(area, value), target, t.mode))

    if not rows:
        return {"action": FIRST_BRIEF, "limit": None, "warning": None, "facts": []}

    facts = [{"area_id": a.id, "value": v, "target": t, "mode": m} for a, v, t, m in rows]
    first = next((r for r in rows if r[0].id == settings.improve_first and _behind_by(*r[1:]) > 0), None)
    area, value, target, mode = first or max(rows, key=lambda r: _behind_by(*r[1:]))

    if area.id == "work":
        action = work_tip(settings.work, mode, date.fromisoformat(today).toordinal())
    elif area.id == "sleep":
        action = sleep_tip(settings, window, area.suggestion)
    else:
        action = area.suggestion
    limit = GENTLE_LIMITS["sleep" if area.id == "sleep" else mode] if settings.tone == "supportive" else None

    if settings.sleep_schedule is not None and "sleep" in settings.modules:
        bedtime = bedtime_fact(window, settings.sleep_schedule.bedtime)
        if bedtime:
            facts.append(bedtime)
    if "study" in settings.modules:
        deadline = deadline_fact(settings.study_goals, today)
        if deadline:
            facts.append(deadline)

    sleep = next((r for r in rows if r[0].id == "sleep"), None)
    warning = LOW_SLEEP_LINE if sleep is not None and sleep[1] < LOW_SLEEP_HOURS else None
    return {"action": action, "limit": limit, "warning": warning, "facts": facts}
