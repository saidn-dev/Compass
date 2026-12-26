"""Looking back: patterns, streaks, the weekly review, 12 weeks of history.

Also two small helpers for today: yesterday's unfinished tasks and the open ones before that.
Everything is worked out from the days you logged; "today" always comes from the caller.
"""
from datetime import date, timedelta

from app.areas import Area, area_score, area_value, effective_target, last_n_dates, score_words
from app.brief import _fmt, round_value
from app.focus import duration_text, focus_review_row, only_modules
from app.lists import habit_completion
from app.models import TAGS, Settings
from app.progress import focus_report
from app.settings_rules import AREAS_BY_ID, target_for
from app.sleep import LATE_GRACE_MINUTES, minutes_late
from app.week_plan import outcomes_row

PATTERN_DAYS = 28          # patterns look at the last 4 weeks
MIN_PATTERN_DAYS = 3       # days needed on each side of a comparison
MIN_PATTERN_DIFFERENCE = 0.15
MAX_PATTERNS = 5
HISTORY_WEEKS = 12

def _short_date(date_key: str) -> str:
    """"2026-11-07" -> "7 Nov"."""
    d = date.fromisoformat(date_key)
    return f"{d.day} {d.strftime('%b')}"


def _mean(values: list[float]) -> float:
    return sum(values) / len(values)


# --- patterns ---

def _compare(days: list[dict], in_group, field: str) -> tuple[float, float, int, int] | None:
    """Average of field on days in the group and on the other days, or None if too few days."""
    inside = [d[field] for d in days if in_group(d) is True and d.get(field) is not None]
    outside = [d[field] for d in days if in_group(d) is False and d.get(field) is not None]
    if len(inside) < MIN_PATTERN_DAYS or len(outside) < MIN_PATTERN_DAYS:
        return None
    a, b = round(_mean(inside), 1), round(_mean(outside), 1)
    if max(a, b) <= 0 or abs(a - b) / max(a, b) < MIN_PATTERN_DIFFERENCE:
        return None
    return a, b, len(inside), len(outside)


def find_patterns(days: list[dict], settings: Settings, today: str) -> list[dict]:
    """The last 4 weeks' patterns as comparison bars: days after enough sleep or with a tag
    against the other days. Needs 3 days on each side and a difference of 15% or more. A tag is
    set against the night after it, never the one before: those are sleep_patterns, on Sleep.
    """
    window = set(last_n_dates(today, PATTERN_DAYS))
    recent = [d for d in days if d["date"] in window]
    modules = settings.modules

    groups = []  # (bar title, the test for a day, the area the group is about)
    if "sleep" in modules:
        enough = target_for(settings, "sleep").target

        def slept_enough(d, enough=enough):
            return None if d.get("sleep_hours") is None else d["sleep_hours"] >= enough

        groups.append((f"{_fmt(enough)}+ h of sleep", slept_enough, "sleep"))
    for tag, label in TAGS.items():
        groups.append((label, lambda d, tag=tag: tag in d.get("tags", []), None))

    found = []
    for title, in_group, about in groups:
        for area_id in modules:
            if area_id == about or area_id == "sleep":
                continue
            area = AREAS_BY_ID[area_id]
            result = _compare(recent, in_group, area.field)
            if result:
                found.append(_pattern(title, area_id, area.unit, result, "days"))
        result = _compare(recent, in_group, "mood")
        if result:
            found.append(_pattern(title, "mood", "of 5", result, "days", 5))

    found.sort(key=lambda p: -abs(p["with"] - p["without"]) / max(p["with"], p["without"]))
    return found[:MAX_PATTERNS]

MAX_SLEEP_PATTERNS = 3


def _pattern(title: str, measure: str, unit: str, result: tuple[float, float, int, int], count: str,
             top: float | None = None) -> dict:
    """One comparison for the page's two bars. result: from _compare; count: "days" or "nights";
    top: what a full bar stands for (the larger of the two when not given)."""
    a, b, n_a, n_b = result
    return {"title": title, "measure": measure, "unit": unit, "with": a, "without": b,
            "n_with": n_a, "n_without": n_b, "count": count, "max": top or max(a, b)}


