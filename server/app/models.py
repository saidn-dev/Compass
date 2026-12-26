"""Data shapes (Day, focus sessions, Target, Goal, StudyGoal, Settings) and input cleaning.

normalize_day turns messy input into a clean Day: blank or junk numbers become
gaps (None), never 0; a real 0 is kept.
"""
import math
from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, field_validator, model_validator

from app.sleep import hours_between, parse_time

# Allowed range per numeric Day field. Anything outside becomes a gap.
NUMERIC_FIELDS: dict[str, tuple[float, float]] = {
    "sleep_hours": (0, 24),
    "study_hours": (0, 24),
    "work_hours": (0, 24),
}

# The day's check-in tags, in the order they are shown. id -> label.
TAGS: dict[str, str] = {
    "caffeine": "Caffeine late",
    "alcohol": "Alcohol",
    "exercise": "Exercise",
    "exam": "Exam or deadline",
    "sick": "Sick",
    "travel": "Travel",
    "screens": "Screens late",
    "social": "Social evening",
}
MOOD_RANGE = (1, 5)

TASK_AREAS = ("study", "work")
MAX_TASK_TEXT = 200
MAX_NOTE = 5000
MAX_STUDY_GOALS = 5
MAX_STEPS = 10
MAX_STEP_TEXT = 100
MAX_TOPICS = 40
MAX_COURSES = 8
MAX_PARTS = 12
MAX_CLIENTS = 20
MAX_OUTCOMES = 3
MAX_COMMITMENTS = 12

# Focus sessions: time spent with the timer on the Study and Work pages.
SESSION_AREAS = ("study", "work")
SESSION_MINUTES = (1, 180)
MAX_SESSIONS = 48
MAX_SESSION_ID = 32
MAX_CLIENT_ID = 16
MAX_SESSION_NOTE = 500


def _number(value: object, low: float, high: float) -> float | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, str):
        value = value.strip()
        if not value:
            return None
        try:
            value = float(value)
        except ValueError:
            return None
    if not isinstance(value, (int, float)):
        return None
    if math.isnan(value) or math.isinf(value) or not low <= value <= high:
        return None
    return value


def _tasks(raw: object) -> list[dict]:
    if not isinstance(raw, list):
        return []
    tasks = []
    for item in raw:
        if not isinstance(item, dict) or not isinstance(item.get("text"), str):
            continue
        text = item["text"].strip()[:MAX_TASK_TEXT]
        if text:
            task = {"text": text, "done": item.get("done") is True}
            # Which focus module the task belongs to; older tasks have none.
            if item.get("area") in TASK_AREAS:
                task["area"] = item["area"]
            # When to do it, "HH:MM", if it was given a time.
            if at := parse_time(item.get("at")):
                task["at"] = at
            tasks.append(task)
    return tasks


def _habits(raw: object) -> dict[str, bool]:
    if not isinstance(raw, dict):
        return {}
    return {str(k): v for k, v in raw.items() if isinstance(v, bool)}


def _tags(raw: object) -> list[str]:
    """Known tags only, each once, in the order of TAGS."""
    if not isinstance(raw, list):
        return []
    return [tag for tag in TAGS if tag in raw]


def _mood(raw: object) -> int | None:
    """A whole number from 1 to 5, or None."""
    number = _number(raw, *MOOD_RANGE)
    return int(number) if number is not None and number == int(number) else None


def _whole(raw: object, low: int, high: int) -> int | None:
    """A whole number from low to high, or None."""
    number = _number(raw, low, high)
    return int(number) if number is not None and number == int(number) else None


# The Sleep log's morning answers: how you slept (1 Awful to 5 Great), how you feel now
# (1 Groggy, 2 Okay, 3 Refreshed) and the minutes it took to fall asleep.
FEELING_RANGE = (1, 3)
MAX_FELL_ASLEEP_MIN = 180


