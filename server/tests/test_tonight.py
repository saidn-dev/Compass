from datetime import date, timedelta

import pytest

from app.brief import build_brief
from app.energy import energy_forecast
from app.insights import build_review
from app.models import Settings, SleepPlan, SleepSchedule, Target, WorkProfile, WorkSchedule, normalize_day
from app.sleep import suggest
from app.sleep_depth import regularity, year_of_nights
from app.tonight import plan_offer, plan_progress, sleep_tip, tonight_bedtime, tonight_card
from app.work import work_tip

TODAY = "2026-12-23"  # a Wednesday


def key(back: int) -> str:
    return (date.fromisoformat(TODAY) - timedelta(days=back)).isoformat()


def nights(entries: dict[int, tuple[str, str]], span: int = 14) -> list[dict]:
    """A day for each of the last `span` days; entries: days back -> (bedtime, wake time)."""
    return [normalize_day(dict(zip(("bedtime", "wake_time"), entries.get(b, (None, None)))), key(b))
            for b in range(span - 1, -1, -1)]


def by_date(days: list[dict]) -> dict:
    return {d["date"]: d for d in days}


def sleeper(**more) -> Settings:
    return Settings(modules=["sleep"], targets=[Target(area_id="sleep", target=8, mode="up")],
                    sleep_schedule=SleepSchedule(bedtime="23:00", wake_time="07:00"), **more)


SHORT = nights({0: ("00:00", "07:00"), 1: ("00:00", "07:00"), 2: ("00:00", "07:00")})  # an hour short each night


# --- one bedtime for tonight, everywhere ---

def test_every_page_names_the_same_bedtime_tonight():
    s, week = sleeper(), SHORT[-7:]
    assert tonight_bedtime(s, week)[0] == "22:00"
    assert sleep_tip(s, week, "") == "Be in bed by 22:00 tonight."
    assert "be in bed by 22:00 tonight" in build_brief(week, s, TODAY)["sentences"][2]
    assert build_review(SHORT, s, TODAY)["change"] == "One thing to change: be in bed by 22:00 tonight."


def test_tonight_card_says_the_time_and_how_far_it_moved():
    # The last coffee protects 22:00 too, not the usual 23:00.
    assert tonight_card(sleeper(), SHORT[-7:]) == {
        "bedtime": "22:00", "planned": "23:00", "earlier": 60, "last_coffee": "14:00"}


def test_tonight_card_needs_a_schedule():
    assert tonight_card(Settings(modules=["sleep"]), SHORT[-7:]) is None


def test_tonight_card_follows_a_running_plan():
    s = sleeper(sleep_plan=SleepPlan(start=TODAY, bedtime="22:30", nights=3, debt=90))
    assert tonight_card(s, SHORT[-7:]) == {
        "bedtime": "22:30", "planned": "23:00", "earlier": 30, "last_coffee": "14:30"}


def test_a_plan_from_before_a_schedule_change_never_counts_as_minus_minutes():
    s = sleeper(sleep_plan=SleepPlan(start=TODAY, bedtime="23:30", nights=3, debt=90))
    assert tonight_card(s, SHORT[-7:])["earlier"] == 0


def test_without_a_schedule_the_sleep_tip_stays_general():
    s = Settings(modules=["sleep"])
    assert sleep_tip(s, SHORT[-7:], "Set an alarm.") == "Set an alarm."


def test_the_onboarding_coffee_tip_matches_the_sleep_page():
    assert suggest("18_25", None, ["caffeine"], "07:00")["tips"] == ["Have your last coffee or tea by 15:00."]
    assert suggest("18_25", None, ["caffeine"], None)["tips"] == ["Have your last coffee or tea about 8 hours before bed."]


def test_the_stop_tip_uses_set_hours():
    s = WorkProfile(kind="employed", schedule=WorkSchedule(days=[0], start="09:00", end="17:00"))
    assert work_tip(s, "limit") == "Stop at 17:00, the end of your work hours, and keep to it."


# --- the debt plan ---

def test_offer_uses_the_gentlest_step_that_clears_it_in_a_week():
    good = nights({b: ("23:00", "07:00") for b in range(5)})
    offer = plan_offer(sleeper(), good[-7:], {"minutes": 200, "nights": 14})
    assert offer == {"start": TODAY, "bedtime": "22:30", "nights": 7, "debt": 200, "clears": True, "paid": 210}


def test_offer_matches_tonight_when_short_nights_already_moved_it():
    offer = plan_offer(sleeper(), SHORT[-7:], {"minutes": 180, "nights": 3})
    assert (offer["bedtime"], offer["nights"]) == ("22:00", 3)


def test_offer_never_asks_for_more_than_an_hour_or_two_weeks():
    offer = plan_offer(sleeper(), nights({})[-7:], {"minutes": 1200, "nights": 14})
    assert (offer["bedtime"], offer["nights"]) == ("22:00", 14)
    assert (offer["clears"], offer["paid"]) == (False, 14 * 60)


