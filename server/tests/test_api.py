import json

import pytest
from fastapi.testclient import TestClient

from app.main import create_app

HOST = {"Host": "127.0.0.1:8765"}
JSON = {**HOST, "Content-Type": "application/json"}


@pytest.fixture
def client(tmp_path) -> TestClient:
    return TestClient(create_app(str(tmp_path / "compass.db")), base_url="http://127.0.0.1:8765")


def onboard(client, modules=("sleep", "study", "work")) -> None:
    """Pick modules, then finish onboarding the way the page's last step does."""
    r = client.post("/api/onboarding", json={"modules": list(modules)}, headers=HOST)
    assert r.status_code == 200, r.text
    r = client.put("/api/settings", json={**r.json(), "onboarded": True}, headers=HOST)
    assert r.status_code == 200, r.text


def assert_error(r, status: int) -> None:
    assert r.status_code == status, r.text
    body = r.json()
    assert set(body) == {"error"}
    assert isinstance(body["error"]["code"], str)
    assert isinstance(body["error"]["message"], str)


# --- settings and onboarding ---

def test_fresh_app_is_not_onboarded(client):
    r = client.get("/api/settings", headers=HOST)
    assert r.status_code == 200
    assert r.json()["onboarded"] is False


def test_onboarding_with_removed_movement_module_is_rejected(client):
    # Movement (steps) was taken out of v1; it comes back with app connections in v2.
    r = client.post("/api/onboarding", headers=HOST,
                    json={"modules": ["sleep", "steps"]})
    assert_error(r, 422)
    assert client.get("/api/settings", headers=HOST).json()["onboarded"] is False


def test_onboarding_with_unknown_module_is_rejected(client):
    assert_error(client.post("/api/onboarding", json={"modules": ["moodle"]}, headers=HOST), 422)


def test_onboarding_without_modules_field_is_rejected(client):
    assert_error(client.post("/api/onboarding", json={}, headers=HOST), 422)


def test_onboarding_with_three_modules_updates_settings(client):
    onboard(client)
    s = client.get("/api/settings", headers=HOST).json()
    assert s["onboarded"] is True
    assert s["modules"] == ["sleep", "study", "work"]
    assert [t["area_id"] for t in s["targets"]] == ["sleep", "study", "work"]


def test_onboarding_alone_does_not_finish_onboarding(client):
    r = client.post("/api/onboarding", json={"modules": ["sleep"]}, headers=HOST)
    assert r.json()["onboarded"] is False
    assert client.get("/api/settings", headers=HOST).json()["onboarded"] is False
    client.put("/api/settings", json={**r.json(), "onboarded": True}, headers=HOST)
    assert client.get("/api/settings", headers=HOST).json()["onboarded"] is True


def test_put_settings_replaces_them(client):
    onboard(client)
    s = client.get("/api/settings", headers=HOST).json()
    s["theme"] = "dark"
    s["targets"][0]["target"] = 8
    r = client.put("/api/settings", json=s, headers=HOST)
    assert r.status_code == 200
    again = client.get("/api/settings", headers=HOST).json()
    assert again["theme"] == "dark"
    assert again["targets"][0]["target"] == 8


def test_put_settings_with_zero_target_is_rejected(client):
    onboard(client)
    s = client.get("/api/settings", headers=HOST).json()
    s["targets"][0]["target"] = 0
    assert_error(client.put("/api/settings", json=s, headers=HOST), 422)


def test_put_settings_with_schedule_round_trips(client):
    onboard(client)
    s = client.get("/api/settings", headers=HOST).json()
    s["sleep_schedule"] = {"bedtime": "22:30", "wake_time": "06:30"}
    assert client.put("/api/settings", json=s, headers=HOST).status_code == 200
    saved = client.get("/api/settings", headers=HOST).json()
    assert saved["sleep_schedule"] == {"bedtime": "22:30", "wake_time": "06:30", "wind_down": True}
    assert next(t for t in saved["targets"] if t["area_id"] == "sleep")["target"] == 8


def test_put_settings_with_equal_times_is_rejected(client):
    onboard(client)
    s = client.get("/api/settings", headers=HOST).json()
    s["sleep_schedule"] = {"bedtime": "22:30", "wake_time": "22:30"}
    assert_error(client.put("/api/settings", json=s, headers=HOST), 422)


def test_put_settings_with_study_goals_round_trips(client):
    onboard(client)
    s = client.get("/api/settings", headers=HOST).json()
    s["study_goals"] = [
        {"name": "Data Structures exam", "date": "2026-12-12"},
        {"name": "Linear Algebra", "date": ""},
    ]
    assert client.put("/api/settings", json=s, headers=HOST).status_code == 200
    saved = client.get("/api/settings", headers=HOST).json()
    assert saved["study_goals"] == [
        {"name": "Data Structures exam", "date": "2026-12-12", "hours": None, "steps": [], "topics": []},
        {"name": "Linear Algebra", "date": None, "hours": None, "steps": [], "topics": []},
    ]


def test_put_settings_with_study_and_no_goals_is_accepted(client):
    onboard(client)
    s = client.get("/api/settings", headers=HOST).json()
    assert "study" in s["modules"]
    r = client.put("/api/settings", json={**s, "study_goals": []}, headers=HOST)
    assert r.status_code == 200, r.text


def test_put_settings_with_bad_study_date_is_rejected(client):
    onboard(client)
    s = client.get("/api/settings", headers=HOST).json()
    s["study_goals"] = [{"name": "Exam", "date": "2026-02-30"}]
    assert_error(client.put("/api/settings", json=s, headers=HOST), 422)