def sleep_patterns(days: list[dict], today: str) -> list[dict]:
    """The Sleep page's "What moves your sleep": at most 3, the biggest difference first.

    Sleep is logged on the day you wake up, so a tag on one day is matched with the night
    that follows it (the next day's sleep). Compares hours and the 1-5 rating over the last
    4 weeks, with the same gates as find_patterns.
    """
    by_date = {d["date"]: d for d in days}
    pairs = []  # the day's tags with the next night's sleep
    for key in last_n_dates(today, PATTERN_DAYS + 1)[:-1]:
        after = by_date.get((date.fromisoformat(key) + timedelta(days=1)).isoformat(), {})
        pairs.append({"tags": by_date.get(key, {}).get("tags", []),
                      "sleep_hours": after.get("sleep_hours"), "sleep_quality": after.get("sleep_quality")})

    found = []
    for tag, label in TAGS.items():
        def tagged(d, tag=tag):
            return tag in d["tags"]

        for field, measure, unit, top in (("sleep_hours", "sleep", "h", None),
                                          ("sleep_quality", "sleep rating", "of 5", 5)):
            result = _compare(pairs, tagged, field)
            if result:
                found.append(_pattern(label, measure, unit, result, "nights", top))

    found.sort(key=lambda p: -abs(p["with"] - p["without"]) / max(p["with"], p["without"]))
    return found[:MAX_SLEEP_PATTERNS]


# --- streaks ---

def _days(n: int) -> str:
    return f"{n} day{'' if n == 1 else 's'}"


def _streak(label: str, flags: list[bool], skipped: list[bool]) -> dict:
    """A graded streak. flags: one per day, newest first (True = done); skipped: rest or pause days.

    A skipped day that isn't done neither counts nor breaks the streak. One missed day makes the
    streak fade; doing it the next day revives it. Two missed days in a row end it.
    Today not done yet is never a miss. States: lit (done today), flicker (alive, today still to
    do), fade (missed the last day, revive it today), out (no streak).
    """
    oldest_first = list(zip(reversed(flags), reversed(skipped)))
    pending = bool(oldest_first) and not oldest_first[-1][0]
    if pending:
        oldest_first = oldest_first[:-1]

    run = best = revived = misses = 0
    for done, skip in oldest_first:
        if done:
            if misses == 1 and run > 0:
                revived += 1
            run, misses = run + 1, 0
        elif not skip:
            misses += 1
            if misses >= 2:
                run, revived = 0, 0
        best = max(best, run)

    if run == 0:
        state = "out"
    elif not pending:
        state = "lit"
    else:
        state = "flicker" if misses == 0 else "fade"

    if state == "lit":
        text = f"{_days(run)} · lit"
    elif state == "flicker":
        text = f"{_days(run)} · do it today to keep it lit"
    elif state == "fade":
        text = f"Fading · do it today to revive {_days(run)}"
    else:
        text = "Start again today" if best else "No streak yet"
    if revived and state in ("lit", "flicker"):
        text += f" · revived {revived} time{'' if revived == 1 else 's'}"
    return {"label": label, "days": run, "best": best, "state": state, "revived": revived, "text": text}


def shielded(date_key: str, settings: Settings) -> str | None:
    """The reason ("holiday" or "exam") if a streak pause covers that date, else None."""
    for shield in settings.shields:
        if shield.start <= date_key <= shield.end:
            return shield.reason
    return None


SHIELD_WORDS = {"holiday": "Holiday", "exam": "Exam period"}


def active_shield(settings: Settings, today: str) -> dict | None:
    """The pause covering today: {"reason", "end", "text"}, or None."""
    for shield in settings.shields:
        if shield.start <= today <= shield.end:
            return {"reason": shield.reason, "start": shield.start, "end": shield.end,
                    "text": f"{SHIELD_WORDS[shield.reason]}: streaks paused until {_short_date(shield.end)}."}
    return None


