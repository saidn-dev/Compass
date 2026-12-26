"""A demo of Compass with a year of made-up data.

Run it from the repository folder, after `python start.py` has been run once
(that creates .venv):

    .venv\\Scripts\\python.exe tools\\demo.py        (Windows)
    .venv/bin/python tools/demo.py                  (macOS / Linux)

It writes demo.db (rebuilt on every run, so the data always ends today), serves it
on http://127.0.0.1:8770/ and opens the browser. Your own compass.db is never touched.

The made-up person is nobody in particular: a full-time office job, an evening course, a
driving test and the odd paid Saturday. Their studying builds up over the year, with an exam
period, a holiday, a few sick days and some gaps. The data is written so the
patterns have something to find: late caffeine goes with later bedtimes, less sleep,
less study and a lower mood; exercise goes with a better mood.
"""
import argparse
import random
import sys
import threading
import webbrowser
from datetime import date, datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "server"))

from app.db import Repository  # noqa: E402
from app.focus import add_session  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models import (  # noqa: E402
    Client, Course, CoursePart, FocusPrefs, Goal, Habit, Settings, Shield, SleepSchedule, StartingPoint,
    StudyGoal, StudyStep, Target, Topic, WorkProfile, WorkSchedule,
)
from app.settings_rules import check_settings  # noqa: E402

HOST = "127.0.0.1"
DEMO_DB = ROOT / "demo.db"
DAYS = 364
EXAMS = (190, 203)      # days before today, first and last
HOLIDAY = (150, 161)
SICK = (37, 40)
UNLOGGED = {18, 52, 53, 66, 97, 121, 122, 178, 240, 241, 305}
WORK_DAYS = [0, 1, 2, 3, 4]

# Each task belongs to a focus module, as tasks added on Home do.
TASK_AREAS = {
    "Finish the bookkeeping assignment": "study", "Revise past tense verbs": "study",
    "Read chapter 6": "study", "Driving theory: mock test": "study", "Book the driving test": "study",
    "Learn 20 new words": "study", "Listen to a Spanish podcast": "study",
    "Make flashcards for road signs": "study", "Send the meeting notes": "work",
    "Reply to the supplier": "work", "Update the project plan": "work", "Order the new desks": "work",
    "Book the training room": "work", "Write the staff newsletter": "work", "Edit the event photos": "work",
    "Fill in the expense form": "work", "Call the bank": "work", "Plan next week": "work",
}
TASKS = list(TASK_AREAS)

# What the focus sessions were spent on: a task or a study goal, and a client or project for work.
# Newest first: (up to this many days ago, study, work).
SESSIONS = [
    (24, ["Spanish B1 exam", "Spanish B1 exam", "Bookkeeping assignment", "Driving theory test",
          "Read chapter 6", None],
     [("Update the project plan", "move"), ("Order the new desks", "move"), ("Prepare the training day", "training"),
      ("Write the staff newsletter", "news"), (None, None)]),
    (120, ["Spanish B1 exam", "Spanish A2 exam", "Bookkeeping quiz", "Photography portfolio", None],
     [("Compare office spaces", "move"), ("Write the staff newsletter", "news"), ("Monthly report", None)]),
    (DAYS, ["Spanish A1 exam", "Photography portfolio", None],
     [("Plan the summer fair", "fair"), ("Write the staff newsletter", "news"), ("Monthly report", None)]),
]
SATURDAY_WORK = [("Edit the event photos", "photos")]
SESSION_NOTES = [
    "Got through more than I planned.", "Slow start, then it clicked.", "Phone in the other room helped.",
    "Stuck on the last part, ask about it tomorrow.", "Finished the hard half first.",
    "Too tired, stop earlier next time.",
]
# Today's sessions, shown once their time has passed: (area, task, client, minutes, ended, note).
TODAY = [
    ("work", "Update the project plan", "move", 50, "09:55", "Dates agreed with the movers."),
    ("work", "Write the staff newsletter", "news", 25, "11:20", None),
    ("study", "Spanish B1 exam", None, 25, "13:05", "Twenty new words over lunch."),
    ("study", "Bookkeeping assignment", None, 25, "19:10", None),
]

