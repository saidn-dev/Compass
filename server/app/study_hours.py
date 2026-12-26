"""When you study best, read from the last 12 weeks of Study focus sessions."""
from app.areas import last_n_dates
from app.focus import duration_text, minutes_by_hour

WEEKS = 12
MIN_SESSIONS = 10
BLOCK_HOURS = 2
NOON = 12 * 60
MIN_SIDE_DAYS = 3           # days needed on each side of a comparison
MIN_DIFFERENCE = 0.15
LENGTHS = ((25, "up to 25 min"), (50, "26 to 50 min"), (180, "over 50 min"))


def _start(session: dict) -> int:
    """Minutes after midnight the session began (before 0 when it began the evening before)."""
    hours, minutes = session["ended_at"].split(":")
    return int(hours) * 60 + int(minutes) - session["minutes"]


def _mean(values: list[int]) -> float:
    return sum(values) / len(values)


def best_hours(days: list[dict], today: str) -> dict:
    """{"locked": True, "text"} before 10 sessions, else {"locked": False, "hours", "best", "rows"}.

    hours: study minutes in each hour of the day. best: the two hours in a row that hold the
    most. rows: those hours, whether starting before noon goes with longer study days when
    there is a comparison, and the session length that holds most of the time.
    """
    keys = set(last_n_dates(today, WEEKS * 7))
    by_day = {d["date"]: [s for s in d.get("sessions", []) if s.get("area") == "study"]
              for d in days if d["date"] in keys}
    sessions = [s for day in by_day.values() for s in day]
    if len(sessions) < MIN_SESSIONS:
        return {"locked": True, "text": f"{len(sessions)} of {MIN_SESSIONS} study sessions so far. "
                                        "Your best hours show up here after that."}
    total = sum(s["minutes"] for s in sessions)
    hours = minutes_by_hour(sessions)
    first = max(range(24 - BLOCK_HOURS + 1), key=lambda h: sum(hours[h:h + BLOCK_HOURS]))
    block = sum(hours[first:first + BLOCK_HOURS])
    start, end = f"{first:02d}:00", f"{(first + BLOCK_HOURS) % 24:02d}:00"
    rows = [{"label": "Strongest hours", "value": f"{start} to {end}",
             "note": f"{round(block / total * 100)}% of study time"}]

    early = [sum(s["minutes"] for s in day) for day in by_day.values() if day and min(map(_start, day)) < NOON]
    late = [sum(s["minutes"] for s in day) for day in by_day.values() if day and min(map(_start, day)) >= NOON]
    if len(early) >= MIN_SIDE_DAYS and len(late) >= MIN_SIDE_DAYS:
        a, b = _mean(early), _mean(late)
        if abs(a - b) / max(a, b) >= MIN_DIFFERENCE:
            rows.append({"label": "Start before noon", "value": f"{duration_text(a)} a day",
                         "note": f"{duration_text(b)} when you start later"})

    lengths = {label: 0 for _, label in LENGTHS}
    for s in sessions:
        lengths[next(label for top, label in LENGTHS if s["minutes"] <= top)] += s["minutes"]
    label = max(lengths, key=lengths.get)
    rows.append({"label": "Usual session", "value": label,
                 "note": f"{round(lengths[label] / total * 100)}% of study time"})
    return {"locked": False, "hours": hours, "best": {"start": start, "end": end}, "sessions": len(sessions),
            "rows": rows}
