# Compass features

What Compass does, the decisions behind it, and what is parked. How each part looks is in
[design components](design-components.md); the longer design records are in [specs](specs/).

## The basics

- **Setup** takes six screens at most: areas, an optional AI assistant, your day, goals, last night and your first
  plan. See [the onboarding flow](specs/2026-12-25-onboarding-flow.md).
- **Modules:** Sleep, Study and Work, each with its own page. Turning one off keeps what you answered.
- **Scores:** each module gets 0 to 100 against its target, in words: Optimal (85 and up), Good (70), Fair (60) and
  Pay attention. A limit, such as work hours for someone employed, reads Great, Ok or Too much.
- **Times** as 24-hour or AM and PM, picked in Settings.
- **Daily brief:** a few sentences on Home with the numbers behind them, in a Supportive or Direct tone.
- **A gap is never 0:** anything not logged reads as not logged.
- **Dark theme only.**
- **Your data:** export, import and delete everything from Settings. Quick capture notes save by themselves.
- **AI (optional):** with your own key, describe your life during setup or paste a course outline for its topics.
  Nothing is sent until you agree. See [AI and onboarding](specs/2026-12-25-ai-and-onboarding-design.md).
- **Where it runs:** on your computer with `python start.py`, on your phone over home Wi-Fi with `--lan` and a
  passcode, or [online](online.md) on your own server.

## Home

- A score chip for each module, the Compass score on a gauge, and today's brief.
- **Check-in:** mood, tags and a rest day. A rest day lowers the Study and Work targets.
- **Today's focus:** tasks with no daily limit, and yesterday's unfinished ones offered again. "Add a task" opens a
  list as you type: unfinished tasks from the last 12 weeks, recent session tasks, study goals and habits. A tap on a
  task's Study or Work tag switches it, and its Focus button opens the timer with it picked.
- **Goals** (up to 3), **habits** and quick capture.

## Sleep

- **Log** bed and wake times, or hours. With a schedule, **Going to bed** and **I'm up** save the moment with one tap;
  a bedtime from noon on counts for the next day. Undo takes a second tap and steps back one tap at a time.
- **Usual-time chip and −15 / +15** under each time box, to fix a stamp you forgot or tapped late. The chip is the
  middle of your last 14 logged nights, or the planned time with fewer than 3. Taps only fill the box; Save saves.
- **The dial:** last night on a 24-hour ring. Drag the moon and the sun, or use the arrow keys, then Save.
- **Morning answers:** how you slept (1 to 5), how you feel, and time to fall asleep. All optional.
- **Figures** under the headline score hours, bedtime, quality, logging and regularity (how steady your times are).
- **Sleep debt** over the last 14 logged nights. A long night pays back short ones, never below zero.
- **Debt plan:** with enough debt, a few earlier bedtimes clear it, and each night is marked kept, late or not logged.
- **Caffeine cutoff** 8 hours before bed, and no later than 15:00 for a bedtime near midnight.
- **Energy today:** the likely peak, dip, second peak and wind-down, labelled a rough guide.
- **What moves your sleep:** how a day's check-in tags compare with the night after, once there are at least 3 nights
  and a 15% difference.
- **Charts:** the last 14 nights on a clock axis, 7 days, 12 weeks, and a year of nights.
- **Wind-down reminder** 30 minutes before tonight's bedtime and at it, while Compass is open.

## Study

- **Goals** (up to 5) with a date typed in words ("in 12 days", "next Monday", "5 Dec") and up to 10 steps each.
  Hours on a goal give a pace line. A goal's sessions are totalled beside it, and renaming keeps them.
- **Today's study plan:** a dated goal's remaining hours shared over the days left. It replans when a day is missed
  and rests on rest days.
- **Topics:** up to 40 a goal. Rate one Weak, OK or Strong and it comes back after 1, 3, 7 or 14 days, weak ones
  sooner, with up to 5 new ones a day. Each topic is a star in the sky drawing.
- **Best study hours**, from 10 sessions in 12 weeks.
- **Grades:** courses with weighted parts, where you stand, and what the rest needs. Folded until you add a course.

## Work

- **Profile:** kind of work, hours, best focus time, role and goal. It sets whether hours are a target or a limit.
- **Goal steps:** up to 10, ticked under the goal.
- **Stop-time reminder** 15 minutes before the schedule's end and at it, on work days, while Compass is open.
- **This week's outcomes:** up to 3, Monday to Sunday. Last week's unfinished ones are offered again.
- **Clients and projects**, with an optional hourly rate: time and money per client this month, totals per currency,
  and a month's timesheet as a CSV file. One with saved time is archived, not removed.
- **Your week:** four weeks of work split by project.
- **Balance:** hours past the schedule and on days off, with a warning when late work goes with shorter nights.

## Focus

- **One timer** on the Focus page, Study and Work: a Timer (15, 25, 50 or your own length, in rounds of 4 with
  breaks) or a Stopwatch (stops and saves at 3 hours).
- **Sessions count** toward Study and Work hours on top of what you type. A browser notification marks each end, on phones too while Compass is open.
- **Records:** add a session that wasn't timed, edit or remove one, and add a note.
- **+ / − 5 min** while running, planned sessions per task, and a daily focus goal.
- **Options:** break lengths, long break, auto-start, and strict mode (no Pause, Finish or Reset while running).
- **Only the clock:** a running session fills the window.
- **Focus stats:** day, week and month views, a year grid, a 14-day timeline, your most focused time, a split by
  area and task, and levels and badges.

## Insights

- The week's score, a short story of the week with up to three named days, and a drawing of work and study over a
  horizon with sleep under it.
- **Patterns** and **streaks**. Streaks fade and revive, and can be paused for holidays or exams.
- **Progress report** after 7 days, with time reclaimed.
- How many of the week's outcomes got done.

## Across the app

- **Menu:** a column on a laptop, a bar along the bottom on a phone. Each module's link shows whether today is
  logged, and a running timer shows there too. With more than five links the bar shows three modules and More.
- **Keyboard:** G then a letter jumps to a page, Space starts or pauses the timer, S stops it, and ? lists the keys.
- **Two devices or tabs:** a page sends only what changed, two tabs share one timer, and a session is saved once.
- **Same words everywhere:** "This week" is Monday to Sunday, module numbers say "last 7 days", and "Focus" means
  timed sessions only.

## Decisions

- A finished session never ticks a task (2026-11-18).
- "Finish early" saves the minutes done and "Reset" saves nothing. A session that ended while Compass couldn't watch
  is saved only if you say so (2026-11-19).
- Sessions are Study or Work only. Home is a summary: the timer lives on Focus and the module pages.
- Sleep debt nets long nights against short ones, because counting only short ones read "4 h behind" in a week above
  target. Tags are matched with the next night, since sleep is logged on the day you wake.
- Goal dates are read in the browser and saved as YYYY-MM-DD. "Monday" is the coming one and today counts; "next
  Monday" is never today.

Not in scope (decided 2026-11-18):

- Kanban, calendar and Eisenhower views: Compass says one honest sentence, not five charts.
- Collaboration and multiple users: each Compass belongs to one person.
- Priorities, recurring tasks and subtasks on Home: task depth belongs on module pages.

## Parked

- TickTick and Google Calendar data.
- A Workout module; its red is reserved.
- Sleep tracking that needs a phone app (decided 2026-12-07): sounds overnight with short clips kept on the phone,
  then sleep stages from the motion sensor, last, since a phone on the mattress only guesses them.
- Movement (steps), which needs a step counter or another app. The Java CSV importer for it is kept in
  `tools/importer/`.
- Points and avatars (decided 2026-11-13). Levels and badges are built.
