"""Everything the dashboard shows for one day: brief, area cards, habit grid.

The Study card also carries the nearest study goal, and the Work card its role and goal line.
For the module pages it also returns the 7 dates, and each area's period words and details lines.
Each area has a 0-100 score with its words (bands for a target, Great / Ok / Too much for a limit),
its contributors and the top reason (the weakest contributor). The top-level score is their average,
and its reason names the weakest area.
Rest days lower a weekly target. `days` holds every saved day: the extra ones feed each area's
history, the study goals' totals, the year of nights and the clients' hours.

Recomputed on every request, so it is live as you log.
"""
from app.areas import (
    TOP_LEVELS, area_progress, area_score, area_value, effective_target, last_n_dates, score_words, trend,
)
from app.balance import work_balance
from app.baseline import learning_day, learning_text, usual
from app.brief import build_brief, round_value
from app.clients import client_hours
from app.energy import energy_forecast
from app.exam_plan import study_plan
from app.focus import focus_summary, only_modules
from app.grades import standing
from app.insights import build_history, carry_over, open_tasks, sleep_patterns
from app.lists import habit_completion, is_logged
from app.models import TAGS, Settings, normalize_day
from app.pages import PERIODS, module_contributors, module_details, top_reason
from app.review import review_list
from app.settings_rules import AREAS_BY_ID, target_for
from app.sleep import USUAL_NIGHTS, usual_times
from app.sleep_depth import bedtime_drift, debt_text, sleep_debt, social_jetlag, year_of_nights
from app.study import card_goal
from app.study_hours import best_hours
from app.tonight import bedtime_guidance, plan_offer, plan_progress, tonight_bedtime
from app.week_plan import week_plan
from app.work import work_card

DEBT_NIGHTS = 14    # sleep debt, regularity and the Nights chart: the last two weeks of nights
JETLAG_NIGHTS = 28  # weekend drift needs a few weekends


def _maybe_round(value: float | None) -> float | None:
    return None if value is None else round(value, 1)


def _overall_reason(areas: list[dict]) -> str | None:
    """"Mostly Study: 4 of 10 h in the last 7 days": the lowest-scoring area below the top level, or None."""
    below = [a for a in areas if a["score"] is not None and a["score_label"] not in TOP_LEVELS]
    if not below:
        return None
    weakest = min(below, key=lambda a: a["score"])
    return f"Mostly {weakest['label']}: {weakest['contributors'][0]['text']}"


