"""What the menu shows for one day: each switched-on module as logged, open or a rest day.
It reads one day and the settings, nothing more."""
from app.focus import with_focus_hours
from app.insights import shielded
from app.models import Settings
from app.settings_rules import AREAS_BY_ID


def build_nav(day: dict, settings: Settings, today: str) -> dict:
    day = with_focus_hours([day])[0]
    rest = bool(day["rest"] or shielded(today, settings))
    marks = []
    for area_id in settings.modules:
        logged = day[AREAS_BY_ID[area_id].field] is not None
        if area_id == "sleep":
            logged = logged or bool(day["bedtime"] and day["wake_time"])
        marks.append({"id": area_id, "state": "logged" if logged else "rest" if rest else "open"})
    return {"date": today, "marks": marks}
