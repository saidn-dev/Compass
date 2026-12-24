from datetime import date, timedelta

import pytest

from app.models import Settings, SleepSchedule, StudyGoal, Target, WorkProfile, WorkSchedule
from app.pages import module_details, top_reason, work_days_text

TODAY = "2026-11-12"
STOP = "This week's tip: Pick a time to stop work today and keep to it."


def dated(rows):
    """The rows as the days ending on TODAY, oldest first, as the dashboard sends them."""
    last = date.fromisoformat(TODAY)
    return [{"date": (last - timedelta(days=len(rows) - 1 - i)).isoformat(), **r} for i, r in enumerate(rows)]


def nights(*bedtimes):
    return dated([{"bedtime": b} for b in bedtimes])


def with_schedule():
    return Settings(modules=["sleep"], sleep_schedule=SleepSchedule(bedtime="22:30", wake_time="06:00"))


def work(target=16, mode="up", **profile):
    return Settings(modules=["work"], targets=[Target(area_id="work", target=target, mode=mode)],
                    work=WorkProfile(**profile))


def lines(details):
    """Study's and Work's rows as plain text, until they get labels of their own."""
    assert all(r["label"] == "" for r in details["rows"])
    return [r["value"] for r in details["rows"]]


WEEK = WorkSchedule(days=[0, 1, 2, 3, 4], start="09:00", end="17:00")


def test_sleep_goal():
    s = Settings(modules=["sleep"], targets=[Target(area_id="sleep", target=7.5, mode="up")])
    assert module_details("sleep", s, [], TODAY) == {
        "title": "Your goal", "rows": [{"label": "Target", "value": "7.5 h a night"}]}


def test_sleep_schedule_holds_the_plan_only():
    # Late nights are the Bedtime ring's job, the last coffee is the Tonight panel's.
    d = module_details("sleep", with_schedule(), nights("22:00", "22:15", "23:30", "23:45", "00:30"), TODAY)
    assert d == {"title": "Your schedule", "rows": [{"label": "Planned", "value": "22:30 to 06:00"}]}


def test_study_goals_in_saved_order():
    s = Settings(modules=["study"], study_goals=[
        StudyGoal(name="Exam", date="2026-11-24"), StudyGoal(name="Essay", date="2026-10-01"),
        StudyGoal(name="Thesis"), StudyGoal(name="Quiz", date="2026-11-12")])
    assert lines(module_details("study", s, [], TODAY)) == [
        "Exam · in 12 days", "Essay · date passed", "Thesis", "Quiz · today"]


def session(date, task, minutes, area="study"):
    return {"date": date, "sessions": [{"id": "s", "area": area, "task": task, "minutes": minutes,
                                        "ended_at": f"{date}T10:00:00"}]}


def test_study_goal_sessions_steps_and_countdown():
    s = Settings(modules=["study"], study_goals=[
        StudyGoal(name="Exam", date="2026-11-24", hours=40,
                  steps=[{"text": "Chapter 1", "done": True}, {"text": "Past paper"}]),
        StudyGoal(name="Essay")])
    days = [session("2026-11-10", "Exam", 50), session("2026-11-11", "Exam", 25),
            session("2026-11-11", "Essay", 25, area="work"), session("2026-11-12", "Other", 25)]
    exam, essay = module_details("study", s, [], TODAY, days)["goals"]
    assert exam["index"] == 0 and exam["when"] == "in 12 days"
    assert exam["sessions"] == "2 sessions · 1 h 15 min of 40 h"
    assert exam["steps"] == [{"text": "Chapter 1", "done": True}, {"text": "Past paper", "done": False}]
    assert exam["steps_text"] == "1 of 2 steps done"
    assert exam["pace"]
    # A Work session with the same task name never counts toward a study goal.
    assert essay == {"index": 1, "name": "Essay", "when": None, "sessions": "No sessions yet",
                     "pace": None, "plan": None, "steps": [], "steps_text": None}


def test_study_one_session_without_hours():
    s = Settings(modules=["study"], study_goals=[StudyGoal(name="Essay")])
    goal = module_details("study", s, [], TODAY, [session("2026-11-12", "Essay", 25)])["goals"][0]
    assert goal["sessions"] == "1 session · 25 min"


def test_study_without_goals():
    d = module_details("study", Settings(modules=["study"]), [], TODAY)
    assert lines(d) == ["No study goals yet."]
    assert d["goals"] == []


