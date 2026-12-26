from datetime import date, timedelta

import pytest

from app.insights import build_insights, week_story
from app.models import Settings, normalize_day

TODAY = "2026-12-25"  # a Friday; the week runs Sat 19 to Fri 25


def key(back: int) -> str:
    return (date.fromisoformat(TODAY) - timedelta(days=back)).isoformat()


def week(**fields) -> list[dict]:
    """One list of 7 values a field, oldest first, today last. None leaves it out."""
    return [normalize_day({name: values[i] for name, values in fields.items() if values[i] is not None}, key(6 - i))
            for i in range(7)]


def story(settings=None, **fields) -> dict:
    return week_story(week(**fields), settings or ALL, TODAY)


EVEN = [8, 8, 8, 8, 8, 8, 8]
ALL = Settings(modules=["sleep", "study", "work"])


def beats(got: dict) -> list[tuple[str, str]]:
    return [(b["id"], b["label"]) for b in got["beats"]]


@pytest.mark.parametrize("fields,headline", [
    (dict(sleep_hours=[8, 5, 8, 8, 8, 8, 8], work_hours=[6, 2, 6, 6, 6, 6, None]),
     "Your shortest night came before your lightest day."),
    (dict(sleep_hours=[8, 5, 8, 8, 8, 8, 8], mood=[4, 2, 4, 4, 4, 4, 4]),
     "Your lowest mood came after your shortest night."),
    (dict(sleep_hours=[8, 8, 5, 8, 8, 8, 8], work_hours=[5, 9, 5, 5, 5, 5, None], rest=[None] * 7,
          study_hours=[0, 0, 1, 0, 0, 0, None]), "Your shortest night came after your fullest day."),
    (dict(sleep_hours=[8, 10, 8, 8, 8, 8, 8], mood=[3, 5, 3, 3, 3, 3, 3]),
     "Your best mood came after your longest night."),
    (dict(sleep_hours=[8, 10, 8, 8, 8, 8, 8], work_hours=[5, 9, 5, 5, 5, 5, None]),
     "Your fullest day came after your longest night."),
    (dict(sleep_hours=EVEN, work_hours=[6] * 7, mood=[3] * 7), "A steady week, with no day far from the others."),
    (dict(sleep_hours=EVEN, work_hours=[5, 5, 5, 9, 5, 5, None]), "Your fullest day was Tuesday."),
])
def test_each_headline(fields, headline):
    assert story(**fields)["headline"] == headline


def test_the_first_beat_in_the_order_day_night_mood_names_the_week():
    assert story(sleep_hours=[8, 8, 8, 5, 8, 8, 8])["headline"] == "Your shortest night was Tuesday."
    assert story(mood=[3, 3, 3, 3, 3, 5, 3])["headline"] == "Your best mood was Thursday."


@pytest.mark.parametrize("nights,expected", [
    ([8, 8, 8, 8, 8, 8, 6.8], [("night", "Shortest night")]),  # an hour or more under the mean
    ([8, 8, 8, 8, 8, 8, 7], []),
    ([8, 8, 8, 8, 8, 8, 9.2], [("night", "Longest night")]),
    ([8, 8, 8, 8, 8, 8, 9], []),
    ([8, 8, 5, None, None, None, None], []),  # fewer than 4 nights
])
def test_the_night_beat_limits(nights, expected):
    got = story(sleep_hours=nights, mood=[3] * 7)
    assert beats(got) == expected


def test_the_day_and_mood_limits():
    # Mean 5 of 6 finished days: 6.25 is exactly 1.25 times it, 6 is not.
    assert beats(story(work_hours=[4.75, 4.75, 4.75, 4.75, 4.75, 6.25, None], mood=[3] * 7)) == [("day", "Fullest day")]
    assert beats(story(work_hours=[5, 5, 5, 5, 5, 6, None], mood=[3] * 7)) == []
    assert beats(story(mood=[4, 4, 4, 2.5, None, None, None])) == []  # half a mood isn't a rating
    assert beats(story(mood=[4, 4, 4, 3, 4, 4, 4])) == []
    assert beats(story(mood=[4, 4, 4, 2, 4, 4, 4])) == [("mood", "Lowest mood")]
    assert beats(story(mood=[1, 5, 1, None, None, None, None], sleep_hours=EVEN)) == []  # fewer than 4 moods


def test_a_tie_goes_to_the_later_day_and_today_never_counts_as_the_fullest():
    got = story(sleep_hours=[8, 5, 8, 8, 5, 8, 8], work_hours=[2, 9, 2, 9, 2, 2, 12])
    assert [(b["id"], b["date"]) for b in got["beats"]] == [("night", key(2)), ("day", key(3))]
    assert got["beats"][0]["text"] == "Wed 23 Dec, 5 h"


def test_a_rest_day_is_never_the_lightest():
    got = story(sleep_hours=[8, 5, 8, 8, 8, 8, 8], work_hours=[6, 0, 6, 6, 6, 6, None],
                rest=[None, True, None, None, None, None, None])
    assert "lightest" not in got["headline"]


def test_a_module_switched_off_is_null_on_every_day():
    got = story(Settings(modules=["work"]), sleep_hours=EVEN, study_hours=[2] * 7, work_hours=[5] * 7)
    assert all(d["sleep"] is None and d["study"] is None and d["work"] == 5 for d in got["days"])
    assert got["sleep_target"] is None


def test_under_four_logged_days_has_no_names():
    got = story(sleep_hours=[None, None, None, None, 4, 9, 9])
    assert (got["logged"], got["beats"], got["headline"]) == (3, [], "The story starts after 4 logged days.")


def test_an_empty_database():
    got = build_insights([], ALL, TODAY)["story"]
    assert (got["logged"], got["beats"], len(got["days"]), len(got["before"])) == (0, [], 7, 7)
    assert got["days"][-1] == {"date": TODAY, "sleep": None, "study": None, "work": None, "mood": None, "rest": False}
