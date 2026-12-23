# Compass design components

This doc describes the parts Compass is built from and how each one looks and behaves.
When you add or change a part, follow this doc and update it.
The tokens live at the top of `web/styles.css`. Use a token, never a raw value.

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
- **Number arrows:** silver chevrons on a transparent background.

## Choices

- **Checkbox** (task rows): a 16px square with radius 4px, no fill and a `--border-hover`
  border. When ticked it shows a muted ✓ and the border fades to `--border`, and the row's
  text is struck through and muted. Never use a white or filled box.
- **Segmented tabs** (`.segmented`): a pill track (`--track`) with a sliding pill on the
  chosen tab. Use them for Timer / Stopwatch and the task-picker tabs.
- **Choice pills** (`.mood-option`): radio pills on `--field`. On hover they get
  `--field-hover` and a `--border-hover` border.
- **Habit cell** (`.habit-cell`): a 36px tile, one tap per day. A day with no log has a
  dashed border (a gap, not a miss).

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
- **Review row** (`.review-topic`): the topic and its goal, then Weak / OK / Strong as
  `.tag-toggle` pills. On a phone the pills go under the text.

## Composite: a module's own panels

The panels of Sleep, Study and Work come from `web/js/panels.js`, and their clicks are in
`web/js/module-extras.js`. Each is a `.panel` with a `data-part` name, so a refresh swaps only
that panel and leaves a form that is being filled in. In the head: the title, and one short
muted figure (`.stat`).

- **Energy track** (`.energy-track`): a 24-hour `.timeline-track`. The peak is the module's
  `--hue`, the second peak is a fainter `--hue`, the dip is grey and the wind-down is an outline.
  A 2px line marks now. The list below repeats it all in words and times.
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

## Open

- The habit cell still fills white when ticked, but the task checkbox no longer does.
  Decide whether the habit cells should follow the task checkbox.