def build_dashboard(days: list[dict], settings: Settings, today: str) -> dict:
    dates = last_n_dates(today, 7)
    by_date = {d["date"]: d for d in days}
    window = [by_date.get(k) or normalize_day({}, k) for k in dates]
    # Sleep is logged on the day you wake, so today's log is last night.
    fortnight = [by_date.get(k) or normalize_day({}, k) for k in last_n_dates(today, DEBT_NIGHTS)]
    plan = study_plan(settings, days, today)
    review = review_list(settings.study_goals, today) if "study" in settings.modules else None
    # The first 14 days after the first log: learning your rhythm, no usual range yet.
    learning = learning_day(days, today)

    areas = []
    for area_id in settings.modules:
        area = AREAS_BY_ID[area_id]
        t = target_for(settings, area_id)
        raw = area_value(area, window)
        value = None if raw is None else round_value(area, raw)
        series = [d[area.field] for d in window]
        target = effective_target(area, t.target, window)
        score = area_score(value, target, t.mode)
        label, headline = score_words(score, t.mode)
        contributors = module_contributors(area.id, settings, window, fortnight)
        entry = {
            "id": area.id,
            "label": area.label,
            "unit": area.unit,
            "value": value,
            "target": target,
            "mode": t.mode,
            "progress": _maybe_round(area_progress(value, target, t.mode)),
            "trend": trend(series),
            "series": series,
            "period": PERIODS[area.aggregate],
            "details": module_details(area.id, settings, window, today, days, plan),
            "score": score,
            "score_label": label,
            "headline": headline,
            "contributors": contributors,
            "reason": top_reason(contributors),
            # For the week's bars: where one day's share of the target sits.
            "daily_target": t.target if area.aggregate == "avg" else round(t.target / len(dates), 2),
            "rest_days": sum(d["rest"] for d in window) if area.aggregate == "sum" else 0,
            # The last 12 weeks, with the target a full week is measured against.
            "history": build_history(area, by_date, today),
            "weekly_target": t.target,
            # Your last 14 days against your usual range, after the learning period.
            "usual": None if learning else usual(area, by_date, today),
            "learning": learning_text(learning) if learning else None,
        }
        if learning and value is not None:
            entry["headline"] = "Learning your rhythm"
        if area.id == "sleep":
            # Only a moved bedtime: the plain "aim for 23:00" repeats the schedule line.
            guidance = bedtime_guidance(settings, window)
            if guidance and guidance != f"Tonight: aim to be in bed by {settings.sleep_schedule.bedtime}.":
                entry["guidance"] = guidance
            # The log card's chips: your usual bed and wake times over the 14 nights before today.
            schedule = settings.sleep_schedule
            if schedule is not None:
                # The time the wind-down reminder counts to (web/js/winddown.js).
                entry["tonight_bedtime"] = tonight_bedtime(settings, window)[0]
                earlier = set(last_n_dates(today, USUAL_NIGHTS + 1)[:-1])
                entry["usual_times"] = usual_times(days, earlier, schedule.bedtime, schedule.wake_time)
            debt = sleep_debt(fortnight, t.target)
            entry["debt"] = {**debt, "text": debt_text(debt["minutes"], debt["nights"])} if debt else None
            # Every night of the two weeks, oldest first; one without both times is a gap.
            entry["nights"] = [{"date": d["date"], "bedtime": d["bedtime"] if d["wake_time"] else None,
                                "wake_time": d["wake_time"] if d["bedtime"] else None} for d in fortnight]
            month = [by_date.get(k) or normalize_day({}, k) for k in last_n_dates(today, JETLAG_NIGHTS)]
            entry["rhythm"] = {"drift": bedtime_drift(window), "jetlag": social_jetlag(month)}
            entry["sleep_patterns"] = sleep_patterns(days, today)
            entry["energy"] = energy_forecast(settings, by_date, today, debt)
            entry["plan"] = plan_progress(settings, by_date, today, debt)
            entry["plan_offer"] = plan_offer(settings, window, debt)
            entry["year"] = year_of_nights(days, today, t.target)
        if area.id == "study":
            entry["goal"] = card_goal(settings.study_goals, today)
            entry["review"] = review
            entry["best_hours"] = best_hours(days, today)
            entry["courses"] = [standing(c) for c in settings.courses]
        if area.id == "work":
            entry["goal"] = work_card(settings.work)
            entry["week_plan"] = week_plan(by_date, today)
            entry["clients"] = client_hours(settings, days, today)
            entry["balance"] = work_balance(settings, by_date, today)
        areas.append(entry)

    scores = [a["score"] for a in areas if a["score"] is not None]
    overall = round(sum(scores) / len(scores)) if scores else None
    overall_label, overall_headline = score_words(overall)
    overall_reason = _overall_reason(areas)

    habits = [h.model_dump() for h in settings.habits]
    grid = [
        {
            "id": h["id"],
            "name": h["name"],
            "days": [
                {"date": d["date"], "done": (d["habits"].get(h["id"]) is True) if is_logged(d) else None}
                for d in window
            ],
        }
        for h in habits
    ]
    return {
        "date": today,
        "dates": dates,
        "score": {"value": overall, "label": overall_label, "headline": overall_headline,
                  "reason": overall_reason},
        "learning": None if learning is None else {"day": learning, "text": learning_text(learning)},
        "brief": build_brief(window, settings, today, plan),
        "areas": areas,
        "carry_over": carry_over(by_date, today),
        "open_tasks": open_tasks(by_date, today),
        "focus": focus_summary(only_modules(window, settings.modules), today),
        # Today's share of each dated study goal, and how many topics are due.
        "study_plan": plan,
        "reviews_due": len(review["due"]) if review else 0,
        "tags": [{"id": tag, "label": label} for tag, label in TAGS.items()],
        "habits": {"grid": grid, "completion": _maybe_round(habit_completion(window, habits))},
    }
