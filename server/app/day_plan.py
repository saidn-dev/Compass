"""The day plan: where today's study minutes go in the day.

The exam plan says how many minutes each goal still needs today; this one says when to
do them. Work hours and fixed times in the week are kept out with a little room around
them, the hour after waking and the hour before bed are left alone, and each session
lands where the hours you study best (or the energy peaks) are and the afternoon dip
is not. Nothing is saved and no clock is read: a session logged partway through the
morning just shrinks what is left to place.
"""
import math
from datetime import date, timedelta

from app.areas import last_n_dates
from app.energy import MIN_WINDOW_MINUTES, WINDOWS, WIND_DOWN_MINUTES, wake_up
from app.exam_plan import MAX_SHARE_MINUTES, _day_text, goal_minutes, study_plan
from app.focus import duration_text
from app.models import Settings
from app.settings_rules import target_for
from app.sleep import MINUTES_A_DAY, _clock, _minutes
from app.study import days_left
from app.study_hours import BLOCK_HOURS, best_hours
from app.tonight import tonight_bedtime

STEP_MINUTES = 5           # session starts are tried on the 5-minute marks
SESSION_MINUTES = 50        # a full session
MIN_SESSION_MINUTES = 25    # never shorter, even when only this much is left
GAP_MINUTES = 10            # kept between two sessions
BUFFER_MINUTES = 15         # kept around work hours and fixed times
EDGE_MINUTES = 60           # the hour after waking and the hour before bed
MIN_FREE_MINUTES = 25       # a gap shorter than this is no place to study
ASSUMED = (8 * 60, 22 * 60, {})  # awake 08:00 to 22:00 without a wake-up time to go on


def day_plan(settings: Settings, days: list[dict], today: str, now: str | None = None) -> dict | None:
    """{"assumed", "wake", "bed", "free", "busy", "sessions", "unplaced", "warnings"} for
    today, or None with no modules picked. Without Study there are no sessions to place.

    wake, bed: the times the day runs between, None when they are assumed. free: the free minutes left in the day. busy: the work hours and fixed times with
    their real times. sessions: where the exam plan's minutes go, by start. unplaced:
    what did not fit. warnings: deadline_warnings below.
    """
    if not settings.modules:
        return None
    by_date = {d["date"]: d for d in days}
    found = _waking(settings, by_date, today)
    assumed = found is None
    wake, bed, windows = found or ASSUMED
    gaps, shown = _free_gaps(settings, today, wake, bed, now)
    preferred, dip = _preferred(settings, days, today, windows)
    pool = max(0, MAX_SHARE_MINUTES - _study_done(by_date.get(today, {})))
    items = (study_plan(settings, days, today) or {}).get("items", [])
    sessions, unplaced = _place(items, gaps, pool, preferred, dip)
    return {
        "assumed": assumed,
        "wake": None if assumed else _clock(wake),
        "bed": None if assumed else _clock(bed),
        "free": sum(end - begin for begin, end in gaps),
        "busy": [{"label": label, "start": _clock(begin), "end": _clock(end)}
                 for begin, end, label in shown],
        "sessions": [{"goal": goal, "start": _clock(begin), "end": _clock(end), "minutes": minutes}
                     for begin, end, goal, minutes in sorted(sessions, key=lambda s: s[0])],
        "unplaced": unplaced,
        "warnings": deadline_warnings(settings, days, today, now),
    }


def deadline_warnings(settings: Settings, days: list[dict], today: str,
                      now: str | None = None) -> list[dict]:
    """A warning for each study goal whose hours no longer fit in the free time before
    its date, soonest first.

    Goals are checked with running totals: the minutes still needed against the free
    minutes from today to the day before the date (the date itself only when it is
    today). Free means outside work hours and fixed times, at most 360 minutes a day.
    A rest day today gives none. Finished and past goals are skipped.
    """
    if "study" not in settings.modules:
        return []
    by_date = {d["date"]: d for d in days}
    now_free = _free_today(settings, by_date, today, now)
    week = _free_by_day(settings, by_date, today)
    warnings, needed = [], 0
    goals = sorted((g for g in settings.study_goals
                    if g.date and g.hours and days_left(g.date, today) >= 0), key=lambda g: g.date)
    for g in goals:
        still = round(g.hours * 60) - sum(goal_minutes(g.name, days).values())
        if still <= 0:
            continue
        needed += still
        weeks, extra = divmod(max(days_left(g.date, today) - 1, 0), 7)
        free = now_free + weeks * sum(week) + sum(week[:extra])
        if needed > free:
            warnings.append({"goal": g.name, "date": g.date, "short": needed - free,
                             "text": f"{g.name} needs {duration_text(needed - free)} more than "
                                     f"your free time before {_day_text(g.date)}."})
    return warnings