def test_work_full_profile():
    s = work(40, "up", kind="freelance", role="Software developer", goal="Fix 3 bugs", schedule=WEEK,
             focus="morning", derailers=["procrastination"])
    d = module_details("work", s, [], TODAY)
    assert set(d) == {"title", "rows"} and d["title"] == "Your work"
    assert lines(d) == [
        "Software developer",
        "Goal: Fix 3 bugs",
        "Mon to Fri, 09:00 to 17:00 · 40 h a week",
        "This week's tip: Spend 10 minutes in the morning on the task you've been putting off."]


def test_work_goal_steps_follow_the_goal_line():
    s = work(40, "up", role="Software developer", goal="Ship v2", schedule=WEEK,
             goal_steps=[{"text": "QA pass", "done": True}, {"text": "Update README"}])
    d = module_details("work", s, [], TODAY)
    assert lines(d)[1] == "Goal: Ship v2"
    assert d["steps"] == {"after": 1, "text": "1 of 2 steps done", "items": [
        {"text": "QA pass", "done": True}, {"text": "Update README", "done": False}]}


def test_work_goal_without_steps_has_no_steps_entry():
    assert "steps" not in module_details("work", work(goal="Ship v2"), [], TODAY)


def test_work_hours_vary():
    d = module_details("work", work(25, "up", hours_vary=True), [], TODAY)
    assert "Hours vary · 25 h a week" in lines(d)


def test_work_empty_profile_has_only_the_tip():
    d = module_details("work", Settings(modules=["work"]), [], TODAY)
    assert lines(d) == ["This week's tip: Block 30 minutes today for your most urgent task."]


def test_work_limit_mode_gives_the_stop_tip():
    d = module_details("work", work(40, "limit", kind="employed"), [], TODAY)
    assert lines(d)[-1] == STOP


@pytest.mark.parametrize("days, text", [
    ([0, 1, 2, 3, 4], "Mon to Fri"),
    ([0, 2, 4], "Mon, Wed, Fri"),
    ([5], "Sat"),
    ([5, 6], "Sat to Sun"),
    ([0, 1, 3], "Mon, Tue, Thu"),
    ([0, 1, 2, 3, 4, 5, 6], "Mon to Sun"),
])
def test_work_days_text(days, text):
    assert work_days_text(days) == text


# --- contributors (the bars under a module's score) ---

from app.pages import module_contributors


def days(field, values):
    return dated([{field: v, "bedtime": None} for v in values])


def test_contributors_hours_and_logging():
    s = Settings(modules=["study"], targets=[Target(area_id="study", target=12, mode="up")])
    got = module_contributors("study", s, days("study_hours", [2, None, 3, None, None, 1, None]))
    assert got == [
        {"label": "Hours", "text": "6 of 12 h in the last 7 days", "score": 50, "level": "Pay attention"},
        # Today is still open, so its blank isn't a missed day.
        {"label": "Logging", "text": "3 of 6 days", "score": 50, "level": "Pay attention"},
    ]


def test_logging_expects_nothing_on_days_off_and_rest_days():
    # TODAY is a Thursday; the schedule is Mon, Wed, Fri. Fri 6 worked, Mon 9 missed, Wed 11 worked.
    s = work(schedule=WorkSchedule(days=[0, 2, 4], start="09:00", end="17:00"))
    window = days("work_hours", [4, None, None, None, None, 4, None])
    assert module_contributors("work", s, window)[1]["text"] == "2 of 3 days"
    window[3]["rest"] = True  # Monday was a rest day after all
    assert module_contributors("work", s, window)[1] == {
        "label": "Logging", "text": "2 of 2 days", "score": 100, "level": "Optimal"}


def test_contributors_with_nothing_logged():
    s = Settings(modules=["work"])
    got = module_contributors("work", s, days("work_hours", [None] * 7))
    assert got[0] == {"label": "Hours", "text": "Not logged", "score": None, "level": "No data"}
    assert got[1] == {"label": "Logging", "text": "0 of 6 days", "score": 0, "level": "Pay attention"}