def clean_session(raw: object) -> dict | None:
    """One clean focus session, or None if any part of it is wrong."""
    if not isinstance(raw, dict):
        return None
    session_id, area, task = raw.get("id"), raw.get("area"), raw.get("task")
    minutes = _number(raw.get("minutes"), *SESSION_MINUTES)
    ended_at = parse_time(raw.get("ended_at"))
    if not isinstance(session_id, str) or not 0 < len(session_id) <= MAX_SESSION_ID:
        return None
    if area not in SESSION_AREAS or minutes is None or ended_at is None:
        return None
    if task is not None and not isinstance(task, str):
        return None
    note = raw.get("note")
    if note is not None and not isinstance(note, str):
        return None
    task = (task or "").strip()[:MAX_TASK_TEXT] or None
    note = (note or "").strip()[:MAX_SESSION_NOTE] or None
    # Whose work it was (Settings.clients), for Work sessions only.
    client = raw.get("client")
    client = client.strip()[:MAX_CLIENT_ID] or None if isinstance(client, str) and area == "work" else None
    return {"id": session_id, "area": area, "task": task, "minutes": round(minutes), "ended_at": ended_at,
            "note": note, "client": client}


def _sessions(raw: object) -> list[dict]:
    """Good sessions only, each id once, at most MAX_SESSIONS."""
    if not isinstance(raw, list):
        return []
    sessions, seen = [], set()
    for item in raw:
        session = clean_session(item)
        if session and session["id"] not in seen:
            seen.add(session["id"])
            sessions.append(session)
    return sessions[:MAX_SESSIONS]


def _outcomes(raw: object) -> list[dict]:
    """A week's outcomes, saved on its Monday: up to 3 of {"text", "done"}."""
    if not isinstance(raw, list):
        return []
    outcomes = []
    for item in raw:
        if isinstance(item, dict) and isinstance(item.get("text"), str) and item["text"].strip():
            outcomes.append({"text": item["text"].strip()[:MAX_STEP_TEXT], "done": item.get("done") is True})
    return outcomes[:MAX_OUTCOMES]


def check_date_key(date_key: str) -> str:
    """Return date_key if it is a real YYYY-MM-DD date, else raise ValueError."""
    try:
        if date.fromisoformat(date_key).isoformat() == date_key:
            return date_key
    except (TypeError, ValueError):
        pass
    raise ValueError(f"Dates must look like YYYY-MM-DD, got {date_key!r}.")


def merge_numbers(day: dict, raw: dict) -> dict:
    """Copy only the numeric fields found in raw onto day. Raises ValueError on a bad value."""
    fields = [f for f in NUMERIC_FIELDS if f in raw]
    if not fields:
        raise ValueError("No numeric values to save.")
    if "sleep_hours" in fields and day.get("bedtime") and day.get("wake_time"):
        raise ValueError("This day's sleep comes from its bed and wake times.")
    clean = normalize_day({f: raw[f] for f in fields}, day["date"])
    for f in fields:
        if clean[f] is None:
            raise ValueError(f"Bad value for {f}: {raw[f]!r}.")
    return {**day, **{f: clean[f] for f in fields}}


def merge_day(day: dict, changes: dict) -> dict:
    """day with only the fields in changes replaced, so a page holding an old copy of the day
    can't undo what another tab or phone saved. Habits merge one by one. The date stays, and
    sessions change only through their own URLs."""
    merged = {**day, **{k: v for k, v in changes.items() if k in day and k not in ("date", "sessions")}}
    if isinstance(changes.get("habits"), dict):
        merged["habits"] = {**day["habits"], **changes["habits"]}
    return merged


def normalize_day(raw: dict, date_key: str) -> dict:
    """A complete, clean Day for date_key. Raises ValueError on a bad date."""
    day: dict = {"date": check_date_key(date_key)}
    for field, (low, high) in NUMERIC_FIELDS.items():
        day[field] = _number(raw.get(field), low, high)
    # Bed and wake times: when both are there, they decide the hours slept.
    day["bedtime"] = parse_time(raw.get("bedtime"))
    day["wake_time"] = parse_time(raw.get("wake_time"))
    if day["bedtime"] and day["wake_time"]:
        day["sleep_hours"] = hours_between(day["bedtime"], day["wake_time"])
    day["sleep_quality"] = _whole(raw.get("sleep_quality"), *MOOD_RANGE)
    day["wake_feeling"] = _whole(raw.get("wake_feeling"), *FEELING_RANGE)
    day["fell_asleep_min"] = _whole(raw.get("fell_asleep_min"), 0, MAX_FELL_ASLEEP_MIN)
    day["habits"] = _habits(raw.get("habits"))
    day["tasks"] = _tasks(raw.get("tasks"))
    note = raw.get("note")
    day["note"] = "" if note is None else str(note)[:MAX_NOTE]
    # The check-in: tags, mood (1-5) and whether it is a rest day.
    day["tags"] = _tags(raw.get("tags"))
    day["mood"] = _mood(raw.get("mood"))
    day["rest"] = raw.get("rest") is True
    # Focus sessions. Their minutes are added to the hours only when days are read
    # (app/focus.py), so the hours typed in above stay as they were.
    day["sessions"] = _sessions(raw.get("sessions"))
    # The week's outcomes (Work's weekly plan), kept on the week's Monday.
    day["outcomes"] = _outcomes(raw.get("outcomes"))
    return day


Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class Target(BaseModel):
    area_id: str
    target: Annotated[float, Field(gt=0, allow_inf_nan=False)]
    mode: Literal["up", "limit"]