def test_put_settings_with_unknown_module_is_rejected(client):
    s = client.get("/api/settings", headers=HOST).json()
    s["modules"] = ["moodle"]
    assert_error(client.put("/api/settings", json=s, headers=HOST), 422)


# --- days ---

def test_unknown_day_is_empty(client):
    r = client.get("/api/days/2026-10-20", headers=HOST)
    assert r.status_code == 200
    day = r.json()
    assert day["date"] == "2026-10-20"
    assert day["sleep_hours"] is None and day["tasks"] == [] and day["note"] == ""


def test_blank_number_is_stored_as_null(client):
    r = client.put("/api/days/2026-10-20", json={"sleep_hours": "", "study_hours": 0}, headers=HOST)
    assert r.status_code == 200
    day = client.get("/api/days/2026-10-20", headers=HOST).json()
    assert day["sleep_hours"] is None
    assert day["study_hours"] == 0


def test_put_day_with_times_works_out_hours(client):
    client.put("/api/days/2026-10-20", json={"bedtime": "23:00", "wake_time": "06:30"}, headers=HOST)
    day = client.get("/api/days/2026-10-20", headers=HOST).json()
    assert day["sleep_hours"] == 7.5
    assert day["bedtime"] == "23:00" and day["wake_time"] == "06:30"


def test_goal_hours_win_when_times_cleared(client):
    client.put("/api/days/2026-10-20", json={"bedtime": "23:00", "wake_time": "06:30"}, headers=HOST)
    client.put("/api/days/2026-10-20", json={"sleep_hours": 6, "bedtime": None, "wake_time": None}, headers=HOST)
    assert client.get("/api/days/2026-10-20", headers=HOST).json()["sleep_hours"] == 6


def test_partial_times_with_null_hours_is_a_gap(client):
    client.put("/api/days/2026-10-20", json={"sleep_hours": 7}, headers=HOST)
    client.put("/api/days/2026-10-20", json={"bedtime": "23:00", "wake_time": None, "sleep_hours": None}, headers=HOST)
    assert client.get("/api/days/2026-10-20", headers=HOST).json()["sleep_hours"] is None


def test_put_day_uses_the_date_in_the_path(client):
    client.put("/api/days/2026-10-20", json={"date": "1999-01-01", "sleep_hours": 7}, headers=HOST)
    assert client.get("/api/days/2026-10-20", headers=HOST).json()["sleep_hours"] == 7
    assert client.get("/api/days/1999-01-01", headers=HOST).json()["sleep_hours"] is None


def test_put_day_keeps_any_number_of_tasks(client):
    tasks = [{"text": t, "done": False} for t in "abcdefg"]
    assert client.put("/api/days/2026-10-20", json={"tasks": tasks}, headers=HOST).status_code == 200
    assert client.get("/api/days/2026-10-20", headers=HOST).json()["tasks"] == tasks


def test_bad_date_is_rejected(client):
    assert_error(client.get("/api/days/2026-13-01", headers=HOST), 422)
    assert_error(client.put("/api/days/20261020", json={}, headers=HOST), 422)


def test_put_day_with_non_object_body_is_rejected(client):
    assert_error(client.put("/api/days/2026-10-20", json=[1, 2], headers=HOST), 422)


# --- bulk ---

def test_bulk_merges_numbers_and_keeps_everything_else(client):
    client.put("/api/days/2026-10-20", headers=HOST, json={
        "sleep_hours": 7, "note": "keep me", "habits": {"read": True},
        "tasks": [{"text": "keep", "done": True}],
    })
    r = client.post("/api/days/bulk", headers=HOST, json={"days": [
        {"date": "2026-10-20", "study_hours": 3, "note": "overwrite?", "tasks": [], "habits": {}},
        {"date": "2026-10-21", "work_hours": 6},
    ]})
    assert r.status_code == 200
    assert r.json() == {"saved": 2, "skipped": []}
    day = client.get("/api/days/2026-10-20", headers=HOST).json()
    assert day["study_hours"] == 3
    assert day["sleep_hours"] == 7
    assert day["note"] == "keep me"
    assert day["habits"] == {"read": True}
    assert day["tasks"] == [{"text": "keep", "done": True}]
    assert client.get("/api/days/2026-10-21", headers=HOST).json()["work_hours"] == 6


def test_bulk_reports_bad_dates_and_values(client):
    r = client.post("/api/days/bulk", headers=HOST, json={"days": [
        {"date": "not-a-date", "work_hours": 1},
        {"date": "2026-10-20", "work_hours": "abc"},
        {"date": "2026-10-21", "work_hours": None},
        {"date": "2026-10-22"},
        "junk",
        {"date": "2026-10-23", "work_hours": 5},
    ]})
    assert r.status_code == 200
    body = r.json()
    assert body["saved"] == 1
    assert [s["date"] for s in body["skipped"]] == ["not-a-date", "2026-10-20", "2026-10-21", "2026-10-22", None]
    assert all(isinstance(s["reason"], str) and s["reason"] for s in body["skipped"])
    assert client.get("/api/days/2026-10-20", headers=HOST).json()["work_hours"] is None


def test_bulk_sleep_hours_skip_days_with_bed_and_wake_times(client):
    # Those days' hours come from their times, so imported hours would be silently replaced.
    client.put("/api/days/2026-10-20", json={"bedtime": "23:00", "wake_time": "06:30"}, headers=HOST)
    r = client.post("/api/days/bulk", headers=HOST, json={"days": [
        {"date": "2026-10-20", "sleep_hours": 6},
        {"date": "2026-10-21", "sleep_hours": 6},
    ]})
    assert r.json()["saved"] == 1
    assert [s["date"] for s in r.json()["skipped"]] == ["2026-10-20"]
    assert "bed and wake times" in r.json()["skipped"][0]["reason"]
    assert client.get("/api/days/2026-10-20", headers=HOST).json()["sleep_hours"] == 7.5
    assert client.get("/api/days/2026-10-21", headers=HOST).json()["sleep_hours"] == 6


