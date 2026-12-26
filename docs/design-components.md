# Compass design components

This doc describes the parts Compass is built from and how each one looks and behaves.
When you add or change a part, follow this doc and update it.
The tokens live at the top of `web/styles.css`. Use a token, never a raw value.
Home, Settings, Focus, Focus stats and Sleep wear a second look on top: see *The marble look*, and
*Module pages in marble* for how Study, Work and Insights will join it.

## Ground rules

- **Dark and quiet.** The UI is black, white and greys. Colour is used only for levels
  (good, fair, attention) and for each module's own hue (`--hue`).
- **Hover is one step brighter, never full white.** Muted text goes to `--text-hover`, a fill
  goes to its `-hover` token, and a border goes to `--border-hover`.
- **One detail, everywhere.** If a part changes in one place, change it everywhere it appears.
- **Status is never shown by colour alone.** Always add words ("On track", "Behind") or a mark (✓).
- **Keyboard focus** shows the gradient ring (`--ring-from` to `--ring-to`).

## Tokens

| Group | Tokens | Use |
|---|---|---|
| Ground | `--bg` #000, `--surface`, `--surface-2`, `--surface-3` | page, raised areas, buttons |
| Glass | `--glass` (5% white), `--shadow-edge` | panels |
| Text | `--text`, `--text-muted`, `--text-hover` | body, secondary, hover |
| Lines | `--border` (8%), `--border-hover` (22%), `--bracket` (26%) | resting, hover, strongest |
| Fields | `--field` (7%), `--field-hover` (10%), `--track` (6%) | inputs, tiles, tab tracks |
| Accent | `--accent` #f4f2ee, `--accent-text` #000 | the main white confirm only |
| Levels | `--good`, `--warn`, `--danger`, `--level-*` | scores and states |
| Module | `--hue`, `--glow`, `--focus-study`, `--focus-work` | per-page colour, focus series |
| Radius | `--radius` 20, `--radius-small` 12, `--radius-xs` 8, `--radius-pill`, 4px for checks | |
| Space | `--space-1`…`--space-8` (4, 8, 12, 16, 20, 24, 32, 48) | |
| Type | `--text-2xs`…`--text-xl`, `--font` (system), `--serif` (headings that read as prose) | |

## Surfaces

**Panel** (`.panel`): a glass card with `--glass` fill, a 24px backdrop blur, `--radius`,
`--space-6` (24px) padding so the contents have room and a faint top edge (`--shadow-edge`). Every Home section is a panel,
with an `h2` title.

**Popover** (`.pop`): a solid `rgb(26 26 26)` box (not see-through, so text behind it can't
show), radius 16px, an inset edge and a deep drop shadow. It opens 8px below its opener with
a 220ms pop-in. Escape or a click outside closes it.

## Buttons (`.btn`)

