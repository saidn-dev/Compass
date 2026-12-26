"""The day plan: today's study minutes placed around work, fixed times and sleep."""
import random

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.day_plan import day_plan
from app.db import Repository
from app.main import create_app
from app.models import Commitment, Settings, SleepSchedule, StudyGoal, WorkProfile, WorkSchedule, normalize_day

TODAY = "2026-12-23"  # a Wednesday
JSON = {"Host": "127.0.0.1:8765", "Content-Type": "application/json"}


def goal(**more) -> StudyGoal:
    return StudyGoal(**{"name": "Exam", "date": "2026-12-27", "hours": 10, **more})


def sleeper(**more) -> Settings:
    more.setdefault("modules", ["sleep", "study"])
    more.setdefault("study_goals", [goal()])
    return Settings(sleep_schedule=SleepSchedule(bedtime="22:30", wake_time="07:00"), **more)


def day(rest: bool = False, **fields) -> dict:
    return normalize_day({"rest": rest, **fields}, TODAY)


def history_sessions(first_back: int, count: int, task="Other") -> list[dict]:
    """count days, oldest first, each with two 50-minute evening study sessions."""
    return [normalize_day({"sessions": [
        {"id": f"a{i}", "area": "study", "task": task, "minutes": 50, "ended_at": "21:50"},
        {"id": f"b{i}", "area": "study", "task": task, "minutes": 50, "ended_at": "20:50"}]},
        f"2026-12-{14 + i:02d}") for i in range(count)][:count - first_back]


def rows(plan: dict) -> list[tuple[str, int]]:
    return [(s["start"], s["minutes"]) for s in plan["sessions"]]


# --- what the plan holds with and without Study ---

def test_no_modules_has_no_plan():
    assert day_plan(Settings(), [], TODAY) is None


def test_without_study_the_day_is_laid_out_with_no_sessions():
    # The goal is left over from when Study was on, so nothing is placed or warned about.
    got = day_plan(sleeper(modules=["sleep", "work"], study_goals=[goal(hours=500)], work=WorkProfile(
        schedule=WorkSchedule(days=[2], start="09:00", end="17:00"))), [], TODAY)
    assert (got["wake"], got["bed"]) == ("07:00", "22:30")
    assert got["busy"] == [{"label": "Work", "start": "09:00", "end": "17:00"}]
    assert got["sessions"] == [] and got["unplaced"] == 0 and got["warnings"] == []


def test_a_bedtime_after_midnight_reads_as_a_clock_time():
    late = Settings(modules=["sleep"], sleep_schedule=SleepSchedule(bedtime="00:30", wake_time="08:00"))
    assert day_plan(late, [], TODAY)["bed"] == "00:30"


def test_no_goals_still_reports_the_day():
    # Planned 07:00 to 22:30 leaves 08:00 to 21:30 free.
    got = day_plan(sleeper(study_goals=[]), [], TODAY)
    assert got == {"assumed": False, "wake": "07:00", "bed": "22:30", "free": 810, "busy": [], "sessions": [], "unplaced": 0, "warnings": []}


def test_assumed_hours_without_the_sleep_module():
    # 08:00 to 22:00 assumed, so 09:00 to 21:00 is usable. Nothing to prefer, so earliest.
    got = day_plan(Settings(modules=["study"], study_goals=[goal()]), [], TODAY)
    assert got["wake"] is None and got["bed"] is None
    assert got["assumed"] is True and got["free"] == 720 and got["busy"] == []
    assert rows(got) == [("09:00", 50), ("10:00", 50), ("11:00", 50)]


def test_planned_hours_count_without_the_sleep_module():
    # Awake 10:00 to 01:00, so sessions start at 11:00. Logs from when Sleep was on change nothing.
    s = Settings(modules=["study"], study_goals=[goal()],
                 sleep_schedule=SleepSchedule(bedtime="01:00", wake_time="10:00"))
    got = day_plan(s, [], TODAY)
    assert (got["assumed"], got["wake"], got["bed"], got["free"]) == (False, "10:00", "01:00", 780)
    assert rows(got) == [("11:00", 50), ("12:00", 50), ("13:00", 50)]
    assert day_plan(s, [day(bedtime="04:00", wake_time="06:00", sleep_hours=2)], TODAY) == got


