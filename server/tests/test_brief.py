import re

from app.areas import AREAS, last_n_dates
from app.brief import LOW_SLEEP_LINE, build_brief, offer
from app.models import Settings, SleepSchedule, StudyGoal, WorkProfile, normalize_day
from app.settings_rules import apply_onboarding, check_settings
from app.work import ALL_WORK_TIPS, STOP_TIP

TODAY = "2026-10-21"  # a Wednesday
FIRST_BRIEF = "Log today's numbers to get your first brief."
SUGGESTIONS = {a.suggestion for a in AREAS} | set(ALL_WORK_TIPS)


def week(**series) -> list[dict]:
    """Seven days ending TODAY; each keyword is a field with 7 values (None = gap)."""
    dates = last_n_dates(TODAY, 7)
    return [
        normalize_day({field: values[i] for field, values in series.items()}, d)
        for i, d in enumerate(dates)
    ]


def settings(*modules: str) -> Settings:
    return apply_onboarding(Settings(), list(modules))


def work_limit(limit: float) -> Settings:
    """Work as a stay-under target, to cover the "limit" mode."""
    s = settings("work")
    s.targets[0].target = limit
    s.targets[0].mode = "limit"
    return s


def numbers_in(text: str) -> list[float]:
    return [float(n) for n in re.findall(r"\d+(?:\.\d+)?", text)]


def measured_sentences(brief: dict) -> list[str]:
    """Every sentence except the action, whose duration is not a measurement."""
    return [s for s in brief["sentences"] if s not in SUGGESTIONS and not s.startswith("If it feels right, ")]


# (a) furthest-behind area is named with its number

def test_sleep_behind_is_named_with_its_average():
    days = week(
        sleep_hours=[6, 6.5, 6.5, 6.4, 6.4, 6.5, 6.5],  # avg 6.4
        study_hours=[2, 2, 2, 2, 2, 2, 2],  # 14 of 12: on track
    )
    brief = build_brief(days, settings("sleep", "study"), TODAY)
    assert "Sleep" in brief["sentences"][0]
    assert "6.4" in brief["sentences"][0]
    assert "7.5" in brief["sentences"][0]


def test_largest_relative_gap_wins():
    days = week(
        sleep_hours=[7] * 7,  # 7% behind
        study_hours=[1] * 7,  # 7 of 12: 42% behind
    )
    brief = build_brief(days, settings("sleep", "study"), TODAY)
    assert brief["sentences"][0].startswith("Study")


def test_going_over_a_limit_is_behind():
    days = week(work_hours=[8] * 7)  # 56 h against a 40 h limit
    brief = build_brief(days, work_limit(40), TODAY)
    assert brief["sentences"][0].startswith("Work")
    assert "56" in brief["sentences"][0]


def test_nothing_behind_says_what_is_going_well():
    days = week(sleep_hours=[8] * 7)
    brief = build_brief(days, settings("sleep"), TODAY)
    assert "on course" in brief["sentences"][0].lower()
    assert "behind" not in brief["sentences"][0].lower()


# (b) gaps are excluded, never zero

def test_gaps_are_excluded_from_the_average():
    days = week(sleep_hours=[None, 6, None, 6, None, 6, None])
    brief = build_brief(days, settings("sleep"), TODAY)
    assert brief["facts"][0]["value"] == 6
    assert "6 h" in brief["sentences"][0]


def test_area_with_no_data_is_not_behind():
    days = week(sleep_hours=[7] * 7)  # study has no data at all
    brief = build_brief(days, settings("study", "sleep"), TODAY)
    assert brief["sentences"][0].startswith("Sleep")
    assert all(f["area_id"] != "study" for f in brief["facts"])


# (c) all-gap week

def test_all_gap_week_asks_for_first_log():
    brief = build_brief(week(), settings("sleep", "study"), TODAY)
    assert brief == {"sentences": [FIRST_BRIEF], "facts": []}


def test_no_days_at_all_asks_for_first_log():
    assert build_brief([], settings("sleep"), TODAY) == {"sentences": [FIRST_BRIEF], "facts": []}


# (d) safety line

