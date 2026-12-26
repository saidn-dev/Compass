"""The weekly plan: up to 3 outcomes for a calendar week, saved on the week's Monday."""
from datetime import date, timedelta

HISTORY_WEEKS = 12


def monday_of(key: str) -> str:
    d = date.fromisoformat(key)
    return (d - timedelta(days=d.weekday())).isoformat()


def _short(d: date) -> str:
    return f"{d.day} {d.strftime('%b')}"


def week_plan(by_date: dict[str, dict], today: str) -> dict:
    """{"week", "range", "outcomes", "carry"}: this week's outcomes, and last week's unfinished
    ones that aren't planned again."""
    monday = monday_of(today)
    first = date.fromisoformat(monday)
    outcomes = by_date.get(monday, {}).get("outcomes", [])
    planned = {o["text"].lower() for o in outcomes}
    before = by_date.get((first - timedelta(days=7)).isoformat(), {}).get("outcomes", [])
    return {"week": monday, "range": f"{_short(first)} to {_short(first + timedelta(days=6))}", "outcomes": outcomes,
            "carry": [o["text"] for o in before if not o["done"] and o["text"].lower() not in planned]}


def outcomes_row(by_date: dict[str, dict], today: str) -> dict | None:
    """"1 of 3 done this week", with "7 of 9 over the 3 weeks before" as the note; or None."""
    first = date.fromisoformat(monday_of(today))
    now = by_date.get(first.isoformat(), {}).get("outcomes", [])
    earlier = [o for i in range(1, HISTORY_WEEKS)
               if (o := by_date.get((first - timedelta(days=7 * i)).isoformat(), {}).get("outcomes"))]
    parts = []
    if now:
        parts.append(f"{sum(o['done'] for o in now)} of {len(now)} done this week")
    if earlier:
        done = sum(o["done"] for week in earlier for o in week)
        weeks = "the week before" if len(earlier) == 1 else f"the {len(earlier)} planned weeks before"
        parts.append(f"{done} of {sum(map(len, earlier))} over {weeks}")
    if not parts:
        return None
    return {"label": "Weekly outcomes", "value": parts[0], "note": parts[1] if len(parts) > 1 else None}
