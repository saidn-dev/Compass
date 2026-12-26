from datetime import date, timedelta

import pytest

from app.insights import (
    active_shield, build_history, build_insights, build_review, carry_over, open_tasks, find_patterns,
    find_streaks, sleep_patterns,
)
from app.tonight import tonight_card
from app.models import Habit, Settings, Shield, SleepSchedule, Target, normalize_day

TODAY = "2026-11-13"  # a Friday


def key(back: int) -> str:
    return (date.fromisoformat(TODAY) - timedelta(days=back)).isoformat()


def days(entries: dict[int, dict]) -> list[dict]:
    """Days by how many days back they are: {0: today's fields, 1: yesterday's, ...}."""
    return [normalize_day(fields, key(back)) for back, fields in entries.items()]


def settings(*modules, **more) -> Settings:
    return Settings(modules=list(modules), **more)


# --- patterns ---

def test_sleep_to_study_pattern():
    d = days({**{b: {"sleep_hours": 8, "study_hours": 3} for b in (1, 2, 3, 4)},
              **{b: {"sleep_hours": 6, "study_hours": 1} for b in (5, 6, 7, 8)}})
    got = find_patterns(d, settings("sleep", "study"), TODAY)
    assert got[0] == {"title": "7.5+ h of sleep", "measure": "study", "unit": "h", "with": 3, "without": 1,
                      "n_with": 4, "n_without": 4, "count": "days", "max": 3}


def test_pattern_needs_three_days_on_each_side():
    d = days({1: {"sleep_hours": 8, "study_hours": 3}, 2: {"sleep_hours": 8, "study_hours": 3},
              **{b: {"sleep_hours": 6, "study_hours": 1} for b in (5, 6, 7, 8)}})
    assert find_patterns(d, settings("sleep", "study"), TODAY) == []


def test_pattern_needs_a_real_difference():
    d = days({**{b: {"sleep_hours": 8, "study_hours": 2.1} for b in (1, 2, 3)},
              **{b: {"sleep_hours": 6, "study_hours": 2} for b in (5, 6, 7)}})
    assert find_patterns(d, settings("sleep", "study"), TODAY) == []


def test_tag_pattern():
    d = days({**{b: {"study_hours": 1, "tags": ["caffeine"]} for b in (1, 2, 3)},
              **{b: {"study_hours": 3} for b in (4, 5, 6)}})
    got = find_patterns(d, settings("study"), TODAY)
    assert got == [{"title": "Caffeine late", "measure": "study", "unit": "h", "with": 1, "without": 3,
                    "n_with": 3, "n_without": 3, "count": "days", "max": 3}]


def test_a_tag_is_set_against_the_night_after_it_on_the_sleep_page_only():
    # Sleep is saved on the day you wake: the short nights are the ones after the tagged days.
    d = days({7: {"tags": ["caffeine"]}, 6: {"sleep_hours": 6, "tags": ["caffeine"]},
              5: {"sleep_hours": 6, "tags": ["caffeine"]}, 4: {"sleep_hours": 6},
              3: {"sleep_hours": 8}, 2: {"sleep_hours": 8}, 1: {"sleep_hours": 8}})
    assert sleep_patterns(d, TODAY) == [{
        "title": "Caffeine late", "measure": "sleep", "unit": "h", "with": 6, "without": 8,
        "n_with": 3, "n_without": 3, "count": "nights", "max": 8}]
    assert find_patterns(d, settings("sleep"), TODAY) == []


def test_mood_pattern():
    d = days({**{b: {"sleep_hours": 8, "mood": 4} for b in (1, 2, 3)},
              **{b: {"sleep_hours": 6, "mood": 2} for b in (4, 5, 6)}})
    got = find_patterns(d, settings("sleep"), TODAY)
    assert got[0] == {"title": "7.5+ h of sleep", "measure": "mood", "unit": "of 5", "with": 4, "without": 2,
                      "n_with": 3, "n_without": 3, "count": "days", "max": 5}


def test_patterns_only_use_modules_that_are_on_and_the_last_four_weeks():
    d = days({**{b: {"sleep_hours": 8, "study_hours": 3} for b in (1, 2, 3)},
              **{b: {"sleep_hours": 6, "study_hours": 1} for b in (4, 5, 6)}})
    assert find_patterns(d, settings("sleep"), TODAY) == []
    old = days({**{b: {"sleep_hours": 8, "study_hours": 3} for b in (30, 31, 32)},
                **{b: {"sleep_hours": 6, "study_hours": 1} for b in (33, 34, 35)}})
    assert find_patterns(old, settings("sleep", "study"), TODAY) == []


