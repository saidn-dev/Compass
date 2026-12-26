# Compass v1 Features

Each feature lists what it needs first. Build top to bottom: a feature starts once everything under "Needs" is done. Details live in `2026-10-21-compass-v1-sdp.md`.

## Stage 1: Foundation
| Feature | Needs |
|---|---|
| Server runs and answers `/health` | nothing |
| Request protection (blocks other websites from the local API) | Server runs |
| Life areas and status rules (On track / Behind / No data) | nothing |
| Day entry cleaning (blank = gap, never 0) | Life areas |
| Database (save and load days and settings) | Day entry cleaning |

## Stage 2: Core logic
| Feature | Needs |
|---|---|
| Onboarding (pick up to 5 modules, default targets) | Life areas, Database |
| Focus tasks (no daily limit) | Day entry cleaning |
| Habits and weekly completion | Day entry cleaning |
| Goals (max 3) | Database |
| Daily brief (3-4 sentences plus the numbers used) | Life areas, Onboarding, Database |

## Stage 3: API
| Feature | Needs |
|---|---|
| REST API (settings, days, dashboard) | Request protection, Database, Onboarding, Daily brief, Focus tasks, Habits, Goals |
| Export, import and delete-everything | REST API |

## Stage 4: Web page
| Feature | Needs |
|---|---|
| Page shell, themes (light, dark, system), safe text display | nothing |
| Onboarding screen (4-7 steps, with Sleep, Study and Work pages) | REST API, Page shell |
| Dashboard: score chips, Compass score and brief | REST API, Page shell, Onboarding screen |
| Daily log (on each module's page since 2026-11-13) | Dashboard |
| Focus, habits and goals sections | Dashboard |
| Quick capture notes (autosave) | Dashboard |
| Settings screen (modules, habits, goals, export, import, delete) | Dashboard, Export/import/delete |
| Side nav and module pages (Sleep, Study, Work) | Dashboard, Settings screen |
| Scores, weekly bars and contributors | Side nav and module pages |
| Check-in on Home (mood, tags, rest day) | Dashboard |
| Rest days lower weekly targets | Check-in, Scores |
| Carry over yesterday's unfinished focus tasks | Focus tasks |
| 12 weeks of history and tonight's bedtime on module pages | Side nav and module pages |
| Insights page: weekly review, patterns, streaks | Check-in, Scores |

## Stage 5: Extras
| Feature | Needs |
|---|---|
| One-command launcher (`python start.py`) | Server runs |
| QA pass and README update | Everything above |

## Done when
All tests pass, the QA checklist is signed off, and the app starts with one command and only talks to `127.0.0.1`.

## Later (v2, not in v1)
TickTick and Google Calendar data, AI assistant. These build on the same server.
Stages 1, 1b and 2 are built; the rest is planned. Build top to bottom, same as above.

### v2 stage 1: Focus sessions (built 2026-11-19)
| Feature | Needs |
|---|---|
| Focus sessions saved on a Day (id, area, task, minutes, ended_at); no new table and no schema bump | Focus tasks, Day entry cleaning |
| Focus timer on the Study and Work pages: ring countdown, picker of today's tasks, 15/25/50 min, Start/Pause/Finish early/Reset; a pomodoro cycle (5-min breaks, a 15-min break after the 4th session, then it stops) | Focus sessions, Module pages |
| Session minutes add to Study and Work hours on top of manually logged hours | Focus sessions, Scores |
| Focus breakdown under the module log form, e.g. "1 h logged + 2 sessions (50 min) = 1 h 50 min" | Session minutes add to hours |
| Remove a focus session | Focus sessions |
| Focus summary on Home and a focus line in the Insights weekly review | Focus sessions, Dashboard, Insights |
| Browser notification at each session end and break end | Focus timer |

A finished session never ticks a focus task; checkboxes stay manual (decided 2026-11-18). The timer control lives on the Study and Work pages, not Home: Home is the summary.
 Decided 2026-11-19: "Finish early" saves the minutes done and "Reset" saves nothing; the cycle runs on its own and stops after the long break; a session that ended while Compass wasn't open is only saved if you say so. Design: `docs/specs/2026-11-19-focus-sessions-design.md`.

### v2 stage 2: Study page depth (built 2026-11-20)
| Feature | Needs |
|---|---|
| Natural-language goal dates ("in 12 days", "next Monday", "5 Dec") | Study goals, Module pages |
| Steps under each study goal | Study goals |
| Per-goal session totals beside each goal | Focus sessions, Study goals |

Claude's calls (change them freely): dates are read in the browser (`web/js/dates.js`) and saved as YYYY-MM-DD, so the server and the brief are unchanged; the box shows what the date was read as while you type. "Monday" is the coming one and today counts; "next Monday" is never today; a day and month with no year is the next one to come. Steps are up to 10 a goal, typed one a line in the Study page's Edit form (onboarding stays short) and ticked on the page; a tick is kept when the step's text is unchanged. Session totals count the Study sessions whose task is the goal's name; renaming a goal renames it on its sessions too, so the total carries on (2026-12-23).

### v2 stage 2b: Focus page (built 2026-11-22)
| Feature | Needs |
|---|---|
| Focus page at `#/focus`, shown only when Study or Work is on; a Focus link in the nav, with all 7 links fitting at 360 px | Focus timer, Module pages |
| One shared timer on Focus and the module pages: Study/Work switch, Timer and Stopwatch modes, and the running area chosen by the timer | Focus timer |
| Today and this-week totals split by area and a 14-day session log with Remove on any day; the charts and time by task (7 days or 12 weeks, with a goal badge) live on Focus stats | Focus sessions, Study goals |
| `GET /api/focus?date=YYYY-MM-DD` returns the page payload; no new table and no schema bump | REST API, Focus sessions |
| From TickTick's Focus page (2026-11-22): **+ Add** a session that wasn't timed, and **Edit** a saved one's start, end and task (`PATCH /api/days/{date}/sessions/{id}`), which also covers "extra time" and "forgot to stop" | Focus sessions, REST API |
| From TickTick: **+ / − 5 min** beside the running time (never shorter than what has run, 1-180 min) | Focus timer |
| From TickTick: a full-width **Focus stats** page at `#/focus/stats` (the bar-chart icon beside ⋯ on Focus; it slides in from the right, and the Focus icon at its top left slides Focus back in from the left): totals for the last 7 days, this month, this year and the longest streak; a **Year** grid (53 weeks, months and weekdays marked); a 14-day **Focus timeline** on 24-hour tracks; **Most focused time** (minutes per hour over 12 weeks); the 7-day and 12-week bars; and time by task. The payload gains `year` and `hours` | Focus sessions |
| From TickTick's Statistics: Focus stats gains a **Day / Week / Month** switch with **‹ ›** arrows (remembered under `compass.focus.statsPeriod`): focus time, sessions, daily average (or longest session for a day), goal days, the bars (hours for a day, days otherwise), a **Focus split** ring by area and a task ranking. The payload gains `sessions` (53 weeks, or back to the first saved day) | Focus sessions |
| From TickTick: a **daily focus goal** (Settings → Focus, 0-720 min): a goal bar on the Focus rail, "Goal met" tiles and a longest goal streak on Focus stats | Focus sessions, Settings |
| From TickTick: a **note** on each session (500 characters): in the record dialog, shown in the Focus record, and offered with "Add a note" right after a timed session saves | Focus sessions, REST API |
| From TickTick: **planned sessions** per task: − / + under the chosen task sets a plan (1-20, saved in `settings.focus.estimates`), and the task popover shows done/planned | Focus tasks, Settings |
| From TickTick: **timer options** in Settings → Focus: short and long break lengths, a long break after 2-8 sessions, auto-start the break and the next session (off: the timer waits at full length with Start break / Start session), and **strict mode** (no Pause, Finish or Reset while a session runs) | Focus timer, Settings |
| From TickTick: **Level and badges** on Focus stats: 13 levels by hours of focus and 9 badges (first session, 10 and 100 hours, 100 sessions, 7- and 30-day streaks, goal met 7 times, early start, late finish), computed from saved sessions | Focus sessions |
| From TickTick: a **Focus** button on Home's open tasks opens Focus with that task picked; the task popover's search can **add** a new task | Focus tasks, Focus timer |

Design: `docs/specs/2026-11-22-focus-page-design.md`. Sessions stay Study or Work only and are still written by the existing session routes. Home remains a summary, but its focus line now links to `#/focus`, so the 2026-11-18 decision that the timer does not live on Home is narrowed to: the timer lives on Focus and the module pages.

### v2 stage 2c: Sleep stamps (built 2026-11-27)
| Feature | Needs |
|---|---|
| **Going to bed** / **I'm up** buttons on the Sleep log card (sleep schedule only): a tap saves this moment's time; a bedtime from noon on is saved on tomorrow, the day you wake up; the tapped button becomes Undo (I'm up merges both into one), Undo asks for a second tap and steps back one tap at a time, steps kept until noon | Sleep log, Home Wi-Fi access |
| **Usual-time chip and −15 / +15** under each time box on the Sleep log card (built 2026-11-28), to fix a stamp you forgot or tapped late: the chip shows the middle of your last 14 logged nights before today ("Usual 23:20"), or the planned time with fewer than 3 ("Planned 23:00"), and hides while the box already shows it; −15 / +15 move the box (from the usual time when it is blank). Taps only fill the box; Save saves. The row shows once you tap its box, so the card stays short | Sleep stamps, sleep schedule |
| **A hint under each time box** on the Sleep log card (built 2026-11-29), saying what the time means: "When you got into bed to sleep" under In bed, "When you got out of bed" under Up. A screen reader reads it with the box | Sleep stamps, sleep schedule |
| **Module pages without repeats** (2026-11-28): the Contributors list is gone from Sleep, Study and Work; each ring pill under the hero opens its own line on tap. Your schedule says only the plan; late nights are on the Bedtime pill, and "Tonight: aim to be in bed by …" shows only when the bedtime moved earlier | Scores, weekly bars and contributors |

### v2 stage 2d: Sleep depth (built 2026-12-07)
Design: `docs/specs/2026-11-24-sleep-depth-design.md`.
| Feature | Needs |
|---|---|
| **Morning answers** on the Sleep log card: "How did you sleep?" 1-5 (`sleep_quality`), "How do you feel now?" Groggy / Okay / Refreshed (`wake_feeling`), and "Time to fall asleep" in minutes with 5 / 15 / 30 / 60 buttons (`fell_asleep_min`, 0-180). Each is optional, with Clear; the minutes don't change the hours, which stay time in bed | Sleep log card |
| **Quality ring pill** under the Sleep hero (the average rating of the last 7 days, 4 of 5 scores 80; "Not rated" until you rate) | Module pages without repeats |
| **Sleep debt** in the Sleep details: "Sleep debt: 35 min behind your target over 14 nights." Over the last 14 logged nights, today's log included (it is last night); a long night pays back short ones, never below zero | Scores |
| **Caffeine cutoff** under the schedule: "Last coffee by 15:00 to protect a 23:00 bedtime." (8 hours before bed, no later than 15:00 for a bedtime near midnight) | Sleep schedule |
| **Morning lines** in the Sleep details, once 3 nights are answered: "Usually about 28 min to fall asleep (over 30 min on 2 of 5 nights)." and "Woke up refreshed on 3 of 5 mornings." | Morning answers |
| **What moves your sleep**: up to 3 sentences under the chart, a day's check-in tag against the night after it ("After days tagged Caffeine late you rated your sleep 2.4 of 5, against 4.2 after other days."), on hours and rating, with the patterns' 3-night and 15% gates | Check-in tags, Morning answers |
| **Nights chart**, the first tab, before 7 days and 12 weeks: the last 14 nights as bed-to-wake bars on a clock axis (a 00:30 bedtime sits next to 23:30), the schedule shaded behind, tonight dashed, unlogged nights as gaps; a tap on a night shows it on the dial; under it "Bedtime moved 1 h 40 min over the last 7 days." and the weekend drift | Sleep log card |

Claude's calls (change them freely): debt nets long nights against short ones (the plan only counted short ones, which read "4 h behind" in a week above target); tags are matched with the next night, since sleep is logged on the day you wake; the debt wording in tonight's bedtime line was left out, as the debt has its own line.

### v2 stage 3: Reminders and other pages
| Feature | Needs |
|---|---|
| **Work stop-time reminder** (built 2026-12-06): a browser notification 15 minutes before the Work schedule's end time ("Work ends at 17:00, in 15 minutes. Time to wrap up.") and one at it ("Time to stop work"), on work days only, not on paused days; a night shift's end belongs to the day it started. Each comes once (kept in the browser), the end one up to 10 minutes late; a running Work timer keeps going. On by default, with "Remind me when work ends" under the schedule in the Work page's Edit form, saved as `work.stop_reminder`; only while Compass is open | Work profile, Session-end browser notification |
| **Steps on the work goal** (built 2026-12-01): up to 10, typed one a line in the Work page's Edit form (onboarding stays short) and ticked under the "Goal:" line on the Work page with "2 of 4 steps done"; a tick is kept when the step's text is unchanged, and clearing the goal clears its steps. Saved as `work.goal_steps`; no schema bump | Work profile |
| **Sleep wind-down** (built 2026-12-07): a browser notification 30 minutes before tonight's bedtime ("Bed at 23:00, in 30 minutes. Screens away, lights low.") and one at it ("Time for bed"), with a "Wind down · bed in 16 min" pill in the header for those 30 minutes that opens the Sleep page. Tonight's bedtime is the moved one after short nights (the dashboard's `tonight_bedtime`), or the schedule's. Tapping Going to bed stops both for the night (Undo brings them back); a bedtime after midnight belongs to the evening before. Each comes once (kept in the browser), the bedtime one up to 10 minutes late. Sleep schedule only, on by default, with "Remind me to wind down" in the Sleep page's Edit form, saved as `sleep_schedule.wind_down`; only while Compass is open | Bedtime guidance, Session-end browser notification |
| **Keyboard shortcuts** (built 2026-12-09): G then a letter jumps to a page (H Home, S Sleep, T Study, W Work, F Focus, I Insights, comma Settings; a switched-off page is skipped), Space starts, pauses or resumes the focus timer, S stops it (Stop and save on the stopwatch), and ? opens the list. Keys press the same buttons a click would, so strict mode still blocks Pause; nothing fires while typing in a box or with Ctrl, Cmd or Alt, and Space on a button you tabbed to presses that button. A blue-to-green ring (`focusring.js`) shows where Tab is | Focus timer, Page shell |

### v2 stage 4: More for each module (built 2026-12-23)
All of it runs on this computer from what is already logged. New fields have defaults, so there is no schema bump.

| Feature | Needs |
|---|---|
| **Sleep: Energy today**: today's likely peak, dip, second peak and wind-down on the Sleep dial, with their times under it, worked out from this morning's wake time (else your usual one, else the plan). Labelled a rough guide; sleep debt changes only the wording. The Focus page shows one line from it under an idle timer | Sleep schedule |
| **Sleep: debt plan**: with enough debt, "Bed by 22:00 for 3 nights clears it" and a Start button. While it runs, tonight's bedtime everywhere is the plan's, and each night is marked kept, late or not logged. Saved as `settings.sleep_plan` | Sleep debt, Sleep schedule |
| **Sleep: Regularity**, a fifth ring: 0-100 for how steady bed and wake times are | Quality ring pill |
| **Sleep: the dial** (2026-12-25): last night on a 24-hour ring; drag the moon and the sun, or use the arrow keys, to log or correct it, then Save | Sleep log card |
| **Sleep: Your year of nights**: a square per night for 53 weeks, brighter the closer to the target, with the best month and every night ever logged counted | Sleep log card |
| **Study: Today's study plan**: a dated goal's hours still to do, shared over the days left; it replans when a day is missed and rests on rest days. Home shows today's share, with a Focus button | Hours on a study goal |
| **Study: the sky and the topic card**: up to 40 topics a goal, typed one a line in Edit study. Every topic is a star that stands higher the longer it can wait. The card beside the timer shows the next one (or any star you pick): rate it Weak, OK or Strong and it comes back after 1, 3, 7 or 14 days, weak ones sooner; up to 5 new ones a day; rate again the same day to change it. Time this puts its goal in the timer. Home says how many are due | Study goals |
| **Study: Best study hours**: from 10 sessions in 12 weeks, the two strongest hours, morning against afternoon starts, and the session length that holds most of the time | Focus sessions |
| **Study: Grades**: courses with weighted parts and marks: where you stand, and what the rest needs for the grade you want. Folded away until you add a course. Saved as `settings.courses` | Study page |
| **Work: Clients and projects**: a client or project, with an hourly rate if it is paid by the hour; folded away until you add one; the timer, the stopwatch and the record dialog pick one; hours and money per client this month, totals per currency. One with saved time is archived, not removed. Saved as `settings.clients`, and `client` on a session | Focus sessions |
| **Work: Your week**: four weeks of work split by project, each project one vein across the days; tap a project for its own hours and "Time this", or a day for everything it held | Clients and projects, Focus sessions |
| **Insights: the week's story and Your week**: a headline and up to three named days (shortest or longest night, fullest day, best or lowest mood), and the last 7 days drawn as work and study over a horizon with the night before under it; one module at a time, or against the week before | Insights page |
| **Work: timesheet**: a client's or project's sessions for a month as a CSV file (`GET /api/timesheet?client=&month=YYYY-MM`) | Clients and projects |
| **Work: balance**: hours past the schedule and on days off over the last 7 days, and a warning when late work goes with shorter nights | Work profile, Sleep schedule |
| **Work: This week's outcomes**: up to 3 a week, Monday to Sunday, ticked off; last week's unfinished ones are offered again; Insights shows how many got done. Saved on the week's Monday as `outcomes` | Module pages |

### Home round (built December 2026)
| Feature | Needs |
|---|---|
| **Add a task** opens a list as you type: unfinished tasks from the last 12 weeks, recent session tasks, study goals and habits, or the new name. A task already on the list says so; after adding, the box is ready for the next one | Focus tasks |
| **Study / Work tag** on each task: a tap switches it, and Focus opens on that module | Focus tasks, Focus page |
| Tasks can be added without a daily limit, and yesterday's keep their tag when carried over | Carry over |
| `docs/design-components.md` describes every part of the page and how it looks | Page shell |

### One set of numbers on every page (2026-12-23)
A red-team pass over all pages. What it changed:
- **Two devices, or two tabs:** a page now sends only what changed (`PATCH /api/settings`, `PATCH /api/days/{date}`), so an old tab can't undo a change made on the phone. Two tabs share one timer: pausing in one pauses the other, and a session is saved once. Coming back to a tab catches it up, unless you are typing.
- **Words mean one thing:** "This week" is Monday to Sunday (Focus stats, clients, outcomes); module numbers say "last 7 days". "Focus" is timed sessions only, so the weekly report on Insights is the "Progress report". Timed sessions are "sessions", not "pomos".
- **Same facts:** Home, Insights and Study agree on whether a goal is on track; tonight's bedtime is one value everywhere; Settings shows your own targets, not the defaults; levels and badges count every session ever, not 12 weeks; the focus streak steps over rest and paused days, as the other streaks do; renaming a study goal keeps its sessions.
- **Updates show at once:** the browser asks for newer page files on each load, so no Ctrl+F5 after an update.

### v2 stage 1b: Progress language (built 2026-11-19, from the Opal and Oura research)
Design: `docs/specs/2026-11-19-progress-language-design.md`.
| Feature | Needs |
|---|---|
| Bands 85/70/60 (Optimal, Good, Fair, Pay attention); Great / Ok / Too much for limits; On track / Behind removed | Scores, weekly bars and contributors |
| Top reason next to the gauge ("Mostly hours: 4 of 10 h this week") | Scores, weekly bars and contributors |
| Tone setting (Supportive or Direct) for the brief: what happened, an offer, a gentle limit | Daily brief, Settings screen |
| Learning your rhythm (first 14 days), last 14 days against your usual range, usual range shaded on the 12-week chart | Scores, 12 weeks of history |
| Graded streaks (lit, flicker, fade, revive) and holiday or exam pauses | Insights page |
| Weekly Progress Report (first called Focus Report), unlocked after 7 days, with time reclaimed | Focus sessions, Insights page |
| Hours on a study goal, goal pace line, study goals in the timer's task picker | Focus timer, Study goals |
| Onboarding: starting point with a projection, first focus session as the last step | Onboarding screen, Focus timer |

### The menu (built 2026-12-25)
| Feature | Needs |
|---|---|
| A column on a laptop (800 px wide and 480 px high or more), a bar along the bottom elsewhere, also on a phone on its side; built for 1 to 6 modules | Module pages |
| Today's marks on each module's link: logged, not logged, rest day (`GET /api/nav`) | Days, Settings |
| The running timer in the menu: the time on Focus's link in the column, a strip on the bar. Home no longer has its own timer line | Focus timer |
| Only the clock: starting a session sends light through the marble's veins, then the page goes dark and the clock stands alone; a move, tap or Tab shows its buttons, Escape shows the page | Focus timer |
| More than five links: the bar shows three modules, picked in the More sheet (`nav_bar` in settings), and More holds the rest | Module pages |
| Phones: the bar stands over Home's opening, so it can be used at once | The opening |

### Not in scope (decided 2026-11-18)
- Kanban, calendar and Eisenhower views: Compass shows one honest sentence, not five charts.
- Cross-device sync and collaboration: the server is local and single-user by design.
- Priority, recurring tasks and subtasks on Home: Home is a summary; task depth belongs on module pages.
- Auto-ticking focus tasks when a session ends: sessions only log time.

## Later (v3)
Points, levels and avatars (decided 2026-11-13).

Sleep tracking that needs the phone app (decided 2026-12-07, from Sleep Cycle): snoring, sleep talking and coughing found by the microphone overnight, with short clips kept on the phone; then sleep stages from the motion sensor, last, since a phone on the mattress only guesses them. A web page can't keep the microphone on all night. The typed-in parts (wake-up feeling, time to fall asleep) are built: see v2 stage 2d.

Movement (steps) and the Java CSV importer were taken out of v1 on 2026-11-08. Steps need a step counter or another app, so both come back in v2 with the app connections. The importer code stays in `tools/importer/`.
