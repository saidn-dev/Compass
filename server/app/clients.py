"""Clients: the hours and money of Work focus sessions, and a month's timesheet as CSV.

A session carries its client's id. Hours typed into the log have no client, so they show up as
time without one. Weeks run Monday to today and months from the 1st, as an invoice would.
"""
import csv
import io
import re
from datetime import date, timedelta

from app.balance import late_finish
from app.models import Client, Settings

MONTH_PATTERN = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")
FORMULA_STARTS = ("=", "+", "-", "@", "\t", "\r")


def _work(day: dict) -> list[dict]:
    return [s for s in day.get("sessions", []) if s.get("area") == "work"]


def amount(minutes: int, rate: float | None) -> float | None:
    return None if rate is None else round(minutes / 60 * rate, 2)


def client_hours(settings: Settings, days: list[dict], today: str) -> dict:
    """{"clients", "loose", "totals", "last"} for the Work page.

    clients: each with this week's and this month's minutes and amount, the minutes ever logged
    and the months with sessions (for the timesheet). An archived client stays listed while it has
    time this month. loose: this month's work minutes with no client, typed-in hours included.
    totals: this month's money per currency. last: the client of the latest session.
    days: every day loaded, with session minutes already counted in work_hours.
    """
    monday = (date.fromisoformat(today) - timedelta(days=date.fromisoformat(today).weekday())).isoformat()
    month = today[:7]
    known = {c.id for c in settings.clients}
    week_minutes = {c: 0 for c in known}
    month_minutes = {c: 0 for c in known}
    ever = {c: 0 for c in known}
    months: dict[str, set[str]] = {c: set() for c in known}
    worked = 0.0
    last = None
    for d in days:
        if d["date"] > today:
            continue
        if d["date"][:7] == month:
            worked += (d.get("work_hours") or 0) * 60
        for s in _work(d):
            c = s.get("client")
            if c not in known:
                continue
            last = c
            ever[c] += s["minutes"]
            months[c].add(d["date"][:7])
            if d["date"] >= monday:
                week_minutes[c] += s["minutes"]
            if d["date"][:7] == month:
                month_minutes[c] += s["minutes"]

    rows, totals = [], {}
    for c in settings.clients:
        earned = amount(month_minutes[c.id], c.rate)
        if earned:
            totals[c.currency] = round(totals.get(c.currency, 0) + earned, 2)
        rows.append({
            **c.model_dump(),
            "week": {"minutes": week_minutes[c.id], "amount": amount(week_minutes[c.id], c.rate)},
            "month": {"minutes": month_minutes[c.id], "amount": earned},
            "minutes": ever[c.id], "months": sorted(months[c.id], reverse=True),
        })
    archived = {c.id for c in settings.clients if c.archived}
    return {
        "clients": rows,
        "loose": max(0, round(worked) - sum(month_minutes.values())),
        "totals": [{"currency": k, "amount": v} for k, v in totals.items()],
        "last": None if last in archived else last,
    }


def _safe(text: str) -> str:
    """Text that starts like a formula gets a quote, so a spreadsheet won't run it."""
    return f"'{text}" if text.startswith(FORMULA_STARTS) else text


def _start(ended_at: str, minutes: int) -> str:
    hours, rest = ended_at.split(":")
    start = (int(hours) * 60 + int(rest) - minutes) % 1440
    return f"{start // 60:02d}:{start % 60:02d}"


