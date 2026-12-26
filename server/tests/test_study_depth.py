from datetime import date, timedelta

import pytest

from app.exam_plan import goal_plan, next_deadline, study_plan
from app.grades import standing
from app.models import Course, Settings, StudyGoal, Topic, normalize_day
from app.review import due_date, rate_in_goals, rate_topic, review_list
from app.study import renamed_goal
from app.study_hours import best_hours

TODAY = "2026-12-23"  # a Wednesday


def key(back: int) -> str:
    return (date.fromisoformat(TODAY) - timedelta(days=back)).isoformat()


def day(back: int, *sessions, **fields) -> dict:
    return normalize_day({**fields, "sessions": [
        {"id": f"s{back}{i}", "area": "study", "task": task, "minutes": minutes, "ended_at": end}
        for i, (task, minutes, end) in enumerate(sessions)]}, key(back))


def goal(**more) -> StudyGoal:
    return StudyGoal(**{"name": "Exam", "date": "2026-12-27", "hours": 10, **more})


# --- the exam plan ---

def test_the_hours_left_are_split_over_the_days_before_the_exam():
    # 10 h, 2 h done: 8 h over Wed to Sat, the exam's Sunday left out.
    got = goal_plan(goal(), [day(3, ("Exam", 120, "10:00"))], TODAY)
    assert (got["share"], got["left"], got["done"]) == (120, 120, 0)
    assert got["text"] == "Today: 2 h. The same each day until Sat 26 Dec gets you to 10 h."


def test_todays_sessions_count_down_the_share_without_moving_it():
    d = [day(3, ("Exam", 120, "10:00")), day(0, ("Exam", 50, "10:00"))]
    got = goal_plan(goal(), d, TODAY)
    assert (got["share"], got["left"]) == (120, 70)
    assert got["text"].startswith("Today: 50 min of 2 h done.")
    d[1] = day(0, ("Exam", 130, "10:00"))
    assert goal_plan(goal(), d, TODAY)["text"].startswith("Today's 2 h is done.")


def test_a_missed_day_is_spread_over_the_rest():
    # Yesterday's share was 8 h over 5 days: 1 h 40 min (rounded up). Nothing was done.
    got = goal_plan(goal(), [day(3, ("Exam", 120, "10:00"))], TODAY)
    assert got["note"] == "Replanned after yesterday: 20 min more each day."
    assert got["warning"] is None
    kept = [day(3, ("Exam", 120, "10:00")), day(1, ("Exam", 100, "10:00"))]
    assert goal_plan(goal(), kept, TODAY)["note"] is None


def test_a_goal_added_today_has_no_missed_day():
    assert goal_plan(goal(), [], TODAY)["note"] is None


def test_too_much_for_a_day_says_so():
    got = goal_plan(goal(hours=100), [], TODAY)
    assert got["warning"].startswith("That's over 6 h a day.")
    assert got["note"] is None


def test_a_rest_day_moves_the_share_on_unless_the_exam_is_tomorrow():
    got = goal_plan(goal(), [], TODAY, resting=True)
    assert got["share"] == 0 and got["text"] == "Rest day. 3 h 20 min a day from tomorrow gets you there."
    assert goal_plan(goal(date="2026-12-24"), [], TODAY, resting=True)["share"] == 600


def test_no_plan_without_a_date_to_come_and_hours():
    for g in (goal(date=None), goal(hours=None), goal(date="2026-12-01")):
        assert goal_plan(g, [], TODAY) is None
    done = goal_plan(goal(hours=1), [day(2, ("Exam", 60, "10:00"))], TODAY)
    assert done["finished"] and done["text"] == "All 1 h done."


def test_the_study_plan_adds_the_goals_up_soonest_first():
    s = Settings(modules=["study"], study_goals=[
        goal(name="Later", date="2027-01-02", hours=10), goal(), goal(name="Read", date=None)])
    got = study_plan(s, [day(0, ("Exam", 30, "10:00"))], TODAY)
    assert [p["name"] for p in got["items"]] == ["Exam", "Later"]
    assert got["share"] == 150 + 60 and got["left"] == 120 + 60
    assert study_plan(s.model_copy(update={"modules": ["work"]}), [], TODAY) is None


def test_next_deadline_only_when_the_plan_gives_it_no_share_today():
    s = Settings(modules=["study"], study_goals=[{"name": "Exam", "date": "2026-12-27"}])
    assert next_deadline(s, None, "2026-12-23") == {"name": "Exam", "days_left": 4}
    assert next_deadline(s, {"items": [{"name": "Exam", "share": 35}]}, "2026-12-23") is None
    assert next_deadline(s, {"items": [{"name": "Exam", "share": 0}]}, "2026-12-23") == {"name": "Exam", "days_left": 4}
    assert next_deadline(s, None, "2026-12-28") is None


# --- renaming a goal ---

def test_only_a_plain_rename_carries_the_sessions_over():
    a, b = StudyGoal(name="A"), StudyGoal(name="B")
    assert renamed_goal([a, b], [a, StudyGoal(name="C")]) == ("B", "C")
    assert renamed_goal([a, b], [b, a]) is None            # swapped
    assert renamed_goal([a, b], [a]) is None               # removed
    assert renamed_goal([a, b], [a, StudyGoal(name="A")]) is None


# --- spaced review ---

def test_ratings_move_a_topic_along_1_3_7_and_14_days():
    t = Topic(text="Trees")
    for back, rating, step in [(30, "ok", 0), (29, "ok", 1), (26, "ok", 2), (19, "ok", 3), (5, "ok", 3)]:
        t = rate_topic(t, rating, key(back))
        assert t.step == step
    assert due_date(t, None) == "2027-01-01"  # 14 days after key(5)


