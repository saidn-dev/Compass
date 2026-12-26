"""What the pages must agree on: found by a red team of all of them together (2026-12-23)."""
from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from app.main import create_app

TODAY = "2026-12-23"
JSON = {"Host": "127.0.0.1:8765", "Content-Type": "application/json"}


def key(back: int) -> str:
    return (date.fromisoformat(TODAY) - timedelta(days=back)).isoformat()


@pytest.fixture
def api(tmp_path):
    client = TestClient(create_app(str(tmp_path / "compass.db")), base_url="http://127.0.0.1:8765")

    def call(method: str, path: str, body=None, status: int = 200):
        r = client.request(method, f"/api{path}", json=body, headers=JSON)
        assert r.status_code == status, r.text
        return r.json() if "json" in r.headers["content-type"] else r

    call("POST", "/onboarding", {"modules": ["sleep", "study", "work"]})
    call("PATCH", "/settings", {"onboarded": True})
    return call


def session(api, back: int, minutes=60, **more) -> dict:
    return api("POST", f"/days/{key(back)}/sessions", {"area": "study", "minutes": minutes, "ended_at": "10:00", **more})


def get(api, page: str) -> dict:
    return api("GET", f"/{page}?date={TODAY}")


def module(api, name: str) -> dict:
    return next(a for a in get(api, "dashboard")["areas"] if a["id"] == name)


# --- two tabs, or a phone and a computer ---

def test_a_stale_tab_cannot_undo_another_tabs_save(api):
    api("PATCH", f"/days/{TODAY}", {"mood": 4, "habits": {"walk": True}})
    api("PATCH", f"/days/{TODAY}", {"note": "from the other tab", "habits": {"read": True}})
    day = api("GET", f"/days/{TODAY}")
    assert (day["mood"], day["note"], day["habits"]) == (4, "from the other tab", {"walk": True, "read": True})


def test_a_day_patch_cannot_touch_sessions_the_date_or_unknown_fields(api):
    session(api, 0)
    day = api("PATCH", f"/days/{TODAY}", {"sessions": [], "date": "2020-01-01", "evil": 1, "study_hours": 1})
    assert len(day["sessions"]) == 1 and day["date"] == TODAY and day["study_hours"] == 1 and "evil" not in day


def test_settings_patch_leaves_the_rest_alone_and_checks_what_it_gets(api):
    api("PATCH", "/settings", {"tone": "direct"})
    api("PATCH", "/settings", {"habits": [{"id": "h1", "name": "Walk"}]})
    s = api("GET", "/settings")
    assert s["clock"] == "24h"
    assert api("PATCH", "/settings", {"clock": "12h"})["clock"] == "12h"
    assert s["tone"] == "direct" and s["habits"][0]["name"] == "Walk" and s["onboarded"] is True
    assert api("PATCH", "/settings", {"evil": 1}, 422)["error"]["message"] == "Unknown setting: evil."
    error = api("PATCH", "/settings", {"courses": [{"name": "X", "parts": [{"name": "A", "weight": 120}]}]}, 422)["error"]
    assert "\n" not in error["message"]
    api("PATCH", "/settings", {"modules": ["moodle"]}, 422)


# --- a renamed goal ---

def test_a_renamed_goal_keeps_its_sessions_on_every_page(api):
    api("PATCH", "/settings", {"study_goals": [{"name": "Exam", "hours": 10, "date": "2026-12-27"}]})
    session(api, 1, task="Exam")
    session(api, 1, area="work", task="Exam")
    api("PATCH", f"/days/{TODAY}", {"tasks": [{"text": "Exam", "done": False, "area": "study"}]})
    api("PATCH", "/settings", {"study_goals": [{"name": "Final exam", "hours": 10, "date": "2026-12-27"}]})
    assert module(api, "study")["details"]["goals"][0]["sessions"] == "1 session · 1 h of 10 h"
    assert {(s["area"], s["task"]) for s in get(api, "focus")["sessions"]} == {("study", "Final exam"), ("work", "Exam")}
    assert api("GET", f"/days/{TODAY}")["tasks"][0]["text"] == "Final exam"


# --- lifetime numbers ---

def test_totals_and_streaks_are_not_cut_at_twelve_weeks(api):
    api("PATCH", "/settings", {"study_goals": [{"name": "Thesis", "hours": 100}]})
    for back in range(100):
        session(api, back, minutes=60, task="Thesis")
    assert module(api, "study")["details"]["goals"][0]["sessions"] == "100 sessions · 100 h of 100 h"
    assert next(s for s in get(api, "insights")["streaks"] if s["label"] == "Logging")["days"] == 100
    assert get(api, "focus")["achievements"]["hours"] == 100


def test_the_first_week_does_not_slide(api):
    for back, hours in [(120, 7), (3, 1)]:
        api("PATCH", f"/days/{key(back)}", {"study_hours": hours})
    rows = get(api, "insights")["focus_report"]["rows"]
    assert {"label": "Against your first week", "value": "6 h a week under", "note": "7 h"} in rows


# --- a switched-off module ---

def test_a_switched_off_modules_sessions_leave_every_page(api):
    session(api, 0, minutes=25)
    session(api, 0, minutes=50, area="work")
    api("POST", "/onboarding", {"modules": ["sleep", "study"]})
    assert get(api, "dashboard")["focus"]["today"]["minutes"] == 25
    assert get(api, "focus")["summary"]["today"]["minutes"] == 25
    assert {"label": "Focus sessions", "value": "1 · 25 min", "note": None} in get(api, "insights")["review"]["extras"]


