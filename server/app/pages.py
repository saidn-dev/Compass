"""What each module's own page shows under its numbers: a title and a few lines of text.

Sleep: the goal or schedule. Study: every goal with its countdown. Work: role,
goal, hours and this week's tip. The page shows these lines as they are.
Also the contributors: the bars that show what went into this week's score.
"""
from app.areas import TOP_LEVELS, area_score, area_value, effective_target, score_words
from app.brief import _fmt, expects_log, round_value
from app.models import Settings
from app.progress import goal_pace
from app.settings_rules import AREAS_BY_ID, target_for
from app.sleep import LATE_GRACE_MINUTES, minutes_late
from app.sleep_depth import caffeine_cutoff, hm, morning_lines, quality_average, regularity
from app.focus import duration_text
from app.study import days_left, goal_sessions, when_text
from app.tonight import tonight_bedtime
from app.work import week_hours, work_tip

# "This week" is kept for a calendar week (Focus stats, clients, the weekly plan); the modules'
# numbers always cover the last 7 days.
PERIODS = {"avg": "average a night", "sum": "last 7 days"}
DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


def _sleep(settings: Settings, window: list[dict]) -> dict:
    schedule = settings.sleep_schedule
    # The week's morning answers (time to fall asleep, waking refreshed) follow the plan.
    mornings = morning_lines(window)
    if schedule is None:
        hours = target_for(settings, "sleep").target
        return {"title": "Your goal", "lines": [f"{_fmt(hours)} h a night", *mornings]}
    # Late nights are the Bedtime ring's job; the schedule says the plan and the coffee cutoff.
    # The coffee line protects tonight's bedtime, which short nights or a plan may have moved.
    return {"title": "Your schedule",
            "lines": [f"In bed {schedule.bedtime} · Up {schedule.wake_time}",
                      caffeine_cutoff(tonight_bedtime(settings, window)[0]), *mornings]}


def _sessions_text(minutes: int, count: int, hours: float | None) -> str:
    """"8 sessions · 3 h 20 min of 40 h", "1 session · 25 min" or "No sessions yet"."""
    if count == 0:
        return "No sessions yet"
    total = duration_text(minutes) + (f" of {_fmt(hours)} h" if hours else "")
    return f"{count} session{'' if count == 1 else 's'} · {total}"


def _study(settings: Settings, today: str, days: list[dict], plan: dict | None = None) -> dict:
    """Each goal with its countdown and hours, then its pace line when it has one.

    "goals" carries the same goals for the page to draw: the countdown, the session total
    (sessions whose task is the goal's name), the pace line, today's share of the exam plan
    and the steps.
    """
    shares = {p["name"]: p for p in (plan or {}).get("items", [])}
    lines, goals = [], []
    for i, g in enumerate(settings.study_goals):
        parts = [g.name]
        if g.date:
            parts.append(when_text(days_left(g.date, today)))
        if g.hours:
            parts.append(f"{_fmt(g.hours)} h")
        lines.append(" · ".join(parts))
        pace = goal_pace(g, days, today)
        if pace:
            lines.append(pace)
        minutes, count = goal_sessions(g.name, days)
        done = sum(s.done for s in g.steps)
        goals.append({
            "index": i,
            "name": g.name,
            "when": when_text(days_left(g.date, today)) if g.date else None,
            "sessions": _sessions_text(minutes, count, g.hours),
            "pace": pace,
            "plan": shares.get(g.name),
            "steps": [s.model_dump() for s in g.steps],
            "steps_text": f"{done} of {len(g.steps)} steps done" if g.steps else None,
        })
    return {"title": "Your goals", "lines": lines or ["No study goals yet."], "goals": goals}


def work_days_text(days: list[int]) -> str:
    """[0, 1, 2, 3, 4] -> "Mon to Fri"; days that aren't one run -> "Mon, Wed, Fri"."""
    days = sorted(days)
    one_run = len(days) >= 2 and days[-1] - days[0] == len(days) - 1
    if one_run:
        return f"{DAY_NAMES[days[0]]} to {DAY_NAMES[days[-1]]}"
    return ", ".join(DAY_NAMES[d] for d in days)


def _work(settings: Settings) -> dict:
    """The profile as lines. With goal steps, "steps" carries them for the page to draw as
    checkboxes right after the goal's line ("after" is that line's index)."""
    profile = settings.work
    target = target_for(settings, "work")
    lines, steps = [], None
    if profile.role:
        lines.append(profile.role)
    if profile.goal:
        lines.append(f"Goal: {profile.goal}")
        if profile.goal_steps:
            done = sum(s.done for s in profile.goal_steps)
            steps = {"after": len(lines) - 1, "text": f"{done} of {len(profile.goal_steps)} steps done",
                     "items": [s.model_dump() for s in profile.goal_steps]}
    if profile.schedule:
        s = profile.schedule
        lines.append(f"{work_days_text(s.days)}, {s.start} to {s.end} · {_fmt(week_hours(s))} h a week")
    elif profile.hours_vary:
        lines.append(f"Hours vary · {_fmt(target.target)} h a week")
    lines.append(f"This week's tip: {work_tip(profile, target.mode)}")
    details = {"title": "Your work", "lines": lines}
    if steps:
        details["steps"] = steps
    return details