def test_weak_starts_over_and_strong_skips_a_step():
    t = Topic(text="Trees", step=2, last=key(7), rating="ok")
    assert rate_topic(t, "weak", TODAY).step == 0
    assert rate_topic(t, "strong", TODAY).step == 3
    assert rate_topic(Topic(text="New"), "strong", TODAY).step == 1


def test_rating_again_the_same_day_replaces_the_first():
    t = rate_topic(Topic(text="Trees", step=1, last=key(3), rating="ok"), "strong", TODAY)
    assert t.step == 3
    assert rate_topic(t, "weak", TODAY).step == 0
    assert rate_topic(rate_topic(t, "weak", TODAY), "ok", TODAY).step == 2
    with pytest.raises(ValueError):
        rate_topic(t, "great", TODAY)


def test_nothing_comes_back_after_the_exam():
    t = Topic(text="Trees", step=3, last=TODAY, rating="strong")
    assert due_date(t, "2026-12-27") == "2026-12-26"
    assert due_date(t, "2026-12-24") == "2027-01-06"  # the eve is today: too late for one more


def test_review_list_puts_weak_first_and_holds_back_new_topics():
    topics = [Topic(text="Ok", step=0, last=key(4), rating="ok"), Topic(text="Weak", step=0, last=key(1), rating="weak"),
              Topic(text="Later", step=2, last=key(1), rating="ok"),
              Topic(text="Done", step=0, last=TODAY, rating="ok"),
              *[Topic(text=f"New {i}") for i in range(7)]]
    got = review_list([goal(topics=topics), goal(name="Past", date="2026-12-01", topics=[Topic(text="Gone")])], TODAY)
    assert [r["topic"] for r in got["due"]] == ["Weak", "Ok", "New 0", "New 1", "New 2", "New 3"]
    assert got["waiting"] == 3  # Done was new today, so only 4 more new ones are offered
    assert [(r["topic"], r["back"]) for r in got["done"]] == [("Done", "tomorrow")]
    assert got["total"] == 11


def test_review_list_says_when_the_next_one_is():
    got = review_list([goal(topics=[Topic(text="Trees", step=1, last=key(1), rating="ok")])], TODAY)
    assert got["due"] == [] and got["next"] == "in 2 days"
    assert review_list([goal()], TODAY) is None


def test_rating_a_topic_that_is_gone_raises():
    goals = [goal(topics=[Topic(text="Trees")])]
    assert rate_in_goals(goals, "Exam", "Trees", "ok", TODAY)[0].topics[0].last == TODAY
    with pytest.raises(LookupError):
        rate_in_goals(goals, "Exam", "Graphs", "ok", TODAY)


# --- grades ---

def course(*parts, target=70) -> Course:
    return Course(name="Maths", target=target, parts=[
        {"name": n, "weight": w, "mark": m} for n, w, m in parts])


def test_what_the_exam_needs():
    got = standing(course(("Coursework", 40, 60), ("Exam", 60, None)))
    assert got["standing"] == 60 and got["secured"] == 24 and got["state"] == "open"
    assert got["needed"] == 76.7  # rounded up: 76.6 would land just under
    assert got["text"] == "You need 76.7% on Exam to finish on 70%."


def test_several_parts_left_need_an_average():
    got = standing(course(("CW1", 20, 70), ("CW2", 20, None), ("Exam", 60, None)))
    assert got["text"] == "You need an average of 70% on CW2 and Exam to finish on 70%."


def test_safe_out_of_reach_and_final():
    assert standing(course(("CW", 50, 90), ("Exam", 50, None), target=40))["state"] == "reached"
    out = standing(course(("CW", 60, 30), ("Exam", 40, None)))
    assert out["state"] == "out" and "would give 58%" in out["text"]
    final = standing(course(("CW", 40, 60), ("Exam", 60, 70)))
    assert final["text"] == "Final grade 66%, 4 points under your 70% target."


def test_weights_not_listed_yet_are_still_to_play_for():
    got = standing(course(("CW", 40, 70)))
    assert got["missing"] == 60 and got["text"] == "You need 70% on the parts not listed yet to finish on 70%."
    with pytest.raises(ValueError, match="can't pass 100%"):
        course(("CW", 60, None), ("Exam", 60, None))


# --- best hours ---

def test_best_hours_wait_for_ten_sessions():
    got = best_hours([day(1, ("Exam", 25, "10:00"))], TODAY)
    assert got == {"locked": True, "text": "1 of 10 study sessions so far. Your best hours show up here after that."}


def test_best_hours_block_early_starts_and_length():
    d = [day(b, ("Exam", 50, "10:00"), ("Exam", 50, "11:00")) for b in range(1, 6)]
    d += [day(b, ("Exam", 25, "20:00")) for b in range(6, 10)]
    got = best_hours(d, TODAY)
    assert got["best"] == {"start": "09:00", "end": "11:00"} and got["sessions"] == 14
    assert got["rows"] == [
        {"label": "Strongest hours", "value": "09:00 to 11:00", "note": "83% of study time"},
        {"label": "Start before noon", "value": "1 h 40 min a day", "note": "25 min when you start later"},
        {"label": "Usual session", "value": "26 to 50 min", "note": "83% of study time"}]


def test_best_hours_rows_leave_out_the_early_comparison_when_there_is_none():
    d = [day(b, ("Exam", 50, "10:00"), ("Exam", 50, "11:00")) for b in range(1, 6)]
    got = best_hours(d, TODAY)
    assert [r["label"] for r in got["rows"]] == ["Strongest hours", "Usual session"]
