from app.models import normalize_day
from app.sleep_depth import (bedtime_drift, caffeine_cutoff, debt_text, fall_asleep_summary, feeling_summary,
                             hm, morning_lines, quality_average, sleep_debt, social_jetlag)


def night(hours=None, bedtime=None, wake=None, quality=None, date="2026-11-23", feeling=None, asleep=None):
    return normalize_day({"sleep_hours": hours, "bedtime": bedtime, "wake_time": wake, "sleep_quality": quality,
                          "wake_feeling": feeling, "fell_asleep_min": asleep}, date)


def test_hm_formats_minutes():
    assert hm(260) == "4 h 20 min"
    assert hm(45) == "45 min"
    assert hm(60) == "1 h"
    assert hm(0) == "0 min"


def test_sleep_debt_long_nights_pay_back_short_ones():
    assert sleep_debt([night(8.0), night(6.0), night(7.5)], 7.5) == {"minutes": 60, "nights": 3}


def test_sleep_debt_ignores_unlogged_nights_and_never_goes_negative():
    assert sleep_debt([night(9.0), night(None)], 7.5) == {"minutes": 0, "nights": 1}
    assert sleep_debt([night(None), night(None)], 7.5) is None


def test_debt_text():
    assert debt_text(90, 3) == "1 h 30 min behind your target over 3 nights."
    assert debt_text(0, 1) == "none over 1 night."


def test_quality_average_skips_unrated():
    assert quality_average([night(quality=4), night(quality=5), night(), night(quality=3)]) == 4.0
    assert quality_average([night(), night()]) is None


def test_bedtime_drift_range():
    assert bedtime_drift([night(bedtime="22:00"), night(bedtime="23:40"), night(bedtime="22:30")]) == "1 h 40 min"


def test_bedtime_drift_wraps_midnight():
    assert bedtime_drift([night(bedtime="23:30"), night(bedtime="00:30"), night(bedtime="23:00")]) == "1 h 30 min"


def test_bedtime_drift_needs_three_and_a_spread():
    assert bedtime_drift([night(bedtime="22:00"), night(bedtime="23:00")]) is None
    assert bedtime_drift([night(bedtime="22:00")] * 3) is None


def test_social_jetlag_weekend_vs_weekday_midpoint():
    days = [night(bedtime="22:30", wake="06:30", date="2026-11-18"),   # Wed
            night(bedtime="22:30", wake="06:30", date="2026-11-19"),   # Thu
            night(bedtime="00:30", wake="09:00", date="2026-11-21"),   # Sat
            night(bedtime="00:30", wake="09:00", date="2026-11-22")]   # Sun
    assert social_jetlag(days) == "2 h 15 min"


def test_social_jetlag_needs_both_sides():
    assert social_jetlag([night(bedtime="22:30", wake="06:30", date="2026-11-18"),
                          night(bedtime="22:30", wake="06:30", date="2026-11-19")]) is None


def test_caffeine_cutoff_is_eight_hours_before_bedtime():
    assert caffeine_cutoff("22:30") == "Last coffee by 14:30 to protect a 22:30 bedtime."


def test_caffeine_cutoff_caps_at_three_pm_near_midnight():
    assert caffeine_cutoff("00:00") == "Last coffee by 15:00 to protect a 00:00 bedtime."
    assert caffeine_cutoff("23:30") == "Last coffee by 15:00 to protect a 23:30 bedtime."


def test_caffeine_cutoff_for_a_day_sleeper_keeps_eight_hours():
    assert caffeine_cutoff("08:00") == "Last coffee by 00:00 to protect a 08:00 bedtime."


def test_fall_asleep_summary():
    nights = [night(asleep=m) for m in (10, 20, 45, 15, 60)] + [night()]
    assert fall_asleep_summary(nights) == {"avg": 30, "long": 2, "nights": 5}
    assert fall_asleep_summary([night(asleep=10), night(asleep=20)]) is None


def test_feeling_summary():
    assert feeling_summary([night(feeling=3), night(feeling=2), night(feeling=3), night()]) == {"refreshed": 2, "mornings": 3}
    assert feeling_summary([night(feeling=3)]) is None


def test_morning_lines():
    nights = [night(asleep=m, feeling=f) for m, f in ((10, 3), (20, 2), (45, 3), (15, 1), (60, 3))]
    assert morning_lines(nights) == [
        "Usually about 30 min to fall asleep (over 30 min on 2 of 5 nights).",
        "Woke up refreshed on 3 of 5 mornings.",
    ]
    assert morning_lines([night(asleep=10), night(asleep=10), night(asleep=10)]) == ["Usually about 10 min to fall asleep."]
    assert morning_lines([]) == []
