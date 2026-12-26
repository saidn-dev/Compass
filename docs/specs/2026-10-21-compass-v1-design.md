# Compass v1: design

The decisions behind the first version of Compass (2026-10-21), with the dated notes added while it grew. It is a
record, not a description of the app today: see [features](../features.md) and the later files in this folder. The
starting brief is the [product spec](../product-spec.md).

## Goal and shape

A local, single-user life dashboard: modules picked in onboarding, a rules-based daily brief, area cards, focus
tasks, habits, goals and quick capture, backed by a small local REST API.

A Python (FastAPI and SQLite) server on `127.0.0.1` owns all rules (areas, status, trend, brief) and exposes a JSON
REST API. A plain HTML, CSS and vanilla JavaScript front end is served by that same server and only draws what the
API returns. A Java command-line tool imports CSV exports through the API. v2 extends the same server.

| Part | Choice |
|---|---|
| Server | Python 3.12: FastAPI, uvicorn, pydantic, `sqlite3`; tests with pytest |
| Page | HTML and CSS with theme tokens, no framework; ES modules, tests with `node:test` |
| Importer | Java 17, JDK only, no build tool |

## Constraints

- The server binds `127.0.0.1` only, default port 8765. The app makes no requests to anything but its own server (no
  CDN, web fonts or analytics). Changed later by home Wi-Fi access, [online mode](2026-11-17-compass-online-design.md)
  and the [optional AI](2026-12-25-ai-and-onboarding-design.md).
- Missing values are gaps, never zero, and a gap never counts against the person in the brief. A real `0` stays `0`.
- At most 5 enabled life areas, 3 focus tasks a day and 3 active goals. Changed later: 3 modules, and no daily limit
  on tasks.
- The daily brief is 3 to 4 sentences: the area furthest behind with its number, one pattern, and one action taking 30
  minutes or less. It always shows the numbers it used.
- Status is shown in words, never by colour alone.
- No badges, streak shaming, social features, medical or financial advice, bank integration or AI model calls in v1.
- Light, dark and system themes, one column on phones and 2 to 3 on wide screens. The app has been dark only since
  2026-10-26.
- Export everything as one JSON file. Delete everything from Settings only after confirmation.
- Dates are the person's local dates. The server never uses UTC for "today".
- Plain hyphens only (no em or en dashes) in all copy the person sees.
- API errors are `{"error": {"code": str, "message": str}}` with a 4xx status, never a stack trace.

## Decisions

- Compass is the decision layer. Other apps (TickTick, Google Calendar) are v2 data sources, not rebuilt. Changed
  2026-11-19: the focus timer, the part of TickTick used daily, is built into Compass.
- v1 is laptop only and advice only: no chat, no model, no write-back to other apps.
- Moodle is dropped; Google Calendar replaces it in v2. Steps and fasting are typed or imported from CSV in v1.
- Onboarding asks which modules to enable, and each module works with no integrations.
- The stack is limited to languages the owner can edit: Python, Java, JavaScript, HTML and CSS.

### Choices made at the start (the first two confirmed by the owner on 2026-10-23)

1. **Data lives in SQLite on the server, not in the browser's `localStorage`.** An API and Python were asked for, and
   this is the foundation v2 needs. Cost: `python start.py` instead of double-clicking an HTML file.
2. **Java's job is the CSV importer only.** It is the one natural fit, cleanly separable and safe to drop.
3. **Java uses the JDK only**, with `javac` and a small test runner instead of JUnit.
4. **FastAPI over Flask**, for built-in request validation and generated docs at `/docs`.
5. A sixth module, Fasting (average hours a day, target 16, more is better), with at most 5 enabled.
6. Values cover the last 7 days: Sleep average, Steps average, Study sum, Work sum, Spending latest, Fasting average.
7. The pattern sentence is the weakest day of those 7 for the area furthest behind, and needs 4 data points.
8. "Up" areas are on track at or above the target, "limit" areas at or below it, with no tolerance band.
9. The brief is recomputed on every request, not once each morning.

## Rules that need a test

1. Blank or junk numbers (`""`, `"abc"`, `-3`, `1e9`) save as a gap, never `0`. A real `0` is kept.
2. Other websites hitting the local API are rejected: a wrong `Host`, a foreign `Origin`, or a non-JSON
   `Content-Type` on writes gives 403 or 415.
3. HTML in the person's text renders as text, never markup.
4. Across midnight and daylight-saving changes, date keys are right and a 7-day window is exactly 7 dates.
5. A hostile or malformed import (wrong schema, not JSON, over 2 MB, wrong types) fails with 4xx and leaves the data
   untouched. SQL is always parameterised.