def test_bulk_never_writes_a_zero_for_a_bad_value(client):
    client.put("/api/days/2026-10-20", json={"work_hours": 4}, headers=HOST)
    client.post("/api/days/bulk", headers=HOST, json={"days": [{"date": "2026-10-20", "work_hours": ""}]})
    assert client.get("/api/days/2026-10-20", headers=HOST).json()["work_hours"] == 4


def test_bulk_without_days_list_is_rejected(client):
    assert_error(client.post("/api/days/bulk", json={"days": "nope"}, headers=HOST), 422)


# --- dashboard ---

def test_dashboard_has_brief_and_one_card_per_enabled_area(client):
    onboard(client)
    for d, hours in [("2026-10-19", 6), ("2026-10-20", 6.5), ("2026-10-21", 6.7)]:
        client.put(f"/api/days/{d}", json={"sleep_hours": hours, "habits": {"read": True}}, headers=HOST)
    r = client.get("/api/dashboard?date=2026-10-21", headers=HOST)
    assert r.status_code == 200
    body = r.json()
    assert body["brief"]["action"] == "Set a wind-down alarm 30 minutes before bed tonight."
    assert body["brief"]["facts"]
    assert [a["id"] for a in body["areas"]] == ["sleep", "study", "work"]
    by_id = {a["id"]: a for a in body["areas"]}
    assert by_id["sleep"]["score_label"] == "Optimal"  # 6.4 of 7.5 h scores 85
    assert by_id["sleep"]["reason"] == "Mostly logging: 3 of 7 days"
    assert by_id["sleep"]["value"] == 6.4
    assert by_id["sleep"]["target"] == 7.5
    assert by_id["sleep"]["series"] == [None, None, None, None, 6, 6.5, 6.7]
    assert by_id["sleep"]["trend"] in ("up", "down", "flat", "none")
    assert by_id["study"]["score_label"] == "No data"
    assert by_id["study"]["value"] is None and by_id["study"]["progress"] is None
    for area in body["areas"]:
        assert "status" not in area
        assert {"label", "unit", "mode", "progress"} <= set(area)


def test_dashboard_sleep_has_usual_times_only_with_a_schedule(client):
    onboard(client)
    body = client.get("/api/dashboard?date=2026-11-28", headers=HOST).json()
    assert "usual_times" not in next(a for a in body["areas"] if a["id"] == "sleep")
    s = client.get("/api/settings", headers=HOST).json()
    s["sleep_schedule"] = {"bedtime": "22:30", "wake_time": "06:30"}
    client.put("/api/settings", json=s, headers=HOST)
    for d, bed in [("2026-11-25", "23:00"), ("2026-11-26", "23:20"), ("2026-11-27", "23:40")]:
        client.put(f"/api/days/{d}", json={"bedtime": bed, "wake_time": "07:00"}, headers=HOST)
    client.put("/api/days/2026-11-28", json={"bedtime": "01:00"}, headers=HOST)  # today is not counted
    areas = client.get("/api/dashboard?date=2026-11-28", headers=HOST).json()["areas"]
    assert next(a for a in areas if a["id"] == "sleep")["usual_times"] == {
        "bedtime": {"time": "23:20", "source": "usual"},
        "wake_time": {"time": "07:00", "source": "usual"},
    }


def test_dashboard_habits_grid_and_completion(client):
    s = client.get("/api/settings", headers=HOST).json()
    s["habits"] = [{"id": "read", "name": "Read"}]
    client.put("/api/settings", json=s, headers=HOST)
    onboard(client, ["sleep"])
    client.put("/api/days/2026-10-20", json={"habits": {"read": True}}, headers=HOST)
    client.put("/api/days/2026-10-21", json={"sleep_hours": 7}, headers=HOST)
    habits = client.get("/api/dashboard?date=2026-10-21", headers=HOST).json()["habits"]
    assert habits["completion"] == 50.0
    row = habits["grid"][0]
    assert row["id"] == "read" and row["name"] == "Read"
    assert [c["date"] for c in row["days"]][-2:] == ["2026-10-20", "2026-10-21"]
    assert [c["done"] for c in row["days"]] == [None, None, None, None, None, True, False]


def test_dashboard_with_all_gaps_asks_for_first_log(client):
    onboard(client)
    brief = client.get("/api/dashboard?date=2026-10-21", headers=HOST).json()["brief"]
    assert brief == {"action": "Log today's numbers to get your first brief.",
                     "limit": None, "warning": None, "facts": []}


def test_dashboard_defaults_to_today(client):
    onboard(client)
    assert client.get("/api/dashboard", headers=HOST).status_code == 200


def test_dashboard_bad_date_is_rejected(client):
    assert_error(client.get("/api/dashboard?date=tomorrow", headers=HOST), 422)


# --- export / import ---

def test_export_then_import_round_trips(client, tmp_path):
    onboard(client)
    client.put("/api/days/2026-10-20", json={"sleep_hours": 7, "note": "'; DROP TABLE days;--"}, headers=HOST)
    backup = client.get("/api/export", headers=HOST).json()

    other = TestClient(create_app(str(tmp_path / "other.db")), base_url="http://127.0.0.1:8765")
    r = other.post("/api/import", content=json.dumps(backup), headers=JSON)
    assert r.status_code == 200
    assert other.get("/api/export", headers=HOST).json() == backup