# --- busy time ---

def worker(**more) -> Settings:
    more.setdefault("modules", ["sleep", "study", "work"])
    more.setdefault("study_goals", [])
    return sleeper(work=WorkProfile(schedule=WorkSchedule(days=[0, 1, 2, 3, 4], start="09:00", end="17:00")),
                   **more)


def test_a_work_day_leaves_less_free_than_the_weekend():
    wednesday = day_plan(worker(), [], TODAY)
    assert wednesday["free"] == 300  # 45 min before work, 255 after the buffer
    assert wednesday["busy"] == [{"label": "Work", "start": "09:00", "end": "17:00"}]
    saturday = day_plan(worker(), [], "2026-12-26")
    assert saturday["free"] == 810 and saturday["busy"] == []


def test_a_fixed_time_is_widened_by_a_quarter_hour():
    s = sleeper(commitments=[Commitment(name="Choir", days=[2], start="09:00", end="10:00")])
    got = day_plan(s, [], TODAY)
    assert got["busy"] == [{"label": "Choir", "start": "09:00", "end": "10:00"}]
    assert got["free"] == 720  # 810 less the 45-minute gap and the 15 after Choir
    assert rows(got) == [("10:15", 50), ("17:00", 50), ("18:00", 50)]  # the first peak, then the second


def test_an_overnight_fixed_time_blocks_the_next_morning():
    s = sleeper(commitments=[Commitment(name="Shift", days=[1], start="22:00", end="09:00")])
    got = day_plan(s, [], TODAY)
    assert got["busy"] == [{"label": "Shift", "start": "22:00", "end": "09:00"}]
    assert got["free"] == 735  # 09:15 (15 after the shift) to 21:30
    assert rows(got) == [("09:15", 50), ("10:15", 50), ("17:00", 50)]


def test_a_bedtime_after_midnight_keeps_tomorrow_out_too():
    s = Settings(modules=["sleep", "study"], sleep_schedule=SleepSchedule(bedtime="01:00", wake_time="09:00"),
                 study_goals=[goal()],
                 commitments=[Commitment(name="Shift", days=[2], start="23:00", end="08:00")])
    got = day_plan(s, [], TODAY)
    assert got["assumed"] is False and got["free"] == 765  # 10:00 to 22:45, the buffer after 23:00
    assert got["busy"] == [{"label": "Shift", "start": "23:00", "end": "08:00"}]
    assert rows(got) == [("11:00", 50), ("12:00", 50), ("13:00", 50)]  # the 09:00 wake's peak


def test_sessions_never_touch_busy_time_or_each_other():
    got = day_plan(worker(study_goals=[goal()]), [], TODAY)
    assert rows(got) == [("17:15", 50), ("18:15", 50), ("19:15", 50)]  # 15 after work, 10 apart
    for session in got["sessions"]:
        for block in got["busy"]:
            assert session["start"] >= block["end"] or session["end"] <= block["start"]
    gaps = [(int(later["start"][:2]) - int(earlier["start"][:2])) * 60
            + int(later["start"][3:]) - int(earlier["start"][3:])
            for earlier, later in zip(got["sessions"], got["sessions"][1:])]
    assert all(gap >= 60 for gap in gaps)  # 50 minutes plus the 10 between


# --- where the sessions go ---

def test_known_best_hours_beat_the_energy_peak():
    s = sleeper(study_goals=[goal(date="2027-01-04")])  # 12 days out: one 50-minute share
    days = history_sessions(1, 9)
    assert day_plan(s, days, TODAY)["sessions"] == [{"goal": "Exam", "start": "20:00", "end": "20:50",
                                                     "minutes": 50}]
    # Without the history the energy peak, 09:00 to 12:00, decides.
    assert rows(day_plan(s, [], TODAY)) == [("09:00", 50)]


