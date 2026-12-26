from app.areas import AREAS, last_n_dates
from app.brief import LOW_SLEEP_LINE, build_brief
from app.models import Settings, SleepSchedule, StudyGoal, WorkProfile, normalize_day
from app.settings_rules import apply_onboarding, check_settings
from app.work import ALL_WORK_TIPS, STOP_TIP

TODAY = "2026-10-21"  # a Wednesday
FIRST_BRIEF = "Log today's numbers to get your first brief."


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


# (a) furthest-behind area is the action, with its number in facts

def test_sleep_behind_is_the_action_and_its_average_in_facts():
    days = week(
        sleep_hours=[6, 6.5, 6.5, 6.4, 6.4, 6.5, 6.5],  # avg 6.4
        study_hours=[2] * 7,  # 14 of 12: on track
    )
    brief = build_brief(days, settings("sleep", "study"), TODAY)
    assert brief["action"] == AREAS[0].suggestion
    assert {"area_id": "sleep", "value": 6.4, "target": 7.5, "mode": "up"} in brief["facts"]


def test_largest_relative_gap_wins():
    days = week(
        sleep_hours=[7] * 7,  # 7% behind
        study_hours=[1] * 7,  # 7 of 12: 42% behind
    )
    brief = build_brief(days, settings("sleep", "study"), TODAY)
    assert brief["action"] == AREAS[1].suggestion
    assert {"area_id": "study", "value": 7, "target": 12, "mode": "up"} in brief["facts"]


def test_going_over_a_limit_is_behind():
    days = week(work_hours=[8] * 7)  # 56 h against a 40 h limit
    brief = build_brief(days, work_limit(40), TODAY)
    assert brief["action"] == STOP_TIP
    assert {"area_id": "work", "value": 56, "target": 40, "mode": "limit"} in brief["facts"]


# (b) gaps are excluded, never zero

def test_gaps_are_excluded_from_the_average():
    days = week(sleep_hours=[None, 6, None, 6, None, 6, None])
    brief = build_brief(days, settings("sleep"), TODAY)
    assert brief["facts"] == [{"area_id": "sleep", "value": 6, "target": 7.5, "mode": "up"}]


def test_area_with_no_data_is_not_behind():
    days = week(sleep_hours=[7] * 7)  # study has no data at all
    brief = build_brief(days, settings("study", "sleep"), TODAY)
    assert brief["action"] == AREAS[0].suggestion
    assert all(f["area_id"] != "study" for f in brief["facts"])


# (c) all-gap week

def test_all_gap_week_asks_for_first_log():
    brief = build_brief(week(), settings("sleep", "study"), TODAY)
    assert brief == {"action": FIRST_BRIEF, "limit": None, "warning": None, "facts": []}


def test_no_days_at_all_asks_for_first_log():
    assert build_brief([], settings("sleep"), TODAY) == {
        "action": FIRST_BRIEF, "limit": None, "warning": None, "facts": []}


def test_a_dated_goal_alone_is_still_the_first_brief():  # the page's Log button needs facts == []
    s = Settings(modules=["study"], study_goals=[{"name": "Exam", "date": "2026-12-27"}])
    assert build_brief([], s, "2026-12-23")["facts"] == []


# (d) safety line

def test_very_low_sleep_warns_without_medical_advice():
    brief = build_brief(week(sleep_hours=[4.5] * 7), settings("sleep"), TODAY)
    assert brief["warning"] == LOW_SLEEP_LINE
    for word in ["diet", "dose", "medication"]:
        assert word not in brief["warning"].lower()


def test_normal_low_sleep_has_no_warning():
    assert build_brief(week(sleep_hours=[6] * 7), settings("sleep"), TODAY)["warning"] is None


def test_warning_appears_even_when_another_area_is_further_behind():
    days = week(sleep_hours=[4.8] * 7, study_hours=[0.1] * 7)
    brief = build_brief(days, settings("sleep", "study"), TODAY)
    assert brief["action"] == AREAS[1].suggestion
    assert brief["warning"] == LOW_SLEEP_LINE