def test_patterns_biggest_difference_first_and_at_most_five():
    entries = {}
    for b in (1, 2, 3):
        entries[b] = {"sleep_hours": 8, "study_hours": 4, "work_hours": 3, "mood": 5,
                      "tags": ["exercise", "social", "travel"]}
    for b in (4, 5, 6):
        entries[b] = {"sleep_hours": 6, "study_hours": 1, "work_hours": 2, "mood": 2}
    got = find_patterns(days(entries), settings("sleep", "study", "work"), TODAY)
    assert len(got) == 5
    assert (got[0]["title"], got[0]["measure"], got[0]["with"], got[0]["max"]) == ("7.5+ h of sleep", "study", 4, 4)


# --- streaks ---

def test_a_streak_still_alive_flickers_until_today_is_done():
    d = days({1: {"sleep_hours": 7}, 2: {"study_hours": 1}, 3: {"sleep_hours": 7}})
    got = find_streaks(d, settings("sleep", "study"), TODAY)
    assert got[0] == {"label": "Logging", "days": 3, "best": 3, "state": "flicker", "revived": 0,
                      "text": "3 days · do it today to keep it lit"}


def test_one_missed_day_fades_and_doing_it_the_next_day_revives_it():
    # Done 5, missed 4, done 3, 2, 1: the miss didn't end the streak, and it was revived.
    d = days({1: {"sleep_hours": 7}, 2: {"study_hours": 1}, 3: {"sleep_hours": 7}, 5: {"sleep_hours": 7}})
    got = find_streaks(d, settings("sleep", "study"), TODAY)[0]
    assert (got["days"], got["state"], got["revived"]) == (4, "flicker", 1)
    assert got["text"] == "4 days · do it today to keep it lit · revived 1 time"


def test_a_streak_fades_after_one_missed_day():
    d = days({2: {"sleep_hours": 7}, 3: {"sleep_hours": 7}})
    got = find_streaks(d, settings("sleep"), TODAY)[0]
    assert (got["days"], got["state"], got["text"]) == (2, "fade", "Fading · do it today to revive 2 days")


def test_two_missed_days_end_a_streak_and_today_lights_a_new_one():
    entries = {b: {"sleep_hours": 7} for b in (0, 1, 4, 5, 6, 7, 8)}
    got = find_streaks(days(entries), settings("sleep"), TODAY)[0]
    assert (got["days"], got["best"], got["state"], got["text"]) == (2, 5, "lit", "2 days · lit")


def test_after_two_misses_it_says_start_again():
    got = find_streaks(days({3: {"sleep_hours": 7}, 4: {"sleep_hours": 7}}), settings("sleep"), TODAY)[0]
    assert (got["days"], got["state"], got["text"]) == (0, "out", "Start again today")


def test_rest_days_and_pauses_neither_count_nor_break_a_streak():
    d = days({1: {"sleep_hours": 7}, 2: {"rest": True}, 3: {"rest": True}, 4: {"sleep_hours": 7},
              6: {"sleep_hours": 7}})
    paused = settings("sleep", shields=[Shield(start=key(6), end=key(5), reason="holiday")])
    got = find_streaks(d, paused, TODAY)[0]
    # Day 5 is paused and days 2-3 are rest days: 6, 4 and 1 make 3 days with no miss.
    assert (got["days"], got["state"], got["revived"]) == (3, "flicker", 0)
    without = find_streaks(d, settings("sleep"), TODAY)[0]
    assert without["revived"] == 1  # day 5 counts as a miss without the pause


def test_no_streak_yet():
    got = find_streaks([], settings("sleep"), TODAY)
    assert got[0] == {"label": "Logging", "days": 0, "best": 0, "state": "out", "revived": 0,
                      "text": "No streak yet"}


def test_active_shield_and_its_words():
    s = settings("sleep", shields=[Shield(start=key(2), end="2026-11-20", reason="exam")])
    assert active_shield(s, TODAY)["text"] == "Exam period: streaks paused until 20 Nov."
    assert active_shield(settings("sleep"), TODAY) is None


def test_habit_and_bedtime_streaks():
    s = settings("sleep", habits=[Habit(id="h1", name="Morning walk")],
                 sleep_schedule=SleepSchedule(bedtime="22:30", wake_time="06:30"))
    d = days({0: {"habits": {"h1": True}, "bedtime": "22:40", "wake_time": "06:30"},
              1: {"habits": {"h1": True}, "bedtime": "23:50", "wake_time": "06:30"},
              2: {"habits": {"h1": False}, "bedtime": "22:00", "wake_time": "06:30"}})
    got = {x["label"]: x for x in find_streaks(d, s, TODAY)}
    assert got["Morning walk"]["text"] == "2 days · lit"
    # On time, late, on time: the late night faded the streak and tonight revived it.
    assert got["Bedtime on time"]["text"] == "2 days · lit · revived 1 time"
    assert list(got) == ["Logging", "Bedtime on time", "Morning walk"]