def test_very_low_sleep_adds_doctor_sentence_without_medical_advice():
    days = week(sleep_hours=[4.5] * 7)
    brief = build_brief(days, settings("sleep"), TODAY)
    text = " ".join(brief["sentences"]).lower()
    assert "talk to a doctor" in text
    for word in ["diet", "dose", "medication"]:
        assert word not in text


def test_normal_low_sleep_has_no_doctor_sentence():
    days = week(sleep_hours=[6] * 7)
    text = " ".join(build_brief(days, settings("sleep"), TODAY)["sentences"]).lower()
    assert "doctor" not in text


def test_doctor_sentence_appears_even_when_another_area_is_further_behind():
    days = week(sleep_hours=[4.8] * 7, study_hours=[0.1] * 7)
    brief = build_brief(days, settings("sleep", "study"), TODAY)
    assert brief["sentences"][0].startswith("Study")
    assert any("talk to a doctor" in s for s in brief["sentences"])


# (e) disabled modules and dates outside the window

def test_disabled_modules_never_appear():
    days = week(sleep_hours=[8] * 7, study_hours=[0] * 7)  # study terrible but disabled
    brief = build_brief(days, settings("sleep"), TODAY)
    assert all("Study" not in s for s in brief["sentences"])
    assert {f["area_id"] for f in brief["facts"]} == {"sleep"}


def test_days_outside_the_window_are_ignored():
    old = normalize_day({"sleep_hours": 2}, "2026-10-14")
    future = normalize_day({"sleep_hours": 2}, "2026-10-22")
    days = [old, *week(sleep_hours=[8] * 7), future]
    brief = build_brief(days, settings("sleep"), TODAY)
    assert brief["facts"][0]["value"] == 8


# (f) sentence count, pattern and action

def test_three_to_four_sentences_when_data_exists():
    cases = [
        week(sleep_hours=[6] * 7),
        week(sleep_hours=[None] * 6 + [6]),
        week(sleep_hours=[4] * 7),
        week(sleep_hours=[8] * 7),
    ]
    for days in cases:
        assert 3 <= len(build_brief(days, settings("sleep"), TODAY)["sentences"]) <= 4


def test_pattern_names_the_weakest_day():
    # the window starts on 2026-10-15, a Thursday
    days = week(sleep_hours=[5.5, 7, 7, 7, 7, 7, 7])
    brief = build_brief(days, settings("sleep"), TODAY)
    assert brief["sentences"][1] == "Lowest was Thursday (5.5 h)."


def test_pattern_for_a_limit_names_the_highest_day():
    days = week(work_hours=[10, 6, 6, 6, 6, 6, 6])
    brief = build_brief(days, work_limit(40), TODAY)
    assert brief["sentences"][1] == "Highest was Thursday (10 h)."


def test_fewer_than_four_points_has_no_weakest_day():
    days = week(sleep_hours=[None, None, None, None, 5, 6, 6])
    brief = build_brief(days, settings("sleep"), TODAY)
    assert "Lowest" not in brief["sentences"][1]
    assert brief["sentences"][1] == "Log Sleep on more days to see a pattern."


def test_action_is_the_areas_short_suggestion():
    days = week(sleep_hours=[6] * 7)
    brief = build_brief(days, settings("sleep"), TODAY)
    assert brief["sentences"][2] == offer(AREAS[0].suggestion, "sleep", "up", "supportive")


# (g) every number shown is in facts

def test_every_number_in_the_sentences_is_in_facts():
    cases = [
        (week(sleep_hours=[6, 6.5, 6.5, 6.4, 6.4, 6.5, 6.5], study_hours=[2] * 7), settings("sleep", "study")),
        (week(work_hours=[10, 6, 6, 6, 6, 6, 6]), work_limit(40)),
        (week(study_hours=[1, 1.5, None, 2, 0, 0.5, 1]), settings("study")),
        (week(sleep_hours=[4.5] * 7), settings("sleep")),
        (week(work_hours=[3] * 7), settings("work")),
        (week(work_hours=[3] * 7), settings("work").model_copy(
            update={"work": WorkProfile(derailers=["procrastination"])})),
        # Study is the focus and has a dated goal: "Exam is in 12 days." (deadline fact)
        (week(study_hours=[1] * 7), settings("study").model_copy(
            update={"study_goals": [StudyGoal(name="Exam", date="2026-11-02")]})),
        # Study is not the focus: the deadline line is added after the tip.
        (week(sleep_hours=[5.5] * 7, study_hours=[3] * 7), settings("sleep", "study").model_copy(
            update={"study_goals": [StudyGoal(name="Exam", date="2026-11-02")]})),
    ]
    for days, s in cases:
        brief = build_brief(days, s, TODAY)
        known = {n for f in brief["facts"] for n in (f.get("value"), f.get("target"), f.get("days_left"))}
        for sentence in measured_sentences(brief):
            for n in numbers_in(sentence.replace("in the last 7 days", "")):
                assert n in known, (sentence, brief["facts"])


