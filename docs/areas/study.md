# Study

How Compass handles it now:

- Field: `study_hours` (hours), added up over 7 days. Focus sessions on the Study page add their minutes on top when days are read (`server/app/focus.py`, `with_focus_hours`); the stored field keeps only the hours typed in.
- Default target: 12 h a week, mode `up` (higher is better)
- Tip when behind: "Do one 30-minute study block on your nearest deadline."
- Study goals: up to 5, each a name and an optional date (`Settings.study_goals`); added on the Goals screen in setup and changed later on the Study page with its Edit button
- Every goal and its countdown ("in 12 days", "today", "tomorrow", "date passed" for up to 7 days) is on the Study page; Home shows one line per module without it
- Brief: one line about the nearest dated goal. It replaces the pattern sentence when Study is the focus.
- Today's study plan (`server/app/exam_plan.py`): the hours a dated goal still needs over the days left before it; also on Home
- Topics to review (`server/app/review.py`): back after 1, 3, 7 or 14 days, weak ones sooner
- Best study hours (`server/app/study_hours.py`) and grades (`server/app/grades.py`)
- Defined in `server/app/areas.py` and `server/app/study.py`