def module_details(area_id: str, settings: Settings, window: list[dict], today: str,
                   days: list[dict] | None = None, plan: dict | None = None) -> dict:
    """{"title", "lines"} for one module's page. window: the last 7 days, oldest first;
    days: every day saved, for the study goals' totals and pace; plan: today's exam plan."""
    if area_id == "sleep":
        return _sleep(settings, window)
    if area_id == "study":
        return _study(settings, today, days or window, plan)
    return _work(settings)


def _contributor(label: str, text: str, score: int | None, mode: str = "up") -> dict:
    return {"label": label, "text": text, "score": score, "level": score_words(score, mode)[0]}


# The Hours line reads "4 of 10 h in the last 7 days" or "6.5 of 7.5 h a night on average".
HOURS_PERIODS = {"avg": "a night on average", "sum": "in the last 7 days"}
LATE_NIGHTS_OK = 2  # 1-2 late nights is Ok, more is Too much


# Bedtime has its own words: none late is On time, 1-2 late nights Ok, more Late.
BEDTIME_WORDS = {100: "On time", 85: "Ok", 50: "Late"}


def _late_nights_score(late: int) -> int:
    """Bedtime is a limit: no late nights is On time (100), 1-2 Ok (85), 3 or more Late (50)."""
    if late == 0:
        return 100
    return 85 if late <= LATE_NIGHTS_OK else 50


def module_contributors(area_id: str, settings: Settings, window: list[dict],
                        nights: list[dict] | None = None) -> list[dict]:
    """The bars under a module's score: what went into the last 7 days' number.

    Hours (the value against its target), Bedtime (for a sleep schedule: nights in bed on
    time), Quality and Regularity (Sleep) and Logging (how many of the days that ask for a log
    have one). nights: the last two weeks, for Regularity.
    """
    area = AREAS_BY_ID[area_id]
    target = target_for(settings, area_id)
    value = area_value(area, window)
    if value is None:
        hours = _contributor("Hours", "Not logged", None, target.mode)
    else:
        shown = round_value(area, value)
        goal = effective_target(area, target.target, window)
        hours = _contributor("Hours", f"{_fmt(shown)} of {_fmt(goal)} {area.unit} {HOURS_PERIODS[area.aggregate]}",
                             area_score(shown, goal, target.mode), target.mode)
    rows = [hours]

    if area_id == "sleep" and settings.sleep_schedule is not None:
        planned = settings.sleep_schedule.bedtime
        bedtimes = [d["bedtime"] for d in window if d.get("bedtime")]
        if bedtimes:
            on_time = sum(minutes_late(b, planned) <= LATE_GRACE_MINUTES for b in bedtimes)
            score = _late_nights_score(len(bedtimes) - on_time)
            rows.append({**_contributor("Bedtime", f"{on_time} of {len(bedtimes)} nights on time", score, "limit"),
                         "level": BEDTIME_WORDS[score]})
        else:
            rows.append(_contributor("Bedtime", "No bedtimes logged", None, "limit"))
    if area_id == "sleep":
        # The morning rating, 1-5: 4.0 of 5 scores 80. Unrated mornings count for nothing.
        quality = quality_average(window)
        rows.append(_contributor("Quality", "Not rated", None) if quality is None
                    else _contributor("Quality", f"{_fmt(quality)} of 5 on average", area_score(quality, 5, "up")))
        steady = regularity(nights or [])
        rows.append(_contributor("Regularity", "Needs 6 nights in a row with both times", None) if steady is None
                    else _contributor("Regularity", f"Bed and wake times about {hm(steady['apart'])} apart from night to night",
                                      steady["score"]))

    # A blank isn't a missed day when nothing was asked for: today (still open), a rest day, or
    # a day off in the work schedule.
    today = window[-1]["date"]
    logged = sum(d.get(area.field) is not None for d in window)
    expected = logged + sum(d.get(area.field) is None and expects_log(area, d, settings, today) for d in window)
    share = round(logged / expected * 100) if expected else None
    rows.append(_contributor("Logging", f"{logged} of {expected} days", share))
    return rows


def top_reason(contributors: list[dict]) -> str | None:
    """"Mostly hours: 4 of 10 h in the last 7 days": the weakest contributor below the top level, or None."""
    # Bedtime's own top word ("On time") counts as the top level too.
    top = (*TOP_LEVELS, BEDTIME_WORDS[100])
    below = [c for c in contributors if c["score"] is not None and c["level"] not in top]
    if not below:
        return None
    weakest = min(below, key=lambda c: c["score"])
    return f"Mostly {weakest['label'].lower()}: {weakest['text']}"