def test_facts_list_every_enabled_area_with_data():
    days = week(sleep_hours=[8] * 7, study_hours=[2] * 7)
    brief = build_brief(days, settings("sleep", "study"), TODAY)
    summary = [f for f in brief["facts"] if "date" not in f]
    assert summary == [
        {"area_id": "sleep", "value": 8, "target": 7.5, "mode": "up"},
        {"area_id": "study", "value": 14, "target": 12, "mode": "up"},
    ]


def test_custom_targets_are_used():
    s = settings("sleep").model_copy()
    s.targets[0].target = 6
    brief = build_brief(week(sleep_hours=[6.5] * 7), s, TODAY)
    assert "on course" in brief["sentences"][0].lower()


# (h) plain hyphens only

def test_no_em_or_en_dashes():
    cases = [
        week(sleep_hours=[6] * 7),
        week(sleep_hours=[4] * 7),
        week(sleep_hours=[8] * 7),
        week(work_hours=[10, 6, 6, 6, 6, 6, 6]),
        week(),
    ]
    for days in cases:
        for s in [settings("sleep"), work_limit(40)]:
            text = " ".join(build_brief(days, s, TODAY)["sentences"])
            assert "—" not in text and "–" not in text


# (i) bedtime line, for people with a sleep schedule

LATE_WEEK = ["22:30", "23:15", None, "22:50", "23:05", "22:40", "00:10"]  # 3 of 6 late; 22:50 is within 30 min


def with_schedule(*modules: str, bedtime: str = "22:30") -> Settings:
    s = settings(*modules)
    return check_settings(s.model_copy(update={"sleep_schedule": SleepSchedule(bedtime=bedtime, wake_time="06:30")}))


def nights(bedtimes: list[str | None], **series) -> list[dict]:
    """A week with these bedtimes, each night ending at 06:30."""
    wakes = [None if b is None else "06:30" for b in bedtimes]
    return week(bedtime=bedtimes, wake_time=wakes, **series)


def test_bedtime_line_counts_late_nights():
    brief = build_brief(nights(LATE_WEEK), with_schedule("sleep"), TODAY)
    assert "Late for your 22:30 bedtime on 3 of 6 nights." in brief["sentences"]


def test_bedtime_line_all_on_time():
    brief = build_brief(nights(["22:30", "22:45", "22:20", "23:00", None, "22:30", "22:35"]), with_schedule("sleep"), TODAY)
    assert "On time for your 22:30 bedtime on all 6 nights." in brief["sentences"]


def test_no_bedtime_line_under_four_nights():
    brief = build_brief(nights([None, None, None, None, "23:30", "23:30", "23:30"]), with_schedule("sleep"), TODAY)
    assert not any(s.startswith("In bed") for s in brief["sentences"])


def test_no_bedtime_line_without_schedule():
    brief = build_brief(nights(LATE_WEEK), settings("sleep"), TODAY)
    assert not any(s.startswith("In bed") for s in brief["sentences"])


def test_bedtime_line_replaces_pattern_when_sleep_is_focus():
    brief = build_brief(nights(LATE_WEEK), with_schedule("sleep"), TODAY)
    assert brief["sentences"][0].startswith("Sleep")
    assert brief["sentences"][1] == "Late for your 22:30 bedtime on 3 of 6 nights."
    assert not any("date" in f for f in brief["facts"])