| Variant | Look | When |
|---|---|---|
| `.btn` | `--surface-3` pill, 40px tall, semibold | ordinary actions |
| `.btn-main` | dark pill washed in the module's hue | the page's one main action (Start) |
| `.btn-primary` | solid white pill, black text | plain confirms (Save) |
| `.btn-ghost` | no fill | quiet row actions (a task's Focus) |
| `.btn-danger` | rose gradient | delete, discard |
| `.btn-small` | smaller size | inside lists |

Every button scales to 0.98 while pressed. A disabled button uses `--disabled-bg` and is not clickable.

## Inputs

- **Text field:** `--field` fill, no border, `--radius-xs`. On focus the fill becomes `--field-hover`.
- **Search field** (`.task-pop-search`): a text field with a grey magnifier at the left
  and the placeholder "Search or add a task". It is used inside the Focus page's task picker.
- **Inline add** (`.inline-form`): a text field with an "Add" `.btn` beside it, like Home's
  "Add a task".
- **Lists, dates and times:** see *Lists, calendars and time pickers*. Number boxes have no arrows.

## Choices

- **Checkbox** (task rows): a 16px square with radius 4px, no fill and a `--border-hover`
  border. When ticked it shows a muted ✓ and the border fades to `--border`, and the row's
  text is struck through and muted. Never use a white or filled box.
- **Segmented tabs** (`.segmented`): a pill track (`--track`) with a sliding pill on the
  chosen tab. Use them for Timer / Stopwatch and the task-picker tabs.
- **Choice pills** (`.mood-option`): radio pills on `--field`. On hover they get
  `--field-hover` and a `--border-hover` border.
- **Habit cell** (`.habit-cell`): a 36px tile, one tap per day. A day with no log has a
  dashed border (a gap, not a miss). On phones each habit's name sits above its seven days, so
  the whole week fits without scrolling sideways.

## Small marks

- **Tag** (`.task-area`): an `--text-xs` pill on `--field` with muted text. It is a
  button: clicking it switches the task between Study and Work. On hover the fill
  becomes `--track`.
- **Session tally** (`.task-pop-tally`): muted `--text-xs` numbers, like "2/4", at the end of a row.
- **Empty line** (`.empty`): italic muted text, like "Nothing planned yet."
- **Hint** (`.hint`): muted `--text-sm` text under a control.

## Lists and rows

- **Task row** (`.task`): the checkbox, the text, the area tag, then the Focus button. The
  Focus button shows the focus icon (target) rather than the word. Rows
  are split by a 1px `--border` line. On a device with hover, the Focus icon is faded (25%)
  until the pointer is on it. It never hides.
- **Picker row** (`.task-pop-row`): 34px tall with `--radius-xs`. On hover its fill
  becomes `--track`. A leading dot or "+" uses the module's `--hue`.

- **Plan row** (`.plan-head`): a semibold name with a muted note after it (`.plan-when`, "in 4
  days"), a muted figure at the right (`.plan-side`), then one small button. Study plans, grades
  and clients all use it. A plan adds a 6px bar (`.level-bar`) for the share done.
- **Undo row** (`.is-removed`): in Settings, a removed habit or goal turns into "X removed" with an
  Undo button in the same place. It stays until the next removal in that list, or until Settings is
  left. No countdown. A habit that comes back keeps its ticks.
- **Review row** (`.review-topic`): the topic and its goal, then Weak / OK / Strong as
  `.tag-toggle` pills. On a phone the pills go under the text.

## Composite: a module's own panels

The panels of Sleep, Study and Work come from `web/js/panels.js`, and their clicks are in
`web/js/module-extras.js`. Each is a `.panel` with a `data-part` name, so a refresh swaps only
that panel and leaves a form that is being filled in. In the head: the title, and one short
muted figure (`.stat`).

- **Energy today** (`.energy-list`): the dial draws it; this is its legend, a mark, a name and a time each, the
  current one brighter.
- **Night marks** (`.plan-night`): 32px circles, one a night. Kept has a ✓, late a −, tonight a
  bright border, not logged a dashed one.
- **Year of nights:** the Focus year grid with squares sized to the panel. An unlogged night is
  the darkest square and says "not logged".
- **Forms inside a panel** take the place of its list (`data-panel-form`). Cancel or Save brings
  the list back, and focus returns to the button that opened it.
- **Removing** something for good asks once more on the same button: "Tap again to remove course".
- **Client picker** (`.client-pick`): a small select under the task picker, shown only for Work
  and only when there are clients.

## Composite: Today's focus (Home)

From top to bottom:

1. The study plan for today and "N topics to review today", when there are any.
2. The task rows.
3. The inline add ("Add a task" and an Add button). Typing in it opens a popover as wide
   as the field. The popover lists Recent tasks and Study goals and offers "Add “…”" for a
   new name. Enter or Add adds the task, and Escape closes the popover. It searches four
   groups: Unfinished (every earlier unfinished task in the last 12 weeks, unless it was
   finished later), Recent (focus-session tasks), Study goals, and Habits. A name that is
   already on today's list says so. Tabbing out closes the popover.
4. Carry-over buttons for yesterday's unfinished tasks.
5. The sessions summary line, with no link. It shows nothing when there are no sessions today.

After any tap here the keyboard focus stays on the control that was used.

## The marble look (every page but onboarding)

`web/marble.css` gives these pages Waypoint's look. It changes the tokens first, then the parts
below. Anything not listed works as described above. A page wears it when `<body>` has
`data-look="marble"`, which app.js sets from `LOOK` in `web/js/motion.js`. Never add a rule there without that scope.

| Part | On these pages |
|---|---|
| Ground | Home: the sky for the clock's time (11 pictures in `img/sky/`), then a still blur of it. The rest: dark marble (`img/marble/ground.webp`) |
| Sheet (`.shell`) | from 800px, one pane of glass around the whole app: 1rem margin, 1.75rem corners, a gold hairline brightest at the top left |
| Page | at most 80rem wide, centred in the space beside the nav, header row and banner with it |
| Side nav | inside the sheet, a line icon beside each word, gold for the page you are on; on phones a bar along the bottom with a gold line |
| Panel | a thin lighter layer with a hairline edge (`--rule`) and no blur of its own |
| Popover, dialog | solid `--sheet` with a gold edge |
| `.btn` | glass with a gold edge (`--edge-gold`), 44px tall |
| `.btn-main` | solid gold, one per page |
| Text field | dark well with a `--field-edge` outline; gold outline on focus |
| Checkbox | 22px, marble white with a dark tick when on |
| Chosen pill, tab or chip | lit glass with a gold edge, never a white fill |
| Figures (scores, stats) | light Jost, sharing one pane split by hairlines |
| Gauge (Home) | a thin line with a gold point where the score is (`.gauge-here`, hidden on every other page) |

- **Contrast:** muted text stays at 4.5:1 or better, measured over the lightest part of the blur.
- **Motion:** `web/js/motion.js`, with its styles at the end of `marble.css`. The page is always put in
  its final state first and the way there is played on top, so a movement that is cut short still leaves
  the page right. Controls answer in 140 or 220ms, marks and rows in 160 to 280ms, scores in 420ms.
  Only the opening and a finished session take longer. Under reduced motion things change in place.
- **The logo's opening** (`.duel`, `web/duel.css`, `web/js/opening.js`): over every page while Compass loads.
  The full fight on marble plays once, when Compass is being set up for the first time. Every later open is the short
  version on plain black: `duel.js` gets `img/duel/black.webp` in place of the stone, and `.on-black` takes the lamp's glow out.
  Under reduced motion the still picture follows the same rule (`still.webp`, `still-black.webp`).
  `html[data-duel]` goes `wait`, `play`, `reveal` (or `skip`), then is removed. The marble opens only once the first
  page is drawn (`appShown`); until then the finished logo waits. `web/js/duel.js` is the supplied file and stays
  unedited. While working, `?opening=full`, `short`, `still` or `off` picks a version.
- **Rome's sky and opening** (`.opening`, `.tagline`), after the logo: Home's Rome picture follows the device clock
  through 11 pictures in `img/sky/` (`web/js/homesky.js`), each holding and blending into the next over 30 minutes
  centred on its time, with its own dim. The first paint, opening, `.rome-soft` and `body::before` blur use the same
  sky; `?sky=HH:MM` before the `#` checks any time. `html[data-opening]` goes `wait`, `rome`, `home`, then is removed.
  The still (`img/sky/<name>-web-soft.webp`, `-phone-soft.webp`, class `.rome-soft`) stands in for the live blur, which is too heavy to draw
  while things move. The old single photo (`img/rome-web.*`, `rome-phone.*`, `rome-soft-*`, `rome-blur.webp`) is kept
  as the way back. On a laptop Home, the side menu has its own dark shade and lighter words, for the bright skies.
- **Art:** the marble was drawn for Waypoint. The general is "Bust of a Roman General", Cleveland Museum
  of Art 1916.1002, CC0.

## Module pages in marble (Sleep, Study, Work, Insights)

All four are built. The styles are in `web/modules.css`, scoped to the four pages at once, so a new module
page gets nearly everything below without new CSS.

### Moving a page over

1. `web/js/motion.js`: add the page to `LOOK`. `web/index.html`, first script: add `study: "study"`.
   A test fails if the two differ.
2. `web/js/render.js`: a module page starts with `stage()` already. Insights has its own renderer and calls
   `stage()` itself.
3. `web/js/panels.js`, `modulePanels()`: return what stands in the centre as `dial`, wrapped in
   `<div class="stage-centre">`, the panel beside it first in `top`, then the page's drawing, and anything full width as `end`.
4. `web/modules.css`: name the grid places of the panels on the stage, and the phone order (both below).
   Its colours are there already.
5. Look at 390, 800, 1024 and 1440 px, with data and on an empty database.

### Colour

**Glass (2026-12-25, asked for by the user):** every see-through card is frosted: `--frost` over `--frost-blur`, edge `--frost-edge`, a lit top
edge in `--frost-light`. A new card uses `.panel` and gets it. Not the `.stage`, a module's main panel: it stays dark and solid. Everywhere but Home the glass is clearer (a 5px blur), after the Green glass money dashboard; asked for by the user.

**The marble (2026-12-25, picture made by the user):** `ground.webp` is the stone, near black and never tinted. `veins.webp` is
only its veins, cut from the same picture, and is coloured with `--hue-lit` on a module's page and gold elsewhere. `--vein` below
is no longer used. On a tall window `--slab` moves the picture so no vein crosses the clock.

Four values a page, at the top of `modules.css`. Mix everything else from them; never type a new colour.

| Page | `--hue` data, icons | `--hue-deep` dark end | `--hue-lit` bright end, "now" | `--vein` marble |
|---|---|---|---|---|
| Sleep | `#8fc9ae` | `#4f8f76` | `#b9e4d0` | `#2f8f6c` |
| Study | `#bda3fa` | `#7d61b7` | `#dccfff` | `#6a55a8` |
| Work (blue) | `#74a5e8` | `#3d69ad` | `#b3cff7` | `#2f62b8` |
| Insights (no colour) | `--gold` | `--room-hue` | `--gold-hover` | gold, as on Focus |
| *Reserved for Workout* | `#c4453c` | `#7c2b25` | `#f6c4bb` | `#8e2f28` |

The reserved red is not in the code yet; no other module may take a red. Its light end stays a pale blush, because a coral
one runs into the error pink.

- **The hue goes on:** the marble's veins, the light in the sheet's corner and behind the drawing, data, title
  icons, and the edges of controls inside the page (`--edge-gold` is remapped there).
- **Gold stays on:** the menu, the page's one solid button, and what comes next (tonight's bedtime).
  One solid gold button a page: Save on Sleep, Start on Study and Work.
- **Past data** is `--hue` at 44%. **Today** is a gradient from `--hue-lit` to `--hue-deep`. **Planned** is a dashed
  outline: gold for the next one, `--draw-plan` for a schedule. **The bar to compare with** is `--draw-plain`.
- **Quiet lines in drawings:** `--draw-empty` (7%), `--draw-tick` (24%), `--draw-plain` (34%), `--draw-plan` (40%),
  `--draw-mark` (62%).

#### A colour means a module (chosen by the user on 2026-12-25)

- `--sleep`, `--study` and `--work` are set once in `marble.css`. Each page's `--hue` and every mixed chart use them.
- **Insights has no colour of its own:** it is no module. It looks like Focus and Settings (asked for by the user, 2026-12-25): the same
  sheet and icons, with gold for its own data.
  Colour shows there only on a module's own data: its band in the tide and its icon in the score strip. A new module gets both.
- Work was Slate, too grey beside the others; it took the blue Insights had. Aegean was turned down: too close to Insights' blue.
- `--past` (a past bar) is `--hue` at 44% on every page.

### Layout, top to bottom

| Part | Class | What goes in it |
|---|---|---|
| Stage | `.stage` in `.module-hero` | one near-black card, the page's only one, with a glow behind the drawing |
| left | `.stage-now` | the week's figure, headline, level and trend, from `stage()` |
| centre | `.stage-centre` | the dial, the timer or the score: what you use first |
| right | first panel in `top` | what comes next, with one serif figure and at most three facts |
| foot | second panel in `top` | on Sleep the dial's legend; on the others the page's own drawing, full width |
| Figures | `.figures` | the contributors in one pane split by hairlines: icon, name, score, level word. A tap opens its line. Only the lowest score under 85 gets a meter |
| Side column | `.module-side` | the log, then the details with Edit |
| Main column | `.module-main` | the chart with its tabs, then "What moves your …" |
| Full width | `.module-end` | a year, or anything that needs the width |

- Widths follow the page, not the window: `.view-module` is the container `page`. From 58rem the stage has three
  columns, from 40rem the drawing sits over two, below 40rem everything is one column straight on the marble.
- **Phone order:** the week's figure, the drawing, its legend, the log, what comes next, figures, chart, details,
  the rest. It is set with `order` at the end of `modules.css`. Tab still follows the HTML, so keep each part whole.
- **Title rows** in the columns are all 2.875rem high and centred, with or without tabs, so titles side by side stand on one line.
- **No figure yet:** `stage()` leaves out the label and the number, and the headline stands alone. Never a hyphen.
- Say each number once. The drawing shows it, so no other panel repeats it.

### What stands in the middle

Decided by the user on 2026-12-25. Build from this text; every choice below is made.

| Page | Centre of the stage | Right of the stage | The page's own drawing, under both |
|---|---|---|---|
| Sleep (built) | the dial | Tonight | the dial is its drawing; its legend stands here |
| Study | the timer's ring with the gold Start | the topic in hand | **The sky**: topics rise as they stick |
| Work | the timer's ring with the gold Start | This week's outcomes | **The seam**: the week's hours as veins, one a project |
| Insights | the week's score in Home's gauge | The week's story | **The tide**: work and study above a horizon, sleep below |

Sleep's dial is an instrument. The other three are charts drawn with it: a star chart, a cut through the marble, a sea
chart. They share its dark stage, its parchment hairlines, one hue and one lit thing, and never its circle.

#### Rules for all three drawings

- **Place.** The drawing is the stage's last row, `<section class="stage-drawing">`, in the grid area `energy`
  (1056 px wide at 1440, 350 px at 390). From 40rem it has a 1px `--rule` line above, 1.25rem over it and 1.25rem under
  it. On phones it comes right after the timer: `order: 0`, no pane. Phone gaps stay 1.25rem.
- **Two layers.** Lines and shapes are one `<svg aria-hidden="true" preserveAspectRatio="none">`, 100% wide and as high
  as the plan says, with `vector-effect: non-scaling-stroke` on every path and `overflow: visible`. Everything with a
  word or a tap is HTML on top, placed with `left` in % and `top` in px. So nothing is measured and nothing stretches.
- **Title row.** An `h2` through `titled()`, `min-height: 2.75rem`, centred, title left, controls right. At most one
  line of legend below the drawing, `--text-xs`, `--text-muted`, items 1.25rem apart, wrapping.
- **Type in drawings.** Axis words `--text-xs` muted. Names and day names `--text-sm`. Never smaller, never rotated.
- **Wide or narrow.** `wide` is `view.clientWidth >= 640` when the page is drawn. One `ResizeObserver` on the page's
  view calls `refresh()` only when that answer changes. Never on every resize.
- **What was said** (`.drawing-said`, `role="status"`, `min-height: 1.5rem`, `--text-sm`): one line under the drawing on
  Work and Insights that names what was tapped. It keeps its height, so nothing moves. Study uses the card instead.
- **Keys.** Each drawing is one Tab stop per group (roving `tabindex`). Left and Right move, Home and End jump, Enter or
  Space picks, Escape clears the pick and keeps the focus. The ring is `focusring.js`'s, as everywhere.
- **Hover** is one step brighter, 160 ms, and only shows what focus and a tap also show. Active: `scale(0.94)` on
  a star, the wash one step stronger on a day.
- **One new token:** `--stage-solid: #0d0e0d` in `modules.css`, beside `--stage`: the stage without its see-through, for
  mixing fills and for the shadow behind words.
- **Gold** is Start and the next topic. Nothing else in these drawings is gold.
- **Reduced motion.** Everything is in its final place at once. A change is a 150 ms fade.
- **Loading** is the page's skeleton: a plain `--draw-empty` block of the drawing's height, no fake shapes.
- **Geometry** lives in one pure module a page, `web/js/sky.js`, `seam.js`, `tide.js`, tested without a browser. The
  sketches below ran on demo data at both widths; use them as they are.

#### The timer on the stage (Study and Work)

- `app.js`, `focusPanel()`: module pages call `renderFocusCard()` with `areaOptions` null, as the Focus page does, and
  `<div id="focus-timer">` moves into `.stage-centre`. `renderFocusPanel` and its form go once nothing calls them.
  Its opening, wheel and typing handlers look for the Focus page in a few places: make each accept either holder.
- Ring 15rem at every width, time 3rem. In order: Timer or Stopwatch tabs, what it is for ("No task", a goal), the ring,
  Start. Gap 1rem. Hide `.focus-card-note` and `.task-estimate-slot` here; both live on Focus.
- `marble.css` gives the ring its look under `[data-page="focus"], [data-page="focus-stats"]`. Move only the
  `.focus-card*`, wheel and digit rules to a selector that adds `study` and `work`. The room's dimming stays on Focus.
- The track is `--draw-empty`, the running arc `--hue-lit`. The gold point and gold Start stay.
- "Today's sessions" goes under the log in the side column, in the log's own panel, as it is now.
- The log's Save is the quiet `btn-primary`, because Start has the gold.

### Study: the sky (`web/js/sky.js`)

**The question:** what already sticks, and what should I go over next?

A bar chart can say "4 of 14". It can't show which topic, how firmly, in which goal, and which is next. Here height is
how long a topic can be left before it returns, the light is how well it was known, and a goal is a constellation that
lights up piece by piece. A good week looks like a sky filling from the horizon up.

#### What the server sends

The page can't draw this yet: `review` holds only what is due. Add `topic_map(goals, today)` to `server/app/review.py`,
sent as `area.topic_map` from `dashboard.py`, tested in `server/tests/`. `null` when no goal has topics.

```
{"goals": [{"goal", "strong", "total",
            "topics": [{"topic", "rating", "step", "new", "due", "said"}]}],   # in the order they were typed
 "next": {"goal", "topic"} | null, "without": 2}
```

- `new`: never rated (`last` is None). `rating` and `step` are the topic's own.
- `due`: it is in `review_list()["due"]`. Call that function, don't repeat its rule. `next` is its first row.
- `said`: "New" · "Due today" · "Back tomorrow" · "Back in 5 days" · "New, on its way" (new, but past today's five).
  The first matching one of: due and rated, due and new, rated and later, new and later. Use `_when()` for the days.
- `strong`: topics rated strong. `total`: all of them. `without`: goals that aren't over and have no topics.
- A goal whose date has passed is left out, as in `review_list`.

#### Geometry

| | Wide | Phone |
|---|---|---|
| Words on the left | 4rem | 3.25rem |
| Plot | 990 px | 298 px |
| Between two lines | 52 px, and 24 more for each extra lane | 46 px, and 24 more |
| Height, one lane | 350 px with the goal names | 306 px |
| Lines bow by | 26 px | 12 px |
| Goals shown | all, up to 76 topics in total; past that one at a time | always one at a time |

- Five lines, bottom up: "New", "1 day", "3 days", "7 days", "14 days" (`review.py`'s own intervals). The bottom one is
  the horizon, `--draw-tick`; the others `--draw-empty`; 1px. Words sit on the left end of their line.
- A star stands 14 px above its line. Its place along the line is its place in the goal's list, so it only ever moves
  up or down. A lane holds 38 topics wide and 11 on a phone. More topics add lanes: neighbours then stand 24 px apart
  in height, and the bands grow to hold them.
- Goal name under its part of the sky: `--text-sm`, `--text`, centred, one line, ellipsis, full name in `title`.
- Each star is a `<button>` of 24 by 24 px, centred on its point. A tap on the empty plot picks the nearest star
  within 28 px, so a finger needn't be exact. The mark is its `::before`:

| Topic | Mark |
|---|---|
| New | dot 5px, `--draw-mark` |
| Weak | ring 10px, 1.5px `--hue`, filled with `--stage-solid` |
| OK | dot 10px, `--hue` |
| Strong | dot 12px, `--hue-lit`, glow `0 0 18px 3px` of `--hue` at 70% |
| Due today | also a ring round the button, 1px `--hue` at 60% |
| Next | the ring is 1px `--gold` with `0 0 16px var(--gold-glow)`, and "Next: Subjunctive" 8 px over it in `--gold-hover` |
| Picked | ring 1.5px `--hue-lit`, its name over it in `--text`, and a 1px `--hue` 46% line straight down to the horizon |

- Between neighbours in one goal: a 1px line, `--hue` at 26%; `--hue-lit` at 70% when both are strong.
- A name over a star never leaves the plot: under 15% it starts at the star, over 85% it ends there, else it is centred.
  Give it a `--stage-solid` text shadow (`0 0 6px`, twice) so lines don't cut through it. Longer than 14rem: ellipsis.
- When the picked one isn't the next one, "Next: ..." shortens to "Next".

```js
// goals: topic_map.goals to show; wide: the page is 40rem or more. x is a % of the plot, y is px.
export function skyPlan(goals, wide) {
  const total = goals.reduce((n, g) => n + g.topics.length, 0);
  const lanes = wide ? Math.ceil(total / 38) : Math.ceil(total / 11);
  const band = (wide ? 52 : 46) + (lanes - 1) * 24;
  const top = 24, rise = wide ? 26 : 12, gap = goals.length > 1 ? 3 : 0;
  const bend = (x) => rise * ((x - 50) / 50) ** 2;            // every line bows like a horizon
  const lineAt = (row, x) => top + (5 - row) * band + bend(x); // row 0 is "New", row 4 is "14 days"
  const weights = goals.map((g) => Math.max(g.topics.length, 4));
  const share = (100 - gap * (goals.length - 1)) / weights.reduce((a, b) => a + b, 0);
  let left = 0;
  const sectors = goals.map((goal, i) => {
    const width = weights[i] * share, from = left, cols = Math.ceil(goal.topics.length / lanes);
    left += width + gap;
    const stars = goal.topics.map((t, j) => {
      const x = from + (width * (Math.floor(j / lanes) + 0.5)) / cols;
      const row = t.new ? 0 : t.step + 1;
      return { ...t, x, y: lineAt(row, x) - 14 - (j % lanes) * 24, row };
    });
    // Past 12 topics a full line would be a tangle, so only the lit pieces are drawn.
    const links = stars.slice(1).map((b, j) => ({ a: stars[j], b, lit: b.rating === "strong" && stars[j].rating === "strong" }))
      .filter((l) => l.lit || (lanes === 1 && stars.length <= 12));
    return { goal, from, width, stars, links };
  });
  // The five lines, as paths in a viewBox of 100 by height. A parabola is one quadratic curve.
  const lines = [0, 1, 2, 3, 4].map((row) => `M0 ${lineAt(row, 0)}Q50 ${lineAt(row, 50) - rise} 100 ${lineAt(row, 100)}`);
  return { sectors, lines, height: lineAt(0, 0) + 6, lineAt };
}
```

#### Using it

- **Tap a star:** it is picked, and the card on the right (on phones, straight under the sky) shows it. Nothing opens.
  On first draw the next topic is picked. After a redraw keep the pick by goal and topic.
- **The card** replaces the whole "Topics to review" list, `data-part="review"`, title icon `repeat`:
  1. title "Next topic" when it is the next one, else "Topic"; on the right "5 due today", or nothing at 0;
  2. the topic in the display face, `--text-xl`, two lines at most; under it goal and `said`: "Spanish B1 exam · Due today";
  3. Weak, OK, Strong: the existing `.review-rates` with `data-rate`, three equal 44 px `.tag-toggle`s, inside an element
     with `class="review-topic"` and the same `data-goal` and `data-topic`, so the click code works as it is. The pressed
     one is the rating given **today** only;
  4. two quiet buttons in one row: `next` icon "Next due" (hidden with one or none due), and `focus` icon "Time this",
     which puts the goal in the timer beside it (`pendingFocusTask = goal`, then `redrawFocus()`) and moves focus to Start.
- **Rating** saves through `app.rate`, redraws, and picks the new `next`. Focus goes to the same place in the card. With
  nothing left it stays on the topic just rated. It announces "Subjunctive: back in 3 days."
- Rating one that isn't due is allowed. The server already handles it, and rating it again today replaces the first answer.
- **One goal at a time:** a `<select>` in the title row (the one from `controls.css`), names as options, "9 topics" after
  each. It opens on the goal of `next`. Remember the choice for the visit only.
- **Keys:** the whole sky is one Tab stop, on the picked star. Left and Right go through the list across goals. "Next due"
  is the fast way for someone who can't see the sky.
- **Screen reader:** each goal is `role="group"` with the label "Spanish B1 exam, 3 of 9 strong". A star reads
  "Subjunctive, weak, due today", with `aria-pressed` for the pick. The words on the left are `aria-hidden`.

#### States

| State | What shows |
|---|---|
| No topics at all | the five lines and their words, no stars. In the middle: "List what you need to know, and watch it rise." and a quiet "Add topics" (`data-add-topics`). The card isn't drawn; the timer takes the space |
| One topic | the star in the middle of the plot, no line |
| All new | dots along the horizon, the first with the gold ring. No extra help text |
| Nothing due | no gold in the sky. The card shows the first star, title "Nothing due", and `review.next` as "Next one tomorrow" |
| 30 topics in one goal | wide: one lane, only the lit lines are drawn. Phone: three lanes, 94 px a band, 546 px high |
| 5 goals of 40 | one goal at a time on every screen |
| Goals without topics | after the legend: "2 goals have no topics yet." and "Add topics" |
| Saving fails | the star stays, the pressed button lets go, and the page's usual error line speaks |

#### The page, top to bottom

| Place | Panel | Icon | Notes |
|---|---|---|---|
| Stage left | hours, last 7 days | none | `stage()` |
| Stage centre | the timer | none | above |
| Stage right | the topic in hand | `repeat` | above |
| Stage foot | "What sticks" | `sparkles` | the sky. Legend: Weak, OK, Strong, New, Due today, each with its mark. Right before it: "Height: how long until it comes back" |
| Figures | Hours, Logging | `hourglass`, `check` | `figureRow()` |
| Side | Log today | `pencil` | then today's sessions; Save is quiet |
| Side | Grades | `school` | the average is the number; edit behind its button |
| Main | Over time | `trend` | tabs 7 days, 12 weeks |
| Main | Your goals | `target` | name, "in 12 days", today's share with its bar. Steps and pace stay behind Details |
| Main | Best study hours | `clock` | the bars and one line: "Best from 09:00 to 11:00". Its other rows go behind a fold |

**Cut on Study:** the sentence "Go over it, then say how well you know it.", "weak last time", "Rated today" and its list,
"more new topics on the way", and the focus form's hint. The sky and the card say all five.
**Phone order:** hours, timer, sky, card, log, figures, chart, goals, best hours, grades.

#### Motion, for Gaia

1. **A rating:** the star climbs or falls to its new line in 700 ms with a soft overshoot of 4 px; its light changes on arrival.
2. **A pair becomes strong:** the line between them draws itself from the older star to the newer in 450 ms, once.
3. **First view of the day:** the lines bow up from flat in 600 ms and the stars come out bottom to top, 25 ms apart, 500 ms at most.

#### Checklist

- [ ] `topic_map` has tests for: no topics, a new one, one past today's five, due, rated today, a goal that is over, `next`.
- [ ] `sky.js` has tests for: x between 0 and 100, a star that changes step keeps its x, 1, 14, 30 and 76 topics, no NaN.
- [ ] Rating with a mouse, a finger and the keyboard moves the star, changes the card, and keeps the focus.
- [ ] At 390 with 30 topics no two buttons overlap, and the page doesn't scroll sideways.
- [ ] One gold ring at most, and it is always the first row of `review.due`.
- [ ] Each fact once: due count in the card, goal dates in Your goals, hours on the left of the stage.

### Work: the seam (`web/js/seam.js`)

**The question:** where did this week go, project by project?

Stacked bars cut every project into seven loose blocks. Here each project is one vein that runs through the week, as
cold veins run through the page's own marble: it swells on the days it got, thins, stops, and comes back. Each day keeps a
level stretch, so a day can still be read exactly.

#### What the server sends

`clients` has a week's total for each client but no days. Add `project_weeks(settings, days, today, bedtime)` to
`server/app/clients.py`, sent as `area.project_weeks`, tested in `server/tests/`: four weeks, oldest first, Monday to
Sunday, the last one this week.

```
[{"range": "21 Dec to 27 Dec", "minutes": 2040,
  "days": [{"date", "minutes": 420 | null, "rest": false, "late": "23:40" | null, "ahead": false}],   # 7
  "veins": [{"id", "name", "kind": "project" | "more" | "none", "minutes": [120, 0, ...],             # 7, bottom first
             "total": 370, "names": []}]}]
```

- A day's `minutes` is `round(work_hours * 60)`, which already holds its sessions. `null` when `work_hours` is None.
  `ahead`: after today. `late` is `late_finish(day, bedtime)` from `balance.py`, or null without a sleep schedule.
- A project's minutes are its work sessions of that day. The four with the most time that week get a vein, the most at
  the bottom; a tie goes by the order in Settings. The others are added up in one `more` vein named "3 more", with
  their names and totals in `names`, as `[{"name", "total"}]`. Exactly five projects: all five are drawn, no "1 more".
- `none` is always last: the day's minutes less all projects', never under 0. It is named "No project", or "Work" when
  the user has no clients at all. A vein with a total of 0 is left out. An archived client counts in the weeks it worked.
- The top of the stack is then the day's `minutes`. When sessions add up to more than the typed hours, use the larger.

#### Geometry

| | Wide | Phone |
|---|---|---|
| Layout | drawing, 2rem, list of 14rem | drawing, then the list under it |
| Drawing | 800 px, 114 px a day | 350 px, 50 px a day |
| Height of the seam | 220 px, top 26 kept free | 180 px, top 26 kept free |
| Day names under it | 44 px: name, then hours, `--text-sm` | the same |

- The level part of a day is 48% of its width. Veins are 2 px apart. Scale: 0 to 8 h, or the longest day rounded up to
  an even hour.
- Two hairlines, at the full and half scale, `--draw-empty`, with "8 h" and "4 h" sitting on their left ends. The
  ground is `--draw-tick`. All 1px.
- Fill, from the bottom: `#b3cff7`, `#8db6ef`, `#6796d9`, `#3d69ad`, `#2a4877`, as `--seam-1` to `--seam-5` beside the page's other
  tokens. Even steps in lightness, not mixes. With a single
  vein it takes `--seam-2`.
- "No project" is bare parchment: `rgb(233 221 198 / 0.07)`, and its rim is 1px `--draw-plain`. It is warm where the veins are
  cold, nearly empty, and always on top.
- **The rim:** every vein's top edge again as a 1px line, `--hue-lit` at 46%. It is what makes it look like cut stone. A lit vein has its rim in
  `--text`, 1.5px, because the bottom vein is already as light as `--hue-lit`.
- Today: its name and hours in `--hue-lit`. Days ahead: the name only, and the ground under them. A past day without a
  log: "–" for its hours, and the seam closes to the ground there. A rest day says "Rest" in place of the hours.
- A late finish: `moon` icon, 14 px, `--text-muted`, 10 px over the top of that day.
- **The list,** in the same order as the seam, top vein first. Each row is a button, 44 px, full width: a 4 by 20 px bar in
  the vein's colour, the name (`--text`, one line, ellipsis, full name in `title`), its hours on the right.

```js
// weeks[n]: one week of project_weeks. veins: bottom first. x is in a viewBox of 700 by height, 100 a day.
export function seamPlan(week, height) {
  const top = 26, half = 24, gap = 2;                          // half: half a day's level part
  const hours = Math.max(8, 2 * Math.ceil(Math.max(0, ...week.days.map((d) => d.minutes ?? 0)) / 120));
  const px = (minutes) => (minutes / 60 / hours) * (height - top);
  const past = week.days.filter((d) => !d.ahead).length;
  const base = Array(past).fill(height);                       // where the next vein starts, day by day
  const veins = week.veins.map((vein) => {
    const pts = base.map((from, i) => {
      const thick = px(vein.minutes[i] || 0), low = from - (thick && from < height ? gap : 0);
      base[i] = low - thick;
      return { x: 50 + i * 100, low, high: low - thick };
    });
    // Level across each day, then a soft S to the next.
    const edge = (list, key, dir) => list.map((p, i) => {
      const a = p.x - half * dir, b = p.x + half * dir, prev = list[i - 1];
      const from = prev && prev.x + half * dir, mid = prev && (from + a) / 2;
      return `${prev ? `C${mid} ${prev[key]} ${mid} ${p[key]} ` : i || key === "low" ? "L" : "M"}${a} ${p[key]}L${b} ${p[key]}`;
    }).join("");
    return { ...vein, rim: pts.length ? edge(pts, "high", 1) : "", d: pts.length ? `${edge(pts, "high", 1)}${edge([...pts].reverse(), "low", -1)}Z` : "" };
  });
  return { veins, tops: base, hours, lineAt: (h) => height - px(h * 60) };
}
```

#### Using it

- **Tap a project,** in the list or on its vein: it is lit, a vertical gradient from `--hue-lit` to `--hue-deep`, the
  other veins drop to 30% opacity, and under each of its days stands that project's own hours in place of the day's.
  The line below says "Office move: 6 h 10 min on 4 days, most on Monday." and offers "Time this" (`focus` icon), which
  sets the timer's project beside it and moves focus to Start. Not for "No project" and "more". Tap again to let go.
- **Tap a day:** a wash over its whole column, `--hue` at 10%, radius `--radius-small`. The line says "Wed 23 Dec: 7 h 45 min.
  New staff training 1 h, Office move 1 h 30 min, no project 3 h 15 min. Finished late, at 23:40." Biggest first.
- **"3 more":** opens its names and hours as plain rows under it in the list; `aria-expanded`.
- **Earlier weeks:** `back` and `next` icon buttons, 44 px, in the title row on both sides of the range ("This week", "Last week",
  then "7 Dec to 13 Dec"). They stop at both ends (`disabled`). A pick is dropped when the week changes.
- One pick at a time: a project or a day. Hover on a vein or its row lifts both 12% toward `--hue-lit`.
- **Keys:** the days are one group, the list another, each one Tab stop; Left and Right for days, Up and Down for the list.
- **Screen reader:** the days are a `role="group"` "Work by day", each a button with the same words as its line above. The
  list is "Work by project". The svg is hidden; veins take taps through the svg but are not in the Tab order.
- "Time this" needs a `pendingClient` in `app.js`, next to `pendingFocusTask`, read first by `taskSources().lastClient`.

#### States

| State | What shows |
|---|---|
| No clients | one vein, "Work", and no list: the drawing takes the full width. In the line below: "See it split by project." and the quiet button "Add a project" (`data-client-edit="new"`) |
| Clients, but no timed sessions this week | "No project" alone, with the list; the line says "Pick a project when you start the timer and it gets its own vein." |
| Nothing logged this week | the ground, the days, and centred over it "Nothing logged this week yet." The `back` button is there as always |
| First week ever | the same, with both arrows disabled |
| Monday | one day's level part, 48 px, with square ends. That is right; don't stretch it |
| 12 projects | four veins, "8 more", "No project": six rows at most |
| A 14 hour day | the scale goes to 14 h, its half line reads "7 h" |
| Long names | cut with an ellipsis in the list, whole in the line below |
| Money | never in the drawing. It lives in Clients and projects |

#### The page, top to bottom

| Place | Panel | Icon | Notes |
|---|---|---|---|
| Stage left | hours, last 7 days | none | `stage()` |
| Stage centre | the timer, with its project picker | none | as on Study |
| Stage right | This week's outcomes | `target` | up to three ticks and "Add". Rows 44 px. No sentence unless it is empty |
| Stage foot | "Your week" | `modules` | the seam |
| Figures | Hours, Logging | `hourglass`, `check` | |
| Side | Log today | `pencil` | then today's sessions; Save is quiet |
| Side | Your work | `flag` | role, goal, steps, Edit |
| Main | 12 weeks | `trend` | no tabs: the seam is the home of the days, so the "7 days" tab goes on this page |
| Main | Clients and projects | `people` | **"This week" goes**, the seam has it. Keep the rate, this month, the timesheet, Edit |
| Main | Balance | `scales` | as it is |

**Phone order:** hours, timer, outcomes, seam, log, figures, 12 weeks, clients, balance, your work.

#### Motion, for Gaia

1. **First view:** the seam pours from left to right behind a clip, 800 ms, ease out; the rims light up behind it.
2. **Pick a project:** the others dim in 180 ms and the gradient runs along the vein once, 500 ms.
3. **A session is saved:** today's level part swells to its new height, 500 ms, and everything on top of it is lifted along.

#### Checklist

- [ ] `project_weeks` has tests for: no clients, typed hours only, 4, 5 and 12 projects, an archived one, a rest day, a late
      finish, a week across New Year, sessions longer than the typed hours.
- [ ] In every day the veins add up to that day's hours. Test it on `project_weeks` itself.
- [ ] `seam.js` has tests for: Monday only, a day of `null`, all zero, 14 h, and no NaN in any path.
- [ ] Every vein has a row with its name, so nothing depends on telling two greys apart.
- [ ] "Time this" changes the project in the timer on this page and starts nothing by itself.
- [ ] No currency, and no word that assumes clients: the drawing says "project" everywhere.

### Insights: the tide (`web/js/tide.js`)

**The question:** what happened this week, and what came with what?

The figures say how much. They can't show that a short night came before a slow day, because Sleep, Study and Work each
sit on their own page. Here a day stands on its own night: work and study rise above one horizon, the sleep before them
lies below it, both in the same hours to the same scale. Contour lines fill the shapes as on a sea chart. Up to three
places carry a name, and one sentence ties two of them together.

#### What the server sends

Nothing per day reaches this page yet. Add `week_story(days, settings, today)` to `server/app/insights.py`, sent as
`story` from `build_insights`, tested in `server/tests/`.

```
{"days": [{"date", "sleep", "study", "work", "mood", "rest"}],          # the last 7, today last; null = not logged
 "before": [ ... the 7 days before, the same fields ],
 "sleep_target": 8 | null, "logged": 7,
 "headline": "Your shortest night came before your lightest day.",
 "beats": [{"id": "night" | "day" | "mood", "date", "label": "Shortest night", "text": "Mon 21 Dec, 6 h 34 min"}]}
```

- A module that is switched off is null on every day, and `sleep_target` too. `date` is the day you woke up, so a day and
  its night are already one row. **Effort** is study plus work on days where either is logged.
- `logged`: days with any of the four. Under 4: no beats, and the headline is "The story starts after 4 logged days."
- **Beats,** at most one of each, a tie goes to the later day. Today never counts for `day`, it isn't over.
  - `night`: the shortest, when it is an hour or more under the week's mean; else the longest, when it is an hour or more
    over it ("Longest night"). Needs 4 nights.
  - `day`: the fullest, when it is 1.25 times the mean effort or more; "Fullest day". Needs 3 days before today.
  - `mood`: the lowest when it is a full point or more under the mean ("Lowest mood"), else the highest when it is a
    full point or more over ("Best mood"). Needs 4 moods.
- **Headline,** the first that is true. "Lightest day" is the day before today with the least effort, rest days left out.
  1. shortest night and lightest day share a date: "Your shortest night came before your lightest day."
  2. shortest night and lowest mood share a date: "Your lowest mood came after your shortest night."
  3. shortest night is dated the day after the fullest: "Your shortest night came after your fullest day."
  4. longest night and best mood share a date: "Your best mood came after your longest night."
  5. longest night and fullest day share a date: "Your fullest day came after your longest night."
  6. no beats: "A steady week, with no day far from the others."
  7. else the first beat in the order day, night, mood: "Your fullest day was Wednesday." (or shortest night, and so on)
- It says "came before" and "came after", never "because". Seven days prove nothing; Patterns does that with four weeks.
- **One home per fact:** drop "Best day" and "Lightest day" from `focus_report()` in `progress.py`, and their two lines
  in `test_progress.py` (check `test_between_pages.py` too). The story is their home now. Mood's average, habits,
  tasks, sessions and outcomes stay in `extras`.

#### Geometry

| | Wide | Phone |
|---|---|---|
| Width | 1056 px, 150 px a day | 350 px, 50 px a day |
| Mood strip | y 30 to 54, 6 px a step, 5 on top | the same |
| Horizon at | 78 + 156 = 234 px | 78 + 124 = 202 px |
| Most room above, below | 156 px, 150 px | 124 px, 120 px |
| Under the deepest night | 30 px for its name, then 26 px for the days | the same |
| Height | 440 px | 378 px |

- One scale for both sides, 18 px an hour at most, less when a day or a night wouldn't fit.
- Each shape is level at every day's middle and curves between, so a crest is always a real day and never a made-up one.
- Fills, each mixed into `--stage-solid`: work `--work` 78%, study on top of it `--study` 80%, sleep `--sleep` 52%. Words on them sit on `rgb(13 14 13 / 0.62)`.
- **Contours:** the top edge and the bottom edge again at 1/4, 1/2, 3/4 and full height, 1px `--hue-lit` at 34%, with
  `transform="scale(1 .25)"` and so on. They show the shape; they are not hour lines and carry no numbers.
- Horizon: 1px `--draw-tick`, over the shapes. The sleep target: dashed `3 4`, `--draw-plan`, across the
  whole width, "8 h planned" on its right end, 4 px over it, `--text-xs`. Without a target, no line.
- Mood: a dot of 7 px, `--hue-lit`, at each logged day, joined by a 1px `--draw-tick` line that breaks at a gap.
- Words at the left end, `--text-xs`, 8 px in: "Work and study" 6 px over the horizon, "Sleep" 6 px under it, in `--text`
  with the `--stage-solid` shadow. "Mood" at the top left, only when the first day's name doesn't sit there; else leave it out.
- Day names on the bottom line, `--text-sm`, muted; today reads "Today" in `--hue-lit`. Phones too: "Sat", not "S".
- **Beat names,** `--text-sm`, `--text`, centred on their day and kept 4 px inside the edges: a night's under the deepest
  of its day and both neighbours, plus 4 px; a day's 22 px over its crest; a mood's 26 px over its dot. The three sit at
  different heights, so they can't meet.
- A day not logged on one side: the shape ends upright half a day before it and starts again after. The horizon
  runs on. Two missing days are two open spaces, never a zero. A day logged as 0 touches the horizon.

```js
// days: story.days (7). x is in a viewBox of 700, 100 a day; the horizon is y 0, up is negative.
export function tidePlan(days, up, down) {
  const effort = days.map((d) => (d.work === null && d.study === null ? null : (d.work || 0) + (d.study || 0)));
  const most = (list) => Math.max(1, ...list.map((v) => v ?? 0));
  const px = Math.min(up / most(effort), down / most(days.map((d) => d.sleep)), 18); // one scale both ways
  // One shape per run of logged days. Flat at every day, so a peak is always a real day.
  const runsOf = (list) => list.reduce((runs, v, i) => {
    if (v !== null) (i && list[i - 1] !== null ? runs.at(-1) : (runs.push([]), runs.at(-1))).push(i);
    return runs;
  }, []);
  const edge = (run, y, dir) => run.map((i, n) => {
    const x = 50 + i * 100, before = x - 50 * dir;
    return n ? `C${before} ${y[run[n - 1]]} ${before} ${y[i]} ${x} ${y[i]}` : `${before} ${y[i]}L${x} ${y[i]}`;
  }).join("") + `L${50 + run.at(-1) * 100 + 50 * dir} ${y[run.at(-1)]}`;
  const wave = (low, high) => runsOf(high).map((run) => `M${edge(run, high, 1)}L${edge([...run].reverse(), low, -1)}Z`).join("");
  // The open edge alone: drawn again at 1/4, 1/2 and 3/4 of its height it gives the sea chart's contour lines.
  const shore = (y) => runsOf(y).map((run) => `M${edge(run, y, 1)}`).join("");
  const zero = days.map(() => 0);
  const work = days.map((d, i) => (effort[i] === null ? null : -(d.work || 0) * px));
  const crest = effort.map((e) => (e === null ? null : -e * px));
  const trough = days.map((d) => (d.sleep === null ? null : d.sleep * px));
  return { px, crest, trough, work: wave(zero, work), study: wave(work, crest), sleep: wave(zero, trough),
    crestLine: shore(crest), troughLine: shore(trough) };
}
```

#### Using it

- **Tap a day:** a wash over the whole column, `--hue` at 10%, from the mood strip to its name. The line below says "Mon 21 Dec:
  slept 6 h 34 min, worked 7 h, studied 45 min, mood 3 of 5." What wasn't logged is left out; a rest day adds "rest day".
- **Tap a beat's name,** here or in the story on the right: it picks that day, and its name turns `--hue-lit` in both places.
- **Sleep, Study, Work, Mood:** four `.tag-toggle`s in the title row, each with its page's icon and its fill as a 4 by 20 px
  bar. They are the legend. One pressed: the others drop to 22% opacity and its contours to 60%. Pressed again: all back.
  Only the modules that are on get one, and Mood only when there is one.
- **"Week before":** a fifth toggle, after a hairline. It draws `before` as two open edges, crest and trough, 1.5px `--draw-mark`,
  no fill, on the same scale. While it is on, the scale fits both weeks and the line below adds "the week before: 8 h 10 min".
- **Keys:** the days are one Tab stop with Left and Right. Beats in the story are ordinary buttons.
- **Screen reader:** `role="group"`, "Your week, day by day"; each day is a button with the words of its line. Beat names in
  the drawing are `aria-hidden`, because the story says them. The headline is a real `h2`.

#### States

| State | What shows |
|---|---|
| Nothing logged | the horizon, the day names, and over it "Log a few days and the week draws itself." with a quiet link to Sleep, or to the first module that is on |
| 1 to 3 days | those days as shapes one day wide, no names. The headline is the server's |
| Only one side | sleep off: no lower half, height 290 px. Study and work off: no upper half, and mood stays |
| No moods | no strip; everything moves up 54 px |
| A 16 hour day | the scale shrinks on both sides, so the two still compare |
| Today, early | its night is there, its upper side is open. No zero |
| Seven alike | nearly level water, headline 6. It should look calm; don't stretch the scale to make drama |

#### The page, top to bottom

| Place | Panel | Icon | Notes |
|---|---|---|---|
| Stage left | nothing big: "Weekly review", the dates, "Same as the week before." | none | `.stage-now` with a kicker, the headline word from `review.score`, no figure |
| Stage centre | the week's score in Home's gauge, 17rem wide, with its point of light | none | `gauge()`; arc `--hue-deep` to `--hue-lit`, the point in `--hue-lit`, not gold |
| Stage right | "The week's story" | `note` | the headline in the display face, `--text-xl`, four lines at most. Under it the beats, one 44 px button each: `moon`, `bolt` or `mood` icon, label, `text` on the right |
| Stage foot | "Your week" | `wave` | the tide, its toggles, its line |
| Figures | one for each module | `sleep`, `study`, `work` | `figureRow()` with `{label, score, level: score_label, text}`; the opened line says "7.9 h average a night, down from 8.1 h" and links to the page. Add the three to `FIGURE_ICONS` |
| Side | Also this week | `list` | `extras` as fact rows |
| Side | Progress | `trend` | the report without its two rows |
| Main | Patterns | `bulb` | `.compare`, as on Sleep |
| Main | Streaks | `flame` | the pause for holidays and exams stays behind its button |

No solid button on this page, so no gold beyond the menu. The old "Last 7 days" tiles go: the figures say it.
**Phone order:** review and gauge, story, tide, figures, also this week, patterns, streaks, progress. The story comes
before the drawing here, because it tells the eye what to look for.

#### Motion, for Gaia

1. **First view:** both shapes grow from the horizon, up and down together, 700 ms; then the beat names fade in one by one, 120 ms apart.
2. **One module pressed:** the rest sinks to 22% in 200 ms while its contours brighten from the horizon outward.
3. **A beat picked in the story:** the wash slides from the last day to the new one, 260 ms, never jumps.

#### Checklist

- [ ] `week_story` has a test for each of the seven headlines, for each beat's limit on both sides, for a tie, today left out of
      `day`, a module switched off, under 4 days, and an empty database.
- [ ] No headline says or hints that one thing caused another.
- [ ] `tide.js` has tests for: a gap in the middle, one lone day, gaps at both ends, all null (empty paths, no NaN), a 16 h day.
- [ ] A short night looks short next to the dashed line, and 8 h below is as tall as 8 h above.
- [ ] The four toggles name every fill, and every beat has its words in the story too.
- [ ] "Best day" and "Lightest day" stand nowhere else on the page.

### The dial (`web/js/dial.js`)

A 24-hour ring, midnight at the top, one turn a day. It draws last night, today's energy, tonight's bedtime (gold) and
now. The moon and the sun are `role="slider"`: drag them, or use the arrow keys (5 min) and Page Up or Down (an hour).
They only fill the log's own boxes, so typing and dragging are one thing, and Save saves. Not logged: both wait
at the usual times with a dashed edge, and the middle says "not logged", never 0. Without a schedule there is nothing to
drag, and the row under the dial offers "Set a sleep schedule". That row keeps one height, whatever is in it.

### Charts

- **Nights** (`.nights-chart`): bars hang from bedtime to waking on a clock axis, the schedule shaded behind, tonight as a
  dashed gold outline with a moon under it. Each night is a button: it shows on the dial, and its hours are said under
  the chart. 14 nights, or 7 when the page is under 58rem.
- **Weeks** (`.week-bar`): one bar a day, rounded at the top.
- **With and without** (`.compare`): two bars and a hairline between pairs.
- **Under a chart:** the key, then the hint, then a hairline and what the chart found, in `--text` (`.nights-found`).
- **Year:** `--hue` at 16, 30, 46 and 64%, never `--hue-lit`, which means now. The cells share out the width, so a whole year shows without scrolling from 500px up.

## The nav

Decided by the user on 2026-12-25: the laptop keeps its column, better grouped, with every name visible; the phone keeps a
bar at the bottom. Both show today's marks and the running timer. No module colours and no quick jump. Built for 1 to 6
modules: a fourth is coming, so no rule, width or sentence may count on three.

**It answers two things at a glance:** where am I, and what is still open today.

### Which form

| Window | Form |
|---|---|
| 800 px wide or more **and** 480 px high or more | column |
| anything else, so also a phone on its side (844 by 390) | bar |

Write the pair once each, as `(min-width: 800px) and (min-height: 480px)` and `(max-width: 799px), (max-height: 479px)`.
Only the nav's own rules change to it, and the page padding and header brand that depend on the nav. The rest of
the page keeps its 800 px. A phone on its side could never reach Settings before; with the bar it can.

### What is in it

- **Order everywhere:** Home, Focus · the modules · Insights, Settings. Focus is there when Study or Work is on.
- **Changed by the user, 2026-12-25:** Focus is a plain link, not a large ring. Nothing stands at the foot of the column, where the
  orbits are. No due count. The modules sit between two hairlines, under "Modules"; Insights and Settings follow under "General".
  On the bar a short hairline stands before the first module and after the last; the sheet gives left-over modules their own label.
- **Modules** come in the server's order (`areas`), never by use: a link that moves can't be found blind.
- **Icons:** `home`, `insights`, the module's own, `focus`, `settings`, `check` for logged. Add `more` (Tabler "dots").
- **Current page:** gold, as now: the edge and icon in the column, the 2px line on the bar. Nothing else in the nav is gold.

### The column (1440 by 900)

208 px wide, 868 high, padding 1.5rem 1rem 1rem. A link is 176 by 44, radius 0.75rem, 4 px to the next one: padding 12, icon
18, gap 12, name, then marks at the right end. The name is one line with an ellipsis and its full text in `title`.

| Part | Top at 900 px high | Notes |
|---|---|---|
| Brand | 24 | 24 high, 24 under it |
| Home, Focus | 72 | no label over them |
| "Modules" | 184 | the label as it is now: mono, `--text-xs` |
| Modules | under the label | then "General", with Insights and Settings straight after it |
| free | | the orbits stay behind, `orbits.svg` at the bottom. The column sticks at `1rem` and never moves; its surface (`.side-nav::before`) runs to both ends of the window and the sheet clips it |

With a session running, Focus's link has the time at its right end.

**By height.** The column is a size container (`container: nav / size`).

| Column is | Then |
|---|---|
| under 34rem | the brand goes, and the two labels become plain hairlines |
| still too short | only the modules scroll (`overflow-y: auto; min-height: 0`), with a 24 px fade at the cut end. Home, Insights, Focus and Settings never leave the window |

When the page changes, the current module is scrolled into view (`block: "nearest"`).

### The bar (390 by 844)

Full width, 60 px and the safe area, `--bar-glass`, 1px `--rule` on top, 4 px at the sides. Slots share the width: five are
76 px each. Icon 20, 2 px, name `--text-xs` on one line with an ellipsis. No slot is under 44 px.

**Which links:**
1. Up to five links in all: every one shows and there is no More. That is so with no modules, and with one.
2. Otherwise: Home, three slots, More. The slots take the bar's modules; a slot left over takes Focus, then Insights.
3. **More than three modules:** the bar shows the ones picked in the sheet. Until something is picked, the first three.
   A picked module that is switched off drops out and the next one in order takes its place.

**More** opens a sheet from the bottom, a `<dialog>` with `showModal()`: `#1b1916` (`--pick-sheet`'s base), top corners 1.25rem, padding 0.5rem
0.75rem and the safe area, a title "More" and a `Close` button, 44 px. Rows are 52 px, the same link as in the column with its marks,
in the usual order, only what the bar doesn't show. Over 70% of the height it scrolls.
With more than three modules a last row, after a hairline: "Choose what's in the bar". It turns the sheet into a list of all
modules as checkboxes (44 px rows). Three can be ticked; with three on, the others are `disabled` and a line says "Untick one first." "Done"
saves. More is marked current when the page showing is in the sheet.

**The timer** is a strip on top of the bar, 44 px, inside the same glass with a hairline between: a 20 px ring, the words, the time at
the right, `arrow-right`. The whole strip is one link. It takes no room when nothing runs. Page padding at the bottom is the
nav's height and 24 px: set `--nav-room` to 84 px, and 128 px with the strip.

**On its side (844 by 390):** the bar is 44 px high, icon and name side by side, 8 px apart, slots evenly shared. The timer isn't a
strip but the first item, 11rem wide, so it costs no height: ring, time, and a hairline to its right. The sheet is 26rem wide, centred.

### Marks

At the right end of a module's link. On the bar they sit on the icon's upper right corner, centred 12 px right and 8 px up from its middle.

| Today | Mark | Words for a screen reader, and `title` |
|---|---|---|
| Not logged | ring 8px, 1.5px `--draw-mark` | "not logged yet" |
| Logged | `check`, 14px, line 2, `--text` | "logged today" |
| Rest day or a paused day, and nothing logged | dash 8 by 1.5px, `--draw-mark` | "rest day" |
| Not known (loading, or it failed) | nothing | nothing |

- On the bar every mark has a 2px edge of `--stage-solid` so it reads on the icon.
- Not logged is a fact, not a fault: no red, no orange, no words on screen, at any hour.
- A module with a log has the ring or check. New modules get it by being in `areas`.

### The timer's states

Everything comes from the timer the page already holds (`timer.js`): `phase`, `waiting`, `isPaused()`, `readoutText()`, `ringShare()`.
The time carries `data-timer-text` and the arc `data-timer-ring`, so `updateClock()` moves them with no new clock.

| State | Ring and time (the ring is on the strip) | Words | Strip (bar) |
|---|---|---|---|
| Idle | track only, `focus` icon 24px in the middle | "Focus" | no strip |
| Running | arc 3px `--text` on `--ring-track`, time 1.25rem in the display face | "Study session" | "Study session" and the time |
| Break | the same, arc `--draw-mark` | "Break" | "Break" and the time |
| Ready for the next one (`waiting`) | full track, the coming length | "Ready to start" | "Ready to start" |
| Paused | arc and time at 60%, still | "Paused" | "Paused" and the time |
| Stopwatch | track, a 6px `--text` dot at the top, time counting up | "Study stopwatch" | the same |
| Not answered (`away`) | track, "?" for the time | "Save it?" | "Save your session?" |

- It always goes to `#/focus`. An hour or more reads "1:05:20" at 1rem, so it fits the ring.
- On Focus the link has no time and the strip is gone: that page has the big clock.
- In the column the link reads "Focus" with the time in place of a mark, 60% when paused.
- **One home per fact:** `timerLine()` leaves Home (`renderFocusSummary` calls it with `toFocus`). On Study or Work, when the
  other one's session runs, it keeps its link and loses its time.

### Every state of a link

| State | Look |
|---|---|
| Rest | `--text-muted`, icon the same |
| Hover (column) | one step brighter: `--marble-soft`, no fill |
| Pressed | `--text`, `scale(0.98)` |
| Current | column: `--lift`, 1px `--edge-gold`, icon `--gold-hover`. Bar: the 2px gold line. Text `--text` |
| Focus | `focusring.js`, inside the bar's edges (offset -2px there) |
| Module switched off | its link is gone. On its page at that moment: the page goes Home, as now |
| No modules | column: Home, Insights, Settings; no labels. Bar: three links |
| Nothing logged today | rings, all of them. No other sign |
| Onboarding | no nav, as now |

### Home's opening

On phones the bar must not wait for Rome. In the bar form take `.side-nav` out of the rule that hides the page during `wait`
and `rome`, put it over `.opening` (z-index 6), and let it fade in over 400 ms, 1.2 s after the start. It is usable from that
moment: any link to another page ends the opening, which `showPage()` already does. The column keeps waiting, since it
is part of the sheet that arrives. The opening itself doesn't change.

### Keys and screen readers

- `<nav aria-label="Main">`, one Tab stop a link, in the order on screen. The modules are a `<ul>` with the label "Modules".
- A link reads "Study, logged today". The marks are `aria-hidden`; their words are visually hidden text.
- The timer link reads "Focus, Study session, 18 minutes left". Its `aria-label` changes once a minute, and nothing here is
  `role="timer"` or live. The digits are `aria-hidden`.
- More is a `<button aria-haspopup="dialog" aria-expanded>`. The sheet takes the focus, Escape and a tap outside close it, and the focus goes
  back to More. A picked link closes it and the focus goes to the page, as for any link.
- At 200% zoom a laptop falls into the bar form. That is right.

### Data

| Need | Have it? |
|---|---|
| Which modules, their names | yes, `areas` and `settings.modules` |
| Timer | yes, in the page |
| Logged, rest, due | only inside `/api/dashboard`, which Focus, Insights and Settings don't load and which is heavy |
| The bar's three | no |

- **`GET /api/nav?date=`**, new, in `server/app/nav.py`: `{"date", "marks": [{"id", "state": "logged" | "open" | "rest"}]}`,
  one a switched-on module. `logged`: the module's field (`AREAS_BY_ID[id].field`) isn't None after `with_focus_hours()`, or, for Sleep, the
  day has a bedtime and a wake time. Else `rest` when the day is a rest day or `shielded()`; else `open`. It reads one day and the settings, nothing more.
- **`settings.nav_bar`**, new: a list of module ids, at most 3, no doubles, only switched-on ones; others are dropped when settings are saved.
- `app.js` keeps the last marks, draws them at once, and asks again after anything saves a day, a session or a rating, on Undo, when the
  window comes back, and when the date changes. A failed request leaves the links without marks and says nothing.
- **Before a fourth module:** `Settings.modules` (`max_length=3`) and `MAX_MODULES` in `settings_rules.py` stop at three. That change
  belongs to the job that adds the module. The nav is built and tested for six now, with made-up `areas`.

### Motion, for Gaia

Built. `navMoves` in `motion.js` plays the first two, `nav.css` the third.

1. **A session starts:** on phones the strip slides up out of the bar, 260 ms.
2. **A day gets logged:** the ring of that mark closes into the check, 240 ms, once, wherever you are.
3. **More:** the sheet rises 320 ms, ease out, and leaves in 200. Reduced motion: all three are 150 ms fades.

### Checklist

- [ ] 1, 3 and 6 modules at 1440 by 900, 1366 by 650, 1024 by 500, 390 by 844, 360 by 640 and 844 by 390: every link reachable, no
      sideways scroll, no overlap.
- [ ] At 844 by 390 Settings opens through More.
- [ ] The rule for the bar's links has a test for 0, 1 (Sleep), 1 (Study), 2, 3, 4 and 6 modules, and for a picked one switched off.
- [ ] `/api/nav` has a test for logged, open, rest, a pause, a session with no typed hours, and a stamp with only a bedtime (open).
- [ ] Each timer state, on each page, in both forms. The time in the nav and on Focus never differ.
- [ ] Logging on a page changes its mark without a reload; with the server stopped, the nav still works.
- [ ] A module called "Reading and writing" doesn't push its marks out.
- [ ] Phone, first load of Home: the bar is there within 2 s and works.

## Only the clock

A running session or stopwatch fills the window: light goes out once through the veins, the page fades under dark stone, and
only the dial stays. `web/js/onlyclock.js` and `web/onlyclock.css`; `app.js` says when. It is the one full view.

- **In:** Start on Focus, Study or Work, or the corners button inside a running dial. A round's next session goes back in by
  itself if the last one ended here and nobody is typing. A reload in the same tab comes back to it, without movement.
- **Out:** Escape or "Show the page" (the timer keeps running), the end of the session, or another page.
- Breaks and the "Save it?" question always show the page.
- The veins light at the end only when a session was saved.
- Buttons show for 4 s after a move, a tap or Tab, and stay while paused. Strict mode leaves only "Show the page".
- It is a modal dialog, so the page behind is out of reach. What `announce()` says is said in it, and again on the way out.
- Reduced motion: 200 ms fades, no light.

## The new onboarding

All six screens are built. Styles: `web/onboarding.css` (shared basics), `web/onboarding-day.css` (Rome, the ring, Your day) and
`web/onboarding-screens.css` (the other five). Shared pieces: `web/js/onboarding/parts.js`; `asking()` there makes a screen that asks
one thing at a time.

- **Rome from night to sunrise** (picked by Said): `.setup-rome` stands behind every screen, and `data-near` 1 to 6 makes it lighter.
  Three pictures lie over one another: `img/sky/midnight`, `dawn` and `sunrise`, each `-web.webp` (16:9) and `-phone.webp`
  (9:16), the same files Home's sky uses (classes stay `.rome-night`, `.rome-first-light`, `.rome-sunrise`). Change a
  picture by replacing its file; the view must line up with Home's photo. They are Said's own pictures (midnight, dawn
  and sunrise): never regrade them, only blur and dim. Each is fetched a little before its screen. Setup ends on
  sunrise, then fades into the current sky as Home opens.
- **Blur over the pictures:** 4px on every screen (asked for by Said, 2026-12-26). Home stays sharp, so Rome comes into focus as it opens.
- **Dark over the pictures:** `--dusk` over everything, and `--ring-dark` under any words that stand beside the ring. On a phone the
  picture under the words is also blurred, from the top when the ring is docked. After a new picture, measure the text again: 4.5:1 is the least.
- **Its own time picker** (`onboarding/clock.js`, `.clock`): a small dial, hours outside and minutes in fives inside. Tap or drag a
  ring, arrow keys, or type in the middle; Done, Enter, Escape or a tap outside closes it. It stands in the middle of the big ring,
  or over the question when the ring is too small. Used only inside `.setup`; the other pages keep the picker in `fields.js`.
- **Icons on the answers** (asked for by Said): kinds of work, focus times, fixed times, sleep habits, reminders, Remove and Add.
  Always beside the word, quiet until chosen. Two- and three-way switches, days, Next and Back stay words.
- **One way on:** Next is the only gold button. Another way on (`ahead`) is plain text beside it.
- **The AI companies** are two columns beside the ring, one on a phone; there are too many for inside it. In Settings they are
  the same rows as Tone, and a company's terms, its yes and its key open under the list. Each has its white logo (Gemini's keeps its
  colours): `web/icons/ai/README.md`. A company with a free and a paid way is one row; picking it opens the two right
  under it (`.ai-plans`), in Settings and in the setup, where the card beside it keeps its place.
- **One ring goes through all six screens** and is never redrawn: it moves and resizes in 520 ms, and arcs travel to their new places.
  `data-ring="in"` holds the question inside it (Focus, the AI offer, Your day, Last night, "one thing"). `data-ring="aside"` puts it
  left with its key, and the question on a dark sheet at the right (longer reading, Goals, the plan); on phones it docks beside the title.
- **What the ring shows:** Focus shares it out between the areas, the AI screen fills it from the description, Goals keeps the day,
  Last night has the sleep arc alone, and the plan draws tomorrow. Pointing at a row in the plan lights its arc.
- **Goals** opens a goal in the question's own place, and the gold button then says "Add goal" or "Save goal".
- **The ring's code** (`onboarding/ring.js`): `updateRing(..., { glide: true })` makes arcs travel to a
  new time, grow in and shrink out in 460 ms. A drag never glides. Handles are on the arc in hand only; the others are dimmed.
- **Your day asks one thing at a time**, inside the ring: sleep, kind of work, work hours, best focus time, fixed times
  (`dayStops` in `setup.js`). Next and Back walk through them; the header stays "Step 3 of 6". The tabs under the ring jump,
  show each answer, and get a tick once that part has been left with nothing wrong and nothing unanswered.
- Each question is a title, one line on what it changes, the controls, and one live line (`.day-fit`) on what the answer means.
- **Sizes:** from 800 by 640 px the question is inside the ring; lower windows have it beside the ring; phones have it under a
  smaller ring that stays in view, because only the question scrolls. From 1024 px the totals stand beside the ring.
- **Movement:** a new question slides in from the way you are going (300 ms), a change within one rises in place (260 ms),
  screens follow each other in 380 ms. Reduced motion shows everything in its place at once.

## Lists, calendars and time pickers

One family on every page, in both looks: `web/controls.css` and `web/js/fields.js`. Never use a browser's own date or
time picker, and never build a second one. (The new onboarding has its own time picker, see above.)

| Need | Use |
|---|---|
| A choice from a list | a plain `<select>`; it styles itself, chosen row ticked |
| A time | `timeField(inputHtml, label)` round a `data-time` text box |
| A day, typed in words, read when saved | `dayField(inputHtml, label, { min })` |
| A day the form sends as YYYY-MM-DD | `dateField({ id, name, label, value, min, max })`; set it from code with `setDate()` |

- The box always takes typing. The button at its right end opens the picker, which is inside the field and
  belongs to the same form.
- Cells are 44px tall. Chosen: lit, with an edge. Today: a short line under the number. Out of range: dimmed and disabled.
- Keys: arrows move, Page Up or Down changes the month, Enter picks, Escape closes and goes back to the button.
- Under its box, above it when there is more room there, in the middle of the screen when neither fits.
- Colours come from the `--pick-*` tokens. A page changes those, never the parts.
- A number box has no arrows drawn; the up and down keys still step.
- A date box that can't be read has `aria-invalid`. Check it before saving, or the last good date is saved instead.
- **To do when Study moves over:** its goal date still shows `2026-12-29`; show `shortDate()` there and update its test.

## Icons

`web/js/icons.js` has the whole set: Tabler outline (MIT, `web/icons/TABLER-LICENSE.txt`), line weight 1.5, drawn at 18px.
Use `icon(name)`; add a missing one to `ICONS` from the same set.

- **With an icon:** the menu, panel titles (`titled(icon, text)`, or `data-title-icon` in index.html), figures, check-in
  tags, picker buttons, the dial's handles.
- **Words only:** ordinary buttons, tabs, values and facts. The answers in the new onboarding are the exception.
- An icon stands beside its word and is hidden from screen readers. Title icons show only in the marble look.

## Open

- The habit cell still fills white when ticked, but the task checkbox no longer does.
  Decide whether the habit cells should follow the task checkbox.
