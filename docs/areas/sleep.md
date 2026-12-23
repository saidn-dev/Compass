# Sleep

How Compass handles it now:

- Field: `sleep_hours` (hours), averaged over 7 days
- Default target: 7.5 h, mode `up` (higher is better)
- Tip when behind: "Set a wind-down alarm 30 minutes before bed tonight."
- Safety line: if the 7-day average is under 5 h, the brief adds a "talk to a doctor" sentence
- Energy today (`server/app/energy.py`), the debt plan and tonight's bedtime (`server/app/tonight.py`), Regularity and the year of nights (`server/app/sleep_depth.py`)
- Defined in `server/app/areas.py`

## Notes

## Ideas

## Questions
