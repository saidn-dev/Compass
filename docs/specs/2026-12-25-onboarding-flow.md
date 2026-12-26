# The onboarding flow

Date: 2026-12-25. Approved by Said, and confirmed the same evening with three changes (how the AI screen opens, the
sleep arc without Sleep, a lighter Goals screen); the server work is built, and a plain working version of the screens opens with `?setup=new` until it is designed and
replaces the old one. It fills in the approved
`2026-12-25-ai-and-onboarding-design.md`, which stays the base for privacy, cost and the key.

## Added after looking at other apps (approved by Said, 2026-12-25)

- **AI assistant:** "Turn on the AI assistant?", three things it does, pick Gemini, OpenAI or Claude, a fold-out "What does Google
  get?", then Connect and "Not now" at the same size (Numo).
- **Your day:** one live line says if the sleep fits the aim, or what overlaps it (Apple Health).
- **Goals:** small daily habits to tap, or your own (Tiimo).
- **Your first plan:** a "Start winding down" row 30 minutes before bed (Bevel). With no study session planned it asks "What's one
  thing you want to get done?" and puts it in tomorrow at a free time (Structured). Starting a session does it today instead.
  A task can now carry a time (`at`), shown on Home.

## What Said asked for

- The current one is too long, its questions feel pointless, there is too much typing, and it ends weakly.
- The AI step has its own screen. It connects the key for the whole AI assistant and the features to come, not
  only for setup.
- A short guide to getting a key, with an easy way out.
- Nothing that feeds a feature is removed or made worse. Each answer goes where it is cleanest and makes sense.

## The flow

| # | Screen | Shown | The person does |
|---|---|---|---|
| 1 | Focus | always | taps their areas, then the one to improve first |
| 2 | AI assistant | always, optional | connects a key and describes their life, or continues without AI |
| 3 | Your day | always | drags sleep, work and fixed times on one 24-hour dial |
| 4 | Goals | always, can be skipped | adds to one list; sets weekly hours for Study and Work |
| 5 | Last night | with Sleep | sets last night's bed and wake times |
| 6 | Your first plan | always | checks tomorrow, then starts |

Six screens at most, instead of up to 9 steps and 14 screens. With one area picked, "improve first" is not asked.

### 1. Focus
- Two lines of welcome, then the areas. "Which one do you want to improve first?" is the next question once two are on, then how the brief talks.
- **What it changes, said on the screen:** "Your daily brief leads with this."

### 2. AI assistant
- It opens with what the person gets, "Describe your life and skip the typing", and explains the key after that. It
  stays second because it fills in screens 3 and 4.
- States: no key (what it does, what is sent and to whom, that Anthropic charges for use, three steps with a link, the
  key box) → connected (monthly cap, then "Describe your life in a few sentences") → reading → filled in.
- It lists only AI features that already work. New ones join the list when they ship.
- "Continue without AI" is always there, at the same size as the other choice. Any failure says why in one line and
  goes on to the same screens, empty.
- With a key, describing is still optional: the key is kept for the other features.
- On a phone: "Add your key on your laptop", and the way on.

### 3. Your day
- One dial: the sleep arc, the work block with its day buttons, and fixed times added with "+ Add a fixed time".
  Every value can also be typed.
- Without the Sleep area the sleep arc is still there, at 23:00 to 07:00, marked "So your plan never books you while you
  sleep". Dragging it is optional. The sleep suggestion and Last night stay with Sleep only.
- "My times vary" for sleep keeps a goal in hours. For work it keeps hours a week.
- "Not sure how much sleep you need?" opens the current suggestion (age, situation, sleep habits, earliest wake time)
  in a sheet, with its tips. It puts the result on the dial.
- With Work: kind of work, and best time for focused work, as one row of taps each.
- **Shown live:** hours of sleep, work hours a week, and free hours a day.

### 4. Goals
- Three questions: goals, daily habits, hours a week. One button per kind of goal, the one that matches "improve first" first. It
  opens only the fields that kind needs, in the question's place:
  - **Something to study:** name, date, hours needed, topics. "Paste a course outline" is here with AI on.
  - **A work goal:** the goal, your role, and what usually gets in the way (taps).
  - **A personal goal:** name, one line of context.
- **Daily habits:** taps, or their own.
- **Hours**, one line each for Study and Work: "Now _ h a week → aim for _ h", with the yearly projection under it.
  "Now" is optional and sits behind a small "Add the hours you do now" link. The work aim comes from the dial when work
  has set hours.

### 5. Last night
- The same dial with only the sleep arc. Skipping leaves a gap, never a 0.

### 6. Your first plan
- Tomorrow, laid out from their answers: wake time, work, fixed times, study sessions, bedtime. Deadline warnings show
  here. Each row links back to the screen it came from.