def find_streaks(days: list[dict], settings: Settings, today: str) -> list[dict]:
    """Days in a row: logging any module, in bed on time (with a schedule), each habit.

    Rest days and paused days (a holiday or exam shield) are skipped when nothing was done.
    """
    by_date = {d["date"]: d for d in days}
    if by_date:
        span = (date.fromisoformat(today) - date.fromisoformat(min(by_date))).days + 1
    else:
        span = 1
    keys = list(reversed(last_n_dates(today, max(span, 1))))
    newest_first = [by_date.get(k, {}) for k in keys]
    skipped = [d.get("rest") is True or shielded(k, settings) is not None for k, d in zip(keys, newest_first)]

    fields = [AREAS_BY_ID[m].field for m in settings.modules]
    streaks = [_streak("Logging", [any(d.get(f) is not None for f in fields) for d in newest_first], skipped)]

    if settings.sleep_schedule is not None and "sleep" in settings.modules:
        planned = settings.sleep_schedule.bedtime
        on_time = [bool(d.get("bedtime")) and minutes_late(d["bedtime"], planned) <= LATE_GRACE_MINUTES
                   for d in newest_first]
        streaks.append(_streak("Bedtime on time", on_time, skipped))

    for habit in settings.habits:
        streaks.append(_streak(habit.name, [d.get("habits", {}).get(habit.id) is True for d in newest_first],
                               skipped))
    return streaks


# --- weekly review ---

def _week_numbers(area: Area, settings: Settings, window: list[dict]) -> tuple[float | None, int | None]:
    """An area's value and score for one week."""
    raw = area_value(area, window)
    if raw is None:
        return None, None
    value = round_value(area, raw)
    t = target_for(settings, area.id)
    return value, area_score(value, effective_target(area, t.target, window), t.mode)


def _overall(scores: list[int | None]) -> int | None:
    present = [s for s in scores if s is not None]
    return round(sum(present) / len(present)) if present else None


def _change(now: float, before: float | None, unit: str = "") -> str | None:
    """"up from 6 h", "down from 6 h", "same as the week before", or None with nothing before."""
    if before is None:
        return None
    if now == before:
        return "same as the week before"
    return f"{'up' if now > before else 'down'} from {_fmt(before)}{unit}"


def build_review(days: list[dict], settings: Settings, today: str) -> dict:
    """The last 7 days against the 7 before: each module's value and score, plus rows for habits,
    tasks, focus sessions, weekly outcomes and mood."""
    dates = last_n_dates(today, 14)
    by_date = {d["date"]: d for d in days}
    before = [by_date.get(k, {"date": k}) for k in dates[:7]]
    week = [by_date.get(k, {"date": k}) for k in dates[7:]]

    modules = []
    for area_id in settings.modules:
        area = AREAS_BY_ID[area_id]
        value, score = _week_numbers(area, settings, week)
        previous, previous_score = _week_numbers(area, settings, before)
        change = None if value is None else _change(value, previous, f" {area.unit}")
        modules.append({"id": area.id, "label": area.label, "value": value, "unit": area.unit,
                        "period": "average a night" if area.aggregate == "avg" else None,
                        "change": change, "score": score,
                        "score_label": score_words(score, target_for(settings, area_id).mode)[0],
                        "previous_score": previous_score})

    overall = _overall([m["score"] for m in modules])
    overall_before = _overall([m["previous_score"] for m in modules])
    label, headline = score_words(overall)
    if overall is None or overall_before is None:
        score_text = ""
    elif overall == overall_before:
        score_text = "Same as the week before."
    else:
        word = "Up" if overall > overall_before else "Down"
        score_text = f"{word} {abs(overall - overall_before)} from the week before."

    extras = []
    habits = [h.model_dump() for h in settings.habits]
    done = habit_completion([d for d in week if "habits" in d], habits)
    if done is not None:
        done_before = habit_completion([d for d in before if "habits" in d], habits)
        change = _change(round(done), None if done_before is None else round(done_before), "%")
        extras.append({"label": "Habits", "value": f"{round(done)}%", "note": change})
    tasks = [t for d in week for t in d.get("tasks", [])]
    if tasks:
        extras.append({"label": "Focus tasks", "value": f"{sum(t['done'] for t in tasks)} of {len(tasks)} done",
                       "note": None})
    # Sessions of a switched-off module are left out, as on the Focus page.
    focus = focus_review_row(only_modules(week, settings.modules), only_modules(before, settings.modules))
    if focus:
        extras.append(focus)
    outcomes = outcomes_row(by_date, today) if "work" in settings.modules else None
    if outcomes:
        extras.append(outcomes)
    moods = [d["mood"] for d in week if d.get("mood") is not None]
    if moods:
        moods_before = [d["mood"] for d in before if d.get("mood") is not None]
        now = round(_mean(moods), 1)
        change = _change(now, round(_mean(moods_before), 1) if moods_before else None)
        extras.append({"label": "Mood", "value": f"{_fmt(now)} out of 5", "note": change})

    return {
        "range": f"{_short_date(dates[7])} to {_short_date(dates[-1])}",
        "score": {"value": overall, "previous": overall_before, "label": label, "headline": headline,
                  "text": score_text},
        "modules": modules,
        "extras": extras,
    }