# Three outcomes a week, newest week first; this week's come first of all.
OUTCOMES = [
    [("Send out the staff newsletter", False), ("Sign off the floor plan", True), ("One Spanish mock exam", True)],
    [("Order the new desks", True), ("Book the movers", True), ("Clear the shared inbox", False)],
    [("Pass the bookkeeping quiz", True), ("Training day agreed", True), ("Run three times", False)],
    [("Plan the study weeks", True), ("Monthly report done", True), ("Call the supplier", True)],
    [("Rest and get well", True), ("Answer the urgent emails", True)],
    [("Finish the photo portfolio", True), ("Visit two offices", False), ("Tidy the project files", True)],
]
NOTES = [
    "Good focus this morning. The office is quieter before 10.",
    "The supplier wants an answer by Friday.",
    "Ask the teacher about the speaking part of the exam.",
    "Slept badly, coffee at 6 pm was a mistake.",
    "Walk before breakfast made the whole day easier.",
    "The meeting ran long, but the plan is clear now.",
    "Understood a whole podcast episode without pausing.",
    "Too many small things today. Pick one big one tomorrow.",
    "Practising with a friend helped more than the book.",
    "Early night. Phone stayed in the kitchen.",
    "Ran 3 km without stopping, first time.",
    "Paid for the event photos. Straight into the trip fund.",
]


def clock(minutes: int) -> str:
    """Minutes after midnight (may go past 24 h) as "HH:MM"."""
    minutes %= 24 * 60
    return f"{minutes // 60:02d}:{minutes % 60:02d}"