def test_the_afternoon_dip_is_avoided():
    s = sleeper(study_goals=[goal(date="2027-01-04")],
                commitments=[Commitment(name="A", days=[2], start="08:00", end="14:00"),
                             Commitment(name="B", days=[2], start="15:30", end="20:00")])
    got = day_plan(s, [], TODAY)
    assert got["free"] == 135  # 14:15 to 15:15 and 20:15 to 21:30
    assert rows(got) == [("20:15", 50)]  # the 14:15 gap sits in the dip
    # Without the sleep module there is no dip, so the earliest gap wins.
    plain = s.model_copy(update={"modules": ["study"], "sleep_schedule": None})
    assert rows(day_plan(plain, [], TODAY)) == [("14:15", 50)]


def test_now_shortens_the_day_and_rounds_up():
    got = day_plan(sleeper(), [], TODAY, "20:00")
    assert got["free"] == 90  # 20:00 to 21:30
    assert rows(got) == [("20:00", 50), ("21:00", 30)]  # the second shrinks to what fits
    assert got["unplaced"] == 70
    # 19:57 is rounded up to 20:00, not back into the past.
    assert day_plan(sleeper(), [], TODAY, "19:57")["sessions"][0]["start"] == "20:00"


def test_study_done_today_shrinks_what_is_left():
    done = day(sessions=[{"id": "s1", "area": "study", "task": "Exam", "minutes": 50, "ended_at": "10:00"}])
    got = day_plan(sleeper(), [done], TODAY)
    assert rows(got) == [("09:00", 50), ("10:00", 50)] and got["unplaced"] == 0


def test_nothing_fits_when_a_fixed_time_covers_the_day():
    s = sleeper(commitments=[Commitment(name="Conference", days=[2], start="06:00", end="23:00")])
    got = day_plan(s, [], TODAY)
    assert got["free"] == 0 and got["sessions"] == []
    assert got["unplaced"] == 150 and got["busy"] == [
        {"label": "Conference", "start": "06:00", "end": "23:00"}]


def test_a_rest_day_places_nothing():
    got = day_plan(sleeper(), [day(rest=True)], TODAY)
    assert got["sessions"] == [] and got["unplaced"] == 0 and got["free"] == 810
    assert got["warnings"] == []  # the day gives no free time, but 3 days are still plenty


# --- deadline warnings ---

def test_a_warning_when_the_hours_do_not_fit_the_days_left():
    s = Settings(modules=["study"], study_goals=[goal(date="2026-12-24")])  # 10 h by tomorrow
    got = day_plan(s, [], TODAY)
    assert got["warnings"] == [{"goal": "Exam", "date": "2026-12-24", "short": 240,
                                "text": "Exam needs 4 h more than your free time before Thu 24 Dec."}]
    assert got["unplaced"] == 250  # the day's 360, in 7 sessions, of the 600 asked


def test_two_goals_share_the_same_free_time():
    s = Settings(modules=["study"], study_goals=[goal(date="2026-12-24"),
                                                 StudyGoal(name="Later", date="2026-12-25", hours=6)])
    got = day_plan(s, [], TODAY)
    assert [w["short"] for w in got["warnings"]] == [240, 240]
    assert got["warnings"][1]["text"] == "Later needs 4 h more than your free time before Fri 25 Dec."


def test_finished_and_past_goals_warn_about_nothing():
    done = day(sessions=[{"id": "s1", "area": "study", "task": "Exam", "minutes": 60, "ended_at": "10:00"}])
    finished = day_plan(Settings(modules=["study"], study_goals=[goal(hours=1)]), [done], TODAY)
    past = day_plan(Settings(modules=["study"], study_goals=[goal(date="2026-12-01", hours=5)]), [], TODAY)
    assert finished["warnings"] == [] and finished["sessions"] == []
    assert past["warnings"] == [] and past["sessions"] == []