def _free_today(settings: Settings, by_date: dict[str, dict], today: str, now: str | None) -> int:
    """The minutes today can still take: its free time, up to what is left of the daily limit."""
    day = by_date.get(today, {})
    if day.get("rest") is True:
        return 0
    wake, bed, _ = _waking(settings, by_date, today) or ASSUMED
    return min(_free_minutes(settings, today, wake, bed, now), max(0, MAX_SHARE_MINUTES - _study_done(day)))


def _free_by_day(settings: Settings, by_date: dict[str, dict], today: str) -> list[int]:
    """The minutes each of the next 7 days can take, tomorrow first. Every week after is the same.
    Today's own wake-up is left out, so one late morning doesn't change the days to come."""
    before = {k: d for k, d in by_date.items() if k != today}
    wake, bed, _ = _waking(settings, before, today) or ASSUMED
    first = date.fromisoformat(today)
    return [min(_free_minutes(settings, (first + timedelta(days=n)).isoformat(), wake, bed), MAX_SHARE_MINUTES)
            for n in range(1, 8)]


def _free_minutes(settings: Settings, day: str, wake: int, bed: int, now: str | None = None) -> int:
    return sum(end - begin for begin, end in _free_gaps(settings, day, wake, bed, now)[0])


def _free_gaps(settings: Settings, day: str, wake: int, bed: int, now: str | None = None) -> tuple[list, list]:
    """(free gaps, blocks to show) for one day, from now on when now is given."""
    start = wake + EDGE_MINUTES
    if now is not None:
        start = max(start, _ceil5(_minutes(now)))
    shown, widened = _busy(settings, day, wake, bed)
    return _gaps(start, bed - EDGE_MINUTES, widened), shown


def _study_done(day: dict) -> int:
    """The study minutes already logged on this day."""
    return sum(s["minutes"] for s in day.get("sessions", []) if s.get("area") == "study")


def _waking(settings: Settings, by_date: dict[str, dict], today: str) -> tuple[int, int, dict] | None:
    """(wake, bed, energy windows) in minutes after midnight of today, or None when the
    hours have to be assumed.

    The wake-up time the energy forecast goes on, and bedtime worked out the same way
    it is there, so a bedtime on the other side of midnight sits past 1440. Without the
    Sleep module only the planned hours count, just as they are, and there is no forecast.
    """
    if "sleep" not in settings.modules:
        schedule = settings.sleep_schedule
        if schedule is None:
            return None
        wake, bed = _minutes(schedule.wake_time), _minutes(schedule.bedtime)
        return wake, wake + ((bed - wake) % MINUTES_A_DAY or MINUTES_A_DAY), {}
    found = wake_up(settings, by_date, today)
    if found is None:
        return None
    wake = _minutes(found[0])
    window = [by_date.get(k, {"date": k}) for k in last_n_dates(today, 7)]
    tonight = tonight_bedtime(settings, window)
    bed = _minutes(tonight[0]) if tonight else wake - round(target_for(settings, "sleep").target * 60)
    bed = wake + ((bed - wake) % MINUTES_A_DAY or MINUTES_A_DAY)
    return wake, bed, _energy_windows(wake, bed)


def _energy_windows(wake: int, bed: int) -> dict[str, tuple[int, int]]:
    """The energy forecast's peak, dip and second peak in minutes after midnight of
    today, whichever the time awake leaves room for."""
    down = bed - wake - WIND_DOWN_MINUTES
    return {name: (wake + start, wake + min(end, down)) for name, _, start, end in WINDOWS
            if min(end, down) - start >= MIN_WINDOW_MINUTES}


def _day_items(settings: Settings, weekday: int) -> list[tuple[str, str, str]]:
    """The work hours and fixed times of one weekday: (label, start, end)."""
    items = []
    if "work" in settings.modules and settings.work.schedule is not None:
        schedule = settings.work.schedule
        if weekday in schedule.days:
            items.append(("Work", schedule.start, schedule.end))
    items += [(c.name, c.start, c.end) for c in settings.commitments if weekday in c.days]
    return items


def _busy(settings: Settings, today: str, wake: int, bed: int) -> tuple[list[tuple], list[tuple]]:
    """Work hours and fixed times around today: (blocks to show, blocks to keep out).

    A block that runs past midnight also blocks the morning after, so yesterday's
    weekday is looked at, and tomorrow's too when bedtime is after midnight. The shown
    blocks are the ones that overlap the waking hours, with their real times; the kept
    ones are widened by BUFFER_MINUTES on both sides. All in minutes after midnight of
    today.
    """
    day = date.fromisoformat(today)
    shown, widened = [], []
    for off in ((-1, 0, 1) if bed > MINUTES_A_DAY else (-1, 0)):
        for label, start, end in _day_items(settings, (day + timedelta(days=off)).weekday()):
            begin = _minutes(start) + off * MINUTES_A_DAY
            finish = _minutes(end) + (off + (end < start)) * MINUTES_A_DAY
            if min(finish, bed) - max(begin, wake) > 0:
                shown.append((begin, finish, label))
            widened.append((begin - BUFFER_MINUTES, finish + BUFFER_MINUTES))
    return sorted(shown), widened


