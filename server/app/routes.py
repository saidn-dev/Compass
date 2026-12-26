"""The API: URLs under /api that the web page and the Java importer call.

Thin glue only. It calls the rule files and the database and returns JSON.
"""
import json
from calendar import monthrange
from datetime import date
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Body, Depends, Header, Query, Request, Response
from pydantic import BaseModel, Field, StringConstraints, ValidationError, field_validator

from app.areas import AREAS, last_n_dates
from app.clients import timesheet, timesheet_name
from app.dashboard import build_dashboard
from app.day_plan import day_plan
from app.focus import YEAR_DAYS, add_session, edit_session, focus_page, remove_session, with_focus_hours
from app.insights import HISTORY_WEEKS, build_insights
from app.nav import build_nav
from app.db import Repository
from app.models import (
    MAX_CLIENT_ID, MAX_SESSION_NOTE, MAX_TASK_TEXT, SESSION_AREAS, SESSION_MINUTES, Settings, check_date_key,
    merge_day, merge_numbers,
)
from app.review import rate_in_goals
from app.settings_rules import apply_onboarding, check_settings
from app.sleep import Age, HabitId, Role, parse_time, suggest
from app.study import renamed_goal

MAX_IMPORT_BYTES = 2 * 1024 * 1024
CONFIRM_DELETE = "delete-all"


class ApiError(Exception):
    """An error with its own status and code, sent in the standard error shape."""

    def __init__(self, status: int, code: str, message: str) -> None:
        self.status, self.code, self.message = status, code, message


class Onboarding(BaseModel):
    modules: list[str]


class Bulk(BaseModel):
    days: list[Any]


class NewSession(BaseModel):
    """A focus session the timer just finished. The server makes its id."""
    area: Literal[*SESSION_AREAS]
    task: Annotated[str, StringConstraints(strip_whitespace=True, max_length=MAX_TASK_TEXT)] | None = None
    minutes: Annotated[int, Field(ge=SESSION_MINUTES[0], le=SESSION_MINUTES[1])]
    ended_at: str
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=MAX_SESSION_NOTE)] | None = None
    client: Annotated[str, StringConstraints(strip_whitespace=True, max_length=MAX_CLIENT_ID)] | None = None

    @field_validator("ended_at", mode="before")
    @classmethod
    def _time(cls, v: object) -> str:
        time = parse_time(v)
        if time is None:
            raise ValueError("Times must look like HH:MM, e.g. 14:05.")
        return time


class SessionChange(BaseModel):
    """A change to a saved session from the Focus record: its length, end time, task, note or client."""
    minutes: Annotated[int, Field(ge=SESSION_MINUTES[0], le=SESSION_MINUTES[1])] | None = None
    ended_at: str | None = None
    task: Annotated[str, StringConstraints(strip_whitespace=True, max_length=MAX_TASK_TEXT)] | None = None
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=MAX_SESSION_NOTE)] | None = None
    client: Annotated[str, StringConstraints(strip_whitespace=True, max_length=MAX_CLIENT_ID)] | None = None

    @field_validator("ended_at", mode="before")
    @classmethod
    def _time(cls, v: object) -> str | None:
        if v is None:
            return None
        time = parse_time(v)
        if time is None:
            raise ValueError("Times must look like HH:MM, e.g. 14:05.")
        return time


class Rating(BaseModel):
    """How a topic went, from the Study page's review list."""
    goal: str
    topic: str
    rating: Literal["weak", "ok", "strong"]
    date: str

    @field_validator("date")
    @classmethod
    def _date(cls, v: str) -> str:
        return check_date_key(v)


class SleepAnswers(BaseModel):
    """The "Let's work it out" answers. Every one can be skipped."""
    age: Age | None = None
    role: Role | None = None
    habits: list[HabitId] = []
    wake_time: str | None = None


def get_repo(request: Request) -> Repository:
    return request.app.state.repo


Repo = Annotated[Repository, Depends(get_repo)]
router = APIRouter(prefix="/api")


# --- modules ---

@router.get("/areas")
def list_areas() -> list[dict]:
    """Every module the page can offer, with its default target."""
    return [
        {"id": a.id, "label": a.label, "unit": a.unit,
         "default_target": a.default_target, "default_mode": a.default_mode}
        for a in AREAS
    ]


# --- settings ---

@router.get("/settings")
def read_settings(repo: Repo) -> Settings:
    return repo.get_settings()


@router.put("/settings")
def replace_settings(settings: Settings, repo: Repo) -> Settings:
    repo.put_settings(check_settings(settings))
    return repo.get_settings()