def test_import_of_backup_without_sleep_times_still_works(client):
    # Backups made before the sleep schedule existed have no times at all.
    onboard(client)
    client.put("/api/days/2026-10-20", json={"sleep_hours": 7}, headers=HOST)
    backup = client.get("/api/export", headers=HOST).json()
    del backup["settings"]["sleep_schedule"]
    for day in backup["days"]:
        del day["bedtime"], day["wake_time"]
    r = client.post("/api/import", content=json.dumps(backup), headers=JSON)
    assert r.status_code == 200
    assert client.get("/api/days/2026-10-20", headers=HOST).json()["sleep_hours"] == 7


def test_import_over_two_megabytes_is_rejected_and_data_kept(client):
    onboard(client)
    before = client.get("/api/export", headers=HOST).json()
    big = json.dumps({"schema": 1, "settings": {}, "days": [], "pad": "x" * (3 * 1024 * 1024)})
    assert_error(client.post("/api/import", content=big, headers=JSON), 413)
    assert client.get("/api/export", headers=HOST).json() == before


def test_import_of_bad_json_is_rejected_and_data_kept(client):
    onboard(client)
    before = client.get("/api/export", headers=HOST).json()
    assert_error(client.post("/api/import", content="{not json", headers=JSON), 400)
    assert client.get("/api/export", headers=HOST).json() == before


def test_import_with_wrong_schema_is_rejected_and_data_kept(client):
    onboard(client)
    before = client.get("/api/export", headers=HOST).json()
    bad = {**before, "schema": 99}
    assert_error(client.post("/api/import", content=json.dumps(bad), headers=JSON), 422)
    assert client.get("/api/export", headers=HOST).json() == before


def test_import_of_wrong_types_is_rejected_and_data_kept(client):
    onboard(client)
    before = client.get("/api/export", headers=HOST).json()
    for bad in ["[]", '"text"', json.dumps({**before, "days": "nope"})]:
        assert_error(client.post("/api/import", content=bad, headers=JSON), 422)
    assert client.get("/api/export", headers=HOST).json() == before


# --- sleep suggestion ---

def test_sleep_suggestion_with_everything_skipped(client):
    r = client.post("/api/sleep/suggestion", json={}, headers=HOST)
    assert r.status_code == 200
    assert r.json()["hours"] == 8 and r.json()["bedtime"] is None


def test_sleep_suggestion_with_answers(client):
    answers = {"age": "18_25", "role": "student", "habits": ["alcohol"], "wake_time": "06:30"}
    body = client.post("/api/sleep/suggestion", json=answers, headers=HOST).json()
    assert body["bedtime"] == "22:30" and len(body["tips"]) == 1


@pytest.mark.parametrize("answers", [{"age": "40"}, {"role": "pilot"}, {"habits": ["coffee"]}, {"wake_time": "6am"}])
def test_sleep_suggestion_rejects_unknown_answers(client, answers):
    assert_error(client.post("/api/sleep/suggestion", json=answers, headers=HOST), 422)


def test_sleep_suggestion_saves_nothing(client):
    onboard(client)
    before = client.get("/api/export", headers=HOST).json()
    client.post("/api/sleep/suggestion", json={"age": "65_plus", "wake_time": "05:00"}, headers=HOST)
    assert client.get("/api/export", headers=HOST).json() == before


# --- delete ---

def test_delete_without_confirm_header_is_refused(client):
    onboard(client)
    assert_error(client.delete("/api/data", headers=HOST), 400)
    assert_error(client.delete("/api/data", headers={**HOST, "X-Confirm": "yes"}), 400)
    assert client.get("/api/settings", headers=HOST).json()["onboarded"] is True


def test_delete_with_confirm_header_removes_everything(client):
    onboard(client)
    client.put("/api/days/2026-10-20", json={"sleep_hours": 7}, headers=HOST)
    r = client.delete("/api/data", headers={**HOST, "X-Confirm": "delete-all"})
    assert r.status_code == 200
    assert client.get("/api/settings", headers=HOST).json()["onboarded"] is False
    assert client.get("/api/days/2026-10-20", headers=HOST).json()["sleep_hours"] is None


# --- general ---

def test_unknown_route_uses_error_shape(client):
    assert_error(client.get("/api/nope", headers=HOST), 404)


def test_api_docs_stay_available(client):
    assert client.get("/docs", headers=HOST).status_code == 200


# --- web page and module list ---

def test_areas_lists_every_module_with_defaults(client):
    r = client.get("/api/areas", headers=HOST)
    assert r.status_code == 200
    areas = r.json()
    assert [a["id"] for a in areas] == ["sleep", "study", "work"]
    sleep = areas[0]
    assert sleep == {"id": "sleep", "label": "Sleep", "unit": "h", "default_target": 7.5, "default_mode": "up"}


def test_home_page_is_served(client):
    r = client.get("/", headers=HOST)
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("text/html")
    assert "<title>Compass</title>" in r.text


def test_page_files_are_served(client):
    assert client.get("/styles.css", headers=HOST).status_code == 200
    assert client.get("/js/app.js", headers=HOST).status_code == 200


def test_browsers_ask_for_newer_page_files(client):
    script = client.get("/js/app.js", headers=HOST)
    assert script.headers["cache-control"] == "no-cache"
    again = client.get("/js/app.js", headers={**HOST, "If-None-Match": script.headers["etag"]})
    assert again.status_code == 304


def test_page_is_protected_by_host_check(client):
    assert client.get("/", headers={"Host": "evil.com"}).status_code == 403


def test_missing_page_file_uses_error_shape(client):
    assert_error(client.get("/nope.html", headers=HOST), 404)


# --- study goals on the dashboard ---

def put_goals(client, goals: list[dict]) -> None:
    s = client.get("/api/settings", headers=HOST).json()
    r = client.put("/api/settings", json={**s, "study_goals": goals}, headers=HOST)
    assert r.status_code == 200, r.text