def test_sleep_contributors_average_and_bedtime():
    window = dated([{"sleep_hours": h, "bedtime": b} for h, b in [
        (7.5, "22:00"), (7.5, "22:15"), (7.5, "23:30"), (7.5, "23:45"), (None, None), (None, None), (None, None)]])
    got = module_contributors("sleep", with_schedule(), window)
    assert [c["label"] for c in got] == ["Hours", "Bedtime", "Quality", "Regularity", "Logging"]
    assert got[0]["text"] == "7.5 of 7.5 h a night on average"
    # Bedtime has its own words: 2 late nights is Ok.
    assert got[1] == {"label": "Bedtime", "text": "2 of 4 nights on time", "score": 85, "level": "Ok"}


@pytest.mark.parametrize("late, level", [(0, "On time"), (1, "Ok"), (2, "Ok"), (3, "Late")])
def test_bedtime_contributor_uses_its_own_words(late, level):
    bedtimes = ["23:45"] * late + ["22:00"] * (5 - late)
    window = dated([{"sleep_hours": 7.5, "bedtime": b} for b in bedtimes] + [{}, {}])
    assert module_contributors("sleep", with_schedule(), window)[1]["level"] == level


def test_hours_over_a_limit_use_limit_words():
    s = Settings(modules=["work"], targets=[Target(area_id="work", target=40, mode="limit")])
    assert module_contributors("work", s, days("work_hours", [7] * 7))[0]["level"] == "Too much"
    assert module_contributors("work", s, days("work_hours", [6, 6, 6, 6, 6, 6, 5]))[0]["level"] == "Ok"
    assert module_contributors("work", s, days("work_hours", [5] * 7))[0]["level"] == "Great"


def test_top_reason_names_the_weakest_contributor_below_the_top():
    rows = [
        {"label": "Hours", "text": "4 of 10 h in the last 7 days", "score": 40, "level": "Pay attention"},
        {"label": "Logging", "text": "5 of 7 days", "score": 71, "level": "Good"},
    ]
    assert top_reason(rows) == "Mostly hours: 4 of 10 h in the last 7 days"


def test_no_top_reason_when_everything_is_at_the_top():
    rows = [
        {"label": "Hours", "text": "12 of 12 h in the last 7 days", "score": 100, "level": "Optimal"},
        {"label": "Bedtime", "text": "5 of 5 nights on time", "score": 100, "level": "Great"},
        {"label": "Logging", "text": "Not logged", "score": None, "level": "No data"},
    ]
    assert top_reason(rows) is None


def test_sleep_goal_has_no_bedtime_contributor():
    s = Settings(modules=["sleep"])
    got = module_contributors("sleep", s, days("sleep_hours", [8] * 7))
    assert [c["label"] for c in got] == ["Hours", "Quality", "Regularity", "Logging"]
    assert got[2]["score"] is None  # hours alone don't say when you slept
    assert got[3] == {"label": "Logging", "text": "7 of 7 days", "score": 100, "level": "Optimal"}


def test_sleep_schedule_with_no_bedtimes_logged():
    got = module_contributors("sleep", with_schedule(), days("sleep_hours", [None] * 7))
    assert got[1] == {"label": "Bedtime", "text": "No bedtimes logged", "score": None, "level": "No data"}


def test_no_top_reason_when_bedtime_is_on_time():
    # Bedtime's top word is "On time", not "Great"; a perfect week still has no reason.
    rows = [
        {"label": "Hours", "text": "7.5 of 7.5 h a night on average", "score": 100, "level": "Optimal"},
        {"label": "Bedtime", "text": "7 of 7 nights on time", "score": 100, "level": "On time"},
        {"label": "Logging", "text": "7 of 7 days", "score": 100, "level": "Optimal"},
    ]
    assert top_reason(rows) is None


def test_late_bedtime_is_still_a_reason():
    rows = [
        {"label": "Hours", "text": "7.5 of 7.5 h a night on average", "score": 100, "level": "Optimal"},
        {"label": "Bedtime", "text": "3 of 7 nights on time", "score": 50, "level": "Late"},
    ]
    assert top_reason(rows) == "Mostly bedtime: 3 of 7 nights on time"


def test_sleep_quality_pill_averages_the_rated_mornings():
    window = dated([{"sleep_hours": 7.5, "sleep_quality": q} for q in (4, 5, None, 3)])
    got = module_contributors("sleep", with_schedule(), window)
    assert got[2]["label"] == "Quality"
    assert got[2]["text"] == "4 of 5 on average" and got[2]["score"] == 80
    unrated = module_contributors("sleep", with_schedule(), dated([{"sleep_hours": 7.5}]))
    assert unrated[2] == {"label": "Quality", "text": "Not rated", "score": None, "level": "No data"}