# --- the week's story ---

STORY_MIN_LOGGED = 4   # days with anything logged before a name is given to any of them
STORY_MIN_NIGHTS = 4
STORY_MIN_DAYS = 3     # finished days of work and study
STORY_MIN_MOODS = 4


def _story_day(settings: Settings, by_date: dict[str, dict], key: str) -> dict:
    """A day and the night before it (sleep is logged on the day you wake). None: not logged, or off."""
    d = by_date.get(key, {})
    on = settings.modules
    return {"date": key, "sleep": d.get("sleep_hours") if "sleep" in on else None,
            "study": d.get("study_hours") if "study" in on else None,
            "work": d.get("work_hours") if "work" in on else None,
            "mood": d.get("mood"), "rest": d.get("rest") is True}


def _effort(day: dict) -> float | None:
    """Study plus work, on days where either is logged."""
    logged = [h for h in (day["study"], day["work"]) if h is not None]
    return sum(logged) if logged else None


def _pick(pairs: list[tuple[str, float]], most: bool) -> tuple[str, float]:
    """The biggest or smallest (date, value). A tie goes to the later day."""
    best = max if most else min
    return best(reversed(pairs), key=lambda p: p[1])


def _night_beat(days: list[dict]) -> tuple[str, str, str, str] | None:
    """(id, date, label, value text) of the night that stands out, or None."""
    nights = [(d["date"], d["sleep"]) for d in days if d["sleep"] is not None]
    if len(nights) < STORY_MIN_NIGHTS:
        return None
    mean = _mean([v for _, v in nights])
    for most, label in ((False, "Shortest night"), (True, "Longest night")):
        key, hours = _pick(nights, most)
        if abs(hours - mean) >= 1 - 1e-9:
            return "night", key, label, duration_text(hours * 60)
    return None


def _day_beat(days: list[dict]) -> tuple[str, str, str, str] | None:
    """The fullest day before today (today isn't over), when it is well over the others."""
    done = [(d["date"], _effort(d)) for d in days[:-1] if _effort(d) is not None]
    if len(done) < STORY_MIN_DAYS:
        return None
    key, hours = _pick(done, True)
    if not hours or hours < 1.25 * _mean([v for _, v in done]) - 1e-9:
        return None
    return "day", key, "Fullest day", duration_text(hours * 60)


def _mood_beat(days: list[dict]) -> tuple[str, str, str, str] | None:
    moods = [(d["date"], d["mood"]) for d in days if d["mood"] is not None]
    if len(moods) < STORY_MIN_MOODS:
        return None
    mean = _mean([v for _, v in moods])
    for most, label in ((False, "Lowest mood"), (True, "Best mood")):
        key, mood = _pick(moods, most)
        if abs(mood - mean) >= 1 - 1e-9:
            return "mood", key, label, f"{mood} of 5"
    return None


def _headline(days: list[dict], beats: dict[str, tuple[str, str]]) -> str:
    """The first that is true. beats: id -> (date, label). "Before" and "after", never "because"."""
    night, night_label = beats.get("night", (None, ""))
    mood, mood_label = beats.get("mood", (None, ""))
    full = beats.get("day", (None, ""))[0]
    short = night if night_label == "Shortest night" else None
    long = night if night_label == "Longest night" else None
    finished = [(d["date"], _effort(d)) for d in days[:-1] if _effort(d) is not None and not d["rest"]]
    lightest = _pick(finished, False)[0] if finished else None
    after_full = (date.fromisoformat(full) + timedelta(days=1)).isoformat() if full else None
    if short and short == lightest:
        return "Your shortest night came before your lightest day."
    if short and short == mood and mood_label == "Lowest mood":
        return "Your lowest mood came after your shortest night."
    if short and short == after_full:
        return "Your shortest night came after your fullest day."
    if long and long == mood and mood_label == "Best mood":
        return "Your best mood came after your longest night."
    if long and long == full:
        return "Your fullest day came after your longest night."
    if not beats:
        return "A steady week, with no day far from the others."
    key, label = next(beats[i] for i in ("day", "night", "mood") if i in beats)
    return f"Your {label.lower()} was {date.fromisoformat(key):%A}."