def area(dashboard: dict, area_id: str) -> dict:
    return next(a for a in dashboard["areas"] if a["id"] == area_id)


def test_dashboard_study_card_has_goal(client):
    onboard(client)
    put_goals(client, [{"name": "Exam", "date": "2026-11-02"}])
    d = client.get("/api/dashboard?date=2026-10-21", headers=HOST).json()
    assert area(d, "study")["goal"] == {"name": "Exam", "date": "2026-11-02", "days_left": 12,
                                        "text": "Exam · in 12 days"}
    assert "goal" not in area(d, "sleep")


def test_dashboard_goal_counts_from_date_param(client):
    onboard(client)
    put_goals(client, [{"name": "Exam", "date": "2026-11-02"}])
    d = client.get("/api/dashboard?date=2026-10-31", headers=HOST).json()
    assert area(d, "study")["goal"]["days_left"] == 2


def test_dashboard_study_without_goals(client):
    onboard(client)
    client.put("/api/days/2026-10-21", json={"study_hours": 1}, headers=HOST)
    d = client.get("/api/dashboard?date=2026-10-21", headers=HOST).json()
    assert area(d, "study")["goal"] is None
    assert not any(f.get("kind") == "deadline" for f in d["brief"]["facts"])


def test_validation_messages_have_no_pydantic_prefix(client):
    onboard(client, ("sleep",))
    s = client.get("/api/settings", headers=HOST).json()
    s["sleep_schedule"] = {"bedtime": "late", "wake_time": "06:30"}
    r = client.put("/api/settings", json=s, headers=HOST)
    assert_error(r, 422)
    assert "Value error" not in r.json()["error"]["message"]
    assert "HH:MM" in r.json()["error"]["message"]


def test_put_settings_with_sleep_target_over_24_is_rejected(client):
    onboard(client, ("sleep",))
    s = client.get("/api/settings", headers=HOST).json()
    s["targets"] = [{"area_id": "sleep", "target": 30, "mode": "up"}]
    assert_error(client.put("/api/settings", json=s, headers=HOST), 422)


def test_stale_work_target_is_replaced_by_the_schedule(client):
    onboard(client)
    s = client.get("/api/settings", headers=HOST).json()
    s["work"] = {"schedule": {"days": [0, 1, 2, 3, 4], "start": "09:00", "end": "17:00"}}
    s["targets"] = [t for t in s["targets"] if t["area_id"] != "work"]
    s["targets"].append({"area_id": "work", "target": 12, "mode": "up"})
    r = client.put("/api/settings", json=s, headers=HOST)
    assert r.status_code == 200, r.text
    for body in (r.json(), client.get("/api/settings", headers=HOST).json()):
        assert next(t for t in body["targets"] if t["area_id"] == "work")["target"] == 40


def test_bad_work_schedule_is_rejected(client):
    onboard(client)
    s = client.get("/api/settings", headers=HOST).json()
    s["work"] = {"schedule": {"days": [0], "start": "09:00", "end": "09:00"}}
    assert_error(client.put("/api/settings", json=s, headers=HOST), 422)


# --- work card line ---

def test_dashboard_work_card_line(client):
    onboard(client)
    s = client.get("/api/settings", headers=HOST).json()
    s["work"] = {**s["work"], "role": "Software developer", "goal": "Fix 3 bugs"}
    r = client.put("/api/settings", json=s, headers=HOST)
    assert r.status_code == 200, r.text
    d = client.get("/api/dashboard?date=2026-10-21", headers=HOST).json()
    assert area(d, "work")["goal"] == {"text": "Software developer · Goal: Fix 3 bugs"}


def test_work_goal_steps_save_and_reach_the_work_page(client):
    onboard(client)
    s = client.get("/api/settings", headers=HOST).json()
    s["work"] = {**s["work"], "goal": "Ship v2",
                 "goal_steps": [{"text": "QA pass", "done": True}, {"text": "Tag it"}]}
    r = client.put("/api/settings", json=s, headers=HOST)
    assert r.status_code == 200, r.text
    assert r.json()["work"]["goal_steps"][1] == {"text": "Tag it", "done": False}
    d = client.get("/api/dashboard?date=2026-10-21", headers=HOST).json()
    assert area(d, "work")["details"]["steps"]["text"] == "1 of 2 steps done"


def test_dashboard_work_card_without_profile_has_no_line(client):
    onboard(client)
    d = client.get("/api/dashboard?date=2026-10-21", headers=HOST).json()
    assert area(d, "work")["goal"] is None
    assert "goal" not in area(d, "sleep")


# --- module pages ---

def test_dashboard_has_the_seven_dates(client):
    onboard(client, ("sleep",))
    d = client.get("/api/dashboard?date=2026-11-12", headers=HOST).json()
    assert d["dates"] == ["2026-11-06", "2026-11-07", "2026-11-08", "2026-11-09",
                          "2026-11-10", "2026-11-11", "2026-11-12"]


def test_dashboard_areas_carry_period_and_details(client):
    onboard(client)
    d = client.get("/api/dashboard?date=2026-11-12", headers=HOST).json()
    assert area(d, "sleep")["period"] == "average, last 7 nights"
    assert area(d, "study")["period"] == "last 7 days"
    assert area(d, "work")["period"] == "last 7 days"
    assert area(d, "sleep")["details"] == {"title": "Your goal", "rows": [{"label": "Target", "value": "7.5 h a night"}]}
    assert area(d, "study")["details"] == {"title": "Your goals", "rows": [], "goals": []}
    assert area(d, "work")["details"]["title"] == "Your work"


# --- scores ---