# (e) disabled modules and dates outside the window

def test_disabled_modules_never_appear():
    days = week(sleep_hours=[8] * 7, study_hours=[0] * 7)  # study terrible but disabled
    brief = build_brief(days, settings("sleep"), TODAY)
    assert brief["action"] == AREAS[0].suggestion
    assert {f["area_id"] for f in brief["facts"]} == {"sleep"}


def test_days_outside_the_window_are_ignored():
    old = normalize_day({"sleep_hours": 2}, "2026-10-14")
    future = normalize_day({"sleep_hours": 2}, "2026-10-22")
    days = [old, *week(sleep_hours=[8] * 7), future]
    brief = build_brief(days, settings("sleep"), TODAY)
    assert brief["facts"][0]["value"] == 8


# (f) one action, then a gentle limit in Supportive tone only

def test_supportive_brief_has_the_action_and_a_gentle_limit():
    cases = [
        (week(sleep_hours=[6] * 7), settings("sleep"), AREAS[0].suggestion,
         "Even 15 minutes earlier helps."),
        (week(sleep_hours=[7] * 7, study_hours=[1] * 7), settings("sleep", "study"), AREAS[1].suggestion,
         "No need to make up the whole week today."),
        (week(work_hours=[8] * 7), work_limit(40), STOP_TIP,
         "Stopping on time matters more than finishing the list."),
    ]
    for days, s, action, limit in cases:
        brief = build_brief(days, s, TODAY)
        assert brief["action"] == action
        assert brief["limit"] == limit


def test_direct_brief_has_the_action_and_no_limit():
    cases = [
        (week(sleep_hours=[6] * 7), settings("sleep"), AREAS[0].suggestion),
        (week(sleep_hours=[7] * 7, study_hours=[1] * 7), settings("sleep", "study"), AREAS[1].suggestion),
        (week(work_hours=[8] * 7), work_limit(40), STOP_TIP),
    ]
    for days, s, action in cases:
        brief = build_brief(days, s.model_copy(update={"tone": "direct"}), TODAY)
        assert brief["action"] == action
        assert brief["limit"] is None


# (g) every area's numbers are in facts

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
    assert brief["facts"] == [{"area_id": "sleep", "value": 6.5, "target": 6, "mode": "up"}]


# (h) plain hyphens only

def test_no_em_or_en_dashes():
    cases = [
        (week(sleep_hours=[6] * 7), settings("sleep")),
        (week(sleep_hours=[4] * 7), settings("sleep")),
        (week(sleep_hours=[8] * 7), settings("sleep")),
        (week(work_hours=[10, 6, 6, 6, 6, 6, 6]), work_limit(40)),
        (week(), settings("sleep")),
    ]
    for days, s in cases:
        brief = build_brief(days, s, TODAY)
        text = " ".join(filter(None, (brief["action"], brief["limit"], brief["warning"])))
        assert "—" not in text and "–" not in text


# (i) bedtime fact, for people with a sleep schedule

LATE_WEEK = ["22:30", "23:15", None, "22:50", "23:05", "22:40", "00:10"]  # 3 of 6 late; 22:50 is within 30 min


def with_schedule(*modules: str, bedtime: str = "22:30") -> Settings:
    s = settings(*modules)
    return check_settings(s.model_copy(update={"sleep_schedule": SleepSchedule(bedtime=bedtime, wake_time="06:30")}))


def nights(bedtimes: list[str | None], **series) -> list[dict]:
    """A week with these bedtimes, each night ending at 06:30."""
    wakes = [None if b is None else "06:30" for b in bedtimes]
    return week(bedtime=bedtimes, wake_time=wakes, **series)


def test_bedtime_fact_counts_late_nights():
    brief = build_brief(nights(LATE_WEEK), with_schedule("sleep"), TODAY)
    assert {"area_id": "sleep", "kind": "bedtime", "value": 3, "nights": 6, "bedtime": "22:30"} in brief["facts"]