@router.patch("/settings")
def change_settings(body: Annotated[dict, Body()], repo: Repo) -> Settings:
    """Change only the fields sent, so a page holding old settings can't undo what another tab
    or phone saved. A study goal that was only renamed keeps its sessions."""
    unknown = [k for k in body if k not in Settings.model_fields]
    if unknown:
        raise ValueError(f"Unknown setting: {unknown[0]}.")
    renamed = None

    def change(old: Settings) -> Settings:
        nonlocal renamed
        try:
            new = check_settings(Settings.model_validate({**old.model_dump(), **body}))
        except ValidationError as e:
            # The same wording a refused PUT gets (app/main.py).
            first = e.errors()[0]
            where = ".".join(str(p) for p in first["loc"])
            message = first["msg"].removeprefix("Value error, ")
            raise ValueError(f"{where}: {message}" if where else message) from None
        renamed = renamed_goal(old.study_goals, new.study_goals)
        return new

    repo.change_settings(change)
    if renamed:
        repo.rename_task(*renamed)
    return repo.get_settings()


@router.post("/study/review")
def rate_topic(body: Rating, repo: Repo) -> Settings:
    try:
        return repo.change_settings(lambda s: s.model_copy(update={
            "study_goals": rate_in_goals(s.study_goals, body.goal, body.topic, body.rating, body.date)}))
    except LookupError:
        raise ApiError(404, "not_found", "That topic isn't on your list any more.") from None


@router.post("/onboarding")
def onboarding(body: Onboarding, repo: Repo) -> Settings:
    repo.put_settings(apply_onboarding(repo.get_settings(), body.modules))
    return repo.get_settings()


# --- sleep ---

@router.post("/sleep/suggestion")
def sleep_suggestion(body: SleepAnswers) -> dict:
    """A suggested sleep goal or schedule. Nothing is saved."""
    return suggest(body.age, body.role, body.habits, body.wake_time)


# --- days ---

@router.get("/days/{date_key}")
def read_day(date_key: str, repo: Repo) -> dict:
    return repo.get_day(check_date_key(date_key))


@router.put("/days/{date_key}")
def save_day(date_key: str, body: Annotated[dict, Body()], repo: Repo) -> dict:
    # Sessions change only through their own URLs below, so a page holding an old
    # copy of the day (sent back to save a note, say) can't wipe a new session.
    return repo.change_day(check_date_key(date_key),
                           lambda stored: {**body, "date": date_key, "sessions": stored["sessions"]})


@router.patch("/days/{date_key}")
def change_day(date_key: str, body: Annotated[dict, Body()], repo: Repo) -> dict:
    """Save only the fields sent; the rest of the day stays as it is stored."""
    return repo.change_day(check_date_key(date_key), lambda stored: merge_day(stored, body))


@router.post("/days/{date_key}/sessions")
def save_focus_session(date_key: str, body: NewSession, repo: Repo) -> dict:
    return repo.change_day(check_date_key(date_key), lambda day: add_session(day, body.model_dump()))


@router.delete("/days/{date_key}/sessions/{session_id}")
def remove_focus_session(date_key: str, session_id: str, repo: Repo) -> dict:
    try:
        return repo.change_day(check_date_key(date_key), lambda day: remove_session(day, session_id))
    except LookupError:
        raise ApiError(404, "not_found", "There's no such focus session on that day.") from None


@router.patch("/days/{date_key}/sessions/{session_id}")
def change_focus_session(date_key: str, session_id: str, body: SessionChange, repo: Repo) -> dict:
    # Only the fields sent change; "task": "", "note": "" or "client": "" clears it.
    changes = body.model_dump(exclude_unset=True)
    for field in ("task", "note", "client"):
        if field in changes and not changes[field]:
            changes[field] = None
    try:
        return repo.change_day(check_date_key(date_key), lambda day: edit_session(day, session_id, changes))
    except LookupError:
        raise ApiError(404, "not_found", "There's no such focus session on that day.") from None


@router.post("/days/bulk")
def save_days_bulk(body: Bulk, repo: Repo) -> dict:
    saved, skipped = 0, []
    for entry in body.days:
        date_key = entry.get("date") if isinstance(entry, dict) else None
        try:
            if not isinstance(entry, dict):
                raise ValueError("Each entry must be an object.")
            day = merge_numbers(repo.get_day(check_date_key(date_key)), entry)
        except ValueError as e:
            skipped.append({"date": date_key if isinstance(date_key, str) else None, "reason": str(e)})
            continue
        repo.put_day(day)
        saved += 1
    return {"saved": saved, "skipped": skipped}


# --- dashboard ---