def week_story(days: list[dict], settings: Settings, today: str) -> dict:
    """The last 7 days and the 7 before, day by day, with up to three of them named."""
    by_date = {d["date"]: d for d in days}
    rows = [_story_day(settings, by_date, k) for k in last_n_dates(today, 14)]
    before, week = rows[:7], rows[7:]
    logged = sum(any(d[f] is not None for f in ("sleep", "study", "work", "mood")) for d in week)
    found = []
    if logged >= STORY_MIN_LOGGED:
        found = [b for b in (_night_beat(week), _day_beat(week), _mood_beat(week)) if b]
        headline = _headline(week, {i: (key, label) for i, key, label, _ in found})
    else:
        headline = f"The story starts after {STORY_MIN_LOGGED} logged days."
    return {
        "days": week, "before": before, "logged": logged, "headline": headline,
        "sleep_target": target_for(settings, "sleep").target if "sleep" in settings.modules else None,
        "beats": [{"id": i, "date": key, "label": label, "text": f"{date.fromisoformat(key):%a} {_short_date(key)}, {value}"}
                  for i, key, label, value in found],
    }


def build_insights(days: list[dict], settings: Settings, today: str) -> dict:
    return {
        "date": today,
        "review": build_review(days, settings, today),
        "story": week_story(days, settings, today),
        "patterns": find_patterns(days, settings, today),
        "streaks": find_streaks(days, settings, today),
        "shield": active_shield(settings, today),
        "focus_report": focus_report(days, settings, today),
    }


# --- history ---

def build_history(area: Area, by_date: dict[str, dict], today: str) -> list[dict]:
    """The area's value for each of the last 12 weeks, oldest first. Each week ends on today's weekday."""
    dates = last_n_dates(today, HISTORY_WEEKS * 7)
    weeks = []
    for start in range(0, len(dates), 7):
        chunk = dates[start:start + 7]
        raw = area_value(area, [by_date.get(k, {}) for k in chunk])
        weeks.append({"label": _short_date(chunk[0]), "value": None if raw is None else round_value(area, raw)})
    return weeks


# --- today ---

def carry_over(by_date: dict[str, dict], today: str) -> list[dict]:
    """Yesterday's unfinished focus tasks that aren't planned today.

    Each is {"text"} plus its "area" (study or work) when it had one.
    """
    yesterday = (date.fromisoformat(today) - timedelta(days=1)).isoformat()
    # Case is ignored, as in Home's task search.
    planned = {t["text"].lower() for t in by_date.get(today, {}).get("tasks", [])}
    undone = [t for t in by_date.get(yesterday, {}).get("tasks", []) if not t["done"]]
    carried = [{"text": t["text"], **({"area": t["area"]} if t.get("area") else {})} for t in undone]
    return [t for t in carried if t["text"].lower() not in planned]


def open_tasks(by_date: dict[str, dict], today: str) -> list[dict]:
    """The last 12 weeks' unfinished focus tasks, newest first, for Home's task search.

    A task is left out once the same name was finished on a later day or is planned today.
    Each is {"text"} plus its "area" when it had one.
    """
    planned = {t["text"].lower() for t in by_date.get(today, {}).get("tasks", [])}
    seen: set[str] = set()
    found = []
    first = last_n_dates(today, HISTORY_WEEKS * 7)[0]
    for key in sorted((k for k in by_date if first <= k < today), reverse=True):
        for t in by_date[key].get("tasks", []):
            name = t["text"].lower()
            if name in seen or name in planned:
                continue
            seen.add(name)  # the newest entry decides: finished there means it's done
            if not t["done"]:
                found.append({"text": t["text"], **({"area": t["area"]} if t.get("area") else {})})
    return found
