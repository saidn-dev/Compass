from datetime import date, timedelta

from app.clients import project_weeks
from app.models import Client, Settings, normalize_day

TODAY = "2026-12-23"  # a Wednesday


def key(back: int, today: str = TODAY) -> str:
    return (date.fromisoformat(today) - timedelta(days=back)).isoformat()


def day(back: int, *sessions, today: str = TODAY, **fields) -> dict:
    """sessions: (client id or None, minutes, ended_at)."""
    return normalize_day({**fields, "sessions": [
        {"id": f"s{back}{i}", "area": "work", "task": None, "minutes": m, "ended_at": end, "client": c}
        for i, (c, m, end) in enumerate(sessions)]}, key(back, today))


def people(n: int, **more) -> Settings:
    return Settings(clients=[Client(id=f"c{i}", name=f"P{i}", **more) for i in range(n)])


def week(settings, days, today=TODAY, bedtime=None) -> dict:
    got = project_weeks(settings, days, today, bedtime)
    for w in got:  # in every day the veins add up to that day's hours
        for i, d in enumerate(w["days"]):
            assert sum(v["minutes"][i] for v in w["veins"]) == (d["minutes"] or 0)
    return got[-1]


def test_four_weeks_monday_on_and_days_ahead():
    got = project_weeks(Settings(), [], TODAY, None)
    assert [w["range"] for w in got] == ["30 Nov to 6 Dec", "7 Dec to 13 Dec", "14 Dec to 20 Dec", "21 Dec to 27 Dec"]
    assert [d["ahead"] for d in got[-1]["days"]] == [False] * 3 + [True] * 4
    assert got[-1]["veins"] == [] and got[-1]["days"][0]["minutes"] is None


def test_no_clients_typed_hours_are_one_vein_called_work():
    got = week(Settings(), [day(2, work_hours=7), day(1, work_hours=0)])
    assert [d["minutes"] for d in got["days"][:3]] == [420, 0, None]
    assert got["veins"] == [{"id": "none", "name": "Work", "kind": "none", "minutes": [420, 0, 0, 0, 0, 0, 0],
                             "total": 420, "names": []}]
    assert got["minutes"] == 420


def test_four_projects_most_time_at_the_bottom_and_a_tie_goes_by_settings():
    got = week(people(4), [day(1, ("c0", 30, "10:00"), ("c1", 60, "11:00"), ("c2", 90, "13:00"),
                               ("c3", 60, "15:00"), work_hours=5)])
    assert [v["name"] for v in got["veins"]] == ["P2", "P1", "P3", "P0", "No project"]
    assert got["veins"][-1]["total"] == 60


def test_five_projects_are_all_drawn_and_twelve_fold_the_rest():
    five = week(people(5), [day(1, *[(f"c{i}", 10 * (i + 1), "10:00") for i in range(5)], work_hours=2.5)])
    assert [v["kind"] for v in five["veins"]] == ["project"] * 5
    twelve = week(people(12), [day(1, *[(f"c{i}", 5 * (i + 1), "10:00") for i in range(12)], work_hours=6.5)])
    assert [v["name"] for v in twelve["veins"]] == ["P11", "P10", "P9", "P8", "8 more"]
    more = twelve["veins"][-1]
    assert more["names"][0] == {"name": "P7", "total": 40} and len(more["names"]) == 8 and more["total"] == 180


def test_an_archived_client_counts_in_the_weeks_it_worked():
    got = week(people(1, archived=True), [day(1, ("c0", 60, "10:00"), work_hours=1)])
    assert [v["name"] for v in got["veins"]] == ["P0"]


def test_a_rest_day_and_a_late_finish():
    d = [day(2, rest=True), day(1, ("c0", 60, "23:40"), work_hours=1)]
    got = week(people(1), d, bedtime="23:00")
    assert got["days"][0]["rest"] is True
    assert [x["late"] for x in got["days"][:2]] == [None, "23:40"]
    assert week(people(1), d)["days"][1]["late"] is None


def test_a_week_across_new_year():
    today = "2027-01-02"  # a Saturday
    got = week(people(1), [day(3, ("c0", 60, "10:00"), today=today, work_hours=2)], today=today)
    assert got["range"] == "28 Dec to 3 Jan"
    assert got["days"][2]["date"] == "2026-12-30" and got["days"][2]["minutes"] == 120


def test_sessions_longer_than_the_typed_hours():
    got = week(people(1), [day(1, ("c0", 90, "10:00"), (None, 30, "12:00"), work_hours=1)])
    assert got["days"][1]["minutes"] == 120
    assert [(v["name"], v["total"]) for v in got["veins"]] == [("P0", 90), ("No project", 30)]
