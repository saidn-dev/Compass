"""Spaced review: topics under a study goal that come back after 1, 3, 7 and 14 days.

Rating a topic decides when it returns. Weak starts over at 1 day, Ok moves one step on and
Strong two. Nothing is put off past the exam: a topic due after it comes back the day before.
"""
from datetime import date, timedelta

from app.models import StudyGoal, Topic

INTERVALS = (1, 3, 7, 14)
NEW_A_DAY = 5  # topics never rated before that are offered in one day
MOVES = {"weak": None, "ok": 1, "strong": 2}


def rate_topic(topic: Topic, rating: str, today: str) -> Topic:
    """The topic after a rating today. Rating it again the same day replaces the first one."""
    if rating not in MOVES:
        raise ValueError("Rate a topic weak, ok or strong.")
    before = topic.before if topic.last == today else (topic.step if topic.last else -1)
    move = MOVES[rating]
    step = 0 if move is None else min(len(INTERVALS) - 1, before + move)
    return topic.model_copy(update={"step": step, "last": today, "rating": rating, "before": before})


def due_date(topic: Topic, goal_date: str | None) -> str | None:
    """The day a rated topic comes back, or None for one never rated."""
    if topic.last is None:
        return None
    last = date.fromisoformat(topic.last)
    due = last + timedelta(days=INTERVALS[topic.step])
    if goal_date:
        eve = date.fromisoformat(goal_date) - timedelta(days=1)
        if due > eve > last:
            due = eve
    return due.isoformat()


def _when(key: str, today: str) -> str:
    days = (date.fromisoformat(key) - date.fromisoformat(today)).days
    return "tomorrow" if days == 1 else f"in {days} days"


def review_list(goals: list[StudyGoal], today: str) -> dict | None:
    """What to review today, or None when no goal has topics.

    due: rated topics whose day has come (weak ones first, then the longest waiting), then up to
    5 new ones a day. done: what was rated today, with when it comes back. waiting: new topics
    left for later days. next: the next day something comes back, when nothing is due.
    A goal whose date has passed has nothing left to review.
    """
    due, new, done, later = [], [], [], []
    total = 0
    for goal in goals:
        if goal.date and goal.date < today:
            continue
        for topic in goal.topics:
            total += 1
            row = {"goal": goal.name, "topic": topic.text, "rating": topic.rating}
            back = due_date(topic, goal.date)
            if back is None:
                new.append({**row, "new": True})
            elif topic.last == today:
                done.append({**row, "new": topic.before == -1, "back": _when(back, today)})
                later.append(back)
            elif back <= today:
                due.append({**row, "new": False, "since": back})
            else:
                later.append(back)
    if not total:
        return None
    due.sort(key=lambda r: (r["rating"] != "weak", r["since"]))
    slots = max(0, NEW_A_DAY - sum(r["new"] for r in done))
    offered = due + new[:slots]
    return {"due": offered, "done": done, "waiting": len(new) - len(new[:slots]), "total": total,
            "next": _when(min(later), today) if later and not offered else None}


def rate_in_goals(goals: list[StudyGoal], goal_name: str, topic_text: str, rating: str, today: str) -> list[StudyGoal]:
    """The goals with one topic rated. Raises LookupError if there is no such topic."""
    found = False
    result = []
    for goal in goals:
        if goal.name == goal_name:
            topics = []
            for topic in goal.topics:
                if topic.text == topic_text and not found:
                    found = True
                    topic = rate_topic(topic, rating, today)
                topics.append(topic)
            goal = goal.model_copy(update={"topics": topics})
        result.append(goal)
    if not found:
        raise LookupError(topic_text)
    return result


def topic_map(goals: list[StudyGoal], today: str) -> dict | None:
    """Every topic of every goal, for the Study page's sky. None when no goal has topics.

    Topics keep the order they were typed in. next is the first one due today, and without
    counts the goals still ahead that have no topics. A goal whose date has passed is left out.
    """
    review = review_list(goals, today)
    if review is None:
        return None
    due = {(r["goal"], r["topic"]) for r in review["due"]}
    charted, without = [], 0
    for goal in goals:
        if goal.date and goal.date < today:
            continue
        if not goal.topics:
            without += 1
            continue
        topics = []
        for topic in goal.topics:
            new = topic.last is None
            is_due = (goal.name, topic.text) in due
            if is_due:
                said = "New" if new else "Due today"
            else:
                said = "New, on its way" if new else f"Back {_when(due_date(topic, goal.date), today)}"
            topics.append({"topic": topic.text, "rating": topic.rating, "step": topic.step,
                           "new": new, "due": is_due, "said": said})
        charted.append({"goal": goal.name, "strong": sum(t.rating == "strong" for t in goal.topics),
                        "total": len(topics), "topics": topics})
    first = review["due"][0] if review["due"] else None
    return {"goals": charted, "next": first and {"goal": first["goal"], "topic": first["topic"]},
            "without": without}