def demo_settings(today: date) -> Settings:
    def ago(days: int) -> str:
        return (today - timedelta(days=days)).isoformat()

    return check_settings(Settings(
        onboarded=True,
        modules=["sleep", "study", "work"],
        targets=[Target(area_id="study", target=10, mode="up")],
        starting_point=StartingPoint(date=ago(DAYS - 1), study_hours=2, work_hours=45),
        shields=[Shield(start=ago(EXAMS[1]), end=ago(EXAMS[0]), reason="exam"),
                 Shield(start=ago(HOLIDAY[1]), end=ago(HOLIDAY[0]), reason="holiday")],
        sleep_schedule=SleepSchedule(bedtime="23:00", wake_time="07:00"),
        study_goals=[
            StudyGoal(name="Bookkeeping assignment", date=(today + timedelta(days=4)).isoformat(), hours=5, steps=[
                StudyStep(text="Read the brief", done=True), StudyStep(text="Sort the receipts", done=True),
                StudyStep(text="Enter the sales", done=True), StudyStep(text="Balance the accounts"),
                StudyStep(text="Write the summary")]),
            StudyGoal(name="Spanish B1 exam", date=(today + timedelta(days=12)).isoformat(), hours=24, steps=[
                StudyStep(text="Mock exam 1", done=True), StudyStep(text="Mock exam 2", done=True),
                StudyStep(text="Mock exam 3"), StudyStep(text="One page of verb tables")], topics=[
                Topic(text="Present tense", rating="strong", step=2, before=1, last=ago(2)),
                Topic(text="Food and travel words", rating="strong", step=3, before=2, last=ago(6)),
                Topic(text="Numbers and dates", rating="strong", step=2, before=1, last=ago(4)),
                Topic(text="Past tense", rating="ok", step=1, before=0, last=ago(3)),
                Topic(text="Subjunctive", rating="weak", step=0, before=1, last=ago(1)),
                Topic(text="Asking for directions", rating="ok", step=1, before=0, last=ago(2)),
                Topic(text="Phone calls"), Topic(text="Formal letters"), Topic(text="Telling a story"),
            ]),
            StudyGoal(name="Driving theory test", date=(today + timedelta(days=19)).isoformat(), hours=6, topics=[
                Topic(text="Right of way", rating="ok", step=1, before=0, last=ago(3)),
                Topic(text="Stopping distances", rating="weak", step=0, before=0, last=ago(1)),
                Topic(text="Road signs"), Topic(text="Night driving"), Topic(text="Parking rules"),
            ]),
            StudyGoal(name="Learn to edit photos", steps=[
                StudyStep(text="Pick a program", done=True), StudyStep(text="Light and colour", done=True),
                StudyStep(text="Cropping"), StudyStep(text="Edit a full album")]),
            StudyGoal(name="Read 12 books this year"),
        ],
        courses=[
            Course(name="Spanish B1", target=70, parts=[
                CoursePart(name="Speaking", weight=25, mark=74), CoursePart(name="Listening", weight=25, mark=63),
                CoursePart(name="Written exam", weight=50)]),
            Course(name="Bookkeeping", target=75, parts=[
                CoursePart(name="Quizzes", weight=30, mark=82), CoursePart(name="Assignment", weight=20),
                CoursePart(name="Final test", weight=50)]),
            Course(name="Photography", target=70, parts=[
                CoursePart(name="Portfolio", weight=60, mark=84), CoursePart(name="Quizzes", weight=40, mark=71)]),
        ],
        clients=[Client(id="move", name="Office move"), Client(id="training", name="New staff training"),
                 Client(id="news", name="Team news"),
                 Client(id="photos", name="Event photos", rate=25, currency="USD"),
                 Client(id="fair", name="Summer fair", archived=True)],
        focus=FocusPrefs(daily_goal=150, estimates={
            "Bookkeeping assignment": 10, "Revise past tense verbs": 3, "Read chapter 6": 2,
            "Driving theory: mock test": 2, "Update the project plan": 6, "Write the staff newsletter": 8,
            "Prepare the training day": 8}),
        work=WorkProfile(
            kind="employed", role="Project coordinator",
            schedule=WorkSchedule(days=WORK_DAYS, start="09:00", end="17:00"),
            focus="morning", goal="Open the new office on time", goal_steps=[
                StudyStep(text="Choose the office", done=True), StudyStep(text="Sign off the floor plan", done=True),
                StudyStep(text="Book the movers", done=True), StudyStep(text="Set up the desks"),
                StudyStep(text="Move everyone in")], derailers=["priorities", "interruptions"],
        ),
        habits=[Habit(id="walk", name="Morning walk"), Habit(id="read", name="Read 20 minutes"),
                Habit(id="phone", name="No phone in bed"), Habit(id="water", name="Drink 2 litres of water"),
                Habit(id="stretch", name="Stretch for 10 minutes")],
        goals=[
            Goal(name="Pass Spanish B1", percent=72, detail="Two mock exams done, one to go"),
            Goal(name="Save for the summer trip", percent=66, detail="Travel paid, rooms left"),
            Goal(name="Run 5 km without stopping", percent=60, detail="3 km so far"),
        ],
    ))


def _evening(day: date, what: str, chance: float) -> bool:
    """Whether that day's evening had late coffee or a night out: fixed per date, so the next
    day can see it too."""
    return random.Random(f"{day.isoformat()}-{what}").random() < chance