def timesheet(client: Client, days: list[dict], month: str) -> str:
    """One client's sessions in a month ("2026-12") as CSV, oldest first, with a total row."""
    if not MONTH_PATTERN.match(month):
        raise ValueError("Months must look like YYYY-MM.")
    out = io.StringIO()
    sheet = csv.writer(out)
    money = f"Amount ({client.currency})" if client.currency else "Amount"
    sheet.writerow(["Date", "Start", "End", "Task", "Note", "Hours", *([money] if client.rate is not None else [])])
    total = 0
    for d in sorted(days, key=lambda d: d["date"]):
        if d["date"][:7] != month:
            continue
        for s in sorted(_work(d), key=lambda s: s["ended_at"]):
            if s.get("client") != client.id:
                continue
            total += s["minutes"]
            sheet.writerow([d["date"], _start(s["ended_at"], s["minutes"]), s["ended_at"], _safe(s["task"] or ""),
                            _safe(s["note"] or ""), f"{s['minutes'] / 60:.2f}",
                            *([f"{amount(s['minutes'], client.rate):.2f}"] if client.rate is not None else [])])
    # The amount comes from the total minutes, so rounding each row can't change the bill.
    sheet.writerow(["Total", "", "", "", "", f"{total / 60:.2f}",
                    *([f"{amount(total, client.rate):.2f}"] if client.rate is not None else [])])
    return out.getvalue()


def timesheet_name(client: Client, month: str) -> str:
    """"timesheet-acme-studio-2026-12.csv": plain letters and digits only."""
    slug = re.sub(r"[^a-z0-9]+", "-", client.name.lower()).strip("-") or "client"
    return f"timesheet-{slug}-{month}.csv"


WEEKS_SHOWN = 4
VEINS = 4   # projects with a vein of their own; five are all drawn, as "1 more" would save nothing


def project_weeks(settings: Settings, days: list[dict], today: str, bedtime: str | None) -> list[dict]:
    """Four weeks, Monday to Sunday, oldest first, each day's work split by project.

    A day's minutes are its work hours (its sessions included), or the sessions' total when that
    is more. veins run bottom first: the projects with the most time that week, then the rest as
    "more", then the time on none. In every day the veins add up to the day's minutes.
    days: every day loaded, with session minutes already counted in work_hours.
    """
    now = date.fromisoformat(today)
    monday = now - timedelta(days=now.weekday())
    by_date = {d["date"]: d for d in days}
    order = [c.id for c in settings.clients]
    names = {c.id: c.name for c in settings.clients}
    weeks = []
    for back in range(WEEKS_SHOWN - 1, -1, -1):
        start = monday - timedelta(weeks=back)
        row, split = [], {}
        for i in range(7):
            key = (start + timedelta(days=i)).isoformat()
            ahead = key > today
            d = {} if ahead else by_date.get(key, {})
            sessions = _work(d)
            timed = sum(s["minutes"] for s in sessions)
            hours = d.get("work_hours")
            minutes = None if hours is None and not timed else max(round((hours or 0) * 60), timed)
            for s in sessions:
                if s.get("client") in names:
                    split.setdefault(s["client"], [0] * 7)[i] += s["minutes"]
            row.append({"date": key, "minutes": minutes, "rest": d.get("rest") is True,
                        "late": late_finish(d, bedtime) if bedtime else None, "ahead": ahead})
        ranked = sorted(split, key=lambda c: (-sum(split[c]), order.index(c)))
        shown = ranked if len(ranked) <= VEINS + 1 else ranked[:VEINS]
        rest = ranked[len(shown):]
        veins = [_vein(c, names[c], "project", split[c]) for c in shown]
        if rest:
            veins.append(_vein("more", f"{len(rest)} more", "more", [sum(split[c][i] for c in rest) for i in range(7)],
                               [{"name": names[c], "total": sum(split[c])} for c in rest]))
        loose = [max(0, (day["minutes"] or 0) - sum(m[i] for m in split.values())) for i, day in enumerate(row)]
        veins.append(_vein("none", "No project" if settings.clients else "Work", "none", loose))
        weeks.append({"range": f"{_short(start)} to {_short(start + timedelta(days=6))}",
                      "minutes": sum(day["minutes"] or 0 for day in row), "days": row,
                      "veins": [v for v in veins if v["total"]]})
    return weeks


def _vein(key: str, name: str, kind: str, minutes: list[int], names: list[dict] | None = None) -> dict:
    return {"id": key, "name": name, "kind": kind, "minutes": minutes, "total": sum(minutes), "names": names or []}


def _short(d: date) -> str:
    return f"{d.day} {d.strftime('%b')}"