def test_dashboard_scores(client):
    onboard(client)
    client.put("/api/days/2026-11-12", json={"sleep_hours": 6, "work_hours": 16}, headers=JSON)
    d = client.get("/api/dashboard?date=2026-11-12", headers=HOST).json()
    assert (area(d, "sleep")["score"], area(d, "sleep")["score_label"], area(d, "sleep")["headline"]) == (
        80, "Good", "Learning your rhythm")  # day 1 of 14
    assert d["learning"] == {"day": 1, "text": "Learning your rhythm · day 1 of 14"}
    assert area(d, "sleep")["usual"] is None
    assert area(d, "work")["score"] == 100
    assert area(d, "study")["score"] is None and area(d, "study")["score_label"] == "No data"
    assert [c["label"] for c in area(d, "sleep")["contributors"]] == ["Hours", "Quality", "Regularity", "Logging"]
    # The overall score is the average of the modules that have one: (80 + 100) / 2.
    assert d["score"] == {"value": 90, "label": "Optimal", "headline": "Right on course",
                          "reason": "Mostly Sleep: 6 of 7.5 h a night on average"}


def test_dashboard_score_with_nothing_logged(client):
    onboard(client)
    d = client.get("/api/dashboard?date=2026-11-12", headers=HOST).json()
    assert d["score"] == {"value": None, "label": "No data", "headline": "No bearings yet", "reason": None}


def test_dashboard_daily_target(client):
    onboard(client)
    d = client.get("/api/dashboard?date=2026-11-12", headers=HOST).json()
    # An average's target is already per day; a weekly total's is shared over 7 days.
    assert area(d, "sleep")["daily_target"] == 7.5
    assert area(d, "study")["daily_target"] == 1.71
    assert area(d, "work")["daily_target"] == 2.29


# --- check-in, rest days, history, carry-over, insights ---

def test_day_keeps_tags_mood_and_rest(client):
    r = client.put("/api/days/2026-11-13", json={"tags": ["exam", "nope"], "mood": 4, "rest": True}, headers=JSON)
    assert (r.json()["tags"], r.json()["mood"], r.json()["rest"]) == (["exam"], 4, True)
    assert client.get("/api/days/2026-11-12", headers=HOST).json()["tags"] == []


def test_rest_days_lower_the_weekly_target_and_are_reported(client):
    onboard(client)
    for d in ("2026-11-10", "2026-11-11"):
        client.put(f"/api/days/{d}", json={"rest": True}, headers=JSON)
    client.put("/api/days/2026-11-12", json={"study_hours": 8.6}, headers=JSON)
    d = client.get("/api/dashboard?date=2026-11-12", headers=HOST).json()
    assert area(d, "study")["target"] == 8.6
    assert area(d, "study")["rest_days"] == 2
    assert area(d, "study")["score_label"] == "Optimal"
    assert area(d, "study")["reason"] == "Mostly logging: 1 of 5 days"
    assert area(d, "sleep")["target"] == 7.5 and area(d, "sleep")["rest_days"] == 0


def test_a_week_of_rest_asks_for_nothing(client):
    onboard(client, ("study",))
    for i in range(6, 13):
        client.put(f"/api/days/2026-11-{i:02d}", json={"rest": True}, headers=JSON)
    d = client.get("/api/dashboard?date=2026-11-12", headers=HOST).json()
    assert area(d, "study")["target"] == 0
    assert area(d, "study")["score"] is None
    assert d["brief"] == {"action": "Log today's numbers to get your first brief.",
                          "limit": None, "warning": None, "facts": []}


def test_dashboard_history_tags_and_carry_over(client):
    onboard(client, ("study",))
    client.put("/api/days/2026-10-20", json={"study_hours": 5}, headers=JSON)
    client.put("/api/days/2026-11-11", json={"tasks": [{"text": "Call the bank", "done": False, "area": "study"},
                                                       {"text": "No module", "done": False, "area": "nap"}]},
               headers=JSON)
    d = client.get("/api/dashboard?date=2026-11-12", headers=HOST).json()
    history = area(d, "study")["history"]
    assert len(history) == 12 and history[-4] == {"label": "16 Oct", "value": 5}
    assert d["carry_over"] == [{"text": "Call the bank", "area": "study"}, {"text": "No module"}]
    assert d["tags"][0] == {"id": "caffeine", "label": "Caffeine late"}
    assert "tonight" not in area(d, "study")


def test_dashboard_sleep_tonight(client):
    onboard(client, ("sleep",))
    s = client.get("/api/settings", headers=HOST).json()
    s["sleep_schedule"] = {"bedtime": "22:30", "wake_time": "06:30"}
    client.put("/api/settings", json=s, headers=JSON)
    d = client.get("/api/dashboard?date=2026-11-12", headers=HOST).json()
    assert area(d, "sleep")["tonight"] == {"bedtime": "22:30", "planned": "22:30", "earlier": 0, "last_coffee": "14:30"}
    assert area(d, "sleep")["tonight_bedtime"] == "22:30"
    for day in ("2026-11-10", "2026-11-11", "2026-11-12"):
        client.put(f"/api/days/{day}", json={"bedtime": "00:30", "wake_time": "06:30"}, headers=JSON)
    d = client.get("/api/dashboard?date=2026-11-12", headers=HOST).json()
    assert area(d, "sleep")["tonight"] == {"bedtime": "21:30", "planned": "22:30", "earlier": 60, "last_coffee": "13:30"}
    assert area(d, "sleep")["tonight_bedtime"] == "21:30"