def demo_day(day: date, back: int, rng: random.Random) -> dict | None:
    """One made-up day, `back` days before today. None is a day with nothing logged."""
    weekday = day.weekday()
    sick = SICK[0] <= back <= SICK[1]
    holiday = HOLIDAY[0] <= back <= HOLIDAY[1]
    if back in UNLOGGED:              # the odd day nobody logged
        return None

    caffeine = not sick and _evening(day, "caffeine", 0.28)
    exercise = not sick and rng.random() < 0.4
    exam_week = 20 <= back <= 26 or EXAMS[0] <= back <= EXAMS[1]
    social = weekday in (4, 5) and _evening(day, "social", 0.5)
    travel = back in (60, 61) or holiday
    screens = not sick and _evening(day, "screens", 0.15)

    # The sleep logged today is last night's, so yesterday evening's coffee or night out
    # is what pushes the bedtime (and the Sleep page's "What moves your sleep" finds it).
    yesterday = day - timedelta(days=1)
    late_coffee = _evening(yesterday, "caffeine", 0.28)
    went_out = yesterday.weekday() in (4, 5) and _evening(yesterday, "social", 0.5)
    bed = 23 * 60 + rng.randint(-25, 20)
    if late_coffee:
        bed += rng.randint(50, 110)
    if went_out:
        bed += rng.randint(30, 80)
    wake = 7 * 60 + rng.randint(-10, 25) + (45 if weekday >= 5 else 0)
    slept = (wake + 24 * 60 - bed) % (24 * 60) / 60

    # The morning answers, skipped now and then: how you slept, how you feel, minutes to sleep.
    quality = max(1, min(5, 3 + (slept >= 7.5) - (slept < 6.5) - late_coffee + rng.choice([0, 0, 1, -1])))
    feeling = max(1, min(3, 2 + (slept >= 7.5) - (slept < 6.5) + rng.choice([0, 0, 0, 1, -1])))
    fell_asleep = rng.randint(8, 25) + (rng.randint(15, 35) if late_coffee else 0)
    answered = rng.random() < 0.8

    study = max(0.0, 1.0 + (slept - 7.5) * 0.6 + rng.uniform(-0.4, 0.4))
    if exam_week:
        study += 0.8
    if weekday == 4:
        study *= 0.4                  # Friday evenings are mostly free
    if weekday >= 5:
        study *= 1.3
    if exercise:
        study += 0.2
    study *= 1 - 0.45 * back / DAYS   # it took the year to get here
    work = round(rng.uniform(7, 8.5) * 4) / 4 if weekday in WORK_DAYS else None
    if work is not None and rng.random() < 0.03:
        work = None  # a day off now and then
    if weekday == 5 and _evening(day, "photos", 0.3):
        work = round(rng.uniform(1.5, 3) * 4) / 4  # paid event photos on a Saturday

    mood = 3 + (1 if slept >= 7.5 else -1 if slept < 6.5 else 0) + (1 if exercise else 0) - (1 if caffeine else 0)
    mood = max(1, min(5, mood + rng.choice([0, 0, 0, 1, -1])))

    tags = [tag for tag, on in (("caffeine", caffeine), ("exercise", exercise), ("exam", exam_week),
                                ("sick", sick), ("travel", travel), ("screens", screens),
                                ("social", social)) if on]
    entry = {
        "bedtime": clock(bed), "wake_time": clock(wake),
        "sleep_quality": quality if answered else None, "wake_feeling": feeling if answered else None,
        "fell_asleep_min": fell_asleep if answered else None,
        "study_hours": round(study * 4) / 4, "work_hours": work,
        "mood": mood, "tags": tags, "rest": sick or holiday,
        "habits": {"walk": exercise or rng.random() < 0.35, "read": rng.random() < 0.6,
                   "phone": not caffeine and not screens and rng.random() < 0.7,
                   "water": rng.random() < 0.75, "stretch": rng.random() < (0.55 if exercise else 0.3)},
        "tasks": [{"text": text, "done": rng.random() < 0.7, "area": TASK_AREAS[text]}
                  for text in rng.sample(TASKS, rng.randint(2, 4))],
        "note": rng.choice(NOTES) if rng.random() < 0.45 else "",
    }
    if sick:
        entry.update(study_hours=None, work_hours=None, mood=2, tasks=[], bedtime=clock(22 * 60), wake_time=clock(8 * 60))
    if holiday:
        entry.update(study_hours=None, work_hours=None, mood=max(4, mood), tasks=[])
    if back == 0:
        # Today is part way through: its focus sessions are added in build_demo.
        entry.update(study_hours=None, work_hours=None, tags=["exercise"], rest=False, mood=4,
                     sleep_quality=4, wake_feeling=3, fell_asleep_min=12,
                     habits={"walk": True, "phone": True, "water": True},
                     note="Spanish at lunch. Newsletter out by Friday.",
                     tasks=[{"text": "Revise past tense verbs", "done": True, "area": "study"},
                            {"text": "Reply to the supplier", "done": True, "area": "work"},
                            {"text": "Driving theory: mock test", "done": False, "area": "study"},
                            {"text": "Write the staff newsletter", "done": False, "area": "work"},
                            {"text": "Call the bank", "done": False, "area": "work"}])
    if back == 1:
        entry["tasks"] = [{"text": "Finish the bookkeeping assignment", "done": False, "area": "study"},
                          {"text": "Send the meeting notes", "done": True, "area": "work"},
                          {"text": "Read chapter 6", "done": False, "area": "study"}]
    return entry


