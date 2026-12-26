import csv
import io
from datetime import date, timedelta

import pytest

from app.balance import late_finish, work_balance
from app.clients import client_hours, timesheet, timesheet_name
from app.focus import with_focus_hours
from app.insights import build_review
from app.models import Client, Settings, Shield, SleepSchedule, WorkProfile, WorkSchedule, normalize_day
from app.week_plan import monday_of, outcomes_row, week_plan

TODAY = "2026-12-23"  # a Wednesday


def key(back: int) -> str:
    return (date.fromisoformat(TODAY) - timedelta(days=back)).isoformat()


def day(back: int, *sessions, **fields) -> dict:
    """sessions: (client, minutes, ended_at) or (client, minutes, ended_at, task)."""
    return normalize_day({**fields, "sessions": [
        {"id": f"s{back}{i}", "area": "work", "client": s[0], "minutes": s[1], "ended_at": s[2],
         "task": s[3] if len(s) > 3 else None} for i, s in enumerate(sessions)]}, key(back))


def index(days: list[dict]) -> dict:
    return {d["date"]: d for d in with_focus_hours(days)}


ACME = Client(id="c1", name="Acme Studio", rate=40, currency="USD")
CAFE = Client(id="c2", name="Café", rate=None)


def freelancer(**more) -> Settings:
    return Settings(modules=["sleep", "work"], clients=[ACME, CAFE], **more)


# --- clients ---

def test_week_is_monday_on_and_month_is_from_the_first():
    days = [day(0, ("c1", 90, "10:00")), day(2, ("c1", 30, "10:00")), day(3, ("c1", 60, "10:00")),
            day(23, ("c1", 60, "10:00"))]  # today Wed, Mon, last Sunday, 30 November
    acme = client_hours(freelancer(), with_focus_hours(days), TODAY)["clients"][0]
    assert acme["week"] == {"minutes": 120, "amount": 80.0}
    assert acme["month"] == {"minutes": 180, "amount": 120.0}
    assert acme["minutes"] == 240 and acme["months"] == ["2026-12", "2026-11"]


def test_time_without_a_client_includes_typed_in_hours():
    days = [day(0, ("c1", 60, "10:00"), (None, 30, "12:00"), work_hours=2)]
    got = client_hours(freelancer(), with_focus_hours(days), TODAY)
    assert got["loose"] == 150
    assert got["totals"] == [{"currency": "USD", "amount": 40.0}]
    assert got["last"] == "c1"


def test_an_archived_client_is_not_offered_as_the_last_one():
    s = freelancer().model_copy(update={"clients": [ACME.model_copy(update={"archived": True})]})
    assert client_hours(s, [day(0, ("c1", 60, "10:00"))], TODAY)["last"] is None


def test_a_client_only_sticks_to_work_sessions():
    raw = {"id": "a", "area": "study", "client": "c1", "minutes": 10, "ended_at": "10:00"}
    assert normalize_day({"sessions": [raw]}, TODAY)["sessions"][0]["client"] is None


# --- the timesheet ---

def rows(text: str) -> list[list[str]]:
    return list(csv.reader(io.StringIO(text)))


def test_timesheet_lists_the_month_and_totals_it():
    days = [day(1, ("c1", 50, "11:20", "Fix nav"), ("c2", 25, "12:00")), day(2, ("c1", 20, "00:10")),
            day(30, ("c1", 60, "10:00"))]
    got = rows(timesheet(ACME, days, "2026-12"))
    assert got[0] == ["Date", "Start", "End", "Task", "Note", "Hours", "Amount (USD)"]
    assert got[1:] == [["2026-12-21", "23:50", "00:10", "", "", "0.33", "13.33"],
                       ["2026-12-22", "10:30", "11:20", "Fix nav", "", "0.83", "33.33"],
                       ["Total", "", "", "", "", "1.17", "46.67"]]


def test_timesheet_without_a_rate_has_no_money():
    got = rows(timesheet(CAFE, [day(1, ("c2", 30, "12:00"))], "2026-12"))
    assert got[0][-1] == "Hours" and got[-1][-1] == "0.50"


def test_a_task_that_looks_like_a_formula_is_quoted():
    got = rows(timesheet(ACME, [day(1, ("c1", 30, "12:00", "=HYPERLINK(1)"))], "2026-12"))
    assert got[1][3] == "'=HYPERLINK(1)"


