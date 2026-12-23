# Study

How Compass handles it now:

- Field: `study_hours` (hours), added up over 7 days. Focus sessions on the Study page add their minutes on top when days are read (`server/app/focus.py`, `with_focus_hours`); the stored field keeps only the hours typed in.
- Default target: 12 h a week, mode `up` (higher is better)
- Tip when behind: "Do one 30-minute study block on your nearest deadline."
- Study goals: 1 to 5 set on the onboarding Study page, each a name and an optional date (`Settings.study_goals`); changed later on the Study page with its Edit button
- Study card: shows the nearest goal and how far away it is ("in 12 days", "today", "tomorrow", "date passed" for up to 7 days) Since 2026-11-13 Home shows one line per module without this text; every goal and its countdown is on the Study page.
- Brief: one line about the nearest dated goal. It replaces the pattern sentence when Study is the focus.
- Today's study plan (`server/app/exam_plan.py`): the hours a dated goal still needs over the days left before it; also on Home
- Topics to review (`server/app/review.py`): back after 1, 3, 7 or 14 days, weak ones sooner
- Best study hours (`server/app/study_hours.py`) and grades (`server/app/grades.py`)
- Defined in `server/app/areas.py` and `server/app/study.py`

## Notes

## Ideas

## Questions