# --- weekly review ---

def test_review_compares_this_week_with_the_one_before():
    entries = {b: {"sleep_hours": 7.5, "study_hours": 2} for b in range(0, 7)}
    entries[3] = {"sleep_hours": 8.5, "study_hours": 4}
    entries.update({b: {"sleep_hours": 6, "study_hours": 1} for b in range(7, 14)})
    r = build_review(days(entries), settings("sleep", "study"), TODAY)
    assert r["range"] == "7 Nov to 13 Nov"
    sleep, study = r["modules"]
    assert (sleep["value"], sleep["unit"], sleep["period"], sleep["change"]) == (7.6, "h", "average a night", "up from 6 h")
    assert "value_text" not in sleep and "change_text" not in sleep and "best" not in sleep
    assert (sleep["score"], sleep["score_label"], sleep["previous_score"]) == (100, "Optimal", 80)
    assert (study["value"], study["unit"], study["period"], study["change"]) == (16, "h", None, "up from 7 h")
    assert r["score"] == {"value": 100, "previous": 69, "label": "Optimal", "headline": "Right on course",
                          "text": "Up 31 from the week before."}
    assert "change" not in r


def test_review_with_nothing_before_has_no_change():
    entries = {b: {"sleep_hours": 7.5, "study_hours": 1} for b in range(0, 7)}
    r = build_review(days(entries), settings("sleep", "study"), TODAY)
    assert all(m["change"] is None for m in r["modules"])
    assert "change" not in r
    assert r["score"]["text"] == ""


def test_review_with_no_data():
    r = build_review([], settings("sleep"), TODAY)
    assert r["modules"][0]["value"] is None
    assert r["modules"][0]["period"] == "average a night"
    assert r["modules"][0]["change"] is None
    assert "best" not in r["modules"][0]
    assert r["score"]["value"] is None
    assert "change" not in r
    assert r["extras"] == []


def test_review_extras_habits_tasks_and_mood():
    s = settings("sleep", habits=[Habit(id="h1", name="Walk")])
    entries = {b: {"sleep_hours": 7.5, "habits": {"h1": b % 2 == 0}, "mood": 4,
                   "tasks": [{"text": "a", "done": True}, {"text": "b", "done": False}]} for b in range(0, 4)}
    entries.update({b: {"sleep_hours": 7.5, "habits": {"h1": False}, "mood": 2} for b in range(7, 11)})
    r = build_review(days(entries), s, TODAY)
    assert r["extras"] == [
        {"label": "Habits", "value": "50%", "note": "up from 0%"},
        {"label": "Focus tasks", "value": "4 of 8 done", "note": None},
        {"label": "Mood", "value": "4 out of 5", "note": "up from 2"},
    ]


def test_review_extras_focus_sessions_after_focus_tasks():
    s = settings("study")
    sessions = [{"id": f"s{i}", "area": "study", "task": None, "minutes": 50, "ended_at": "10:00"} for i in range(3)]
    entries = {0: {"tasks": [{"text": "a", "done": True}], "sessions": sessions},
               8: {"sessions": sessions[:1]}}
    r = build_review(days(entries), s, TODAY)
    assert r["extras"] == [
        {"label": "Focus tasks", "value": "1 of 1 done", "note": None},
        {"label": "Focus sessions", "value": "3 · 2 h 30 min", "note": "up from 50 min"},
    ]


# --- history, carry-over, bedtime guidance ---

def test_history_is_twelve_weeks_oldest_first():
    entries = {b: {"study_hours": 2} for b in range(0, 7)}
    entries[20] = {"study_hours": 5}
    study = next(a for a in __import__("app.areas", fromlist=["AREAS"]).AREAS if a.id == "study")
    h = build_history(study, {d["date"]: d for d in days(entries)}, TODAY)
    assert len(h) == 12
    assert h[-1] == {"label": "7 Nov", "value": 14}
    assert h[-3] == {"label": "24 Oct", "value": 5}
    assert h[0] == {"label": "22 Aug", "value": None}


def test_carry_over_lists_yesterdays_unfinished_tasks_not_already_planned():
    d = days({1: {"tasks": [{"text": "Call the bank", "done": False, "area": "work"},
                            {"text": "Read ch. 3", "done": False}, {"text": "Old task", "done": False}]},
              0: {"tasks": [{"text": "Read ch. 3", "done": False}]}})
    assert carry_over({x["date"]: x for x in d}, TODAY) == [{"text": "Call the bank", "area": "work"},
                                                         {"text": "Old task"}]
    finished = days({1: {"tasks": [{"text": "Email Sam", "done": True, "area": "work"}]}})
    assert carry_over({x["date"]: x for x in finished}, TODAY) == []