def test_dashboard_sleep_depth(client):
    onboard(client, ("sleep",))
    s = client.get("/api/settings", headers=HOST).json()
    s["sleep_schedule"] = {"bedtime": "22:30", "wake_time": "06:30"}  # an 8 h target
    client.put("/api/settings", json=s, headers=JSON)
    # Today's log is last night's sleep, so it counts towards the debt.
    for day, bed in (("2026-11-10", "22:30"), ("2026-11-11", "23:30"), ("2026-11-12", "00:30")):
        client.put(f"/api/days/{day}", json={"bedtime": bed, "wake_time": "06:30", "sleep_quality": 4,
                                             "wake_feeling": 3, "fell_asleep_min": 20}, headers=JSON)
    sleep = area(client.get("/api/dashboard?date=2026-11-12", headers=HOST).json(), "sleep")
    assert sleep["debt"] == {"minutes": 180, "nights": 3}
    assert len(sleep["nights"]) == 14 and sleep["nights"][-1]["date"] == "2026-11-12"
    assert [n["bedtime"] for n in sleep["nights"][-3:]] == ["22:30", "23:30", "00:30"]
    assert sleep["nights"][0] == {"date": "2026-10-30", "bedtime": None, "wake_time": None}
    assert sleep["rhythm"] == {"drift": "2 h", "jetlag": None}
    assert sleep["sleep_patterns"] == []
    assert sleep["details"]["rows"] == [
        {"label": "Planned", "value": "22:30 to 06:30"}, {"label": "Falls asleep in", "value": "20 min"},
        {"label": "Woke refreshed", "value": "3 of 3 mornings"}]
    assert [c["label"] for c in sleep["contributors"]] == ["Hours", "Bedtime", "Quality", "Regularity", "Logging"]


def test_insights_endpoint(client):
    onboard(client)
    r = client.get("/api/insights?date=2026-11-13", headers=HOST)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["date"] == "2026-11-13"
    assert body["review"]["range"] == "7 Nov to 13 Nov"
    assert body["patterns"] == []
    assert body["streaks"][0]["label"] == "Logging"
    assert_error(client.get("/api/insights?date=nope", headers=HOST), 422)


# --- focus sessions ---

NEW_SESSION = {"area": "study", "task": "Read chapter 4", "minutes": 25, "ended_at": "14:05"}
DAY_URL = "/api/days/2026-11-13"


def add(client, **change) -> dict:
    r = client.post(f"{DAY_URL}/sessions", json={**NEW_SESSION, **change}, headers=HOST)
    assert r.status_code == 200, r.text
    return r.json()


def test_save_a_focus_session(client):
    day = add(client)
    [saved] = day["sessions"]
    assert {k: saved[k] for k in NEW_SESSION} == NEW_SESSION
    assert isinstance(saved["id"], str) and saved["id"]
    assert client.get(DAY_URL, headers=HOST).json()["sessions"] == [saved]
    assert day["study_hours"] is None  # the typed-in hours stay as they were


@pytest.mark.parametrize("change", [
    {"area": "sleep"}, {"minutes": 0}, {"minutes": 181}, {"minutes": 2.5}, {"ended_at": "nope"}, {"task": "x" * 201},
], ids=repr)
def test_bad_focus_session_is_rejected(client, change):
    assert_error(client.post(f"{DAY_URL}/sessions", json={**NEW_SESSION, **change}, headers=HOST), 422)
    assert client.get(DAY_URL, headers=HOST).json()["sessions"] == []


def test_focus_session_on_a_bad_date_is_rejected(client):
    assert_error(client.post("/api/days/2026-13-01/sessions", json=NEW_SESSION, headers=HOST), 422)


def test_the_49th_focus_session_is_rejected(client):
    for i in range(48):
        add(client, minutes=1, ended_at=f"09:{i:02d}")
    assert_error(client.post(f"{DAY_URL}/sessions", json=NEW_SESSION, headers=HOST), 422)


def test_remove_a_focus_session(client):
    first = add(client)["sessions"][0]["id"]
    add(client, area="work")
    r = client.delete(f"{DAY_URL}/sessions/{first}", headers=HOST)
    assert r.status_code == 200, r.text
    assert [s["area"] for s in r.json()["sessions"]] == ["work"]
    assert_error(client.delete(f"{DAY_URL}/sessions/{first}", headers=HOST), 404)


def test_change_a_focus_session(client):
    sid = add(client)["sessions"][0]["id"]
    r = client.patch(f"{DAY_URL}/sessions/{sid}", json={"minutes": 40, "ended_at": "15:00"}, headers=HOST)
    assert r.status_code == 200, r.text
    [changed] = r.json()["sessions"]
    assert changed == {**NEW_SESSION, "id": sid, "minutes": 40, "ended_at": "15:00", "note": None, "client": None}
    r = client.patch(f"{DAY_URL}/sessions/{sid}", json={"task": ""}, headers=HOST)
    assert r.json()["sessions"][0]["task"] is None and r.json()["sessions"][0]["minutes"] == 40
    assert_error(client.patch(f"{DAY_URL}/sessions/{sid}", json={"minutes": 181}, headers=HOST), 422)
    assert_error(client.patch(f"{DAY_URL}/sessions/{sid}", json={"ended_at": "nope"}, headers=HOST), 422)
    assert_error(client.patch(f"{DAY_URL}/sessions/nope", json={"minutes": 5}, headers=HOST), 404)


def test_saving_a_whole_day_keeps_the_stored_sessions(client):
    # A page that loaded the day before a session ended sends an old copy back.
    stale = client.get(DAY_URL, headers=HOST).json()
    add(client)
    r = client.put(DAY_URL, json={**stale, "note": "typed later", "sessions": []}, headers=HOST)
    assert r.status_code == 200, r.text
    assert r.json()["note"] == "typed later"
    assert len(r.json()["sessions"]) == 1


