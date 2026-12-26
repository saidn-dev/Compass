# QA checklist

Manual checks to run before a release. Copy the list and tick it as you go.

Run the tests first:

```bash
python -m pytest server/tests
node --test "web/tests/*.test.js"
```

Then start Compass with `python start.py`. Check laptop and phone widths (1440 and 360 px), with data and on a
fresh install.

## Setup

- [ ] A fresh install opens setup; the menu stays hidden, and typing an address changes nothing
- [ ] Areas, then the one to improve first (not asked with one area), then how the brief talks
- [ ] AI: "Continue without AI" goes on to the same screens; on a phone it says to add the key on the laptop
- [ ] AI: a company with a free and a paid way asks which; nothing is sent before you agree; a failure says why and
      setup goes on
- [ ] Your day: one question at a time, Next walks through them, the tabs jump, and "Skip to Goals" keeps what is shown
- [ ] Your day without Sleep still shows a sleep time on the ring; work hours that vary are kept as hours a week
- [ ] Goals: a study goal, a work goal, a personal goal and habits are saved; the screen can be skipped
- [ ] Last night appears only with Sleep; skipping it leaves a gap, not 0
- [ ] Your first plan shows tomorrow; its main button starts a session (Study or Work) or goes Home
- [ ] Back never loses a saved answer, and closing the tab comes back to the same screen
- [ ] Focus lands on each new question, every control has a name, and 360 px never scrolls sideways

## Home

- [ ] A score chip per module opens its page; the Compass score, its headline and the brief show
- [ ] "Why this" shows the numbers behind the brief
- [ ] Mood, tags and Rest day save at once and keep focus; a rest day lowers the Study and Work targets, not Sleep
- [ ] Tasks: blank is refused, a ticked one stays visible and muted, the same name says it is already on the list
- [ ] Yesterday's unfinished task is offered once and keeps its tag
- [ ] Habits: one tap per cell; all seven days fit at 320 px
- [ ] Goals: add and edit; a fourth is refused
- [ ] Quick capture saves after typing stops and on leaving the box
- [ ] Past midnight with the tab open, the day moves on and a half-typed note is saved to the old day

## Module pages

- [ ] The week's figure, level word and trend match the log; no data shows the empty headline, not a 0
- [ ] Saving a log keeps the day's other values; a cleared field reads "not logged"
- [ ] Edit saves; Cancel changes nothing and keeps an unsaved log; focus returns to Edit
- [ ] Sleep: **Going to bed** and **I'm up** save the time, and Undo asks for a second tap
- [ ] Sleep: the dial works by mouse, touch and arrow keys, and agrees with the typed times and Undo
- [ ] Sleep: the debt plan starts and stops and moves tonight's bedtime
- [ ] Study: goal dates typed in words read back as dates; ticking a step keeps focus
- [ ] Study: rating a topic moves its star and sets when it comes back
- [ ] Study: a course can be added, edited and removed
- [ ] Work: the schedule sets the target (employed reads as a limit)
- [ ] Work: outcomes stop at 3; a client with saved time is archived, and the timesheet matches its sessions
- [ ] Charts: tabs work by keyboard, and an empty day is a dash, never a bar at 0

## Focus

- [ ] The Focus page is there only with Study or Work on
- [ ] One timer: start it on one page and see it on the others and in the menu
- [ ] A session ends, saves, notifies and starts its break; four make a round
- [ ] Finish early saves the minutes done; Reset saves nothing
- [ ] After the computer slept, it asks "Save it?" before saving
- [ ] Add, edit, remove and note a record; a bad end time shows an error
- [ ] + / − 5 min keeps focus and never goes below what has run
- [ ] Strict mode hides Pause, Finish and Reset while a session runs
- [ ] Only the clock: Escape shows the page and the timer keeps running
- [ ] Focus stats: Day, Week and Month with their arrows, and the choice survives a reload

## Insights, menu and opening

- [ ] Insights matches the logged data, and no line says one thing caused another
- [ ] The menu lists the modules that are on, marks the current page and shows what is logged today
- [ ] Addresses reload on the same page; a switched-off module's address goes Home
- [ ] Keyboard shortcuts work and stay quiet while typing in a box
- [ ] The full opening plays once during first setup, the short one after; a tap or key skips it
- [ ] Rome plays when the setup is finished, on the first visit to Home, or every time when Settings says so
- [ ] Reduced motion: no opening movement, and everything is in place at once

## Settings and data

- [ ] Modules, Tone, Focus, Habits, Goals, AI and Your data are all there and save
- [ ] Removing a habit or goal offers Undo, and a habit comes back with its ticks
- [ ] Export, Delete everything (Cancel keeps data), then Import brings it all back
- [ ] A broken import file shows an error and changes nothing
- [ ] An export never holds the AI key

## Safety

- [ ] HTML typed into a task, habit, goal, note or role shows as text and never runs
- [ ] Without `--lan` or online mode the server listens on `127.0.0.1` only
- [ ] With AI off, the browser contacts no other host, and the console shows no errors
- [ ] A foreign host is refused with 403:
      `curl -H "Host: evil.com" http://127.0.0.1:8765/health`
- [ ] With `--lan`, another device needs the passcode

## Accessibility and layout

- [ ] Text contrast is at least 4.5:1, over pictures and glows too
- [ ] Levels are shown in words, not colour alone
- [ ] Every control works with the keyboard only, pickers included
- [ ] 1440 and 360 px: no sideways scrolling (the year grids excepted), and the bar never covers a button
- [ ] A second `python start.py` on the same port refuses with a clear message

## Needs a real device or real use

- [ ] Opening on a real phone: smooth, and the pace still feels right
- [ ] Sleep dial and pickers on a real phone, with a thumb
- [ ] Use the check-in for a week and read Insights: do the patterns and review match how the week felt?
- [ ] One screen-reader listen-through (Orca on Linux) of Home, a module page with Edit, the Study timer and Insights
- [ ] One real round with Compass in a background tab: do notifications come on time, and does "Save it?" ever show
      when you didn't step away?
- [ ] Add a record for an earlier day with Work picked and check that day's Work hours go up
- [ ] Does the energy forecast match how a few of your days feel?
- [ ] Compare one client's timesheet with your own count before sending it