6. With no data at all, the brief asks for today's numbers, and progress never divides by zero.
7. A 7-day sleep average under 5 h adds a "talk to a doctor" sentence, never diet or dose advice.
8. `DELETE /api/data` without the confirm header is refused. With it, everything is removed and onboarding returns.
9. The importer handles a byte-order mark, quoted commas, blank values, bad dates and duplicate dates (last wins).

## Data model (schema version 1)

```text
Day      { date: "YYYY-MM-DD", sleep_hours, study_hours, work_hours: number|null,
           bedtime, wake_time: "HH:MM"|null, habits: {habitId: bool}, tasks: [{text, done}] (<=3), note: str }
Target   { area_id, target: number (>0; sleep <=24, study and work <=168), mode: "up"|"limit" }
Goal     { name, percent: 0-100, detail }
Settings { onboarded: bool, modules: [area_id] (1-3), targets: [Target], habits: [{id, name}],
           goals: [Goal] (<=3), theme: "light"|"dark"|"system",
           sleep_schedule: {bedtime, wake_time: "HH:MM"}|null,
           study_goals: [{name, date: "YYYY-MM-DD"|null}] (0-5),
           work: WorkProfile }
WorkProfile { kind: "employed"|"freelance"|"student"|"job_hunting"|"other"|null, role, goal: str|null,
           schedule: {days: [0-6], start, end: "HH:MM"}|null, hours_vary: bool,
           focus: "morning"|"afternoon"|"evening"|"varies"|null,
           derailers: [priorities|procrastination|interruptions|energy|projects|other] }
```

SQLite tables: `meta(key PRIMARY KEY, value)` (holds `schema_version`), `days(date PRIMARY KEY, json TEXT)` and
`settings(id=1, json TEXT)`.

## API (JSON, prefix `/api`)

The first version's routes. `server/app/routes.py` has the current set.

| Method and path | Purpose |
|---|---|
| `GET /health` | `{"status":"ok"}` |
| `GET`, `PUT /api/settings` | read or replace settings (validated) |
| `POST /api/onboarding` | enable modules and set default targets |
| `POST /api/sleep/suggestion` | a suggested sleep goal or schedule, nothing saved |
| `GET`, `PUT /api/days/{date}` | read a day (empty if none) or save it |
| `POST /api/days/bulk` | merge numeric fields only, used by the importer |
| `GET /api/dashboard?date=` | brief, areas and habits |
| `GET /api/export` | full JSON backup |
| `POST /api/import` | replace all data from a backup (up to 2 MB) |
| `DELETE /api/data` | needs the header `X-Confirm: delete-all` |

## Notes added later

- **2026-11-04:** `study_goals` added for [the Study onboarding page](2026-11-03-study-onboarding-design.md).
- **2026-11-07:** the Sleep fields and target caps added. With a schedule, the sleep target is always the hours between
  its two times.
- **2026-11-08:** Movement (steps) taken out of v1, since logging steps needs a step counter. The Java importer is
  parked for v2. v1's areas are Sleep, Study and Work. Older days and backups still load, and their steps are dropped.
- **2026-11-09:** `work` added for [the Work onboarding screens](2026-11-08-work-onboarding-design.md). A work type
  sets the mode (employed is "limit", the rest "up"), and a schedule sets the target to days times hours.
- **2026-11-12:** [side nav and module pages](2026-11-12-side-nav-module-pages-design.md). Sleep, Study and Work are
  edited on their own pages.
- **2026-11-13:** Home trimmed to the brief, one line per module, tasks, goals, quick capture and habits; logging
  moved to each module's page. Scores of 0 to 100 with level words and a gauge were added, then check-ins (mood, tags,
  rest day), Insights, streaks, 12 weeks of history, carry-over and tonight's bedtime. A rest day lowers a weekly
  total's target. Points, levels and avatars were put off.
- **2026-11-19:** [focus sessions](2026-11-19-focus-sessions-design.md). Session minutes are added to Study and Work
  hours when days are read, while the stored hours stay what was typed. Saving a whole day keeps its stored sessions,
  so an old copy can never wipe one.
- **2026-11-22:** [the Focus page](2026-11-22-focus-page-design.md). The 2026-11-18 decision that the timer does not
  live on Home is narrowed: Home stays a summary, and the timer also lives on Focus. Focus settings and a note on each
  session need no schema change. White noise is left out on purpose.

## Risks

| Risk | Mitigation |
|---|---|
| The local API is reachable from other sites | Host, Origin and Content-Type checks; `127.0.0.1` bind; no CORS |
| Several languages slow a small app | Java isolated and droppable; Python holds all rules; JavaScript only draws |
| Typing everything in gets tiring | Blanks are allowed, and CSV import for steps and fasting |
| Pinned dependencies drift | Pin after the first install; no runtime dependencies in the page or Java |
| Java without Maven is unfamiliar | A JDK-only build script with its own test runner |