class Goal(BaseModel):
    name: Name
    percent: Annotated[float, Field(allow_inf_nan=False)] = 0
    detail: Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)] = ""

    @field_validator("percent")
    @classmethod
    def _clamp(cls, v: float) -> float:
        return max(0.0, min(100.0, v))


class Habit(BaseModel):
    id: str
    name: Name


class SleepSchedule(BaseModel):
    """A set bedtime and wake-up time, e.g. 22:30 and 06:30."""
    bedtime: str
    wake_time: str
    # A notification 30 minutes before tonight's bedtime and one at it.
    wind_down: bool = True

    @field_validator("bedtime", "wake_time", mode="before")
    @classmethod
    def _time(cls, v: object) -> str:
        time = parse_time(v)
        if time is None:
            raise ValueError("Times must look like HH:MM, e.g. 22:30.")
        return time

    @model_validator(mode="after")
    def _different(self) -> "SleepSchedule":
        if self.bedtime == self.wake_time:
            raise ValueError("Bedtime and wake-up time must be different.")
        return self


class StudyStep(BaseModel):
    """One step towards a study goal or the work goal, e.g. "Past paper 2023", ticked when done."""
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_STEP_TEXT)]
    done: bool = False


def _optional_date(v: object) -> str | None:
    if v is None:
        return None
    if not isinstance(v, str):
        raise ValueError("Dates must look like YYYY-MM-DD.")
    return check_date_key(v.strip()) if v.strip() else None


class Topic(BaseModel):
    """A topic to review under a study goal (app/review.py).

    step: how far along the 1, 3, 7, 14 days it is; last: when it was last rated (None for a
    new topic); before: the step it had before that day's rating, so a rating can be changed.
    """
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_STEP_TEXT)]
    step: Annotated[int, Field(ge=0, le=3)] = 0
    last: str | None = None
    rating: Literal["weak", "ok", "strong"] | None = None
    before: Annotated[int, Field(ge=-1, le=3)] = -1

    _date = field_validator("last", mode="before")(_optional_date)


class StudyGoal(BaseModel):
    """Something the user is studying for, e.g. "Data Structures exam", with an optional date,
    optionally how many hours it needs (for the exam plan), up to 10 steps, and the topics
    to review."""
    name: Name
    date: str | None = None
    hours: Annotated[float, Field(gt=0, le=1000, allow_inf_nan=False)] | None = None
    steps: Annotated[list[StudyStep], Field(max_length=MAX_STEPS)] = []
    topics: Annotated[list[Topic], Field(max_length=MAX_TOPICS)] = []

    _date = field_validator("date", mode="before")(_optional_date)


Percent = Annotated[float, Field(ge=0, le=100, allow_inf_nan=False)]


class CoursePart(BaseModel):
    """One piece of a course's grade: its share of the total and, once marked, the mark."""
    name: Name
    weight: Annotated[float, Field(gt=0, le=100, allow_inf_nan=False)]
    mark: Percent | None = None


class Course(BaseModel):
    """A course for the grade calculator: the grade wanted and what it is made of."""
    name: Name
    target: Percent = 70
    parts: Annotated[list[CoursePart], Field(min_length=1, max_length=MAX_PARTS)]

    @model_validator(mode="after")
    def _weights(self) -> "Course":
        total = sum(p.weight for p in self.parts)
        if total > 100.01:
            raise ValueError(f"The weights add up to {total:g}%. They can't pass 100%.")
        return self