def _gaps(start: int, end: int, blocks: list[tuple[int, int]]) -> list[tuple[int, int]]:
    """The usable time without the widened blocks, as gaps of MIN_FREE_MINUTES or more."""
    gaps, cursor = [], start
    for begin, finish in sorted(blocks):
        if min(begin, end) - cursor >= MIN_FREE_MINUTES:
            gaps.append((cursor, min(begin, end)))
        cursor = max(cursor, finish)
    if end - cursor >= MIN_FREE_MINUTES:
        gaps.append((cursor, end))
    return gaps


FOCUS_TIMES = {"morning": (5 * 60, 12 * 60), "afternoon": (12 * 60, 17 * 60), "evening": (17 * 60, MINUTES_A_DAY)}


def _preferred(settings: Settings, days: list[dict], today: str,
               windows: dict[str, tuple[int, int]]) -> tuple[list[tuple[int, int]], list[tuple[int, int]]]:
    """(preferred, dip) windows in minutes after midnight: the hours you study best
    once they are known, else the part of the day they said they focus best, else the energy
    peaks; and the afternoon dip, unless they said afternoon."""
    dip = [windows["dip"]] if "dip" in windows else []
    best = best_hours(days, today)
    if best["locked"] and settings.work.focus in FOCUS_TIMES:
        return [FOCUS_TIMES[settings.work.focus]], [] if settings.work.focus == "afternoon" else dip
    if best["locked"]:
        return [windows[name] for name in ("peak", "second") if name in windows], dip
    start = _minutes(best["best"]["start"])
    return [(start, start + BLOCK_HOURS * 60)], dip


def _place(items: list[dict], gaps: list[tuple[int, int]], pool: int,
           preferred: list[tuple[int, int]], dip: list[tuple[int, int]]) -> tuple[list[tuple], int]:
    """The plan's items, in order, into sessions that fit the gaps: at most pool
    minutes placed in all. Returns (start, end, goal, minutes) rows and the minutes
    that did not fit. The last session of an item is what remains, rounded up to 5
    minutes, never under 25."""
    sessions, taken, unplaced = [], [], 0
    for item in items:
        left = item["left"]
        while left > 0:
            piece = min(SESSION_MINUTES, max(MIN_SESSION_MINUTES, _ceil5(left)), pool // STEP_MINUTES * STEP_MINUTES)
            length, start = _fit(piece, gaps, taken, preferred, dip)
            if start is None:
                break
            sessions.append((start, start + length, item["name"], length))
            taken.append((start, start + length))
            pool -= length
            left -= length
        unplaced += max(0, left)
    return sessions, unplaced


def _fit(piece: int, gaps: list[tuple[int, int]], taken: list[tuple[int, int]],
         preferred: list[tuple[int, int]], dip: list[tuple[int, int]]) -> tuple[int | None, int | None]:
    """One session's (length, start): the piece where it fits, else the longest that
    fits, in steps of 5 minutes down to MIN_SESSION_MINUTES."""
    for length in range(piece, MIN_SESSION_MINUTES - 1, -STEP_MINUTES):
        start = _best_start(length, gaps, taken, preferred, dip)
        if start is not None:
            return length, start
    return None, None


def _best_start(length: int, gaps: list[tuple[int, int]], taken: list[tuple[int, int]],
                preferred: list[tuple[int, int]], dip: list[tuple[int, int]]) -> int | None:
    """The 5-minute start with the most minutes inside the preferred windows and the
    fewest inside the dip, earliest on a tie, keeping GAP_MINUTES from every session."""
    best = None
    for gap_start, gap_end in gaps:
        for start in range(_ceil5(gap_start), gap_end - length + 1, STEP_MINUTES):
            end = start + length
            if any(start < finish + GAP_MINUTES and end > begin - GAP_MINUTES
                   for begin, finish in taken):
                continue
            score = _inside(start, end, preferred) - _inside(start, end, dip)
            if best is None or score > best[0]:
                best = (score, start)
    return None if best is None else best[1]


def _inside(start: int, end: int, windows: list[tuple[int, int]]) -> int:
    """The minutes of [start, end) that lie inside the windows."""
    return sum(max(0, min(end, finish) - max(start, begin)) for begin, finish in windows)


def _ceil5(minutes: int) -> int:
    """Rounded up to the next 5 minutes."""
    return math.ceil(minutes / STEP_MINUTES) * STEP_MINUTES
