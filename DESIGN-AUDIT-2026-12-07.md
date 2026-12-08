# Compass — UI Design Audit

**Project:** Compass (`/run/media/said-naser/OS/Dev/Personal-Projects/Compass`)
**Date:** 2026-12-07
**Scope:** Frontend source only — `web/styles.css`, `web/index.html`, `web/login.html`, `web/preview.html`, `web/js/*`
**Method:** `npx impeccable detect --json .` plus a manual read-only review of styles, tokens, components, and pages.
**Rules followed:** No source file edited; no git commands run; no packages installed; report only.

---

## Summary

Compass is a single-page dark-theme tracking app built from one shared stylesheet (`web/styles.css`) plus three HTML pages (`index.html`, `login.html`, `preview.html`) and the JS rendering layer. It has a coherent token foundation (`--bg`, `--surface`, `--text`, `--radius`, `--gap`, etc.) and a consistent dark aesthetic, but consistency of the *smallest details* is uneven: hard-coded colours leak into component CSS, spacing and typography drift off the declared scale, focus rings are globally removed (an accessibility regression), border-radius and shadow values multiply beyond the token set, icon sizes/strokes are inconsistent, and several interactive states (loading, empty, disabled, error) are missing or uneven across components. The `impeccable detect` run also surfaced recurring "slop" signatures (side-tab borders, dark glows, radial halos, repeating stripes) and a low-contrast text finding.

Findings below are grouped by category and ranked most to least severe. Each finding lists `file:line`, what is inconsistent, and the suggested token or fix.

---

## 1. Accessibility & Contrast (most severe)

### 1.1 Focus rings removed globally
**`web/styles.css:134-137`**

`:focus-visible { outline: none; }` removes the focus indicator for every element with no replacement on most controls. Only a handful of components (`ring-pill-button`, `input`, `textarea`) define their own visible focus treatment; buttons, links, nav links, chips, and custom toggles show nothing on keyboard focus. This is a WCAG 2.4.11 failure.

**Suggested fix:** Remove the global `outline: none` and restore a visible focus indicator. Reintroduce a focus token (e.g. `--focus-ring: 2px solid var(--border-hover)` or `--focus-ring: 2px solid var(--accent)`) and apply `:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }` globally, letting components opt out individually where they draw their own ring.

### 1.2 Low-contrast text
**`web/preview.html:109`** (flagged by impeccable, "3.9:1 need 4.5:1 — text #a3a6a8 on #364658 (gradient on div.shell-main) (and 46 more)")

