"""Today's energy forecast: when you're likely to be sharp, flat and winding down.

A rough guide from one thing, when you wake up. Alertness climbs for a couple of hours after
waking, dips in the early afternoon (about 7 hours in) and comes back in the early evening.
Not a measurement and not medical advice. Sleep debt changes the wording, never the times.
"""
from app.areas import last_n_dates
from app.models import Settings
from app.settings_rules import target_for
from app.sleep import MINUTES_A_DAY, USUAL_MIN_NIGHTS, USUAL_NIGHTS, _clock, _minutes, _usual_clock
from app.sleep_depth import hm
from app.tonight import tonight_bedtime

# (id, label, minutes after waking it starts, and ends)
WINDOWS = (
    ("peak", "Peak", 120, 300),
    ("dip", "Dip", 420, 540),
    ("second", "Second peak", 600, 720),
)
WIND_DOWN_MINUTES = 30   # the same half hour as the wind-down reminder (web/js/winddown.js)
MIN_WINDOW_MINUTES = 30  # a window cut shorter than this by bedtime is left out
DEBT_WORTH_SAYING = 60


def wake_up(settings: Settings, by_date: dict[str, dict], today: str) -> tuple[str, str] | None:
    """(time, where it came from): today's logged wake-up, your usual one, or the planned one."""
    logged = by_date.get(today, {}).get("wake_time")
    if logged:
        return logged, "today"
    times = [t for k in last_n_dates(today, USUAL_NIGHTS + 1)[:-1] if (t := by_date.get(k, {}).get("wake_time"))]
    if len(times) >= USUAL_MIN_NIGHTS:
        return _usual_clock(times), "usual"
    if settings.sleep_schedule is not None:
        return settings.sleep_schedule.wake_time, "planned"
    return None


SOURCE_TEXT = {
    "today": "A rough guide from waking at {wake} today.",
    "usual": "A rough guide from your usual {wake} wake-up.",
    "planned": "A rough guide from your planned {wake} wake-up.",
}


def energy_forecast(settings: Settings, by_date: dict[str, dict], today: str, debt: dict | None = None) -> dict | None:
    """{"wake", "source", "text", "windows"} for today, or None without a wake-up time to go on."""
    if "sleep" not in settings.modules:
        return None
    found = wake_up(settings, by_date, today)
    if found is None:
        return None
    wake, source = found
    window = [by_date.get(k, {"date": k}) for k in last_n_dates(today, 7)]
    tonight = tonight_bedtime(settings, window)
    # Without a schedule, bedtime is where the sleep target would put it.
    bed = _minutes(tonight[0]) if tonight else _minutes(wake) - round(target_for(settings, "sleep").target * 60)
    awake = (bed - _minutes(wake)) % MINUTES_A_DAY or MINUTES_A_DAY
    down = awake - WIND_DOWN_MINUTES

    windows = []
    for name, label, start, end in WINDOWS:
        end = min(end, down)
        if end - start >= MIN_WINDOW_MINUTES:
            windows.append((name, label, start, end))
    windows.append(("wind-down", "Wind down", max(down, 0), awake))

    text = SOURCE_TEXT[source].format(wake=wake)
    if debt and debt["minutes"] >= DEBT_WORTH_SAYING:
        text += f" You're {hm(debt['minutes'])} behind on sleep, so the dip may feel deeper."
    base = _minutes(wake)
    return {"wake": wake, "source": source, "text": text,
            "windows": [{"id": n, "label": label, "start": _clock(base + a), "end": _clock(base + b)}
                        for n, label, a, b in windows]}
