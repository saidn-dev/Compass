"""Overtime and balance: hours past the schedule, work on days off, and late work against sleep.

Only for a set schedule. Hours typed into the log have no clock time, so late evenings are read
from focus sessions alone.
"""
from datetime import date, timedelta

from app.areas import last_n_dates
from app.focus import duration_text
from app.models import Settings
from app.sleep import hours_between, minutes_late

LATE_BEFORE_BED = 90      # work ending within this of bedtime (or after it) is late
LATE_AFTER_BED = 6 * 60   # ...up to this long after; past that it is the next morning
SLEEP_DAYS = 28
MIN_NIGHTS = 3
MIN_LOST_MINUTES = 20


def _shielded(key: str, settings: Settings) -> bool:
    return any(s.start <= key <= s.end for s in settings.shields if s.reason == "holiday")


def late_finish(day: dict, bedtime: str) -> str | None:
    """When the day's last work session ended, if that was close to bedtime or after it."""
    late = []
    for s in day.get("sessions", []):
        if s.get("area") == "work":
            before_bed = minutes_late(bedtime, s["ended_at"])
            if -LATE_AFTER_BED <= before_bed < LATE_BEFORE_BED:
                late.append((-before_bed, s["ended_at"]))
    return max(late)[1] if late else None


def work_balance(settings: Settings, by_date: dict[str, dict], today: str) -> dict:
    """{"locked": True, "text"} without a schedule, else the last 7 days' balance.

    over: minutes past the day's planned hours, days off included. off: the part of it on days
    off, rest days and holidays. late: evenings that ran close to bedtime. warning: set when late
    work goes with shorter nights over 4 weeks, or ran into bedtime last night.
    """
    schedule = settings.work.schedule
    if schedule is None:
        return {"locked": True, "text": "Set your work days and hours in Edit work to see overtime here."}
    planned_hours = hours_between(schedule.start, schedule.end)
    over = off = worked = planned = 0.0
    week = last_n_dates(today, 7)
    for key in week:
        d = by_date.get(key, {})
        hours = d.get("work_hours") or 0
        working_day = (date.fromisoformat(key).weekday() in schedule.days
                       and d.get("rest") is not True and not _shielded(key, settings))
        plan = planned_hours if working_day else 0
        planned += plan
        worked += hours
        over += max(0.0, hours - plan)
        if not working_day:
            off += hours

    late_count, warning = None, None
    if "sleep" in settings.modules and settings.sleep_schedule is not None:
        bedtime = settings.sleep_schedule.bedtime
        late_count = sum(late_finish(by_date.get(k, {}), bedtime) is not None for k in week)
        after_late, after_other = [], []
        for key in last_n_dates(today, SLEEP_DAYS + 1)[:-1]:
            slept = by_date.get((date.fromisoformat(key) + timedelta(days=1)).isoformat(), {}).get("sleep_hours")
            if slept is not None:
                late = late_finish(by_date.get(key, {}), bedtime)
                (after_late if late else after_other).append(slept)
        yesterday = (date.fromisoformat(today) - timedelta(days=1)).isoformat()
        last_night = late_finish(by_date.get(yesterday, {}), bedtime)
        if len(after_late) >= MIN_NIGHTS and len(after_other) >= MIN_NIGHTS:
            a, b = sum(after_late) / len(after_late), sum(after_other) / len(after_other)
            if (b - a) * 60 >= MIN_LOST_MINUTES:
                warning = (f"Late work is costing you sleep: {duration_text(a * 60)} a night after it, against "
                           f"{duration_text(b * 60)} after other days ({len(after_late)} nights against {len(after_other)}).")
        if warning is None and last_night:
            warning = f"You worked until {last_night} last night, with bed planned for {bedtime}."
    return {"locked": False, "over": round(over * 60), "off": round(off * 60), "worked": round(worked * 60),
            "planned": round(planned * 60), "late": late_count, "warning": warning}
