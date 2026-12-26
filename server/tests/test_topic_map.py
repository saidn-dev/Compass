from datetime import date, timedelta

from app.models import StudyGoal, Topic
from app.review import NEW_A_DAY, review_list, topic_map

TODAY = "2026-12-23"


def key(back: int) -> str:
    return (date.fromisoformat(TODAY) - timedelta(days=back)).isoformat()


def rated(text: str, rating: str = "ok", ago: int = 3, step: int = 1) -> Topic:
    return Topic(text=text, step=step, last=key(ago), rating=rating, before=0)


def goal(name: str = "Exam", *topics: Topic, **more) -> StudyGoal:
    return StudyGoal(name=name, topics=list(topics), **more)


def only(found: dict) -> dict:
    return found["goals"][0]["topics"][0]


def test_no_topics_at_all_is_none():
    assert topic_map([], TODAY) is None
    assert topic_map([goal("Exam")], TODAY) is None


def test_a_new_topic():
    got = topic_map([goal("Exam", Topic(text="A"))], TODAY)
    assert only(got) == {"topic": "A", "rating": None, "step": 0, "new": True, "due": True, "said": "New"}
    assert got["next"] == {"goal": "Exam", "topic": "A"}


def test_a_new_topic_past_todays_five_is_on_its_way():
    topics = [Topic(text=f"T{i}") for i in range(NEW_A_DAY + 1)]
    last = topic_map([goal("Exam", *topics)], TODAY)["goals"][0]["topics"][-1]
    assert (last["new"], last["due"], last["said"]) == (True, False, "New, on its way")


def test_a_due_topic_and_one_still_waiting():
    got = topic_map([goal("Exam", rated("Soon", ago=1), rated("Due", "weak", ago=9, step=0))], TODAY)
    soon, due = got["goals"][0]["topics"]  # in the order typed, not the order due
    assert (soon["due"], soon["said"]) == (False, "Back in 2 days")
    assert (due["due"], due["said"], due["rating"], due["step"]) == (True, "Due today", "weak", 0)
    assert got["next"] == {"goal": "Exam", "topic": "Due"}


def test_rated_today_is_not_due_and_says_when_it_comes_back():
    got = topic_map([goal("Exam", rated("A", "weak", ago=0, step=0))], TODAY)
    assert (only(got)["due"], only(got)["new"], only(got)["said"]) == (False, False, "Back tomorrow")
    assert got["next"] is None


def test_a_goal_that_is_over_is_left_out():
    over = goal("Old", rated("Gone", ago=20), date=key(1))
    got = topic_map([over, goal("Exam", rated("A", "strong", ago=20))], TODAY)
    assert [g["goal"] for g in got["goals"]] == ["Exam"]
    assert got["next"] == {"goal": "Exam", "topic": "A"}
    assert topic_map([over], TODAY) is None


def test_next_is_the_first_row_of_the_review_list():
    goals = [goal("One", rated("Ok one", ago=5)), goal("Two", rated("Weak one", "weak", ago=4, step=0))]
    first = review_list(goals, TODAY)["due"][0]
    assert topic_map(goals, TODAY)["next"] == {"goal": first["goal"], "topic": first["topic"]}
    assert first["topic"] == "Weak one"


def test_counts_of_strong_topics_and_goals_without_topics():
    got = topic_map([goal("Exam", rated("A", "strong"), rated("B"), Topic(text="C")), goal("Empty"),
                     goal("Past", date=key(1))], TODAY)
    assert (got["goals"][0]["strong"], got["goals"][0]["total"], got["without"]) == (1, 3, 1)
