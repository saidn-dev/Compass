# One home per fact: design

**Date:** 2026-12-24 · **Status:** approved

## Context
You said Compass repeats a lot of information and shows it in paragraphs. I read every page on the running demo:

| Repeated today | Where it shows |
|---|---|
| Sleep debt (2 h 19 min) | Sleep: Your schedule, Energy today, Pay back your sleep debt |
| Tonight's 22:15 | Sleep: tonight line, coffee line, Wind down, debt plan |
| Work at 8.2 of 12 h | Home: line under the score, then the brief |
| Networks deadline | Home: the brief, then Today's focus |
| Each dated study goal | Study: Today's study plan, then Your goals |
| "10 minutes in the evening" tip | Home, Work, Insights |
| Sleep patterns (caffeine, social evening) | Sleep, Insights |

**You chose:** rows and numbers, one action line on Home, comparison bars, and ideas from the Taste Library dashboards.

## Approaches
1. **Server sends labels and values (picked).** Fixes the cause: panels can no longer write their own sentence about a number.
2. Hide or shorten sentences in the page only. Quicker, but the repeats stay in the API and creep back.
3. Full redesign. Rejected: you already fixed the gauge, glows and layout.

## Taken from the Taste Library
- **Big number, small label, tiny change note** (pm-teal, coral clinic, glass v43): Insights' week tiles.
- **One highlighted card per page** (pm-teal, glass v43, rose glass): a flat wash of the page's own hue.
- **A share always says what it is of** (coral clinic): "13 h 45 min of 16 h".
- **Key figure visible, detail on tap** (Oura Vitals): folds.

Not taken: new accents, photos, count-ups, floating rails, or anyone's names, copy or exact layout.

## Page by page
**Highlighted panel:** Home = Today's focus. Sleep = Tonight. Study and Work = Focus timer. Insights = Last 7 days.

- **Sleep:** a new Tonight panel holds bedtime, last coffee, sleep debt and the payback plan. Your schedule becomes rows. Energy keeps one short note. The year of nights folds with its count showing. What moves your sleep becomes bars.
- **Home:** the brief is one action line, with a short muted limit in Supportive tone only. "Why this" opens the numbers. The under-five-hours sleep warning is never hidden. The nearest deadline that has no share today gets a row in Today's focus.
- **Study:** the plan and goals merge into one Your goals panel at the top of the main column. Topics group under their goal. Marks fold. Best hours become rows.
- **Work:** role, goal and hours become rows. The tip leaves; its home is Home.
- **Insights:** one full-width Last 7 days panel with a tile per module and rows below. Best day per module and One thing to change leave. Patterns become bars, without the sleep-tag ones that live on Sleep. The streak rule and Pause form fold. Progress report becomes rows. The blank half-panel goes.
- **Phones:** the highlighted panel comes first after the gauge.

## Not changing
The gauge on top, page glows, black base, hues, serif headline, ring pills, 24-hour times, the hints under the Sleep time boxes, Focus, Focus stats, Settings and onboarding. No saved data changes.