def _every_day(repo: Repository, today: str, at_least: int) -> list[dict]:
    """From the first saved day (or `at_least` days back, if that is earlier) to today. Totals,
    streaks and "since you started" are lifetime numbers, so no page may cut them short."""
    first = last_n_dates(today, at_least)[0]
    earliest = repo.earliest_date()
    return repo.days_between(min(first, earliest or first), today)


@router.get("/dashboard")
def dashboard(repo: Repo, date_key: Annotated[str | None, Query(alias="date")] = None) -> dict:
    # date.today() is the computer's local date, never UTC.
    today = check_date_key(date_key) if date_key else date.today().isoformat()
    # Focus session minutes count as Study and Work hours from here on.
    return build_dashboard(with_focus_hours(_every_day(repo, today, HISTORY_WEEKS * 7)), repo.get_settings(), today)


# --- the menu ---

@router.get("/nav")
def nav(repo: Repo, date_key: Annotated[str | None, Query(alias="date")] = None) -> dict:
    today = check_date_key(date_key) if date_key else date.today().isoformat()
    return build_nav(repo.get_day(today), repo.get_settings(), today)


# --- day plan ---

@router.get("/plan")
def plan(repo: Repo, date_key: Annotated[str | None, Query(alias="date")] = None,
         now: Annotated[str | None, Query()] = None) -> dict:
    """Today's study minutes placed in the free gaps of the day."""
    # date.today() is the computer's local date, never UTC.
    today = check_date_key(date_key) if date_key else date.today().isoformat()
    if now is not None and parse_time(now) is None:
        raise ValueError("Times must look like HH:MM, e.g. 14:05.")
    days = _every_day(repo, today, HISTORY_WEEKS * 7)
    return {"plan": day_plan(repo.get_settings(), days, today, parse_time(now))}


# --- insights ---

@router.get("/insights")
def insights(repo: Repo, date_key: Annotated[str | None, Query(alias="date")] = None) -> dict:
    today = check_date_key(date_key) if date_key else date.today().isoformat()
    return build_insights(with_focus_hours(_every_day(repo, today, HISTORY_WEEKS * 7)), repo.get_settings(), today)


# --- focus page ---

@router.get("/focus")
def focus(repo: Repo, date_key: Annotated[str | None, Query(alias="date")] = None) -> dict:
    today = check_date_key(date_key) if date_key else date.today().isoformat()
    # The lifetime totals and achievements read every day; the periods read the last 53 weeks.
    return focus_page(_every_day(repo, today, YEAR_DAYS), repo.get_settings(), today)


# --- timesheet ---

@router.get("/timesheet")
def download_timesheet(repo: Repo, client: str, month: str) -> Response:
    """One client's Work sessions in a month ("2026-12") as a CSV file."""
    who = next((c for c in repo.get_settings().clients if c.id == client), None)
    if who is None:
        raise ApiError(404, "not_found", "There's no such client.")
    check_date_key(f"{month}-01")
    # utf-8-sig: Excel reads names with accents right only when the file starts with a BOM.
    text = timesheet(who, repo.days_between(f"{month}-01", _month_end(month)), month).encode("utf-8-sig")
    return Response(text, media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="{timesheet_name(who, month)}"'})


def _month_end(month: str) -> str:
    year, number = map(int, month.split("-"))
    return f"{month}-{monthrange(year, number)[1]:02d}"


# --- backup and delete ---

@router.get("/export")
def export_backup(repo: Repo) -> dict:
    return repo.export_all()


@router.post("/import")
async def import_backup(request: Request, repo: Repo) -> dict:
    too_large = ApiError(413, "too_large", "Backups must be 2 MB or smaller.")
    length = request.headers.get("content-length", "")
    if length.isdigit() and int(length) > MAX_IMPORT_BYTES:
        raise too_large
    body = bytearray()
    async for chunk in request.stream():
        body += chunk
        if len(body) > MAX_IMPORT_BYTES:
            raise too_large
    try:
        data = json.loads(body)
    except (UnicodeDecodeError, json.JSONDecodeError):
        raise ApiError(400, "bad_json", "The backup file is not valid JSON.") from None
    repo.import_all(data)
    return {"status": "ok"}


@router.delete("/data")
def delete_everything(repo: Repo, request: Request, x_confirm: Annotated[str | None, Header()] = None) -> dict:
    if x_confirm != CONFIRM_DELETE:
        raise ApiError(400, "confirm_required", f"Send the header X-Confirm: {CONFIRM_DELETE} to delete everything.")
    repo.delete_all()
    request.app.state.ai.forget_all()
    return {"status": "ok"}