def test_a_whole_day_save_cannot_add_sessions(client):
    r = client.put(DAY_URL, json={"sessions": [{"id": "x", **NEW_SESSION}]}, headers=HOST)
    assert r.json()["sessions"] == []


def test_session_minutes_count_on_the_dashboard_and_insights(client):
    onboard(client)
    client.put(DAY_URL, json={"study_hours": 1}, headers=HOST)
    add(client, minutes=30)
    add(client, area="work", minutes=60)
    d = client.get("/api/dashboard?date=2026-11-13", headers=HOST).json()
    assert area(d, "study")["value"] == 1.5
    assert area(d, "study")["series"][-1] == 1.5
    assert area(d, "work")["value"] == 1
    assert d["focus"]["today"] == {"count": 2, "minutes": 90, "study": 30, "work": 60}
    review = client.get("/api/insights?date=2026-11-13", headers=HOST).json()["review"]
    assert {"label": "Focus sessions", "value": "2 · 1 h 30 min", "note": None} in review["extras"]
    # The day itself still holds only the typed-in hour.
    assert client.get(DAY_URL, headers=HOST).json()["study_hours"] == 1


def test_sessions_survive_export_and_import(client, tmp_path):
    add(client)
    backup = client.get("/api/export", headers=HOST).json()
    other = TestClient(create_app(str(tmp_path / "other.db")), base_url="http://127.0.0.1:8765")
    assert other.post("/api/import", content=json.dumps(backup), headers=JSON).status_code == 200
    assert other.get(DAY_URL, headers=HOST).json()["sessions"] == backup["days"][0]["sessions"]


def test_bulk_import_keeps_sessions(client):
    add(client)
    client.post("/api/days/bulk", json={"days": [{"date": "2026-11-13", "work_hours": 2}]}, headers=HOST)
    assert len(client.get(DAY_URL, headers=HOST).json()["sessions"]) == 1


def test_focus_endpoint_returns_the_page_payload(client):
    onboard(client)
    add(client, minutes=25)
    r = client.get("/api/focus?date=2026-11-13", headers=HOST)
    assert r.status_code == 200, r.text
    data = r.json()
    assert set(data) == {"summary", "log", "tasks", "days", "weeks", "year", "hours", "sessions", "achievements",
                         "excused", "energy"}
    assert data["summary"]["week"] == {"count": 1, "minutes": 25, "study": 25, "work": 0}
    assert data["log"][0]["sessions"][0]["task"] == "Read chapter 4"
    assert data["tasks"]["7d"] == [
        {"area": "study", "task": "Read chapter 4", "minutes": 25, "count": 1, "goal": False}
    ]
    assert len(data["days"]) == 7 and len(data["weeks"]) == 12


def test_focus_endpoint_rejects_a_bad_date(client):
    onboard(client)
    assert_error(client.get("/api/focus?date=nope", headers=HOST), 422)


def test_a_session_note_is_saved_changed_and_cleared(client):
    sid = add(client, note="  Outline done ")["sessions"][0]["id"]
    assert client.get(DAY_URL, headers=HOST).json()["sessions"][0]["note"] == "Outline done"
    r = client.patch(f"{DAY_URL}/sessions/{sid}", json={"note": "Outline and intro"}, headers=HOST)
    assert r.json()["sessions"][0]["note"] == "Outline and intro"
    r = client.patch(f"{DAY_URL}/sessions/{sid}", json={"note": ""}, headers=HOST)
    assert r.json()["sessions"][0]["note"] is None
    assert_error(client.post(f"{DAY_URL}/sessions", json={**NEW_SESSION, "note": "x" * 501}, headers=HOST), 422)


def test_focus_prefs_round_trip_through_settings(client):
    s = client.get("/api/settings", headers=HOST).json()
    assert s["focus"]["daily_goal"] == 0
    s["focus"] = {**s["focus"], "daily_goal": 120, "auto_break": False, "strict": True, "estimates": {"Essay": 3}}
    r = client.put("/api/settings", json=s, headers=HOST)
    assert r.status_code == 200, r.text
    assert r.json()["focus"]["daily_goal"] == 120 and r.json()["focus"]["estimates"] == {"Essay": 3}
    assert_error(client.put("/api/settings", json={**s, "focus": {**s["focus"], "short_break": 0}}, headers=HOST), 422)


def test_focus_endpoint_counts_achievements_from_every_saved_day(client):
    onboard(client)
    client.post("/api/days/2024-01-05/sessions", json=NEW_SESSION, headers=HOST)  # well over a year back
    add(client, minutes=25)
    data = client.get("/api/focus?date=2026-11-13", headers=HOST).json()
    assert data["achievements"]["sessions"] == 2
    assert len(data["sessions"]) == 1  # the stats page's periods only reach 53 weeks
    assert len(data["year"]) == 53 * 7


def test_improve_first_and_the_onboarding_screen_are_saved(client):
    host = {"Host": "127.0.0.1:8765"}
    assert client.get("/api/settings", headers=host).json()["onboarding_step"] is None
    saved = client.patch("/api/settings", json={"improve_first": "study", "onboarding_step": "goals"}, headers=host).json()
    assert (saved["improve_first"], saved["onboarding_step"]) == ("study", "goals")
    for bad in ({"improve_first": "money"}, {"onboarding_step": "welcome"}):
        assert client.patch("/api/settings", json=bad, headers=host).status_code == 422


def test_a_task_keeps_a_real_time_of_day_and_drops_a_bad_one(client):
    tasks = [{"text": "Call", "at": "08:00"}, {"text": "Walk", "at": "25:00"}]
    saved = client.patch("/api/days/2026-12-26", json={"tasks": tasks}).json()["tasks"]
    assert saved == [{"text": "Call", "done": False, "at": "08:00"}, {"text": "Walk", "done": False}]