def test_bedtime_fact_all_on_time():
    brief = build_brief(nights(["22:30", "22:45", "22:20", "23:00", None, "22:30", "22:35"]), with_schedule("sleep"), TODAY)
    assert {"area_id": "sleep", "kind": "bedtime", "value": 0, "nights": 6, "bedtime": "22:30"} in brief["facts"]


def test_no_bedtime_fact_under_four_nights():
    brief = build_brief(nights([None, None, None, None, "23:30", "23:30", "23:30"]), with_schedule("sleep"), TODAY)
    assert not any(f.get("kind") == "bedtime" for f in brief["facts"])


def test_no_bedtime_fact_without_schedule():
    brief = build_brief(nights(LATE_WEEK), settings("sleep"), TODAY)
    assert not any(f.get("kind") == "bedtime" for f in brief["facts"])


def test_bedtime_fact_is_included_when_another_area_is_focus():
    brief = build_brief(nights(LATE_WEEK, study_hours=[0.5] * 7), with_schedule("sleep", "study"), TODAY)
    assert brief["action"] == AREAS[1].suggestion
    assert any(f.get("kind") == "bedtime" for f in brief["facts"])


def test_low_sleep_warning_and_bedtime_fact_stay_when_study_is_focus():
    # Under 5 hours a night and study further behind: the warning and the bedtime fact still show.
    late = ["02:00"] * 7
    brief = build_brief(nights(late, study_hours=[0] * 7), with_schedule("sleep", "study"), TODAY)
    assert brief["action"] == AREAS[1].suggestion
    assert brief["warning"] == LOW_SLEEP_LINE
    assert any(f.get("kind") == "bedtime" for f in brief["facts"])


def test_bedtime_fact_numbers_are_in_the_facts():
    brief = build_brief(nights(LATE_WEEK), with_schedule("sleep"), TODAY)
    fact = next(f for f in brief["facts"] if f.get("kind") == "bedtime")
    assert fact == {"area_id": "sleep", "kind": "bedtime", "value": 3, "nights": 6, "bedtime": "22:30"}


# (j) study deadline fact, for people with dated study goals

def with_goals(s: Settings, *goals: tuple[str, str | None]) -> Settings:
    return s.model_copy(update={"study_goals": [StudyGoal(name=n, date=d) for n, d in goals]})


def deadline_facts(brief: dict) -> list[dict]:
    return [f for f in brief["facts"] if f.get("kind") == "deadline"]


def test_deadline_fact_is_included_when_study_is_focus():
    brief = build_brief(week(study_hours=[1] * 7), with_goals(settings("study"), ("Exam", "2026-11-02")), TODAY)
    assert brief["action"] == AREAS[1].suggestion
    assert deadline_facts(brief) == [{"area_id": "study", "kind": "deadline", "name": "Exam",
                                      "date": "2026-11-02", "days_left": 12}]


def three_areas(goal_date: str) -> tuple[list[dict], Settings]:
    """Work furthest behind, sleep on a schedule with late nights, study on track."""
    days = nights(LATE_WEEK, study_hours=[2] * 7, work_hours=[0.5] * 7)
    return days, with_goals(with_schedule("sleep", "study", "work"), ("Exam", goal_date))


def test_bedtime_and_deadline_facts_both_stay_when_another_area_is_focus():
    brief = build_brief(*three_areas("2026-11-02"), TODAY)
    assert brief["action"] == "Block 30 minutes today for your most urgent task."
    assert any(f.get("kind") == "bedtime" for f in brief["facts"])
    assert deadline_facts(brief) == [{"area_id": "study", "kind": "deadline", "name": "Exam",
                                      "date": "2026-11-02", "days_left": 12}]