- Without a study goal that has a date and hours there are no sessions to place. The plan then shows the rest of the
  day and, with Study on, "Add a date and hours to a study goal to see sessions here."
- Main button with Study or Work: "Start a 25-minute session" (15 is a tap away). Beside it: "Go to Home".
  With only Sleep, the main button is "Go to Home".

## Where every current answer goes

| Answer | Powers | New place |
|---|---|---|
| Areas | the pages, scores and brief | 1 |
| Sleep goal or schedule | sleep target, bedtime, energy forecast | 3 |
| Age, situation, sleep habits, earliest wake | the sleep suggestion and its tips | 3, in the sheet |
| Kind of work | whether work hours are a target or a limit | 3 |
| Work days and hours, or hours that vary | work target, balance, day plan | 3 |
| Best focus time | the brief's work tip | 3 |
| Study goals: name, date, hours | study plan, deadlines, day plan | 4 |
| Study hours a week | study target | 4 |
| Role, work goal | the line on the Work card | 4, work goal |
| What gets in the way | the brief's work tip | 4, work goal |
| Hours you do now | Insights' progress report, the projection | 4 |
| Personal goals, daily habits | Home | 4 |
| First focus session | the timer | 6 |

New: improve first (1), fixed times (3), topics (4; they were on the Study page only), last night (5).

## Rules for the whole flow

- **Saving:** each screen saves on Next. What AI filled in is marked "From your description" and is saved only when
  the person presses Next on that screen.
- **Unclear and skipped:** an item AI couldn't read is asked on its own screen, next to the control that answers it.
- **Resuming:** closing the tab comes back to the same screen. An unsaved AI draft is kept in that browser tab only.
- **Back** never loses a saved answer. Turning an area off hides its questions and keeps its answers.
- **Every question says what it powers** in a few words. If we can't write that line, the question goes.
- Tapping and dragging first; keyboard and typing always work.
- The app's opening animation comes before screen 1 and is a separate decision.

## Trimmed and added after trying it (2026-12-25)

Where this differs from the sections above, this wins.

**Removed, because it was asked or said twice**
- The sleep help no longer asks what describes you or the earliest you get up. It uses the dial's wake-up time, and one
  tick: "I work shifts".
- Habits have one place, their own section. They are not in "+ Add" or in the goal list any more.
- "What usually gets in the way" is not asked of employed people: their brief says when to stop, so it changed nothing.
  "Something else" is gone too, because it gave no tip.
- The AI screen says where data goes once.

**Added, one tap each**
- Focus: how the daily brief talks (gentle or direct).
- Your day: "When do you focus best?" now also with Study. Study sessions go there until 10 sessions show the real best hours.
  Not asked of employed people without Study.
- Your day: reminders before bed and before work ends. The browser's permission is asked on Next, only if one is on.
- Goals: "Your dated goals need about _ h a week. Use that", worked out from their dates and hours.

**Corrected**
- The line under the dial compares sleep with the usual range (by age, if given), not with the sleep target: the target is
  set from the same two times, so it always agreed with them.
- The brief takes what gets in the way in turn, one a day. It used to show only the first.

## Server work this needs

1. `improve_first` in Settings. The brief leads with that area while it is behind, then with whatever is furthest behind.
2. The onboarding screen reached, in Settings, for resuming.
3. The AI setup draft also reads kind of work, role, work goal, best focus time, personal goals and habits. `unclear`
   and `skipped` items carry the screen they belong to (today they are plain text).
4. A plan for tomorrow without the Study module (`day_plan` returns nothing then), with wake time and bedtime in it.
   `GET /api/plan?date=` already accepts tomorrow.

## Order

1. The server work, with tests.
2. Da-vinci designs the six screens, starting with the dial (its limit is back on 30 December).
3. Build the pages and remove the old steps.
4. Try the AI step with a real key. That has never been done.

## Design decisions (Said, 2026-12-26)

- **Your day** is designed as "Inside the dial": "it makes it obvious what to do next and keeps the flow". The other screens keep those two qualities.
- **Next walks through the parts** of Your day before it goes on to Goals. The tabs stay, with ticks. "Skip to Goals" is the quiet
  way past, and saves what is shown.
- **The other five screens** (built 2026-12-26) follow it: one question at a time, with the same ring moving from screen to screen.
- **Background:** Rome from night to sunrise, a step lighter on each screen. It replaced "Rome comes into focus", and was picked over a drawn
  sky, marble in the areas' colours and a sundial. Said is making the pictures: night, first light, sunrise, midday and today's sunset,
  so that Home can later show the sky for the time it is.
- **Time picker and icons:** picking the hour and minute is a small dial of its own, and answers have icons where they help.
- From trying the plain version: Your day felt too long, it was unclear what answers are for, and the movement must feel satisfying.