# --- one deadline, one bedtime ---

def test_home_says_what_the_study_page_plans(api):
    api("PATCH", "/settings", {"study_goals": [{"name": "Exam", "hours": 10, "date": "2026-12-27"}]})
    api("PATCH", f"/days/{key(1)}", {"study_hours": 1})
    home = get(api, "dashboard")
    share = home["study_plan"]["items"][0]
    assert share["share"] == 150
    assert home["next_deadline"] is None  # its share today is already in the plan
    assert {"area_id": "study", "kind": "deadline", "name": "Exam", "date": "2026-12-27",
            "days_left": 4} in home["brief"]["facts"]
    assert module(api, "study")["details"]["goals"][0]["plan"] == share
    # On a rest day the goal has no share today, so Home gets it as the next deadline.
    api("PATCH", f"/days/{TODAY}", {"rest": True})
    assert get(api, "dashboard")["next_deadline"] == {"name": "Exam", "days_left": 4}


def test_a_started_sleep_plan_moves_tonight_everywhere(api):
    api("PATCH", "/settings", {"sleep_schedule": {"bedtime": "23:00", "wake_time": "07:00"}})
    for back in range(1, 5):
        api("PATCH", f"/days/{key(back)}", {"bedtime": "01:00", "wake_time": "07:00"})
    offer = module(api, "sleep")["plan_offer"]
    assert offer["bedtime"] == module(api, "sleep")["tonight_bedtime"] == "22:00"
    api("PATCH", "/settings", {"sleep_plan": {k: offer[k] for k in ("start", "bedtime", "nights", "debt")}})
    sleep = module(api, "sleep")
    assert sleep["plan"]["night"] == 1 and sleep["plan_offer"] is None and sleep["tonight_bedtime"] == "22:00"
    assert get(api, "focus")["energy"]["windows"][-1]["end"] == "22:00"
    api("PATCH", "/settings", {"sleep_plan": None})
    assert module(api, "sleep")["plan"] is None


def test_goal_streaks_can_step_over_rest_and_paused_days(api):
    api("PATCH", f"/days/{key(2)}", {"rest": True})
    api("PATCH", f"/days/{key(6)}", {"study_hours": 1})
    api("PATCH", "/settings", {"shields": [{"start": key(5), "end": key(4), "reason": "exam"}]})
    assert get(api, "focus")["excused"] == [key(5), key(4), key(2)]


# --- the new routes ---

def test_review_route_rates_a_topic(api):
    api("PATCH", "/settings", {"study_goals": [{"name": "Exam", "topics": [{"text": "Trees"}]}]})
    assert get(api, "dashboard")["reviews_due"] == 1
    body = {"goal": "Exam", "topic": "Trees", "rating": "ok", "date": TODAY}
    assert api("POST", "/study/review", body)["study_goals"][0]["topics"][0]["rating"] == "ok"
    assert get(api, "dashboard")["reviews_due"] == 0
    api("POST", "/study/review", {**body, "topic": "Graphs"}, 404)
    api("POST", "/study/review", {**body, "rating": "great"}, 422)
    api("POST", "/study/review", {**body, "date": "soon"}, 422)


def test_timesheet_downloads_a_csv(api):
    api("PATCH", "/settings", {"clients": [{"id": "c1", "name": "Acme", "rate": 30, "currency": "USD"}]})
    session(api, 0, area="work", client="c1", task="Fix nav")
    sheet = api("GET", "/timesheet?client=c1&month=2026-12")
    assert sheet.headers["content-disposition"] == 'attachment; filename="timesheet-acme-2026-12.csv"'
    assert sheet.content.startswith(b"\xef\xbb\xbf") and "Fix nav" in sheet.text
    api("GET", "/timesheet?client=nope&month=2026-12", status=404)
    api("GET", "/timesheet?client=c1&month=2026-99", status=422)


def test_a_sessions_client_can_be_changed_and_cleared(api):
    sid = session(api, 0, area="work", client="c1")["sessions"][0]["id"]
    path = f"/days/{TODAY}/sessions/{sid}"
    assert api("PATCH", path, {"client": "c2"})["sessions"][0]["client"] == "c2"
    assert api("PATCH", path, {"minutes": 30})["sessions"][0]["client"] == "c2"
    assert api("PATCH", path, {"client": ""})["sessions"][0]["client"] is None


def test_everything_new_survives_a_backup(api):
    api("PATCH", "/settings", {
        "sleep_schedule": {"bedtime": "23:00", "wake_time": "07:00"},
        "sleep_plan": {"start": TODAY, "bedtime": "22:30", "nights": 3, "debt": 90},
        "study_goals": [{"name": "Exam", "topics": [{"text": "Trees", "step": 2, "last": key(3), "rating": "ok"}]}],
        "courses": [{"name": "Maths", "target": 70, "parts": [{"name": "Exam", "weight": 100}]}],
        "clients": [{"id": "c1", "name": "Acme", "rate": 30, "currency": "USD"}]})
    session(api, 0, area="work", client="c1")
    api("PATCH", "/days/2026-12-21", {"outcomes": [{"text": "Ship it", "done": True}]})
    backup = api("GET", "/export")
    api("POST", "/import", backup)
    assert api("GET", "/export") == backup


def test_two_tabs_finishing_one_timer_save_one_session(api):
    session(api, 0, minutes=25, task="Exam")
    day = session(api, 0, minutes=25, task="Exam")
    assert len(day["sessions"]) == 1
    assert len(session(api, 0, minutes=25, task="Exam", ended_at="10:30")["sessions"]) == 2