def test_no_offer_for_little_debt_without_a_schedule_or_with_a_plan_running():
    week = nights({})[-7:]
    assert plan_offer(sleeper(), week, {"minutes": 40, "nights": 5}) is None
    assert plan_offer(sleeper(), week, None) is None
    assert plan_offer(Settings(modules=["sleep"]), week, {"minutes": 300, "nights": 5}) is None
    running = sleeper(sleep_plan=SleepPlan(start=TODAY, bedtime="22:30", nights=3, debt=90))
    assert plan_offer(running, week, {"minutes": 300, "nights": 5}) is None


def test_a_running_plan_sets_tonight_and_tracks_each_night():
    s = sleeper(sleep_plan=SleepPlan(start=key(3), bedtime="22:30", nights=5, debt=150))
    days = nights({2: ("22:40", "07:00"), 1: ("23:30", "07:00")})
    got = plan_progress(s, by_date(days), TODAY, {"minutes": 100, "nights": 3})
    assert [n["state"] for n in got["nights"]] == ["kept", "late", "open", "ahead", "ahead"]
    assert got["night"] == 4 and got["finished"] is False
    assert (got["debt_before"], got["debt_now"]) == (150, 100)
    assert "text" not in got
    assert tonight_bedtime(s, days[-7:])[0] == "22:30"


def test_a_finished_plan_says_how_it_went_and_lets_go_of_tonight():
    s = sleeper(sleep_plan=SleepPlan(start=key(3), bedtime="22:00", nights=2, debt=120))
    days = nights({2: ("22:00", "07:00"), 0: ("23:00", "07:00")})
    got = plan_progress(s, by_date(days), TODAY, {"minutes": 45, "nights": 2})
    assert got["finished"] is True and [n["state"] for n in got["nights"]] == ["kept", "gap"]
    assert (got["kept"], got["debt_before"], got["debt_now"]) == (1, 120, 45)
    assert plan_progress(s, by_date(days), TODAY, None)["debt_now"] is None
    assert tonight_bedtime(s, days[-7:])[0] == "23:00"


# --- energy ---

def test_energy_follows_todays_wake_up():
    days = by_date(nights({0: ("23:00", "07:00")}))
    got = energy_forecast(sleeper(), days, TODAY)
    assert got["source"] == "today" and got["text"] == "A rough guide from waking at 07:00 today."
    assert [(w["id"], w["start"], w["end"]) for w in got["windows"]] == [
        ("peak", "09:00", "12:00"), ("dip", "14:00", "16:00"), ("second", "17:00", "19:00"),
        ("wind-down", "22:30", "23:00")]


def test_energy_falls_back_to_the_usual_then_the_planned_wake_up():
    usual = by_date(nights({b: ("23:00", "06:30") for b in (1, 2, 3)}))
    assert (energy_forecast(sleeper(), usual, TODAY)["wake"], energy_forecast(sleeper(), usual, TODAY)["source"]) == (
        "06:30", "usual")
    assert energy_forecast(sleeper(), {}, TODAY)["source"] == "planned"
    assert energy_forecast(Settings(modules=["sleep"]), {}, TODAY) is None
    assert energy_forecast(Settings(modules=["study"]), {}, TODAY) is None


def test_energy_leaves_the_debt_to_the_tonight_panel():
    assert "behind" not in energy_forecast(sleeper(), by_date(SHORT), TODAY)["text"]
    with pytest.raises(TypeError):
        energy_forecast(sleeper(), {}, TODAY, {"minutes": 150, "nights": 5})


def test_a_late_wake_up_drops_what_bedtime_leaves_no_room_for():
    days = by_date(nights({0: ("05:00", "13:00")}))
    got = energy_forecast(sleeper(), days, TODAY)["windows"]
    assert [w["id"] for w in got] == ["peak", "dip", "wind-down"]


# --- regularity and the year ---

def test_the_same_times_every_night_score_100():
    got = regularity(nights({b: ("23:30", "07:30") for b in range(7)}))
    assert got == {"score": 100, "apart": 0, "pairs": 6}


def test_an_hour_later_every_other_night_costs_17_points():
    got = regularity(nights({b: ("23:30", "07:30") if b % 2 else ("00:30", "08:30") for b in range(8)}))
    assert got == {"score": 83, "apart": 60, "pairs": 7}


def test_regularity_needs_nights_in_a_row():
    assert regularity(nights({b: ("23:00", "07:00") for b in (0, 2, 4, 6, 8, 10)})) is None
    assert regularity([]) is None


def test_year_of_nights_counts_all_time_and_finds_the_best_month():
    days = [normalize_day({"sleep_hours": 8 if d < "2026-12" else 6}, d)
            for d in (key(b) for b in range(60))] + [normalize_day({"sleep_hours": 7}, "2024-01-05")]
    got = year_of_nights(days, TODAY, 8)
    assert len(got["nights"]) == 371 and got["nights"][-1] == {"date": TODAY, "hours": 6}
    assert got["total"] == 61
    assert got["best"] == {"label": "November 2026", "hit": 30, "nights": 30}


def test_no_best_month_without_ten_nights():
    assert year_of_nights([normalize_day({"sleep_hours": 9}, key(b)) for b in range(5)], TODAY, 8)["best"] is None