def test_timesheet_checks_the_month_and_names_the_file_plainly():
    with pytest.raises(ValueError):
        timesheet(ACME, [], "2026-13")
    assert timesheet_name(ACME, "2026-12") == "timesheet-acme-studio-2026-12.csv"
    assert timesheet_name(Client(id="x", name="Şahin & \"Co\""), "2026-12") == "timesheet-ahin-co-2026-12.csv"


# --- overtime and balance ---

def employed(**more) -> Settings:
    return Settings(modules=["sleep", "work"], sleep_schedule=SleepSchedule(bedtime="23:00", wake_time="07:00"),
                    work=WorkProfile(schedule=WorkSchedule(days=[0, 1, 2, 3, 4], start="09:00", end="17:00")), **more)


def test_balance_needs_set_hours():
    assert work_balance(Settings(modules=["work"]), {}, TODAY)["locked"] is True


def test_overtime_counts_extra_hours_and_days_off():
    days = [day(0, work_hours=9), day(1, work_hours=6), day(3, work_hours=2)]  # Wed, Tue, Sunday
    got = work_balance(employed(), index(days), TODAY)
    assert (got["over"], got["off"], got["worked"], got["planned"]) == (180, 120, 17 * 60, 40 * 60)


def test_rest_days_and_holidays_are_days_off():
    rest = work_balance(employed(), index([day(0, work_hours=1, rest=True)]), TODAY)
    assert (rest["over"], rest["off"], rest["planned"]) == (60, 60, 32 * 60)
    holiday = employed(shields=[Shield(start=key(1), end=key(0), reason="holiday")])
    assert work_balance(holiday, index([day(0, work_hours=1)]), TODAY)["planned"] == 24 * 60


def test_late_finish_is_close_to_bedtime_or_after_it():
    assert late_finish(day(0, (None, 30, "21:00")), "23:00") is None
    assert late_finish(day(0, (None, 30, "21:45"), (None, 30, "22:10")), "23:00") == "22:10"
    assert late_finish(day(0, (None, 30, "00:30")), "23:00") == "00:30"
    assert late_finish(day(0, (None, 30, "08:00")), "23:00") is None


def test_late_work_that_shortens_sleep_is_a_warning():
    late = [day(b, (None, 30, "22:30"), sleep_hours=8) for b in (3, 6, 9)]
    after = [day(b, sleep_hours=6) for b in (2, 5, 8)]
    rest = [day(b, sleep_hours=8) for b in (0, 1, 4, 7)]
    got = work_balance(employed(), index(late + after + rest), TODAY)
    assert got["warning"] == ("Late work is costing you sleep: 6 h a night after it, against 8 h after other days "
                              "(3 nights against 7).")


def test_last_nights_late_work_is_mentioned():
    got = work_balance(employed(), index([day(1, (None, 30, "22:40"))]), TODAY)
    assert got["late"] == 1
    assert got["warning"] == "You worked until 22:40 last night, with bed planned for 23:00."
    no_sleep = employed().model_copy(update={"modules": ["work"]})
    assert work_balance(no_sleep, index([day(1, (None, 30, "22:40"))]), TODAY)["warning"] is None


# --- the weekly plan ---

def week(monday: str, *outcomes) -> dict:
    return normalize_day({"outcomes": [{"text": t, "done": d} for t, d in outcomes]}, monday)


def test_outcomes_sit_on_the_weeks_monday():
    assert monday_of(TODAY) == "2026-12-21" and monday_of("2026-12-27") == "2026-12-21"
    days = {d["date"]: d for d in (week("2026-12-21", ("Ship it", True)),
                                   week("2026-12-14", ("ship it", False), ("Invoice", False), ("Call", True)))}
    got = week_plan(days, TODAY)
    assert got["week"] == "2026-12-21" and got["range"] == "21 Dec to 27 Dec"
    assert got["outcomes"] == [{"text": "Ship it", "done": True}]
    assert got["carry"] == ["Invoice"]


def test_a_week_holds_three_outcomes():
    assert len(week("2026-12-21", *[(f"o{i}", False) for i in range(5)])["outcomes"]) == 3


def test_insights_says_how_many_outcomes_were_finished():
    days = [week("2026-12-21", ("A", True), ("B", False)), week("2026-12-14", ("C", True), ("D", True)),
            week("2026-12-07", ("E", False))]
    row = {"label": "Weekly outcomes", "value": "1 of 2 done this week", "note": "2 of 3 over the 2 planned weeks before"}
    assert outcomes_row({d["date"]: d for d in days}, TODAY) == row
    assert row in build_review(days, freelancer(), TODAY)["extras"]
    assert row not in build_review(days, Settings(modules=["sleep"]), TODAY)["extras"]
    assert outcomes_row({}, TODAY) is None
