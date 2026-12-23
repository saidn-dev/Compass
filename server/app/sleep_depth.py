"""The Sleep page's deeper readouts: sleep debt, the quality average, rhythm (bedtime drift
and weekend drift), a caffeine cutoff, and the morning answers (feeling, time to fall asleep).

All pure. A gap is never a zero: unlogged nights add nothing to debt, unrated mornings
nothing to an average. Sleep is logged on the day you wake up.
"""
from datetime import date

from app.areas import last_n_dates
from app.sleep import MINUTES_A_DAY, _minutes, last_coffee

NOON = 12 * 60
MIN_RHYTHM_NIGHTS = 3      # bedtimes needed for drift, and nights for the morning summaries
MIN_REGULAR_PAIRS = 5      # nights in a row to compare before a regularity score
YEAR_NIGHTS = 53 * 7       # the year grid: 53 full weeks, like the Focus stats one
MIN_MONTH_NIGHTS = 10      # a month needs this many nights logged to be the best one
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


def regularity(nights: list[dict]) -> dict | None:
    """{"score", "apart", "pairs"}: how steady your sleep and wake times are, or None.

    Every night is laid over the night before it, and the minutes when you were asleep on one
    but awake on the other are counted (the idea behind the Sleep Regularity Index). 100 is the
    same times every night; an hour later to bed and an hour later up costs about 17 points.
    apart: about how many minutes the times move from one night to the next.
    """
    spans = {d["date"]: (_after_noon(d["bedtime"]), (_minutes(d["wake_time"]) - _minutes(d["bedtime"])) % MINUTES_A_DAY)
             for d in nights if d.get("bedtime") and d.get("wake_time")}
    gaps = []
    for key, (start, length) in spans.items():
        before = spans.get(last_n_dates(key, 2)[0])
        if before is None:
            continue
        overlap = max(0, min(start + length, sum(before)) - max(start, before[0]))
        gaps.append(length + before[1] - 2 * overlap)
    if len(gaps) < MIN_REGULAR_PAIRS:
        return None
    mean = sum(gaps) / len(gaps)
    return {"score": max(0, round(100 - 200 * mean / MINUTES_A_DAY)), "apart": round(mean / 2), "pairs": len(gaps)}


def year_of_nights(days: list[dict], today: str, target: float) -> dict:
    """{"nights", "total", "best"}: the hours of every night for 53 weeks (None is a gap), how
    many nights were ever logged, and the month that reached the target most often."""
    hours = {d["date"]: d["sleep_hours"] for d in days if d.get("sleep_hours") is not None and d["date"] <= today}
    months: dict[str, list[bool]] = {}
    for key, h in hours.items():
        months.setdefault(key[:7], []).append(h >= target)
    ranked = [(sum(hits) / len(hits), sum(hits), key) for key, hits in months.items()
              if len(hits) >= MIN_MONTH_NIGHTS and any(hits)]
    best = None
    if ranked:
        _, hit, key = max(ranked)
        best = {"label": date.fromisoformat(key + "-01").strftime("%B %Y"), "hit": hit, "nights": len(months[key])}
    return {"nights": [{"date": k, "hours": hours.get(k)} for k in last_n_dates(today, YEAR_NIGHTS)],
            "total": len(hours), "target": target, "best": best}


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
    """"Last coffee by 14:30 to protect a 22:30 bedtime." (see sleep.last_coffee)."""
    return f"Last coffee by {last_coffee(bedtime)} to protect a {bedtime} bedtime."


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
