"""The Sleep page's deeper readouts: sleep debt, the quality average, rhythm (bedtime drift
and weekend drift), a caffeine cutoff, and the morning answers (feeling, time to fall asleep).

All pure. A gap is never a zero: unlogged nights add nothing to debt, unrated mornings
nothing to an average. Sleep is logged on the day you wake up.
"""
from datetime import date

from app.sleep import MINUTES_A_DAY, _clock, _minutes

NOON = 12 * 60
CUTOFF_HOURS = 8           # last coffee this long before bed
CUTOFF_LATEST = "15:00"    # ...but never later than mid-afternoon for a night sleeper
MIN_RHYTHM_NIGHTS = 3      # bedtimes needed for drift, and nights for the morning summaries
MIN_JETLAG_SIDE = 2        # weekend and weekday nights needed for the weekend drift
LONG_FALL_ASLEEP_MIN = 30  # taking longer than this to fall asleep is a long night


def hm(minutes: int) -> str:
    """260 -> "4 h 20 min", 45 -> "45 min", 60 -> "1 h", 0 -> "0 min"."""
    h, m = divmod(round(minutes), 60)
    if h and m:
        return f"{h} h {m} min"
    return f"{h} h" if h else f"{m} min"


def sleep_debt(nights: list[dict], target: float) -> dict | None:
    """{"minutes", "nights"}: how far behind the target the logged nights are, or None.

    A long night pays back some of the short ones; the balance never goes below zero.
    """
    hours = [d["sleep_hours"] for d in nights if d.get("sleep_hours") is not None]
    if not hours:
        return None
    return {"minutes": max(0, round(sum(target - h for h in hours) * 60)), "nights": len(hours)}


def debt_text(minutes: int, nights: int) -> str:
    """"4 h 20 min behind your target over 12 nights." or "none over 12 nights." (after "Sleep debt: ")."""
    over = f"over {nights} night{'' if nights == 1 else 's'}"
    return f"{hm(minutes)} behind your target {over}." if minutes else f"none {over}."


def quality_average(days: list[dict]) -> float | None:
    """The mean of the rated mornings, to one decimal, or None when none are rated."""
    rated = [d["sleep_quality"] for d in days if d.get("sleep_quality") is not None]
    return round(sum(rated) / len(rated), 1) if rated else None


def _after_noon(hhmm: str) -> int:
    """Minutes after noon, so 23:30 and 00:30 sit an hour apart, not 23 hours."""
    return (_minutes(hhmm) - NOON) % MINUTES_A_DAY


def bedtime_drift(nights: list[dict]) -> str | None:
    """How far apart the earliest and latest bedtimes are ("1 h 40 min"), or None."""
    times = [_after_noon(d["bedtime"]) for d in nights if d.get("bedtime")]
    if len(times) < MIN_RHYTHM_NIGHTS or max(times) == min(times):
        return None
    return hm(max(times) - min(times))


def _midpoint(bedtime: str, wake_time: str) -> float:
    asleep = (_minutes(wake_time) - _minutes(bedtime)) % MINUTES_A_DAY
    return (_after_noon(bedtime) + asleep / 2) % MINUTES_A_DAY


def social_jetlag(days: list[dict]) -> str | None:
    """How much later sleep sits on weekend nights than on weekday nights ("2 h 15 min"), or None.

    Weekend nights are the ones you wake from on Saturday and Sunday. Compares the middle of
    each night; needs 2 nights on each side with both times.
    """
    weekend, weekday = [], []
    for d in days:
        if d.get("bedtime") and d.get("wake_time"):
            side = weekend if date.fromisoformat(d["date"]).weekday() >= 5 else weekday
            side.append(_midpoint(d["bedtime"], d["wake_time"]))
    if len(weekend) < MIN_JETLAG_SIDE or len(weekday) < MIN_JETLAG_SIDE:
        return None
    gap = abs(sum(weekend) / len(weekend) - sum(weekday) / len(weekday))
    return hm(gap) if round(gap) else None


def caffeine_cutoff(bedtime: str) -> str:
    """"Last coffee by 14:30 to protect a 22:30 bedtime.": 8 hours before bed.

    For a bedtime around midnight the 8 hours would land in the late afternoon, so it stops
    at 15:00; a day sleeper (bed in the morning) keeps the plain 8 hours.
    """
    cutoff = _clock(_minutes(bedtime) - CUTOFF_HOURS * 60)
    if CUTOFF_LATEST < cutoff <= "19:00":
        cutoff = CUTOFF_LATEST
    return f"Last coffee by {cutoff} to protect a {bedtime} bedtime."


def fall_asleep_summary(days: list[dict]) -> dict | None:
    """{"avg", "long", "nights"}: minutes to fall asleep on average, and the nights over 30."""
    mins = [d["fell_asleep_min"] for d in days if d.get("fell_asleep_min") is not None]
    if len(mins) < MIN_RHYTHM_NIGHTS:
        return None
    return {"avg": round(sum(mins) / len(mins)), "long": sum(m > LONG_FALL_ASLEEP_MIN for m in mins),
            "nights": len(mins)}


def feeling_summary(days: list[dict]) -> dict | None:
    """{"refreshed", "mornings"}: the mornings you woke up refreshed, out of those answered."""
    answers = [d["wake_feeling"] for d in days if d.get("wake_feeling") is not None]
    if len(answers) < MIN_RHYTHM_NIGHTS:
        return None
    return {"refreshed": sum(a == 3 for a in answers), "mornings": len(answers)}


def morning_lines(days: list[dict]) -> list[str]:
    """The Sleep page's lines about the morning answers, only when there are enough."""
    lines = []
    asleep = fall_asleep_summary(days)
    if asleep:
        line = f"Usually about {hm(asleep['avg'])} to fall asleep"
        if asleep["long"]:
            line += f" (over {LONG_FALL_ASLEEP_MIN} min on {asleep['long']} of {asleep['nights']} nights)"
        lines.append(line + ".")
    feeling = feeling_summary(days)
    if feeling:
        lines.append(f"Woke up refreshed on {feeling['refreshed']} of {feeling['mornings']} mornings.")
    return lines