def test_warnings_count_work_hours_not_a_flat_day():
    # Wed to Fri give 300 each around work, Sat and Sun 360: 27 h before Monday.
    fits = day_plan(worker(study_goals=[goal(date="2026-12-28", hours=27)]), [], TODAY)
    short = day_plan(worker(study_goals=[goal(date="2026-12-28", hours=30)]), [], TODAY)
    assert fits["warnings"] == [] and short["warnings"][0]["short"] == 180


def test_warnings_count_whole_weeks():
    # Two weeks hold ten work days of 300 and four free days of 360: 74 h.
    got = day_plan(worker(study_goals=[goal(date="2027-01-06", hours=75)]), [], TODAY)
    assert got["warnings"][0]["short"] == 60


def test_warnings_count_only_what_is_left_of_today():
    # 20:30 to 21:30 is all that is left before an exam tomorrow.
    got = day_plan(worker(study_goals=[goal(date="2026-12-24", hours=2)]), [], TODAY, "20:30")
    assert got["warnings"][0]["short"] == 60


def test_one_late_morning_does_not_shrink_the_days_to_come():
    # Today: 13:00 to 21:30, over the 360 limit. The other three days keep 360 too.
    s = sleeper(study_goals=[goal(hours=24)], commitments=[Commitment(name="Course", days=[3], start="14:00", end="21:00")])
    late = day(bedtime="04:00", wake_time="12:00")
    # Thursday 08:00 to 13:45 is 345, so 360 + 345 + 360 + 360 = 1425 of 1440.
    assert day_plan(s, [late], TODAY)["warnings"][0]["short"] == 15


def test_a_shortened_session_carries_the_rest_to_the_next_gap():
    # Two gaps of 30 minutes, 09:00 and 20:30, for an hour of study.
    s = Settings(modules=["study"], study_goals=[goal(date="2026-12-24", hours=1)],
                 commitments=[Commitment(name="Course", days=[2], start="09:45", end="20:15")])
    got = day_plan(s, [], TODAY)
    assert rows(got) == [("09:00", 30), ("20:30", 30)] and got["unplaced"] == 0


def test_sessions_never_overlap_anything_in_many_made_up_weeks():
    rng = random.Random(7)
    clock = lambda: f"{rng.randrange(24):02d}:{rng.randrange(0, 60, 5):02d}"  # noqa: E731
    placed = 0
    for _ in range(2000):
        fixed = []
        for n in range(rng.randrange(5)):
            start, end = clock(), clock()
            if start != end:
                fixed.append(Commitment(name=f"Fixed {n}", days=rng.sample(range(7), 3), start=start, end=end))
        bed, wake = rng.choice(["21:30", "23:00", "00:30", "02:00"]), rng.choice(["05:30", "07:00", "09:30"])
        s = Settings(modules=["sleep", "study"], sleep_schedule=SleepSchedule(bedtime=bed, wake_time=wake),
                     commitments=fixed, study_goals=[goal(hours=rng.randrange(1, 40))])
        got = day_plan(s, [], TODAY, rng.choice([None, "10:02", "18:40"]))

        def at(time: str) -> int:
            """Minutes after midnight, with the hours before waking counted as the night after."""
            minutes = int(time[:2]) * 60 + int(time[3:])
            return minutes + 1440 if minutes < int(wake[:2]) * 60 else minutes
        spans = [(at(x["start"]), at(x["start"]) + x["minutes"]) for x in got["sessions"]]
        placed += len(spans)
        assert all(a[1] + 10 <= b[0] for a, b in zip(spans, spans[1:]))
        assert sum(b - a for a, b in spans) <= 360
        for c in fixed:
            for off in (-1, 0, 1):
                if (2 + off) % 7 in c.days:
                    begin = int(c.start[:2]) * 60 + int(c.start[3:]) + off * 1440
                    end = int(c.end[:2]) * 60 + int(c.end[3:]) + off * 1440 + (1440 if c.end < c.start else 0)
                    assert all(b <= begin - 15 or a >= end + 15 for a, b in spans), (c, got)
    assert placed > 2000


# --- the model ---