class Client(BaseModel):
    """Someone the user works for. Work sessions point at the id, so a client with saved
    sessions is archived rather than removed."""
    id: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MAX_CLIENT_ID)]
    name: Name
    rate: Annotated[float, Field(ge=0, le=1_000_000_000, allow_inf_nan=False)] | None = None
    currency: Annotated[str, StringConstraints(strip_whitespace=True, max_length=4)] = ""
    archived: bool = False


class SleepPlan(BaseModel):
    """A sleep debt plan the user started: in bed by bedtime for this many nights.

    start: the day it was started; its first night is the one that follows. debt: the minutes
    behind on that day.
    """
    start: str
    bedtime: str
    nights: Annotated[int, Field(ge=1, le=14)]
    debt: Annotated[int, Field(ge=0, le=20_160)]

    _date = field_validator("start", mode="before")(_optional_date)

    @field_validator("bedtime", mode="before")
    @classmethod
    def _time(cls, v: object) -> str:
        time = parse_time(v)
        if time is None:
            raise ValueError("Times must look like HH:MM, e.g. 22:30.")
        return time


WORK_KINDS = ("employed", "freelance", "student", "job_hunting", "other")
WORK_FOCUS = ("morning", "afternoon", "evening", "varies")
DERAILERS = ("priorities", "procrastination", "interruptions", "energy", "projects", "other")


class WorkSchedule(BaseModel):
    """The days and hours the user works, e.g. Monday to Friday, 09:00 to 17:00."""
    days: list[int]
    start: str
    end: str

    @field_validator("days")
    @classmethod
    def _days(cls, v: list[int]) -> list[int]:
        if not v:
            raise ValueError("Pick at least one day.")
        if len(set(v)) != len(v):
            raise ValueError("Pick each day only once.")
        if any(d < 0 or d > 6 for d in v):
            raise ValueError("Days are 0 (Monday) to 6 (Sunday).")
        return v

    @field_validator("start", "end", mode="before")
    @classmethod
    def _time(cls, v: object) -> str:
        time = parse_time(v)
        if time is None:
            raise ValueError("Times must look like HH:MM, e.g. 22:30.")
        return time

    @model_validator(mode="after")
    def _different(self) -> "WorkSchedule":
        if self.start == self.end:
            raise ValueError("Start and end can't be the same.")
        return self


class Commitment(WorkSchedule):
    """A fixed time in the week, e.g. "Choir", Wednesdays 19:00 to 21:00. An end before the start
    runs past midnight."""
    name: Name


class WorkProfile(BaseModel):
    """What the user told us about their work."""
    kind: Literal[*WORK_KINDS] | None = None
    role: Name | None = None
    schedule: WorkSchedule | None = None
    hours_vary: bool = False
    focus: Literal[*WORK_FOCUS] | None = None
    goal: Name | None = None
    goal_steps: Annotated[list[StudyStep], Field(max_length=MAX_STEPS)] = []
    derailers: list[Literal[*DERAILERS]] = []
    # A notification 15 minutes before the schedule's end time and one at it (needs a schedule).
    stop_reminder: bool = True

    @field_validator("role", "goal", mode="before")
    @classmethod
    def _blank_text(cls, v: object) -> object:
        if isinstance(v, str) and not v.strip():
            return None
        return v

    @field_validator("derailers")
    @classmethod
    def _derailers(cls, v: list[str]) -> list[str]:
        if len(set(v)) != len(v):
            raise ValueError("Pick each one only once.")
        return sorted(v, key=DERAILERS.index)

    @model_validator(mode="after")
    def _vary_or_schedule(self) -> "WorkProfile":
        if self.hours_vary and self.schedule is not None:
            raise ValueError("Hours that vary can't also have a set schedule.")
        return self

    @model_validator(mode="after")
    def _steps_need_a_goal(self) -> "WorkProfile":
        # Clearing the goal clears its steps, so an old checklist never turns up under a new goal.
        if self.goal is None:
            self.goal_steps = []
        return self


MAX_SHIELDS = 20

# The onboarding screens, in order (docs/specs/2026-12-25-onboarding-flow.md).
ONBOARDING_STEPS = ("focus", "assistant", "day", "goals", "last_night", "plan")