`--text-muted` (#a3a6a8) is used for body-level secondary text across dark surfaces, and several instances fall below WCAG AA (4.5:1 body / 3:1 large). The audit counted 47 affected locations.

**Suggested fix:** Darken `--text-muted` toward #b9b9b9 or introduce a `--text-muted-strong` for body text, reserving `--text-muted` for small captions and labels only. Verify every muted-text instance against the background it actually sits on (some sit on `--surface`, others on gradients or `--danger-soft`).

### 1.3 Low-contrast disabled buttons
**`web/styles.css:1271-1274`**

`.btn:disabled { opacity: 0.55; }` relies on opacity over an unknown background. On `--surface-3` (#2c2d2c) this can fall below 3:1 for large text.

**Suggested fix:** Replace opacity with an explicit disabled foreground/background token pair, e.g. `--btn-disabled-bg: var(--field)` and `--btn-disabled-color: var(--text-muted)`, and check contrast.

---

## 2. Hard-Coded Colours Instead of Tokens

### 2.1 Wind-down chip hard-codes the sleep hue
**`web/styles.css:240-242`**
**`web/index.html:40`** (banner uses `--danger`, but the wind-down chip does not use `--warn`/`--level-too-much`)

```css
.wind-down {
  border: 1px solid rgb(142 196 173 / 0.35);
  background: rgb(142 196 173 / 0.12);
  color: #8ec4ad;
}
```

The sleep module's hue is `--hue: #8ec4ad` (set at line 272), but the chip repeats the RGB value inline instead of referencing the token. Every other module hue is a token; this one is not.

**Suggested fix:** Replace with `border-color: color-mix(in srgb, var(--hue) 35%, transparent); background: color-mix(in srgb, var(--hue) 12%, transparent); color: var(--hue);`.

### 2.2 Hard-coded hex colours in `--danger` family and module hues
**`web/styles.css:36,48-54,57-67,242`**

`--danger-text: #ffd9df` (line 36), `--good: #74d095`, `--warn: #f2a65e`, `--danger: #f9607f`, `--rose: #6b2229` (lines 48-54), module hues `--level-optimal` … `--focus-work` (lines 57-67) are defined as tokens, which is good — but the wind-down chip (above) and several `rgb(...)` / `#...` literals elsewhere bypass them.

**Suggested fix:** Audit every `#` and `rgb(` literal in `styles.css` and `index.html`; replace with an existing token or add a new token to `:root`.

### 2.3 SVG icon stroke colours hard-coded in data URIs
**`web/styles.css:1379,1384,1391,1399`**

The number-input spin buttons and select chevron are inline SVG data URIs with hard-coded `%23a3a6a8` and `%23cfd0d0` strokes instead of `--text-muted`/`--text-hover`.

**Suggested fix:** Keep data URIs (they cannot directly read CSS tokens), but centralise the two colours as CSS custom properties if the build supports `env()`, or accept them as a documented exception and keep the pair consistent (muted/rest → hover).

---

## 3. Spacing Values Off a Consistent Scale

### 3.1 Many margins/paddings bypass `--gap` (12px)
**`web/styles.css` throughout**

`--gap: 12px` (line 71) is the declared spacing token, but hard-coded values appear everywhere: `padding: 10px 16px` (header, line 193), `gap: 4px 16px` (line 197), `padding: 10px 12px` (nav link, line 313; sleep-option, line 683; work-option, line 957), `margin: 0 0 10px` (headings, line 105), `margin: 0 0 8px` (p, line 127), `padding: 16px 18px` (panel, line 575), `gap: 22px` (score-chips, line 1639), `padding: 12px 14px` (projection, line 1059), `padding: 12px` (sleep-suggestion, line 1080), `gap: 28px` (streak-list, line 538), etc.

**Suggested fix:** Define a small spacing scale from `--gap` (e.g. `--gap-1: 4px`, `--gap-2: 8px`, `--gap-3: 12px`, `--gap-4: 16px`, `--gap-5: 20px`, `--gap-6: 28px`) and rewrite component margins/paddings to use it. Prioritise the most repeated values (8px, 10px, 12px, 16px, 18px, 20px, 28px).

### 3.2 Inconsistent gap inside `form-actions`
**`web/styles.css:1326-1330`**

`.button-row` uses `gap: 8px` while `.form-actions` (1538-1544) uses `gap: 12px`. Both lay out buttons.

**Suggested fix:** Unify on one gap token for button rows (recommend `--gap-2: 8px` for tight actions, `--gap-3: 12px` for form actions) and document which applies where.

---

## 4. Typography Inconsistencies

### 4.1 Heading sizes/weights not on a scale
**`web/styles.css:109-124`**

- `h1`: 1.6rem, weight 400, serif
- `h2`: 0.95rem, weight 600
- `h3`: 0.875rem, weight 600

But `.hero-headline` is 1.65rem weight 400 serif (line 1841), `.brand` is 1.15rem weight 700 (line 203), `.hero-number` is 3.25rem weight 300 (line 1826), `.review-change` is 1.15rem serif (line 2202), shield `h3` is 1rem (line 2297). No modular scale connects them; `.lead` (1.05rem, line 176) and `.stat` (0.9rem, line 598) sit between heading sizes with no clear role boundary.

**Suggested fix:** Establish a type scale (e.g. `--text-xs: 0.7rem`, `--text-sm: 0.85rem`, `--text-base: 0.9375rem`, `--text-lg: 1.05rem`, `--text-xl: 1.15rem`, `--text-2xl: 1.6rem`, `--text-3xl: 3.25rem`) with matching weights/line-heights, and map every heading/label/value to it.

### 4.2 Line-heights inconsistent for the same role
**`web/styles.css:99,106,178,1821,1829`**

- Body: `line-height: 1.45` (line 99)
- h1–h3: `line-height: 1.25` (line 106)
- `.lead`: no explicit line-height (line 176)
- `.hero-value`: `line-height: 1.05` (line 1821)
- `.hero-number`: `letter-spacing: -0.02em` but no line-height (line 1829)
- `textarea`: `line-height: 1.5` (line 1474)

**Suggested fix:** Assign line-height to the type scale tokens so every role has a predictable value.

### 4.3 Font-weight duplication across roles
**`web/styles.css:112,118,123,203,600,1257,2029`**

`font-weight: 600` is used for h2, h3, `.btn`, `.review-name`, `.ring-detail-level`, `.ring-pill-number`, etc., while `.brand` uses 700 and `.step-label` uses 700. No token maps weight to role.

**Suggested fix:** Add `--weight-normal: 400`, `--weight-medium: 500`, `--weight-semibold: 600`, `--weight-bold: 700` and replace literals.

---

## 5. Mixed Border Radii and Shadows

### 5.1 Border-radius values proliferate beyond the two tokens
**`web/styles.css:69-70,212,239,314,685,960,1008,1060,1081,1253,1343,1556`**

Declared tokens: `--radius: 20px` (line 69), `--radius-small: 12px` (line 70). Actual values in use: `border-radius: 50%` (brand-mark, line 212), `999px` (wind-down, nav-link, line 239/314), `4px` (`.form-error`, line 1556; banner border-radius uses `--radius-small` but streak-flame uses `50% 50% 50% 50% / 60% 60% 40% 40%` line 2240), `var(--radius-small)` in many places, plus hard-coded `8px` in the `@supports (appearance: base-select)` option block (line 1428).

**Suggested fix:** Extend the radius token set (`--radius: 20px`, `--radius-small: 12px`, `--radius-pill: 999px`, `--radius-circle: 50%`, `--radius-xs: 4px`) and replace all literals. Remove the hard-coded `8px` in the select option block or map it to `--radius-xs`.

### 5.2 Shadow styles mixed and undocumented
**`web/styles.css:37,55,254,909-911,1356,1420,1807`**

- `--shadow: none` (line 55) declared but panels use `box-shadow: inset 0 1px 0 var(--edge)` (line 576) and `inset 0 1px 0 var(--edge-strong)` plus `0 24px 64px var(--drop-shadow)` (line 1420)
- `--drop-shadow: rgb(0 0 0 / 0.55)` (line 37) used for the mobile nav shadow (line 354)
- Sleep stamps use `box-shadow: 0 0 10px rgb(116 208 149 / 0.6)` (line 2247) — a coloured glow on a dark surface, which impeccable flagged as "dark-glow"
- Gauge fill uses `filter: drop-shadow(0 0 6px ...)` (line 1807)

**Suggested fix:** Define shadow tokens (`--shadow-xs: inset 0 1px 0 var(--edge)`, `--shadow-md: 0 12px 32px var(--drop-shadow)`, `--shadow-lg: 0 24px 64px var(--drop-shadow)`) and remove one-off coloured glows; replace the sleep-stamp glow with a non-coloured elevation shadow or a border tint.

---

## 6. Inconsistent Icon Sizes and Stroke Widths

### 6.1 Icon sizes vary with no scale
**`web/styles.css:319-323,1690-1692,219-228,330`**

- `.nav-icon`: 18px × 18px (line 320-321), shrinking to 16px below 400px (line 377-380)
- `.score-chip-icon`: 13px × 13px (line 1691-1692)
- `.brand-mark`: 22px × 22px (line 210-211) with a 2px border and a nested 4px triangle
- `.focus-icon-svg` in `focus-stats-view`: 24 × 24 viewBox with `stroke-width="1.6"` (index.html:330)
- Score-chip ring SVG icons: `stroke-width="1.6"` (preview.html:50,61,72)
- Mood option circles: 44px × 44px (index.html:2087-2088 via styles.css line 2087-2088)

**Suggested fix:** Define an icon scale (`--icon-sm: 13px`, `--icon-md: 18px`, `--icon-lg: 22px`, `--icon-xl: 44px`) and a default stroke token (`--icon-stroke: 1.6`), then apply consistently. Document which size applies to nav vs chip vs brand.

### 6.2 SVG stroke widths inconsistent
**`web/styles.css:1379,1391`** and **preview.html SVG inline attributes**

- Number spin button SVG: `stroke-width="1.6"` (line 1379)
- Select chevron SVG: `stroke-width="1.6"` (line 1391)
- Focus/stats icons use `stroke-width="1.6"` inline (index.html:330)
- Score-chip icons use `stroke-width="1.6"` (preview.html)
- Gauge ring strokes: `stroke-width: 1.5` (track, line 1681) and `2.5` (fill, line 1686); gauge track/fill `stroke-width: 5` (lines 1802, 1806)

Mostly consistent at 1.6 for UI icons; gauges intentionally differ. No finding of severity, but worth documenting as the icon stroke token.

---

## 7. Missing or Inconsistent Interactive States

### 7.1 Hover/focus/active/disabled states missing on many controls
**`web/styles.css`**

- `.nav-link` has `:hover` (line 325) but no `:focus-visible` (outline removed globally at line 136)
- `.btn` has `:hover`, `:active`, `:disabled` (lines 1263-1274) — good, but `.btn-main`, `.btn-danger`, `.btn-ghost`, `.btn-small` only override some states; `.btn-main` has no `:active` or `:disabled` override
- `.tag-toggle` has `:hover` and `[aria-pressed="true"]` (lines 2117-2125) but no `:focus-visible`
- `.day-toggle` has `[aria-pressed="true"]` (line 1015) but no `:hover` or `:focus-visible`
- `.mood-option` uses `:checked` styling (line 2094) but the visual ring has no hover state
- Habit cells (`.habit-cell`) — no CSS in styles.css for hover/active; presumably handled in JS, but no visible fallback
- `.score-chip` has `:hover` on the label only (line 1707)

**Suggested fix:** Add `:focus-visible` and `:hover` (and `:active` where relevant) to every interactive component, using the focus token from finding 1.1. Ensure disabled states are visually distinct on all button variants.

### 7.2 Loading state styling is minimal
**`web/styles.css:567-569`**

`.loading { color: var(--text-muted); }` is the only loading style — just a colour, no spinner, no skeleton, no `aria-busy` handling in CSS. The HTML shows `<p class="loading" id="loading">Loading...</p>` (index.html:40).

**Suggested fix:** Add a loading token/style (e.g. a subtle pulse animation or skeleton block) and an `aria-busy` attribute pattern; keep `prefers-reduced-motion` in mind.

### 7.3 Empty states are present but uneven
**`web/styles.css:180-184`** and **preview.html:400-401**

`.empty { color: var(--text-muted); font-style: italic; margin: 4px 0; }` exists and is used in preview.html for "No habits yet" / "No goals yet". But other empty lists (tasks, goals on module views, focus sessions) have no empty styling and would render as blank panels.

**Suggested fix:** Define an empty-state pattern (muted italic text with a consistent max-width and margin) and apply it to every list/panel that can be empty.

### 7.4 Error state styling exists but is component-scoped
**`web/styles.css:1550-1558`** (`.form-error`) and **`web/styles.css:1355-1357`** (invalid input)

`.form-error` uses `border-left: 4px solid var(--danger)` (a side-tab accent border — see slop finding below) and `input[aria-invalid="true"]` uses `box-shadow: inset 0 0 0 1px var(--danger)`. Error copy is not standardised (e.g. "You already have 3 tasks today…" vs "Could not save: study_hours must be a number…").

**Suggested fix:** Standardise error message copy tone and capitalisation; replace the side-tab border on `.form-error` with a full border or background tint (see slop finding).

---

## 8. "Slop" Signatures Flagged by `impeccable detect`

These are recurring generated-UI visual tells. Listed with file:line and severity as reported.

| Severity | Antipattern | File:Line | Suggestion |
|----------|-------------|-----------|------------|
| warning | Side-tab accent border | `web/styles.css:1059` | `.projection` uses `border-left: 3px solid var(--accent)` on a rounded box — replace with full border, background tint, or leading icon/label |
| warning | Side-tab accent border | `web/styles.css:1553` | `.form-error` uses `border-left: 4px solid var(--danger)` — same fix |
| warning | Side-tab accent border | `web/styles.css:1574` | `.banner` uses `border-left-width: 4px` — same fix |
| warning | Border accent on rounded element | `web/styles.css:227` | `.brand-mark::after` uses `border-bottom: 7px solid` on a round mark — remove the border or the radius |
| advisory | Bounce/elastic easing | `web/styles.css:5631,5637,5641,5734` | `--spring` animations and `cubic-bezier(0.34, 1.32, 0.64, 1)` / `(0.34, 1.2, 0.64, 1)` overshoot — use ease-out-quart/quint/expo |
| advisory | Bounce/elastic easing | `web/styles.css:925` | `cubic-bezier(0.3, 1.4, 0.6, 1)` on stamp faces — same fix |
| advisory | Bounce/elastic easing | `web/styles.css:2964` | `cubic-bezier(0.3, 1.5, 0.6, 1)` — same fix |
| advisory | Bounce/elastic easing | `web/styles.css:3052` | `cubic-bezier(0.3, 2, 0.6, 1)` — same fix |
| warning | Side-tab accent border (×12) | `web/index.html:34,69,125,139,153,169,188,235,250,285,350,405,421,444,459` | Inline `border-left` + `border-radius` combos — same fix as CSS |
| warning | Side-tab accent border (×2) | `web/preview.html:35,118` | Same |
| warning | Dark glow | `web/styles.css:0` | "Zero-offset box-shadow glow (#9fb8d4)" — coloured glow shadow |
| warning | Radial halo | `web/styles.css:0` | "radial-gradient halo (#2b3c4f → transparent) on dark page" — `.shell-main` background (line 265-267) |
| advisory | Repeating-gradient stripes | `web/styles.css:0` | Repeating-gradient decorative stripes |
| warning | Dark glow | `web/login.html:24,0` | Glow on login page |
| warning | Radial halo | `web/login.html:0` | Radial halo on login page |
| warning | Low contrast | `web/preview.html:109` | 3.9:1 needs 4.5:1 |
| warning | Side-tab accent border | `web/preview.html:35,118` | Same as above |

Full `impeccable detect` output is included below under "Raw tool output".

---

## 9. Button/Label Copy and Capitalisation

### 9.1 Button copy varies without a clear pattern
**`web/index.html` and `web/preview.html`**

Buttons use mixed imperatives and labels: "Get started", "Next", "Back", "Skip", "Start", "Save", "Add", "Remove", "Dismiss", "Sign in", "Export", "Import", "Delete everything", "Cancel", "Delete" (dialog), "Pause", "Finish early", "Reset", "Show my suggestion", "Edit sleep", "+ Add another". Most are sentence case; "Delete everything" appears as both a section heading (index.html:463, preview.html:391) and a button label (index.html:465, preview.html:393), and the dialog button says just "Delete" (index.html:480). The onboarding "Skip for now" vs "Skip" (index.html:156, 192, 239, 254) is inconsistent.

**Suggested fix:** Create a copy standard: sentence case for all buttons, one verb per button, disambiguate "Delete" (section) vs "Delete everything" (button) vs dialog "Delete" (consider "Delete everything" everywhere), unify onboarding "Skip" / "Skip for now".

### 9.2 Label capitalisation inconsistent
**`web/index.html`**

Field labels use sentence case ("Age", "What best describes you", "Earliest weekday wake time", "Goal 1", "One line of context", "New focus task"), while `.nav-label` uses `text-transform: uppercase` with letter-spacing (line 339) and `.step-label` uses `text-transform: uppercase` (line 632). `.hero-kicker` also uses uppercase (line 1815). Three different capitalisation schemes for small labels.

**Suggested fix:** Pick one scheme for UI labels (recommend sentence case, no transform) and reserve `uppercase` + letter-spacing for the nav-label/kicker role only, defined as a token class.

---

## 10. Responsive Breakpoints That Can Break Layout

### 10.1 Off-by-one gap between layout breakpoints
**`web/styles.css:465,488`**

`.page-layout` switches to grid at `min-width: 1100px` (line 465), while the phone `order:` reordering lives in `max-width: 1099px` (line 488). The 1px gap is intentional but fragile: any component with a breakpoint at 1100px vs 1099px creates a 1px layout jump. Also `body:not([data-page="onboarding"]) :is(main, .site-header-inner)` goes to `max-width: 1120px` at all widths (line 450), while `main` itself is capped at 760px (line 430) — the container and content widths disagree.

### 10.2 Multiple independent breakpoint systems
**`web/styles.css`**

Breakpoints in use: 400px (nav icon, line 376), 480px (sleep-panel, line 1103; study-goal-row, line 1202), 520px (goal-row, line 1239), 601px (dashboard/settings grid, lines 608, 615), 799px/800px (nav phone↔laptop, lines 344/389), 1099px/1100px (page layout, lines 488/465). Six different widths with no named scale, so adding a new component risks picking a non-standard width.

**Suggested fix:** Define a named breakpoint scale (e.g. `--bp-sm: 480px`, `--bp-md: 601px`, `--bp-lg: 800px`, `--bp-xl: 1100px`) and rewrite all media queries to use it; remove the 1099px/1100px split.

### 10.3 Mobile nav padding vs body overflow
**`web/styles.css:344-386`**

The mobile side-nav is `position: fixed` at `bottom: 12px` with `left/right: 12px`, and `.shell-main main` gets `padding-bottom: 112px` (line 385) to clear it. But `html`/`body` have `overflow-x: clip` (lines 89, 94) and `main` is `max-width: 760px` centered; on very narrow screens the fixed nav plus 112px bottom padding may over-constrain content, and there is no test for the 320–400px range where the nav icons also shrink.

**Suggested fix:** Verify layout at 320px, 375px, and 400px; consider `padding-bottom` derived from the nav height rather than a hard-coded 112px.

---

## Cross-Reference: Oura Design Taste Library vs Compass Findings

Compass's own design system is **Binnacle** (`.interface-design/system.md`), which was researched alongside Oura and Opal (`docs/specs/2026-11-19-progress-language-design.md` cites `2026-11-19-oura-app-design.md`). The Binnacle token table and component spec are the taste library this audit should measure against. Below is each audit finding cross-referenced with the Oura/Binnacle principle or token it violates.

### Oura / Binnacle taste-library principles used as the reference

| Principle / token | Source | Value / rule |
|-------------------|--------|--------------|
| No hard-coded colours, radii or spacing | Binnacle ground rule #1 | Tokens match Figma variables 1:1 |
| Color tokens | Binnacle `:root` table | `--bg #101214`, `--surface #1b1e21`, `--surface-2 #272b2f`, `--text #f4f2ee`, `--text-muted #a3a8ad`, `--border #2a2e33`, `--accent #8fc4ee`, `--good #74d095`, `--warn #f2a65e`, `--danger #f08a8a` |
| Radius tokens | Binnacle `:root` table | `--radius-small 10px`, `--radius 16px`, `--radius-bar 6px`, `--radius-pill 999px` |
| Space tokens | Binnacle Space collection | `--space-1 4px`, `--space-2 8px`, `--space-3 12px`, `--space-4 16px`, `--space-6 24px`, `--space-8 32px`, `--space-12 48px`, `--space-16 64px` |
| Type scale | Binnacle Type table | Caption 13/18, Meta/Label 14/20, Button 15/20, Section 16/24, Lead 20/28, Dial headline 28/34, Page title 36/42, Dial number 64/68 |
| Focus ring | Binnacle Button component | `2px --focus` ring, `2px` offset; `--focus #8fc4ee` |
| Button states | Binnacle Button component | Default, Hover, Pressed (scale 0.97, 120ms), Focus, Disabled, Busy |
| Input states | Binnacle Input component | Default, Focus, Error, Disabled; error = `--danger` border + message under field in `--danger` (Meta) |
| Nav link states | Binnacle Nav link component | Default, Hover, Current, Focus; sentence-case labels |
| Tabs states | Binnacle Tabs/Trigger | Active, Inactive, Hover, Focus |
| Error state | Binnacle Edge states | `.form-error` loses 4px left border: plain `--danger` text, no side-tab accent |
| Loading state | Binnacle Edge states | `.loading` skeleton in real shapes, shown after 200ms, `aria-busy="true"`, shimmer 1.4s `--surface`→`--surface-2`, off under reduced motion |
| Empty / first use | Binnacle Edge states | Dial No data with "-", "Your first entry shows here." centred; contributors Level No data |
| Contrast | Binnacle Contrast note | Every text pair passes AA; lowest is danger on danger-soft at 6.4:1; muted on glow is 4.7:1 at worst |
| Score bands / level words | Oura research §3.1 + Binnacle | 85-100 Optimal, 70-84 Good, 60-69 Fair, 0-59 Pay Attention; same bands reused for every contributor; bottom band is "Pay Attention", not "Poor"/"Bad" |
| Compare with own baseline | Oura research §3.2 | "Based on your personal averages", 14-day weighted average vs 2-3-month norm |
| Calibration framing | Oura research §1.9 | "Learning your rhythm, day N of 14" — early inaccuracy becomes a promise |
| Tone | Oura research §3.7 | Brief, direct, warm; favour rest over overexertion; don't moralize; tone setting (supportive vs direct) |
| Copy capitalisation | Binnacle Type note | "Sentence case everywhere in the app. Remove the uppercase from `.hero-kicker` and `.nav-label`." |
| Breakpoints | Binnacle Layout | ≥1180px grid, 600–1179px one column, <600px one column; phone 390px screens |
| No slop | Binnacle ground rules + Opal direction | "True black, surfaces made from small steps of grey, no borders" — no side-tab borders, no coloured glows, no radial halos, no repeating stripes |

### Finding-by-finding cross-reference

| # | Audit finding | Oura / Binnacle reference violated | Suggested alignment |
|---|--------------|-----------------------------------|---------------------|
| 1 | `:focus-visible { outline: none }` globally, no replacement | Binnacle Button/Tabs/Nav link all define Focus states (`2px --focus` ring, 2px offset) | Restore `--focus` ring; Binnacle uses `--focus #8fc4ee` |
| 2 | Low-contrast text, 3.9:1, 47 instances | Binnacle Contrast: every text pair passes AA; lowest is 6.4:1 | Darken `--text-muted` toward `#a3a8ad` (Binnacle value) or stronger; verify every muted pair |
| 3 | Disabled buttons via opacity only | Binnacle Button has a Disabled state; Input has Disabled | Explicit disabled bg/fg token pair, checked for contrast |
| 4 | Wind-down chip hard-codes `#8ec4ad` RGB | Binnacle ground rule: no hard-coded colours; module hue is `--hue` token | Replace with `var(--hue)` via `color-mix()` |
| 5 | SVG data-URI strokes hard-coded `%23a3a6a8` / `%23cfd0d0` | Binnacle: no hard-coded colours | Document as exception or centralise the pair as muted/rest → hover |
| 6 | Spacing bypasses `--gap` (10px, 16px, 18px, 20px, 22px, 28px) | Binnacle Space: 4/8/12/16/24/32/48/64 | Map component values to `--space-*` tokens |
| 7 | Heading sizes/weights/line-heights not on a scale | Binnacle Type: Caption 13/18, Meta/Label 14/20, Button 15/20, Section 16/24, Lead 20/28, Dial headline 28/34, Page title 36/42 | Adopt Binnacle type scale tokens |
| 8 | Border-radius: 20px, 12px, plus 50%, 999px, 4px, 8px literals | Binnacle: `--radius-small 10px`, `--radius 16px`, `--radius-bar 6px`, `--radius-pill 999px` | Adopt Binnacle radius tokens; remove 8px literal |
| 9 | Mixed shadows, incl. coloured glows (dark-glow flagged) | Binnacle: readouts drop `.panel` chrome (no bg, no border, no radius, no shadow); only `.module-log` and edit form are raised; Opal direction: "no borders, subtle lighting" | Replace coloured glows with neutral elevation shadows (`--shadow-xs/md/lg`) |
| 10 | Icon sizes: 18px, 13px, 22px, 16px, 44px; stroke 1.6 | Binnacle: "The existing ICONS in render.js, unchanged" — but no icon size token defined | Define `--icon-sm/md/lg/xl` and `--icon-stroke` tokens |
| 11 | Missing hover/focus/active/disabled on nav, toggles, mood, habit cells | Binnacle: every component defines Default/Hover/Focus/Disabled/Busy (Button), Active/Inactive/Hover/Focus (Tabs), Default/Hover/Current/Focus (Nav link) | Add full state set to every interactive component |
| 12 | Loading state: colour only, no skeleton | Binnacle: `.loading` skeleton in real shapes, `aria-busy="true"`, shimmer 1.4s, shown after 200ms | Implement Binnacle loading skeleton pattern |
| 13 | Empty states uneven; blank panels likely | Binnacle First use: Dial No data "-", "Your first entry shows here." centred, contributors Level No data | Apply `.empty` pattern to every list/panel that can be empty |
| 14 | `.form-error` uses `border-left: 4px solid var(--danger)` (side-tab) | Binnacle Edge states: `.form-error` loses 4px left border: plain `--danger` text | Replace side-tab border with plain `--danger` text |
| 15 | Slop: side-tab borders, dark glows, radial halos, repeating stripes, bounce easing | Binnacle/Opal: "true black, surfaces from small steps of grey, no borders"; no coloured glows or radial halos; motion: button press 0.97/120ms ease-out, no spring/bounce | Remove side-tab borders; replace glows with neutral shadows; replace cubic-bezier overshoot with ease-out-quart/quint/expo |
| 16 | Button/label uppercase (`text-transform: uppercase` on `.nav-label`, `.step-label`, `.hero-kicker`) | Binnacle Type: "Sentence case everywhere. Remove the uppercase from `.hero-kicker` and `.nav-label`." | Remove `text-transform: uppercase`; use sentence case |
| 17 | Breakpoints: 400/480/520/601/799/800/1099/1100, off-by-one 1099/1100 split | Binnacle Layout: ≥1180px grid, 600–1179px one column, <600px one column; phone 390px | Adopt Binnacle breakpoint scale; remove 1099px/1100px split |

### Token alignment table (Compass current → Binnacle/Oura reference)

| Compass current | Binnacle / Oura reference | Notes |
|-----------------|--------------------------|-------|
| `--bg: #000` | `--bg: #101214` | Binnacle uses near-black, not pure black |
| `--surface: #161616` | `--surface: #1b1e21` | |
| `--surface-2: #1f1f1f` | `--surface-2: #272b2f` | |
| `--text-muted: #a3a6a8` | `--text-muted: #a3a8ad` | Binnacle value passes AA |
| `--border: rgb(255 255 255 / 0.08)` | `--border: #2a2e33` | |
| `--radius: 20px` | `--radius: 16px` (panel), `--radius-small: 10px` (control) | |
| `--radius-small: 12px` | `--radius-small: 10px` | |
| `--gap: 12px` | `--space-3: 12px` (closest match) | Binnacle Space has finer gradations |
| `--focus: none` (outline removed) | `--focus: #8fc4ee`, 2px ring, 2px offset | |
| `text-transform: uppercase` | Sentence case everywhere | Remove from `.nav-label`, `.step-label`, `.hero-kicker` |
| Breakpoints 1099/1100px | ≥1180px / 600–1179px / <600px | Binnacle Layout |
| `cubic-bezier(0.3, 1.4, ...)` (bounce) | ease-out-quart/quint/expo; button press 0.97/120ms | Binnacle Motion |

### Conclusion

Every "smallest detail" inconsistency in this audit traces back to one of two root causes: (1) component CSS bypassing the Binnacle/Oura token table in favour of hard-coded literals, and (2) component states (focus, disabled, loading, empty, error) not matching the Binnacle component spec which itself was derived from Oura's component anatomy (shadcn/ui-inspired Default/Hover/Focus/Disabled/Busy). Aligning Compass's tokens, spacing scale, type scale, radius set, shadow set, icon set, component states, breakpoints, and copy capitalisation with the Binnacle/Oura reference would resolve the majority of findings at once.

---

## Ranked Findings (most → least severe)

1. **Accessibility:** `:focus-visible { outline: none }` globally with no replacement on most controls (`web/styles.css:134-137`)
2. **Contrast:** Low-contrast text (#a3a6a8 on dark surfaces), 47 instances (`web/preview.html:109`)
3. **Contrast/Accessibility:** Disabled buttons rely on opacity only (`web/styles.css:1271-1274`)
4. **Hard-coded colours:** Wind-down chip hard-codes sleep hue instead of `--hue` (`web/styles.css:240-242`)
5. **Hard-coded colours:** SVG data-URI strokes hard-coded instead of tokens (`web/styles.css:1379,1384,1391,1399`)
6. **Spacing:** Margins/paddings bypass `--gap` throughout (`web/styles.css`, many lines)
7. **Typography:** Heading sizes/weights/line-heights not on a scale (`web/styles.css:109-124`)
8. **Border-radius:** Values proliferate beyond `--radius`/`--radius-small` (`web/styles.css:69-70`, many literals)
9. **Shadows:** Mixed/inconsistent shadows, incl. coloured glows flagged as dark-glow (`web/styles.css:37,55,254,909-911,1420,1807`)
10. **Icons:** Sizes/strokes inconsistent with no scale (`web/styles.css:319-323,1690-1692`)
11. **Interactive states:** Missing hover/focus/active/disabled on nav, tag-toggle, day-toggle, mood, habit cells, score-chip (`web/styles.css`, many lines)
12. **Loading state:** Minimal styling, no spinner/skeleton (`web/styles.css:567-569`)
13. **Empty states:** Present but uneven; blank panels likely on empty lists (`web/styles.css:180-184`)
14. **Error state:** Side-tab border on `.form-error`; copy not standardised (`web/styles.css:1550-1558`)
15. **Slop:** Side-tab borders, dark glows, radial halos, repeating stripes, bounce easing (multiple files)
16. **Copy:** Button/label capitalisation and wording inconsistent (`web/index.html`, `web/preview.html`)
17. **Responsive:** Off-by-one breakpoint gap (1099/1100px), multiple unrelated breakpoint widths (`web/styles.css:465,488`)

---

## Raw `npx impeccable detect --json .` Output

```json
[
  { "antipattern": "side-tab", "name": "Side-tab accent border", "description": "A bar down one side of a rounded box. Use a full border, a background tint, or a leading icon or label instead.", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/index.html", "line": 34, "snippet": "border-left: 4px + border-radius: 12px" },
  { "antipattern": "side-tab", "name": "Side-tab accent border", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/index.html", "line": 69, "snippet": "border-left: 4px + border-radius: 4px" },
  { "antipattern": "side-tab", "name": "Side-tab accent border", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/index.html", "line": 125, "snippet": "border-left: 4px + border-radius: 4px" },
  { "antipattern": "side-tab", "name": "Side-tab accent border", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/index.html", "line": 139, "snippet": "border-left: 4px + border-radius: 4px" },
  { "antipattern": "side-tab", "name": "Side-tab accent border", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/index.html", "line": 153, "snippet": "border-left: 4px + border-radius: 4px" },
  { "antipattern": "side-tab", "name": "Side-tab accent border", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/index.html", "line": 169, "snippet": "border-left: 4px + border-radius: 4px" },
  { "antipattern": "side-tab", "name": "Side-tab accent border", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/index.html", "line": 188, "snippet": "border-left: 4px + border-radius: 4px" },
  { "antipattern": "side-tab", "name": "Side-tab accent border", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/index.html", "line": 235, "snippet": "border-left: 4px + border-radius: 4px" },
  { "antipattern": "side-tab", "name": "Side-tab accent border", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/index.html", "line": 250, "snippet": "border-left: 4px + border-radius: 4px" },
  { "antipattern": "side-tab", "name": "Side-tab accent border", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/index.html", "line": 285, "snippet": "border-left: 4px + border-radius: 4px" },
  { "antipattern": "side-tab", "name": "Side-tab accent border", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/index.html", "line": 350, "snippet": "border-left: 4px + border-radius: 4px" },
  { "antipattern": "side-tab", "name": "Side-tab accent border", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/index.html", "line": 405, "snippet": "border-left: 4px + border-radius: 4px" },
  { "antipattern": "side-tab", "name": "Side-tab accent border", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/index.html", "line": 421, "snippet": "border-left: 4px + border-radius: 4px" },
  { "antipattern": "side-tab", "name": "Side-tab accent border", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/index.html", "line": 444, "snippet": "border-left: 4px + border-radius: 4px" },
  { "antipattern": "side-tab", "name": "Side-tab accent border", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/index.html", "line": 459, "snippet": "border-left: 4px + border-radius: 4px" },
  { "antipattern": "dark-glow", "name": "Glowing shadow accents", "description": "Colored glow shadows — a zero-offset chromatic halo (box- or text-shadow) on any background, or any colored blurred shadow on a dark background — are the default \"cool\" look of AI-generated UIs. Use neutral elevation shadows and subtle, purposeful lighting instead.", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/index.html", "line": 0, "snippet": "Zero-offset box-shadow glow (#9fb8d4)" },
  { "antipattern": "radial-halo", "name": "Radial-gradient background halo", "description": "A chromatic radial-gradient wash — saturated at the center, fading to transparent — used as a decorative background glow on a dark page. Same tell as glowing shadows, drawn with a gradient instead of a shadow. Ground the surface with a solid or subtly shifted background instead.", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/index.html", "line": 0, "snippet": "radial-gradient halo (#2b3c4f → transparent) on dark page" },
  { "antipattern": "repeating-stripes-gradient", "name": "Repeating-gradient stripes", "description": "Repeating-gradient stripes used as surface decoration are a recurring generated-UI signature. Reach for a deliberate texture or leave the surface plain.", "severity": "advisory", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/index.html", "line": 0, "snippet": "repeating-gradient decorative stripes", "advisory": true },
  { "antipattern": "dark-glow", "name": "Glowing shadow accents", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/login.html", "line": 24, "snippet": "Zero-offset box-shadow glow (#9fb8d4)" },
  { "antipattern": "dark-glow", "name": "Glowing shadow accents", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/login.html", "line": 0, "snippet": "Zero-offset box-shadow glow (#9fb8d4)" },
  { "antipattern": "radial-halo", "name": "Radial-gradient background halo", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/login.html", "line": 0, "snippet": "radial-gradient halo (#2b3c4f → transparent) on dark page" },
  { "antipattern": "repeating-stripes-gradient", "name": "Repeating-gradient stripes", "severity": "advisory", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/login.html", "line": 0, "snippet": "repeating-gradient decorative stripes", "advisory": true },
  { "antipattern": "side-tab", "name": "Side-tab accent border", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/preview.html", "line": 35, "snippet": "border-left: 4px + border-radius: 12px" },
  { "antipattern": "side-tab", "name": "Side-tab accent border", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/preview.html", "line": 118, "snippet": "border-left: 4px + border-radius: 4px" },
  { "antipattern": "low-contrast", "name": "Low contrast text", "description": "Text does not meet WCAG AA contrast requirements (4.5:1 for body, 3:1 for large text). Increase the contrast between text and background.", "severity": "warning", "category": "quality", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/preview.html", "line": 109, "snippet": "3.9:1 (need 4.5:1) — text #a3a6a8 on #364658 (gradient on div.shell-main) (and 46 more)" },
  { "antipattern": "dark-glow", "name": "Glowing shadow accents", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/preview.html", "line": 0, "snippet": "Zero-offset box-shadow glow (#9fb8d4)" },
  { "antipattern": "radial-halo", "name": "Radial-gradient background halo", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/preview.html", "line": 0, "snippet": "radial-gradient halo (#2b3c4f → transparent) on dark page" },
  { "antipattern": "repeating-stripes-gradient", "name": "Repeating-gradient stripes", "severity": "advisory", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/preview.html", "line": 0, "snippet": "repeating-gradient decorative stripes", "advisory": true },
  { "antipattern": "side-tab", "name": "Side-tab accent border", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/styles.css", "line": 1059, "snippet": "border-left: 3px solid var(--accent)" },
  { "antipattern": "side-tab", "name": "Side-tab accent border", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/styles.css", "line": 1553, "snippet": "border-left: 4px solid var(--danger)" },
  { "antipattern": "side-tab", "name": "Side-tab accent border", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/styles.css", "line": 1574, "snippet": "border-left-width: 4px" },
  { "antipattern": "border-accent-on-rounded", "name": "Border accent on rounded element", "description": "Thick accent border on a rounded card — the border clashes with the rounded corners. Remove the border or the border-radius.", "severity": "warning", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/styles.css", "line": 227, "snippet": "border-bottom: 7px solid" },
  { "antipattern": "bounce-easing", "name": "Bounce or elastic easing", "description": "Bounce and elastic easing feel dated and tacky. Real objects decelerate smoothly — use exponential easing (ease-out-quart/quint/expo) instead.", "severity": "advisory", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/styles.css", "line": 5637, "snippet": "animation: var(--spring)", "advisory": true },
  { "antipattern": "bounce-easing", "name": "Bounce or elastic easing", "severity": "advisory", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/styles.css", "line": 5641, "snippet": "animation: var(--spring)", "advisory": true },
  { "antipattern": "bounce-easing", "name": "Bounce or elastic easing", "severity": "advisory", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/styles.css", "line": 925, "snippet": "cubic-bezier(0.3, 1.4, 0.6, 1)", "advisory": true },
  { "antipattern": "bounce-easing", "name": "Bounce or elastic easing", "severity": "advisory", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/styles.css", "line": 2964, "snippet": "cubic-bezier(0.3, 1.5, 0.6, 1)", "advisory": true },
  { "antipattern": "bounce-easing", "name": "Bounce or elastic easing", "severity": "advisory", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/styles.css", "line": 3052, "snippet": "cubic-bezier(0.3, 2, 0.6, 1)", "advisory": true },
  { "antipattern": "bounce-easing", "name": "Bounce or elastic easing", "severity": "advisory", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/styles.css", "line": 5631, "snippet": "cubic-bezier(0.34, 1.32, 0.64, 1)", "advisory": true },
  { "antipattern": "bounce-easing", "name": "Bounce or elastic easing", "severity": "advisory", "category": "slop", "file": "/run/media/said-naser/OS/Dev/Personal-Projects/Compass/web/styles.css", "line": 5734, "snippet": "cubic-bezier(0.34, 1.2, 0.64, 1)", "advisory": true }
]
```

---

**No source files were modified. The only artifact created is this report at `DESIGN-AUDIT-2026-12-07.md`.**