@pytest.mark.parametrize("bad", [
    {"name": "Choir", "days": [], "start": "19:00", "end": "21:00"},
    {"name": "Choir", "days": [2, 2], "start": "19:00", "end": "21:00"},
    {"name": "Choir", "days": [7], "start": "19:00", "end": "21:00"},
    {"name": "Choir", "days": [2], "start": "19:00", "end": "19:00"},
    {"name": "Choir", "days": [2], "start": "25:00", "end": "21:00"},
], ids=repr)
def test_a_bad_fixed_time_is_rejected(bad):
    with pytest.raises(ValidationError):
        Commitment(**bad)


def test_settings_and_backup_round_trip_with_fixed_times(tmp_path):
    s = Settings(modules=["study"], commitments=[
        Commitment(name="Choir", days=[2], start="19:00", end="21:00"),
        Commitment(name="Shift", days=[1], start="22:00", end="09:00")])
    assert Settings.model_validate(s.model_dump()) == s
    repo = Repository(str(tmp_path / "compass.db"))
    repo.put_settings(s)
    assert repo.get_settings() == s
    fresh = Repository(str(tmp_path / "other.db"))
    fresh.import_all(repo.export_all())
    assert fresh.export_all() == repo.export_all()


# --- the route ---

@pytest.fixture
def client(tmp_path) -> TestClient:
    return TestClient(create_app(str(tmp_path / "compass.db")), base_url="http://127.0.0.1:8765")


def onboard(client, modules) -> None:
    r = client.post("/api/onboarding", json={"modules": list(modules)}, headers=JSON)
    assert r.status_code == 200, r.text
    r = client.put("/api/settings", json={**r.json(), "onboarded": True}, headers=JSON)
    assert r.status_code == 200, r.text


def test_the_plan_route(client):
    onboard(client, ("sleep", "study"))
    s = client.get("/api/settings", headers=JSON).json()
    r = client.put("/api/settings", headers=JSON, json={
        **s, "sleep_schedule": {"bedtime": "22:30", "wake_time": "07:00"},
        "study_goals": [{"name": "Exam", "date": "2026-12-27", "hours": 10}]})
    assert r.status_code == 200, r.text
    body = client.get("/api/plan?date=2026-12-23", headers=JSON).json()
    assert body["plan"]["assumed"] is False and body["plan"]["free"] == 810
    assert rows(body["plan"]) == [("09:00", 50), ("10:00", 50), ("11:00", 50)]
    evening = client.get("/api/plan?date=2026-12-23&now=20:00", headers=JSON).json()["plan"]
    assert rows(evening) == [("20:00", 50), ("21:00", 30)] and evening["unplaced"] == 70


def test_the_plan_route_with_bad_input_or_no_modules(client):
    assert client.get("/api/plan?date=2026-12-23", headers=JSON).json() == {"plan": None}
    onboard(client, ("sleep",))
    assert client.get("/api/plan?date=2026-12-23", headers=JSON).json()["plan"]["sessions"] == []
    for path in ("/api/plan?date=tomorrow", "/api/plan?date=2026-12-23&now=25:00",
                 "/api/plan?date=2026-12-23&now=o%27clock"):
        r = client.get(path, headers=JSON)
        assert r.status_code == 422, r.text
        assert set(r.json()) == {"error"}


# --- the part of the day they said they focus best ---

@pytest.mark.parametrize("focus, first, last", [("morning", 5, 12), ("afternoon", 12, 17), ("evening", 17, 24)])
def test_sessions_go_to_the_time_they_said_they_focus_best(focus, first, last):
    got = day_plan(sleeper(work=WorkProfile(focus=focus)), [], TODAY)
    assert got["sessions"] and all(first <= int(s["start"][:2]) < last for s in got["sessions"])


def test_no_answer_and_varies_plan_the_same():
    assert day_plan(sleeper(work=WorkProfile(focus="varies")), [], TODAY) == day_plan(sleeper(), [], TODAY)


def test_real_best_hours_beat_the_answer():
    days = history_sessions(0, 8)
    assert day_plan(sleeper(work=WorkProfile(focus="morning")), days, TODAY) == day_plan(sleeper(), days, TODAY)