class Shield(BaseModel):
    """Days that pause streaks (a holiday or an exam period): they neither count nor break one."""
    start: str
    end: str
    reason: Literal["holiday", "exam"]

    @field_validator("start", "end", mode="before")
    @classmethod
    def _date(cls, v: object) -> str:
        if not isinstance(v, str):
            raise ValueError("Dates must look like YYYY-MM-DD.")
        return check_date_key(v.strip())

    @model_validator(mode="after")
    def _order(self) -> "Shield":
        if self.end < self.start:
            raise ValueError("A pause can't end before it starts.")
        return self


Hours = Annotated[float, Field(ge=0, le=168, allow_inf_nan=False)]


class StartingPoint(BaseModel):
    """Where the user started: the date and their honest weekly estimates from onboarding."""
    date: str | None = None
    study_hours: Hours | None = None
    work_hours: Hours | None = None

    @field_validator("date", mode="before")
    @classmethod
    def _date(cls, v: object) -> str | None:
        if v is None:
            return None
        if not isinstance(v, str):
            raise ValueError("Dates must look like YYYY-MM-DD.")
        return check_date_key(v.strip())


MAX_ESTIMATES = 50
MAX_ESTIMATE = 20


class FocusPrefs(BaseModel):
    """The focus timer's options, after TickTick's Pomo settings, and the daily focus goal.

    daily_goal: minutes a day, 0 for none. The breaks and how often the long one comes
    shape each round. auto_break / auto_focus: start the break / the next session by
    themselves; when off, the timer waits at the full length for a press. strict: no
    Pause, Finish early or Reset while a session runs. estimates: pomos planned per task.
    """
    daily_goal: Annotated[int, Field(ge=0, le=720)] = 0
    short_break: Annotated[int, Field(ge=1, le=30)] = 5
    long_break: Annotated[int, Field(ge=1, le=60)] = 15
    long_break_every: Annotated[int, Field(ge=2, le=8)] = 4
    auto_break: bool = True
    auto_focus: bool = True
    strict: bool = False
    estimates: dict[str, int] = {}

    @field_validator("estimates", mode="before")
    @classmethod
    def _estimates(cls, v: object) -> dict[str, int]:
        if not isinstance(v, dict):
            raise ValueError("Estimates must be task names with a number of pomos.")
        clean: dict[str, int] = {}
        for name, count in v.items():
            name = str(name).strip()[:MAX_TASK_TEXT]
            if not name or isinstance(count, bool) or not isinstance(count, int):
                continue
            if 1 <= count <= MAX_ESTIMATE:
                clean[name] = count
        if len(clean) > MAX_ESTIMATES:
            raise ValueError(f"Estimate up to {MAX_ESTIMATES} tasks.")
        return clean


class Settings(BaseModel):
    onboarded: bool = False
    onboarding_step: Literal[*ONBOARDING_STEPS] | None = None  # the screen to come back to
    modules: Annotated[list[str], Field(max_length=3)] = []
    # The area the brief leads with while it is behind. Ignored while that module is off.
    improve_first: Literal["sleep", "study", "work"] | None = None
    targets: list[Target] = []
    habits: list[Habit] = []
    goals: Annotated[list[Goal], Field(max_length=3)] = []
    theme: Literal["light", "dark", "system"] = "system"
    sleep_schedule: SleepSchedule | None = None
    study_goals: Annotated[list[StudyGoal], Field(max_length=MAX_STUDY_GOALS)] = []
    work: WorkProfile = WorkProfile()
    # How the brief talks: "supportive" offers the next step with a gentle limit, "direct" just says it.
    tone: Literal["supportive", "direct"] = "supportive"
    clock: Literal["24h", "12h"] = "24h"  # how times are written; they are always kept as "HH:MM"
    shields: Annotated[list[Shield], Field(max_length=MAX_SHIELDS)] = []
    starting_point: StartingPoint | None = None
    focus: FocusPrefs = FocusPrefs()
    sleep_plan: SleepPlan | None = None
    courses: Annotated[list[Course], Field(max_length=MAX_COURSES)] = []
    clients: Annotated[list[Client], Field(max_length=MAX_CLIENTS)] = []
    commitments: Annotated[list[Commitment], Field(max_length=MAX_COMMITMENTS)] = []
    nav_bar: Annotated[list[str], Field(max_length=3)] = []  # the modules picked for the phone's bar

    @field_validator("clients")
    @classmethod
    def _client_ids(cls, v: list[Client]) -> list[Client]:
        if len({c.id for c in v}) != len(v):
            raise ValueError("Each client needs its own id.")
        return v