def with_sessions(entry: dict, day: date, back: int) -> dict:
    """The day with some of its hours as focus sessions; the rest stays typed in.

    Seeded per date, so the rest of the made-up person stays the same.
    """
    rng = random.Random(f"{day.isoformat()}-sessions")
    _, study_tasks, work_tasks = next(era for era in SESSIONS if back <= era[0])
    counts = (1, 2, 2, 3) if back < 14 else (0, 1, 2, 2, 3) if back < 180 else (0, 0, 1, 1, 2)
    weekend = day.weekday() >= 5
    if weekend:
        work_tasks = SATURDAY_WORK
    study_starts = (9 * 60, 10 * 60, 10 * 60, 15 * 60) if weekend else (18 * 60 + 15, 19 * 60, 19 * 60, 19 * 60 + 30)
    # Now and then a work evening runs late, which the Work page's balance picks up.
    late = not weekend and rng.random() < 0.06
    work_starts = (21 * 60 + 15,) if late else (9 * 60, 9 * 60 + 15, 9 * 60 + 30, 13 * 60 + 30)
    for area, starts in (("study", study_starts), ("work", work_starts)):
        field = f"{area}_hours"
        left = round((entry.get(field) or 0) * 60)
        end = rng.choice(starts)
        for _ in range(rng.choice(counts)):
            minutes = rng.choice((25, 25, 50))
            if minutes > left:
                break
            task, client = (rng.choice(study_tasks), None) if area == "study" else rng.choice(work_tasks)
            end += minutes + rng.randint(5, 20)
            left -= minutes
            entry = add_session(entry, {"area": area, "task": task, "client": client, "minutes": minutes,
                                        "ended_at": clock(end),
                                        "note": rng.choice(SESSION_NOTES) if rng.random() < 0.25 else None})
        if entry.get(field):
            entry[field] = round(left / 60, 2) or None
    return entry


def build_demo(path: Path, today: date) -> None:
    """Write a fresh demo database ending on `today`."""
    now = datetime.now().strftime("%H:%M")
    for leftover in (path, path.with_name(path.name + "-journal")):
        if leftover.exists():
            leftover.unlink()
    repo = Repository(str(path))
    repo.put_settings(demo_settings(today))
    rng = random.Random(7)  # the same made-up person every time
    for back in range(DAYS - 1, -1, -1):
        day = today - timedelta(days=back)
        entry = demo_day(day, back, rng)
        if entry is not None:
            repo.put_day(with_sessions({"sessions": [], **entry, "date": day.isoformat()}, day, back))
    entry = repo.get_day(today.isoformat())
    for area, task, client, minutes, ended, note in TODAY:
        if ended <= now and (area == "study" or today.weekday() in WORK_DAYS):
            entry = add_session(entry, {"area": area, "task": task, "client": client, "minutes": minutes,
                                        "ended_at": ended, "note": note})
    repo.put_day(entry)
    monday = today - timedelta(days=today.weekday())
    for week, outcomes in enumerate(OUTCOMES):
        first = repo.get_day((monday - timedelta(days=7 * week)).isoformat())
        repo.put_day({**first, "outcomes": [{"text": t, "done": d} for t, d in outcomes]})


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Compass with made-up demo data.")
    parser.add_argument("--port", type=int, default=8770)
    parser.add_argument("--no-browser", action="store_true", help="don't open the browser")
    args = parser.parse_args()

    import uvicorn

    build_demo(DEMO_DB, date.today())
    url = f"http://{HOST}:{args.port}/"
    print(f"Compass demo (made-up data) at {url}  Press Ctrl+C to stop.")
    if not args.no_browser:
        threading.Timer(1.0, webbrowser.open, args=(url,)).start()
    uvicorn.run(create_app(str(DEMO_DB)), host=HOST, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
