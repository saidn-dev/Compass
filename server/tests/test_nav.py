import pytest

from app.models import Settings, Shield, normalize_day
from app.nav import build_nav
from app.settings_rules import apply_onboarding, check_settings
from tests.test_api import HOST, client, onboard  # noqa: F401 (client is a fixture)

TODAY = "2026-12-25"
ALL = ["sleep", "study", "work"]


def day(**values) -> dict:
    return normalize_day(values, TODAY)


def states(settings: Settings, **values) -> dict:
    return {m["id"]: m["state"] for m in build_nav(day(**values), settings, TODAY)["marks"]}


def test_a_logged_module_and_open_ones():
    got = states(Settings(modules=ALL), study_hours=1.5)
    assert got == {"sleep": "open", "study": "logged", "work": "open"}


def test_marks_come_in_the_order_of_the_modules():
    got = build_nav(day(), Settings(modules=["work", "sleep"]), TODAY)
    assert got == {"date": TODAY, "marks": [{"id": "work", "state": "open"},
                                            {"id": "sleep", "state": "open"}]}


def test_a_rest_day_shows_rest_only_where_nothing_was_logged():
    got = states(Settings(modules=ALL), rest=True, work_hours=2)
    assert got == {"sleep": "rest", "study": "rest", "work": "logged"}


def test_a_pause_counts_as_rest():
    settings = Settings(modules=ALL, shields=[Shield(start=TODAY, end=TODAY, reason="holiday")])
    assert states(settings, sleep_hours=8) == {"sleep": "logged", "study": "rest", "work": "rest"}


def test_a_session_with_no_typed_hours_is_logged():
    session = {"id": "a", "area": "study", "task": "", "minutes": 25, "ended_at": "14:05"}
    assert states(Settings(modules=["study", "work"]), sessions=[session]) == {"study": "logged", "work": "open"}


@pytest.mark.parametrize("values, state", [
    ({"bedtime": "23:00"}, "open"),
    ({"wake_time": "07:00"}, "open"),
    ({"bedtime": "23:00", "wake_time": "07:00"}, "logged"),
])
def test_sleep_needs_both_times_when_no_hours_are_typed(values, state):
    assert states(Settings(modules=["sleep"]), **values) == {"sleep": state}


def test_the_bar_choice_keeps_only_switched_on_modules_once():
    settings = Settings(modules=["sleep", "work"], nav_bar=["work", "study", "work"])
    assert check_settings(settings).nav_bar == ["work"]


def test_switching_a_module_off_in_onboarding_drops_it_from_the_bar():
    settings = Settings(modules=ALL, nav_bar=["study", "sleep"])
    assert apply_onboarding(settings, ["sleep", "work"]).nav_bar == ["sleep"]


def test_the_api_gives_marks_and_saves_the_bar_choice(client):  # noqa: F811
    onboard(client)
    r = client.put(f"/api/days/{TODAY}", json={"work_hours": 3}, headers=HOST)
    assert r.status_code == 200, r.text
    r = client.get(f"/api/nav?date={TODAY}", headers=HOST)
    assert r.status_code == 200, r.text
    assert [m["state"] for m in r.json()["marks"]] == ["open", "open", "logged"]
    r = client.patch("/api/settings", json={"nav_bar": ["work", "sleep"]}, headers=HOST)
    assert r.json()["nav_bar"] == ["work", "sleep"]
    r = client.patch("/api/settings", json={"nav_bar": ["a", "b", "c", "d"]}, headers=HOST)
    assert r.status_code == 422
    assert client.get("/api/nav?date=nope", headers=HOST).status_code == 422