def test_deadline_fact_for_passed_goal():
    days = week(study_hours=[2] * 7, work_hours=[0.5] * 7)
    brief = build_brief(days, with_goals(settings("study", "work"), ("Exam", "2026-10-18")), TODAY)
    assert deadline_facts(brief)[0]["days_left"] == -3


def test_no_deadline_fact_without_study_module():
    brief = build_brief(week(work_hours=[0.5] * 7), with_goals(settings("work"), ("Exam", "2026-11-02")), TODAY)
    assert deadline_facts(brief) == []


def test_no_deadline_fact_when_nothing_logged():
    brief = build_brief(week(), with_goals(settings("study"), ("Exam", "2026-11-02")), TODAY)
    assert brief == {"action": FIRST_BRIEF, "limit": None, "warning": None, "facts": []}


# --- Work tip from the profile ---

def test_work_tip_replaces_the_fixed_suggestion():
    s = settings("work").model_copy(update={"work": WorkProfile(derailers=["procrastination"], focus="morning")})
    brief = build_brief(week(work_hours=[3] * 7), s, TODAY)
    assert brief["action"] == "Spend 10 minutes in the morning on the task you've been putting off."


def test_work_focus_with_empty_profile_gives_the_general_tip():
    brief = build_brief(week(work_hours=[1] * 7), settings("work"), TODAY)
    assert brief["action"] == "Block 30 minutes today for your most urgent task."


def test_work_limit_gives_the_stop_tip():
    brief = build_brief(week(work_hours=[10] * 7), work_limit(40), TODAY)
    assert brief["action"] == STOP_TIP


def test_work_tip_only_when_work_is_the_focus():
    s = settings("sleep", "work").model_copy(update={"work": WorkProfile(derailers=["procrastination"])})
    brief = build_brief(week(sleep_hours=[4] * 7, work_hours=[8] * 7), s, TODAY)
    assert brief["action"] == AREAS[0].suggestion
    assert brief["action"] not in ALL_WORK_TIPS


def test_no_tone_says_behind():
    cases = [week(sleep_hours=[5] * 7, study_hours=[0.5] * 7), week(work_hours=[9] * 7)]
    for days in cases:
        for tone in ("supportive", "direct"):
            for s in (settings("sleep", "study"), work_limit(40)):
                brief = build_brief(days, s.model_copy(update={"tone": tone}), TODAY)
                text = " ".join(filter(None, (brief["action"], brief["limit"], brief["warning"])))
                assert "behind" not in text.lower()


# --- the area to improve first ---

def test_improve_first_leads_while_it_is_behind():
    days = week(sleep_hours=[7] * 7, study_hours=[0.5] * 7)  # study is much further behind
    s = settings("sleep", "study")
    assert build_brief(days, s, TODAY)["action"] == AREAS[1].suggestion
    s.improve_first = "sleep"
    assert build_brief(days, s, TODAY)["action"] == AREAS[0].suggestion


def test_improve_first_steps_aside_on_target_unlogged_or_off():
    s = settings("sleep", "study")
    s.improve_first = "sleep"
    for sleep in ([8] * 7, [None] * 7):
        assert build_brief(week(sleep_hours=sleep, study_hours=[0.5] * 7), s, TODAY)["action"] == AREAS[1].suggestion
    s.improve_first = "work"  # not one of the modules
    assert build_brief(week(sleep_hours=[8] * 7, study_hours=[0.5] * 7), s, TODAY)["action"] == AREAS[1].suggestion


def test_improve_first_on_a_limit_leads_only_past_it():
    s = settings("sleep", "work")
    s.improve_first = "work"
    s.targets = [t.model_copy(update={"mode": "limit"}) if t.area_id == "work" else t for t in s.targets]
    under = build_brief(week(sleep_hours=[5] * 7, work_hours=[1] * 7), s, TODAY)
    over = build_brief(week(sleep_hours=[5] * 7, work_hours=[2.5] * 7), s, TODAY)
    assert under["action"] == AREAS[0].suggestion and over["action"] == STOP_TIP