def test_bedtime_line_after_action_when_other_area_is_focus():
    brief = build_brief(nights(LATE_WEEK, study_hours=[0.5] * 7), with_schedule("sleep", "study"), TODAY)
    assert brief["sentences"][0].startswith("Study")
    assert brief["sentences"][3] == "Late for your 22:30 bedtime on 3 of 6 nights."
    assert len(brief["sentences"]) == 4


def test_brief_never_exceeds_four_sentences():
    # Under 5 hours a night and study further behind: the low-sleep warning wins the last place.
    late = ["02:00"] * 7
    brief = build_brief(nights(late, study_hours=[0] * 7), with_schedule("sleep", "study"), TODAY)
    assert brief["sentences"][0].startswith("Study")
    assert len(brief["sentences"]) == 4
    assert brief["sentences"][-1] == LOW_SLEEP_LINE
    assert not any(f.get("kind") == "bedtime" for f in brief["facts"])


def test_bedtime_line_numbers_are_in_the_facts():
    brief = build_brief(nights(LATE_WEEK), with_schedule("sleep"), TODAY)
    fact = next(f for f in brief["facts"] if f.get("kind") == "bedtime")
    assert fact == {"area_id": "sleep", "kind": "bedtime", "value": 3, "nights": 6, "bedtime": "22:30"}


# (j) study line, for people with dated study goals

def with_goals(s: Settings, *goals: tuple[str, str | None]) -> Settings:
    return s.model_copy(update={"study_goals": [StudyGoal(name=n, date=d) for n, d in goals]})


def deadline_facts(brief: dict) -> list[dict]:
    return [f for f in brief["facts"] if f.get("kind") == "deadline"]


def test_study_line_replaces_pattern_when_study_is_focus():
    brief = build_brief(week(study_hours=[1] * 7), with_goals(settings("study"), ("Exam", "2026-11-02")), TODAY)
    assert brief["sentences"][0].startswith("Study")
    assert brief["sentences"][1] == "Exam is in 12 days."
    assert len(brief["sentences"]) == 3
    assert not any(s.startswith("Lowest") for s in brief["sentences"])
    assert deadline_facts(brief) == [{"area_id": "study", "kind": "deadline", "name": "Exam",
                                      "date": "2026-11-02", "days_left": 12}]


def three_areas(goal_date: str) -> tuple[list[dict], Settings]:
    """Work furthest behind, sleep on a schedule with late nights, study on track."""
    days = nights(LATE_WEEK, study_hours=[2] * 7, work_hours=[0.5] * 7)
    return days, with_goals(with_schedule("sleep", "study", "work"), ("Exam", goal_date))


def test_upcoming_study_line_beats_bedtime_line():
    brief = build_brief(*three_areas("2026-11-02"), TODAY)
    assert brief["sentences"][0].startswith("Work")
    assert brief["sentences"][3] == "Exam is in 12 days."
    assert not any(s.startswith("In bed") for s in brief["sentences"])
    assert not any(f.get("kind") == "bedtime" for f in brief["facts"])


def test_bedtime_line_beats_passed_study_line():
    brief = build_brief(*three_areas("2026-10-19"), TODAY)
    assert brief["sentences"][3] == "Late for your 22:30 bedtime on 3 of 6 nights."
    assert deadline_facts(brief) == []


def test_low_sleep_warning_beats_study_line():
    days = nights(["02:00"] * 7, study_hours=[2] * 7)
    s = with_goals(with_schedule("sleep", "study"), ("Exam", "2026-11-02"))
    brief = build_brief(days, s, TODAY)
    assert brief["sentences"][0].startswith("Sleep")
    assert brief["sentences"][-1] == LOW_SLEEP_LINE
    assert not any("Exam" in s for s in brief["sentences"])
    assert deadline_facts(brief) == []


def test_passed_study_line_fills_free_slot():
    days = week(study_hours=[2] * 7, work_hours=[0.5] * 7)
    brief = build_brief(days, with_goals(settings("study", "work"), ("Exam", "2026-10-18")), TODAY)
    assert brief["sentences"][0].startswith("Work")
    assert brief["sentences"][3] == "The date for Exam has passed."
    assert deadline_facts(brief)[0]["days_left"] == -3


def test_no_study_line_without_study_module():
    brief = build_brief(week(work_hours=[0.5] * 7), with_goals(settings("work"), ("Exam", "2026-11-02")), TODAY)
    assert deadline_facts(brief) == []