def test_open_tasks_lists_every_past_unfinished_task_newest_first():
    d = days({5: {"tasks": [{"text": "Fix bug", "done": False, "area": "work"},
                            {"text": "Read ch. 2", "done": False, "area": "study"}]},
              3: {"tasks": [{"text": "Fix bug", "done": True, "area": "work"},
                            {"text": "Essay plan", "done": False}]},
              1: {"tasks": [{"text": "Call Sam", "done": False, "area": "work"}]},
              0: {"tasks": [{"text": "Essay plan", "done": False}]}})
    # Fix bug was finished later; Essay plan is planned today.
    assert open_tasks({x["date"]: x for x in d}, TODAY) == [{"text": "Call Sam", "area": "work"},
                                                         {"text": "Read ch. 2", "area": "study"}]


def test_carry_over_offers_every_unfinished_task_however_full_today_is():
    busy = days({1: {"tasks": [{"text": t, "done": False} for t in "vwxyz"]},
                 0: {"tasks": [{"text": t, "done": False} for t in "abcd"]}})
    assert [t["text"] for t in carry_over({x["date"]: x for x in busy}, TODAY)] == list("vwxyz")
    assert carry_over({}, TODAY) == []


def schedule(target=8.0):
    return settings("sleep", targets=[Target(area_id="sleep", target=target, mode="up")],
                    sleep_schedule=SleepSchedule(bedtime="22:30", wake_time="06:30"))


def tonight(d, s=None):
    card = tonight_card(s or schedule(), d)
    return card and (card["bedtime"], card["earlier"])


def test_tonights_bedtime_when_on_track():
    assert tonight(days({b: {"sleep_hours": 8} for b in (1, 2, 3)})) == ("22:30", 0)


def test_tonights_bedtime_moves_earlier_when_short():
    assert tonight(days({b: {"sleep_hours": 7.25} for b in (1, 2, 3)})) == ("21:45", 45)


def test_tonights_bedtime_never_moves_more_than_an_hour():
    assert tonight(days({b: {"sleep_hours": 5} for b in (1, 2, 3)})) == ("21:30", 60)


def test_tonights_bedtime_needs_a_schedule():
    assert tonight([], settings("sleep")) is None
    assert tonight([]) == ("22:30", 0)


def test_build_insights_has_every_part():
    got = build_insights([], settings("sleep"), TODAY)
    assert set(got) == {"date", "review", "story", "patterns", "streaks", "shield", "focus_report"}


# --- what moves your sleep: a day's tags against the night after it ---

def test_sleep_pattern_hours_for_a_tag_uses_the_next_night():
    # Caffeine on days 6, 5, 4 back; the nights after them are logged on days 5, 4, 3 back.
    d = days({6: {"tags": ["caffeine"]}, 5: {"tags": ["caffeine"], "sleep_hours": 6.0},
              4: {"tags": ["caffeine"], "sleep_hours": 6.2}, 3: {"sleep_hours": 6.4},
              2: {"sleep_hours": 7.4}, 1: {"sleep_hours": 7.6}, 0: {"sleep_hours": 7.5}})
    found = sleep_patterns(d, TODAY)
    assert (found[0]["title"], found[0]["with"], found[0]["without"]) == ("Caffeine late", 6.2, 7.5)
    assert (found[0]["n_with"], found[0]["n_without"], found[0]["count"]) == (3, 3, "nights")


def test_sleep_pattern_same_day_sleep_is_not_matched():
    # The tagged days' own sleep (the night before them) is short; the nights after are not.
    d = days({5: {"tags": ["caffeine"], "sleep_hours": 6.0}, 4: {"tags": ["caffeine"], "sleep_hours": 6.0},
              3: {"tags": ["caffeine"], "sleep_hours": 6.0}, 2: {"sleep_hours": 7.5},
              1: {"sleep_hours": 7.5}, 0: {"sleep_hours": 7.5}})
    assert not any(p["with"] == 6 for p in sleep_patterns(d, TODAY))


def test_sleep_pattern_quality_for_a_tag():
    d = days({6: {"tags": ["screens"]}, 5: {"tags": ["screens"], "sleep_quality": 3},
              4: {"tags": ["screens"], "sleep_quality": 3}, 3: {"sleep_quality": 3},
              2: {"sleep_quality": 4}, 1: {"sleep_quality": 4}, 0: {"sleep_quality": 4}})
    assert {"title": "Screens late", "measure": "sleep rating", "unit": "of 5", "with": 3, "without": 4,
            "n_with": 3, "n_without": 3, "count": "nights", "max": 5} in sleep_patterns(d, TODAY)


def test_sleep_patterns_need_three_nights_each_side():
    d = days({2: {"tags": ["caffeine"]}, 1: {"sleep_hours": 6.0}, 0: {"sleep_hours": 7.5}})
    assert sleep_patterns(d, TODAY) == []
