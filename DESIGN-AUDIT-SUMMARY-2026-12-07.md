# Compass UI Design Audit — Simple Summary

**Date:** 7 December 2026  
**What was checked:** The frontend code (`web/styles.css`, `web/index.html`, `web/login.html`, `web/preview.html`) using an automated tool (`npx impeccable detect`) plus a manual read-through.  
**No files were changed.** This is just a report.

---

## The big picture

Compass looks consistent at a glance — it's dark-themed, uses a shared set of colour/spacing tokens, and follows one visual style. But the *smallest details* are inconsistent: colours are hard-coded in places, spacing drifts off the declared scale, focus rings are missing on many controls, buttons and icons come in different sizes, and several interactive states (loading, empty, disabled, error) are uneven or missing.

Most of these problems come from two root causes:

1. **Components bypass the design tokens.** The `styles.css` file defines good tokens (`--bg`, `--surface`, `--text`, `--radius`, `--gap`, etc.), but individual components still use hard-coded colours, radii, and spacing values instead.
2. **Component states aren't finished.** Focus, disabled, loading, empty, and error states exist on some controls but not others.

---

## What needs fixing first (ranked)

| # | Issue | Where | Simple fix |
|---|-------|-------|------------|
| 1 | **No visible focus ring on most controls** | `styles.css:134-137` | Remove `outline: none` globally; add a focus ring token (e.g. `--focus-ring`) so keyboard users can see where they are. |
| 2 | **Low-contrast grey text** | `preview.html:109` (+46 more) | Darken `--text-muted` so body text passes WCAG AA contrast (4.5:1). |
| 3 | **Disabled buttons only fade via opacity** | `styles.css:1271-1274` | Give disabled buttons an explicit background + text colour pair instead of just `opacity: 0.55`. |
| 4 | **Hard-coded colours instead of tokens** | `styles.css:240-242`, `1379-1399` | Replace inline RGB/hex values with existing tokens (e.g. the sleep chip should use `--hue`, not `#8ec4ad`). |
| 5 | **Spacing doesn't use the scale** | `styles.css` everywhere | Map hard-coded margins/padding (8px, 10px, 16px, 18px, 20px, 28px) to a spacing scale built from `--gap` (e.g. 4/8/12/16/24/32px). |
| 6 | **Heading sizes and weights are random** | `styles.css:109-124` | Create a type scale (one size + weight + line-height per role: caption, label, body, section, headline, dial number) and use it everywhere. |
| 7 | **Border-radius values multiply** | `styles.css:69-70` plus many literals | Keep two main radii (`--radius` for panels, `--radius-small` for controls) plus pill/circle; remove one-off values like `4px` and `8px`. |
| 8 | **Coloured glows and shadows** | `styles.css` + `index.html` | Replace coloured blur shadows (the "dark-glow" warnings) with neutral elevation shadows. |
| 9 | **Icon sizes and strokes are inconsistent** | `styles.css:319-323`, `1690-1692` | Define an icon scale (e.g. 13px / 18px / 22px / 44px) and one stroke width, then apply consistently. |
| 10 | **Missing hover/focus/disabled states** | `styles.css` (nav, toggles, chips, mood, habit cells) | Add hover + focus + disabled styles to every interactive element, using the focus token from #1. |
| 11 | **No real loading state** | `styles.css:567-569` | Add a skeleton/spinner loading pattern and `aria-busy`, shown after a short delay. |
| 12 | **Empty states are uneven** | `styles.css:180-184` | Apply the `.empty` style to every list or panel that can show nothing. |
| 13 | **Error boxes use a side-tab border** | `styles.css:1550-1558` | Replace `border-left: 4px solid` on `.form-error` with plain text colour (matches the design system spec). |
| 14 | **Uppercase labels** | `styles.css:339, 632, 1815` | Use sentence case everywhere; remove `text-transform: uppercase` from nav labels, step labels, and kickers. |
| 15 | **Breakpoints don't line up** | `styles.css:465, 488` | Use one named breakpoint scale (e.g. 600px / 800px / 1180px) instead of six different widths with a 1px gap. |

---

## How this compares to the project's own taste library

Compass already has a design system called **Binnacle** (`.interface-design/system.md`) and a spec that studied Oura (`docs/specs/2026-11-19-progress-language-design.md`). The audit findings mostly violate rules that are already written down there:

- *"No hard-coded colours, radii or spacing"* → findings 4, 5, 7, 8
- *"Sentence case everywhere"* → finding 14
- Button states: Default / Hover / Pressed / Focus / Disabled / Busy → findings 1, 3, 10
- Loading state: skeleton after 200ms, `aria-busy` → finding 11
- Error state: plain `--danger` text, no side-tab border → finding 13
- Breakpoints: ≥1180px grid / 600–1179px / <600px → finding 15

Fixing findings 4, 5, 6, 7, and 15 (aligning tokens, spacing, type, radius, and breakpoints to Binnacle) would resolve most of the other inconsistencies at once.

---

## What was NOT done

- No source files were edited.
- No git commands were run.
- No packages were installed.
- This is read-only; it's a report, not a fix.

The full detailed report (with file:line references for every finding and the raw tool output) is in `DESIGN-AUDIT-2026-12-07.md`.