def test_no_study_line_when_nothing_logged():
    brief = build_brief(week(), with_goals(settings("study"), ("Exam", "2026-11-02")), TODAY)
    assert brief["sentences"] == [FIRST_BRIEF]


def test_brief_never_over_four_sentences_with_study():
    cases = [
        three_areas("2026-11-02"),
        three_areas("2026-10-19"),
        (nights(["02:00"] * 7, study_hours=[2] * 7, work_hours=[0.5] * 7),
         with_goals(with_schedule("sleep", "study", "work"), ("Exam", "2026-11-02"))),
        (week(study_hours=[1] * 7), with_goals(settings("study"), ("Exam", "2026-11-02"))),
    ]
    for days, s in cases:
        assert len(build_brief(days, s, TODAY)["sentences"]) <= 4


# --- Work tip from the profile ---

def test_work_tip_replaces_the_fixed_suggestion():
    s = settings("work").model_copy(update={"work": WorkProfile(derailers=["procrastination"], focus="morning")})
    brief = build_brief(week(work_hours=[3] * 7), s, TODAY)
    assert brief["sentences"][2] == offer("Spend 10 minutes in the morning on the task you've been putting off.", "work", "up", "supportive")


def test_work_focus_with_empty_profile_gives_the_general_tip():
    brief = build_brief(week(work_hours=[1] * 7), settings("work"), TODAY)
    assert brief["sentences"][0].startswith("Work")
    assert brief["sentences"][2] == offer("Block 30 minutes today for your most urgent task.", "work", "up", "supportive")


def test_work_limit_gives_the_stop_tip():
    brief = build_brief(week(work_hours=[10] * 7), work_limit(40), TODAY)
    assert brief["sentences"][0].startswith("Work")
    assert brief["sentences"][2] == offer(STOP_TIP, "work", "limit", "supportive")


def test_work_tip_only_when_work_is_the_focus():
    s = settings("sleep", "work").model_copy(update={"work": WorkProfile(derailers=["procrastination"])})
    brief = build_brief(week(sleep_hours=[4] * 7, work_hours=[8] * 7), s, TODAY)
    assert brief["sentences"][0].startswith("Sleep")
    assert not any(t in brief["sentences"] for t in ALL_WORK_TIPS)


# --- tone: what happened, an offer, a gentle limit; never "behind" ---

def test_supportive_brief_offers_with_a_gentle_limit():
    brief = build_brief(week(study_hours=[1] * 7), settings("study"), TODAY)
    assert brief["sentences"][0] == "Study is furthest from its target: 7 h in the last 7 days against 12 h."
    assert brief["sentences"][2] == ("If it feels right, do one 30-minute study block on your nearest deadline, "
                                     "but there's no need to make up the whole week today.")


def test_direct_brief_says_the_gap_and_the_tip_plainly():
    direct = settings("study").model_copy(update={"tone": "direct"})
    brief = build_brief(week(study_hours=[1] * 7), direct, TODAY)
    assert brief["sentences"][0] == "Study: 7 h in the last 7 days against 12 h, 5 h short."
    assert brief["sentences"][2] == AREAS[1].suggestion


def test_a_limit_is_over_not_behind():
    days = week(work_hours=[8] * 7)
    supportive = build_brief(days, work_limit(40), TODAY)["sentences"]
    direct = build_brief(days, work_limit(40).model_copy(update={"tone": "direct"}), TODAY)["sentences"]
    assert supportive[0] == "Work is furthest over its limit: 56 h in the last 7 days against 40 h."
    assert supportive[2].endswith("but stopping on time matters more than finishing the list.")
    assert direct[0] == "Work: 56 h in the last 7 days against 40 h, 16 h over."


def test_no_tone_says_behind():
    cases = [week(sleep_hours=[5] * 7, study_hours=[0.5] * 7), week(work_hours=[9] * 7)]
    for days in cases:
        for tone in ("supportive", "direct"):
            for s in (settings("sleep", "study"), work_limit(40)):
                text = " ".join(build_brief(days, s.model_copy(update={"tone": tone}), TODAY)["sentences"])
                assert "behind" not in text.lower()
