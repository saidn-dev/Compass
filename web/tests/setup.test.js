// Tests for setup.js, run with: node --test "web/tests/*.test.js"
import test from "node:test";
import assert from "node:assert";
import * as setup from "../js/setup.js";
import {
  STEPS, setupSteps, stepAfter, stepBefore, resumeStep,
  asksImprove, improveChoice,
  DEFAULT_SLEEP, moveArc,
  weekHours, dayTotals,
  dayChanges, checkDay,
  GOAL_LIMITS, goalItems, canAdd, firstKind, checkGoalItem, goalsChanges,
  hoursChanges, checkHours,
  placeDraft, keepDraft, readDraft, dropDraft,
  lastNight,
  planRows, needsDates, firstAction, finishChanges,
  dayFit, asksFocus, weeklyNeed, freeStart, thingIdeas, isHabit,
} from "../js/setup.js";

// Deep-freeze so any change to an argument throws in strict mode.
function freeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) freeze(child);
  }
  return value;
}

const WORK = {
  kind: "employed",
  role: "Nurse",
  schedule: { days: [0, 1, 2, 3, 4], start: "09:00", end: "17:00" },
  hours_vary: false,
  focus: "morning",
  goal: "Finish the course",
  goal_steps: [{ text: "Read", done: false }],
  derailers: ["phone"],
  stop_reminder: true,
};

function settings(more = {}) {
  return {
    modules: ["sleep", "study", "work"],
    improve_first: null,
    onboarding_step: null,
    targets: [
      { area_id: "sleep", target: 8, mode: "up" },
      { area_id: "study", target: 10, mode: "up" },
      { area_id: "work", target: 40, mode: "limit" },
    ],
    sleep_schedule: { bedtime: "23:00", wake_time: "07:00", wind_down: true },
    work: { ...WORK, schedule: { ...WORK.schedule, days: [...WORK.schedule.days] }, goal_steps: [{ text: "Read", done: false }], derailers: ["phone"] },
    study_goals: [{ name: "Anatomy", date: "2027-01-15", hours: 20, steps: [], topics: [] }],
    goals: [{ name: "Run 5k", percent: 20, detail: "Slow" }],
    habits: [{ id: "h1", name: "Walk" }],
    commitments: [{ name: "Gym", days: [0, 2, 4], start: "18:00", end: "19:00" }],
    starting_point: { date: "2026-12-01", study_hours: 5, work_hours: 30 },
    ...more,
  };
}

const memoryStorage = () => {
  const data = new Map();
  return {
    data,
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
};

// --- 1. Screens ---

test("the six screens in order, with last night only for Sleep", () => {
  assert.deepStrictEqual(STEPS, ["focus", "assistant", "day", "goals", "last_night", "plan"]);
  assert.deepStrictEqual(setupSteps(["study"]), ["focus", "assistant", "day", "goals", "plan"]);
  assert.deepStrictEqual(setupSteps(["work"]), ["focus", "assistant", "day", "goals", "plan"]);
  assert.deepStrictEqual(setupSteps(["study", "work"]), ["focus", "assistant", "day", "goals", "plan"]);
  assert.deepStrictEqual(setupSteps(["sleep"]), STEPS);
  assert.deepStrictEqual(setupSteps(["sleep", "study"]), STEPS);
  assert.deepStrictEqual(setupSteps([]), ["focus", "assistant", "day", "goals", "plan"]);
  assert.deepStrictEqual(setupSteps(undefined), ["focus", "assistant", "day", "goals", "plan"]);
  assert.notStrictEqual(setupSteps(["sleep"]), STEPS);
});

test("neighbours step through the shown list and stop at both ends", () => {
  assert.strictEqual(stepAfter("focus", ["study"]), "assistant");
  assert.strictEqual(stepAfter("goals", ["study"]), "plan");
  assert.strictEqual(stepAfter("goals", ["sleep"]), "last_night");
  assert.strictEqual(stepAfter("last_night", ["sleep"]), "plan");
  assert.strictEqual(stepAfter("plan", ["sleep"]), null);
  assert.strictEqual(stepBefore("focus", ["sleep"]), null);
  assert.strictEqual(stepBefore("assistant", ["sleep"]), "focus");
  assert.strictEqual(stepBefore("last_night", ["sleep"]), "goals");
  assert.strictEqual(stepBefore("plan", ["sleep"]), "last_night");
  assert.strictEqual(stepBefore("plan", ["study"]), "goals");
  assert.strictEqual(stepAfter("last_night", ["study"]), null);
  assert.strictEqual(stepBefore("last_night", ["study"]), null);
});

test("resuming falls back to focus with no area or nothing saved, and to plan without Sleep", () => {
  assert.strictEqual(resumeStep(null, []), "focus");
  assert.strictEqual(resumeStep("goals", []), "focus");
  assert.strictEqual(resumeStep(null, ["sleep"]), "focus");
  assert.strictEqual(resumeStep(undefined, ["sleep", "study"]), "focus");
  assert.strictEqual(resumeStep("unknown", ["sleep"]), "focus");
  assert.strictEqual(resumeStep("goals", ["sleep"]), "goals");
  assert.strictEqual(resumeStep("last_night", ["sleep"]), "last_night");
  assert.strictEqual(resumeStep("last_night", ["sleep", "study"]), "last_night");
  assert.strictEqual(resumeStep("last_night", ["study"]), "plan");
  assert.strictEqual(resumeStep("last_night", ["study", "work"]), "plan");
  assert.strictEqual(resumeStep("plan", ["study"]), "plan");
});

// --- 2. Improve first ---

test("improve first is asked from two areas on, and only accepts one that is on", () => {
  assert.strictEqual(asksImprove([]), false);
  assert.strictEqual(asksImprove(["sleep"]), false);
  assert.strictEqual(asksImprove(["sleep", "work"]), true);
  assert.strictEqual(asksImprove(["study", "work"]), true);
  assert.strictEqual(asksImprove(["sleep", "study", "work"]), true);
  assert.strictEqual(improveChoice("work", ["sleep", "work"]), "work");
  assert.strictEqual(improveChoice("sleep", ["sleep", "study"]), "sleep");
  assert.strictEqual(improveChoice("sleep", ["sleep"]), null);
  assert.strictEqual(improveChoice("study", ["sleep", "work"]), null);
  assert.strictEqual(improveChoice(null, ["sleep", "study"]), null);
  assert.strictEqual(improveChoice("work", []), null);
});

// --- 3. The sleep arc ---

test("the default night is 23:00 to 07:00", () => {
  assert.deepStrictEqual(DEFAULT_SLEEP, { bedtime: "23:00", wake_time: "07:00" });
});

test("an end dragged past the other one stops 15 minutes from it, however far it goes on", () => {
  assert.deepStrictEqual(moveArc({ start: 0, end: 60 }, "end", 90), { start: 0, end: 90 });
  assert.deepStrictEqual(moveArc({ start: 0, end: 60 }, "end", 15), { start: 0, end: 15 });
  assert.deepStrictEqual(moveArc({ start: 0, end: 60 }, "end", 10), { start: 0, end: 15 });
  assert.deepStrictEqual(moveArc({ start: 0, end: 60 }, "end", 1430), { start: 0, end: 15 });
  assert.deepStrictEqual(moveArc({ start: 60, end: 120 }, "start", 90), { start: 90, end: 120 });
  assert.deepStrictEqual(moveArc({ start: 60, end: 120 }, "start", 110), { start: 105, end: 120 });
  assert.deepStrictEqual(moveArc({ start: 60, end: 120 }, "start", 250), { start: 105, end: 120 });
  assert.deepStrictEqual(moveArc({ start: 0, end: 100 }, "start", 101), { start: 85, end: 100 });
});

test("moving one end across midnight wraps on the ring", () => {
  assert.deepStrictEqual(moveArc({ start: 1380, end: 420 }, "end", 360), { start: 1380, end: 360 });
  assert.deepStrictEqual(moveArc({ start: 1380, end: 420 }, "end", 0), { start: 1380, end: 0 });
  assert.deepStrictEqual(moveArc({ start: 1380, end: 420 }, "start", 0), { start: 0, end: 420 });
  assert.deepStrictEqual(moveArc({ start: 1380, end: 420 }, "start", 400), { start: 400, end: 420 });
  assert.deepStrictEqual(moveArc({ start: 1380, end: 420 }, "start", 410), { start: 405, end: 420 });
  assert.deepStrictEqual(moveArc({ start: 1380, end: 420 }, "start", 430), { start: 405, end: 420 });
});

test("moving the whole arc keeps its length", () => {
  assert.deepStrictEqual(moveArc({ start: 1380, end: 420 }, "whole", 0), { start: 0, end: 480 });
  assert.deepStrictEqual(moveArc({ start: 1380, end: 420 }, "whole", 1500), { start: 60, end: 540 });
  assert.deepStrictEqual(moveArc({ start: 1380, end: 420 }, "whole", -60), { start: 1380, end: 420 });
  assert.deepStrictEqual(moveArc({ start: 60, end: 120 }, "other", 300), { start: 60, end: 120 });
});

// --- 4. Hours and the free day ---

test("week hours add each work day, past midnight too, to two decimals", () => {
  assert.strictEqual(weekHours({ days: [0, 1, 2, 3, 4], start: "09:00", end: "17:00" }), 40);
  assert.strictEqual(weekHours({ days: [4], start: "22:00", end: "06:00" }), 8);
  assert.strictEqual(weekHours({ days: [0, 1, 2], start: "09:00", end: "12:20" }), 10);
  assert.strictEqual(weekHours({ days: [0], start: "09:00", end: "09:10" }), 0.17);
  assert.strictEqual(weekHours({ days: [0, 1, 2, 3, 4, 5, 6], start: "10:00", end: "10:30" }), 3.5);
  assert.strictEqual(weekHours({ days: [], start: "09:00", end: "17:00" }), 0);
  assert.strictEqual(weekHours({ days: [0], start: "09:00", end: "09:00" }), 0);
});

test("a full day with sleep, work and one fixed time leaves the rest free", () => {
  const totals = dayTotals(freeze({
    sleep: { bedtime: "23:00", wake_time: "07:00" },
    work: { days: [0, 1, 2, 3, 4], start: "09:00", end: "17:00" },
    commitments: [{ name: "Gym", days: [0], start: "18:00", end: "19:00" }],
  }));
  // Monday loses 480 asleep + 480 work + 60 gym = 1020; Tue-Fri 960; Sat-Sun 480.
  // Sum 420 + 4*480 + 2*960 = 4260; average 608.57, nearest 5 is 610.
  assert.deepStrictEqual(totals, {
    sleepMinutes: 480,
    workHours: 40,
    freeMinutes: 610,
    byDay: [420, 480, 480, 480, 480, 960, 960],
  });
});

test("Sunday night work into Monday takes Monday's tail from the next day", () => {
  const totals = dayTotals(freeze({
    sleep: { bedtime: "23:00", wake_time: "07:00" },
    work: { days: [6], start: "22:00", end: "06:00" },
    commitments: [],
  }));
  // Sunday: asleep 00:00-07:00 (420) + work 22:00-24:00 (120, which covers bedtime) = 540 busy, 900 free.
  // Monday: work 00:00-06:00 sits inside sleep 00:00-07:00, so still 480 busy, 960 free.
  // Sum 6*960 + 900 = 6660; average 951.43, nearest 5 is 950.
  assert.deepStrictEqual(totals, {
    sleepMinutes: 480,
    workHours: 8,
    freeMinutes: 950,
    byDay: [960, 960, 960, 960, 960, 960, 900],
  });
});

test("overlapping sleep, work and commitments count once", () => {
  const totals = dayTotals(freeze({
    sleep: { bedtime: "23:00", wake_time: "07:00" },
    work: { days: [0], start: "22:00", end: "06:00" },
    commitments: [{ name: "On call", days: [0], start: "23:30", end: "00:30" }],
  }));
  // Monday: sleep 00:00-07:00 (420) + work 22:00-24:00 (120) covers the rest of sleep and the commitment.
  // Tuesday: sleep 00:00-07:00 (420) covers work's 00:00-06:00 tail and the commitment's 00:00-00:30 tail.
  assert.deepStrictEqual(totals, {
    sleepMinutes: 480,
    workHours: 8,
    freeMinutes: 950,
    byDay: [900, 960, 960, 960, 960, 960, 960],
  });
});

test("hours alone come off each day, and free time never drops below zero", () => {
  const light = dayTotals(freeze({
    sleep: { hours: 8 },
    work: { hours: 35 },
    commitments: [],
  }));
  // 8 h sleep = 480 and 35 h work = 300 a day, leaving 1440 - 480 - 300 = 660 every day.
  assert.deepStrictEqual(light, {
    sleepMinutes: 480,
    workHours: 35,
    freeMinutes: 660,
    byDay: [660, 660, 660, 660, 660, 660, 660],
  });

  const heavy = dayTotals(freeze({
    sleep: { hours: 40 / 60 },
    work: { hours: 40 },
    commitments: [],
  }));
  // 40 h a week is 2400/7 = 342.857 minutes a day, plus 40 minutes asleep: 1057.143 free, average 1057.14 -> 1055.
  assert.ok(heavy.byDay.every((m) => Math.abs(m - (1440 - 40 - 2400 / 7)) < 1e-9));
  assert.strictEqual(heavy.sleepMinutes, 40);
  assert.strictEqual(heavy.workHours, 40);
  assert.strictEqual(heavy.freeMinutes, 1055);

  const none = dayTotals(freeze({
    sleep: { hours: 7 },
    work: null,
    commitments: [],
  }));
  assert.deepStrictEqual(none, {
    sleepMinutes: 420,
    workHours: 0,
    freeMinutes: 1020,
    byDay: [1020, 1020, 1020, 1020, 1020, 1020, 1020],
  });

  const packed = dayTotals(freeze({
    sleep: { hours: 20 },
    work: { hours: 168 },
    commitments: [],
  }));
  assert.deepStrictEqual(packed.byDay, [0, 0, 0, 0, 0, 0, 0]);
  assert.strictEqual(packed.freeMinutes, 0);
  assert.strictEqual(packed.sleepMinutes, 1200);
  assert.strictEqual(packed.workHours, 168);
});

// --- 5. Your day ---

test("day changes save times, work, commitments and the next step, and keep untouched fields", () => {
  const base = settings({ sleep_schedule: { bedtime: "23:00", wake_time: "07:00", wind_down: false } });
  const draft = freeze({
    sleep: { bedtime: "22:30", wake_time: "06:30" },
    work: { days: [0, 1, 2, 3, 4], start: "09:00", end: "17:30" },
    kind: "employed",
    focus: "evening",
    commitments: [{ name: "Gym", days: [1, 3], start: "18:00", end: "19:00" }],
  });
  const patch = dayChanges(draft, freeze(base));
  assert.deepStrictEqual(patch, {
    sleep_schedule: { bedtime: "22:30", wake_time: "06:30", wind_down: false },
    work: { ...base.work, kind: "employed", focus: "evening", schedule: { days: [0, 1, 2, 3, 4], start: "09:00", end: "17:30" }, hours_vary: false },
    commitments: [{ name: "Gym", days: [1, 3], start: "18:00", end: "19:00" }],
    onboarding_step: "goals",
  });
  assert.ok(!("targets" in patch));
  assert.notStrictEqual(patch.work, base.work);
  assert.notStrictEqual(patch.work.schedule, draft.work);
  assert.notStrictEqual(patch.commitments, draft.commitments);
});

test("sleep times save without the Sleep module, and wind-down defaults on when there was none", () => {
  const base = settings({ modules: ["study"], sleep_schedule: null });
  const draft = freeze({
    sleep: { bedtime: "22:30", wake_time: "06:30" },
    work: { days: [0], start: "09:00", end: "17:00" },
    kind: "employed",
    focus: "morning",
    commitments: [],
  });
  const patch = dayChanges(draft, freeze(base));
  assert.deepStrictEqual(patch, {
    sleep_schedule: { bedtime: "22:30", wake_time: "06:30", wind_down: true },
    commitments: [],
    onboarding_step: "goals",
  });
  assert.ok(!("work" in patch));
  assert.ok(!("targets" in patch));
});

test("sleep hours clear the schedule and set the sleep target to those hours, mode up", () => {
  const base = settings({ targets: [{ area_id: "sleep", target: 8, mode: "limit" }, { area_id: "study", target: 10, mode: "up" }] });
  const draft = freeze({
    sleep: { hours: 7.5 },
    work: null,
    kind: null,
    focus: null,
    commitments: [],
  });
  const patch = dayChanges(draft, freeze(base));
  assert.deepStrictEqual(patch, {
    sleep_schedule: null,
    work: { ...base.work, kind: null, focus: null, schedule: null, hours_vary: false },
    targets: [{ area_id: "sleep", target: 7.5, mode: "up" }, { area_id: "study", target: 10, mode: "up" }],
    commitments: [],
    onboarding_step: "goals",
  });
});

test("work hours set the schedule to varying and choose the target mode from the kind", () => {
  const draft = freeze({
    sleep: { bedtime: "23:00", wake_time: "07:00" },
    work: { hours: 35 },
    kind: "employed",
    focus: "morning",
    commitments: [],
  });
  const employed = dayChanges(draft, freeze(settings({ targets: [{ area_id: "work", target: 40, mode: "up" }] })));
  assert.deepStrictEqual(employed.targets, [{ area_id: "work", target: 35, mode: "limit" }]);
  assert.strictEqual(employed.work.schedule, null);
  assert.strictEqual(employed.work.hours_vary, true);
  assert.strictEqual(employed.work.role, "Nurse");
  assert.deepStrictEqual(employed.work.goal_steps, [{ text: "Read", done: false }]);
  assert.strictEqual(employed.work.stop_reminder, true);

  const freelance = dayChanges(freeze({ ...draft, kind: "freelance" }), freeze(settings({ targets: [{ area_id: "work", target: 40, mode: "limit" }] })));
  assert.deepStrictEqual(freelance.targets, [{ area_id: "work", target: 35, mode: "up" }]);

  const unknown = dayChanges(freeze({ ...draft, kind: null }), freeze(settings({ targets: [{ area_id: "work", target: 40, mode: "limit" }] })));
  assert.deepStrictEqual(unknown.targets, [{ area_id: "work", target: 35, mode: "limit" }]);
  assert.strictEqual(unknown.work.kind, null);

  const fresh = dayChanges(freeze({ ...draft, kind: null }), freeze(settings({ targets: [] })));
  assert.deepStrictEqual(fresh.targets, [{ area_id: "work", target: 35, mode: "up" }]);

  const otherKind = dayChanges(freeze({ ...draft, kind: "student" }), freeze(settings({ targets: [{ area_id: "work", target: 40, mode: "limit" }] })));
  assert.deepStrictEqual(otherKind.targets, [{ area_id: "work", target: 35, mode: "up" }]);
});

test("changing both sleep and work hours sends one complete targets list", () => {
  const base = settings({
    targets: [
      { area_id: "sleep", target: 8, mode: "up" },
      { area_id: "study", target: 10, mode: "up" },
      { area_id: "work", target: 40, mode: "limit" },
    ],
  });
  const patch = dayChanges(freeze({
    sleep: { hours: 7 },
    work: { hours: 30 },
    kind: "employee",
    focus: null,
    commitments: [],
  }), freeze(base));
  assert.deepStrictEqual(patch.targets, [
    { area_id: "sleep", target: 7, mode: "up" },
    { area_id: "study", target: 10, mode: "up" },
    { area_id: "work", target: 30, mode: "up" },
  ]);
});

test("day changes leave targets out when the hours set change nothing, and include a mode change", () => {
  const same = settings({
    targets: [
      { area_id: "sleep", target: 7.5, mode: "up" },
      { area_id: "study", target: 10, mode: "up" },
      { area_id: "work", target: 35, mode: "up" },
    ],
  });
  const draft = freeze({
    sleep: { hours: 7.5 },
    work: { hours: 35 },
    kind: null,
    focus: null,
    commitments: [],
  });
  const unchanged = dayChanges(draft, freeze(same));
  assert.ok(!("targets" in unchanged));

  const limitSleep = settings({
    targets: [
      { area_id: "sleep", target: 7.5, mode: "limit" },
      { area_id: "study", target: 10, mode: "up" },
      { area_id: "work", target: 35, mode: "up" },
    ],
  });
  const modeChange = dayChanges(draft, freeze(limitSleep));
  assert.deepStrictEqual(modeChange.targets, [
    { area_id: "sleep", target: 7.5, mode: "up" },
    { area_id: "study", target: 10, mode: "up" },
    { area_id: "work", target: 35, mode: "up" },
  ]);
});

test("a valid day has no problems, and work is ignored without the Work module", () => {
  const good = freeze({
    sleep: { bedtime: "23:00", wake_time: "07:00" },
    work: { days: [0], start: "09:00", end: "17:00" },
    kind: "employed",
    focus: "morning",
    commitments: [{ name: "Gym", days: [1], start: "18:00", end: "19:00" }],
  });
  assert.strictEqual(checkDay(good, ["sleep", "study", "work"]), null);
  assert.strictEqual(checkDay(freeze({ sleep: { hours: 24 }, work: { hours: 168 }, commitments: [] }), ["sleep", "work"]), null);

  const badWork = freeze({
    sleep: { bedtime: "23:00", wake_time: "07:00" },
    work: { days: [], start: "25:00", end: "25:00" },
    commitments: [{ name: "Gym", days: [1], start: "18:00", end: "19:00" }],
  });
  assert.strictEqual(checkDay(badWork, ["sleep", "study"]), null);
  assert.strictEqual(typeof checkDay(badWork, ["sleep", "work"]), "string");
});

test("checkDay catches equal or unreadable times, missing work days and bad hours", () => {
  const valid = {
    sleep: { bedtime: "23:00", wake_time: "07:00" },
    work: { days: [0], start: "09:00", end: "17:00" },
    kind: "employed",
    focus: "morning",
    commitments: [{ name: "Gym", days: [1], start: "18:00", end: "19:00" }],
  };
  const problem = (change) => checkDay(freeze({ ...valid, ...change }), ["sleep", "study", "work"]);
  const text = (value) => typeof value === "string" && value.length > 0;

  assert.ok(text(problem({ sleep: { bedtime: "23:00", wake_time: "23:00" } })));
  assert.ok(text(problem({ sleep: { bedtime: "7:00", wake_time: "07:00" } })));
  assert.ok(text(problem({ sleep: { bedtime: "23:00", wake_time: "24:00" } })));
  assert.ok(text(problem({ sleep: { bedtime: "23:60", wake_time: "07:00" } })));
  assert.ok(text(problem({ sleep: { hours: 0 } })));
  assert.ok(text(problem({ sleep: { hours: -1 } })));
  assert.ok(text(problem({ sleep: { hours: 24.1 } })));
  assert.ok(text(problem({ sleep: { hours: null } })));
  assert.ok(text(problem({ work: { days: [0], start: "09:00", end: "09:00" } })));
  assert.ok(text(problem({ work: { days: [0], start: "9:00", end: "17:00" } })));
  assert.ok(text(problem({ work: { days: [], start: "09:00", end: "17:00" } })));
  assert.ok(text(problem({ work: { hours: 0 } })));
  assert.ok(text(problem({ work: { hours: 168.5 } })));
  assert.ok(text(problem({ work: { hours: null } })));
});

test("checkDay names the commitment when its days or times are wrong", () => {
  const base = {
    sleep: { bedtime: "23:00", wake_time: "07:00" },
    work: null,
    kind: null,
    focus: null,
  };
  const messageFor = (commitment) => checkDay(freeze({ ...base, commitments: [commitment] }), ["sleep"]);
  const noName = messageFor({ name: "  ", days: [], start: "18:00", end: "19:00" });
  assert.ok(typeof noName === "string" && noName.length > 0);
  for (const c of [
    { name: "Yoga", days: [], start: "18:00", end: "19:00" },
    { name: "Yoga", days: [1], start: "25:00", end: "19:00" },
    { name: "Yoga", days: [1], start: "18:00", end: "18:00" },
  ]) {
    const message = messageFor(c);
    assert.match(message, /Yoga/);
  }
  assert.strictEqual(checkDay(freeze({ ...base, commitments: [{ name: "Yoga", days: [5], start: "10:00", end: "11:00" }] }), ["sleep"]), null);
});

// --- 6. Goals ---

test("the goal list is study, work, personal, then habits, and leaves off areas that are off", () => {
  assert.deepStrictEqual(GOAL_LIMITS, { study: 5, work: 1, personal: 3, habit: 10 });
  const all = goalItems(freeze(settings()));
  assert.deepStrictEqual(all, [
    { kind: "study", value: { name: "Anatomy", date: "2027-01-15", hours: 20, steps: [], topics: [] } },
    { kind: "work", value: { goal: "Finish the course", role: "Nurse", derailers: ["phone"] } },
    { kind: "personal", value: { name: "Run 5k", percent: 20, detail: "Slow" } },
    { kind: "habit", value: { id: "h1", name: "Walk" } },
  ]);

  const personalOnly = goalItems(freeze(settings({ modules: ["sleep"] })));
  assert.deepStrictEqual(personalOnly.map((i) => i.kind), ["personal", "habit"]);
  const noWorkItem = goalItems(freeze(settings({ work: { ...WORK, goal: null, role: "  " } })));
  assert.deepStrictEqual(noWorkItem.map((i) => i.kind), ["study", "personal", "habit"]);
  const roleOnly = goalItems(freeze(settings({ work: { ...WORK, goal: null, role: "Nurse" } })));
  assert.deepStrictEqual(roleOnly[1].value, { goal: null, role: "Nurse", derailers: ["phone"] });
});

test("a goal can be added only under its kind's limit and with its module on", () => {
  const items = (kind, count) => Array.from({ length: count }, (_, i) => ({ kind, value: { name: `${kind} ${i}` } }));
  assert.strictEqual(canAdd("study", items("study", 4), ["study"]), true);
  assert.strictEqual(canAdd("study", items("study", 5), ["study"]), false);
  assert.strictEqual(canAdd("study", [], ["work"]), false);
  assert.strictEqual(canAdd("work", [], ["work"]), true);
  assert.strictEqual(canAdd("work", items("work", 1), ["work"]), false);
  assert.strictEqual(canAdd("work", [], ["study"]), false);
  assert.strictEqual(canAdd("personal", items("personal", 2), []), true);
  assert.strictEqual(canAdd("personal", items("personal", 3), []), false);
  assert.strictEqual(canAdd("habit", items("habit", 9), []), true);
  assert.strictEqual(canAdd("habit", items("habit", 10), []), false);
  assert.strictEqual(canAdd("other", [], []), false);
});

test("firstKind opens on study or work only when that area is on and named", () => {
  assert.strictEqual(firstKind("study", ["study"]), "study");
  assert.strictEqual(firstKind("work", ["study", "work"]), "work");
  assert.strictEqual(firstKind("study", ["work"]), null);
  assert.strictEqual(firstKind("work", ["sleep", "study"]), null);
  assert.strictEqual(firstKind("sleep", ["sleep", "study"]), null);
  assert.strictEqual(firstKind(null, ["study", "work"]), null);
});

test("each kind of goal checks its own required name and limits", () => {
  const long = "a".repeat(100);
  const longer = "a".repeat(101);
  assert.strictEqual(checkGoalItem("study", { name: "Anatomy", hours: 20 }), null);
  assert.strictEqual(checkGoalItem("study", { name: long, hours: null }), null);
  assert.strictEqual(checkGoalItem("study", { name: "Anatomy", hours: 1000 }), null);
  assert.strictEqual(checkGoalItem("work", { goal: "Ship it", role: null }), null);
  assert.strictEqual(checkGoalItem("work", { goal: null, role: "Dev" }), null);
  assert.strictEqual(checkGoalItem("work", { goal: long, role: long }), null);
  assert.strictEqual(checkGoalItem("personal", { name: "Run", detail: "b".repeat(200) }), null);
  assert.strictEqual(checkGoalItem("habit", { name: "Walk" }), null);

  assert.ok(checkGoalItem("study", { name: "  " }));
  assert.ok(checkGoalItem("study", { name: longer }));
  assert.ok(checkGoalItem("study", { name: "Anatomy", hours: 0 }));
  assert.ok(checkGoalItem("study", { name: "Anatomy", hours: -1 }));
  assert.ok(checkGoalItem("study", { name: "Anatomy", hours: 1000.1 }));
  assert.ok(checkGoalItem("study", { name: "Anatomy", hours: "8" }));
  assert.ok(checkGoalItem("work", { goal: null, role: " " }));
  assert.ok(checkGoalItem("work", { goal: longer }));
  assert.ok(checkGoalItem("work", { goal: "Ship", role: longer }));
  assert.ok(checkGoalItem("personal", { name: "" }));
  assert.ok(checkGoalItem("personal", { name: longer }));
  assert.ok(checkGoalItem("personal", { name: "Run", detail: "b".repeat(201) }));
  assert.ok(checkGoalItem("habit", {}));
  assert.ok(checkGoalItem("habit", { name: longer }));
  assert.ok(checkGoalItem("unknown", { name: "x" }));
});

test("saving goals strips filled, completes every list, and gives new habits ids once", () => {
  const ids = ["new1", "new2"];
  const newId = () => ids.shift();
  const base = settings({ goals: [{ name: "Old", percent: 10, detail: "" }], habits: [{ id: "h1", name: "Walk" }] });
  const items = freeze([
    { kind: "study", value: { name: "Anatomy", date: "2027-01-15", hours: 20, steps: [], topics: [] }, filled: true },
    { kind: "work", value: { goal: "Ship", role: "Dev", derailers: ["late"] }, filled: true },
    { kind: "personal", value: { name: "Run", percent: 0, detail: "d" }, filled: true },
    { kind: "habit", value: { id: "h1", name: "Walk" }, filled: true },
    { kind: "habit", value: { name: "Read" }, filled: true },
    { kind: "habit", value: { id: null, name: "Stretch" }, filled: true },
  ]);
  const before = JSON.stringify(base);
  const changes = goalsChanges(items, freeze(base), newId);
  assert.deepStrictEqual(changes, {
    study_goals: [{ name: "Anatomy", date: "2027-01-15", hours: 20, steps: [], topics: [] }],
    goals: [{ name: "Run", percent: 0, detail: "d" }],
    habits: [{ id: "h1", name: "Walk" }, { name: "Read", id: "new1" }, { name: "Stretch", id: "new2" }],
    work: { ...base.work, goal: "Ship", role: "Dev", derailers: ["late"] },
    onboarding_step: "last_night",
  });
  assert.strictEqual(ids.length, 0);
  assert.ok(!JSON.stringify(changes).includes("filled"));
  assert.strictEqual(JSON.stringify(base), before);
  assert.notStrictEqual(changes.work.goal_steps, base.work.goal_steps);
});

test("removing the work item clears goal, role and derailers but keeps every other work field", () => {
  const base = settings();
  const changes = goalsChanges(freeze([]), freeze(base), () => "unused");
  assert.strictEqual(changes.work.goal, null);
  assert.strictEqual(changes.work.role, null);
  assert.deepStrictEqual(changes.work.derailers, []);
  assert.strictEqual(changes.work.kind, "employed");
  assert.strictEqual(changes.work.focus, "morning");
  assert.deepStrictEqual(changes.work.schedule, { days: [0, 1, 2, 3, 4], start: "09:00", end: "17:00" });
  assert.deepStrictEqual(changes.work.goal_steps, [{ text: "Read", done: false }]);
  assert.strictEqual(changes.work.stop_reminder, true);
  assert.deepStrictEqual(changes.goals, []);
  assert.deepStrictEqual(changes.habits, []);
  assert.strictEqual(changes.work.goal, null);
});

test("an area that is off keeps its saved answers because its key is left out", () => {
  const items = freeze([
    { kind: "study", value: { name: "Anatomy", date: null, hours: 5 } },
    { kind: "work", value: { goal: "Ship", role: "Dev", derailers: [] } },
    { kind: "personal", value: { name: "Run", percent: 0, detail: "" } },
  ]);
  const noSleep = goalsChanges(items, freeze(settings({ modules: ["study", "work"] })));
  assert.strictEqual(noSleep.study_goals.length, 1);
  assert.strictEqual(noSleep.work.goal, "Ship");
  assert.strictEqual(noSleep.onboarding_step, "plan");

  const noWork = goalsChanges(items, freeze(settings({ modules: ["sleep", "study"] })));
  assert.ok(!("work" in noWork));
  assert.strictEqual(noWork.onboarding_step, "last_night");
  const noStudy = goalsChanges(items, freeze(settings({ modules: ["sleep", "work"] })));
  assert.ok(!("study_goals" in noStudy));
  assert.strictEqual(noStudy.work.goal, "Ship");

  const none = goalsChanges(items, freeze(settings({ modules: [] })));
  assert.deepStrictEqual(Object.keys(none).sort(), ["goals", "habits", "onboarding_step"]);
  assert.strictEqual(none.onboarding_step, "plan");
});

// --- 7. Hours now and the weekly aim ---

test("starting point keeps an earlier date and earlier hours for whatever is blank", () => {
  const base = settings();
  const today = "2026-12-25";
  assert.deepStrictEqual(hoursChanges(freeze({ now: { study: 6, work: null }, aim: {} }), freeze(base), today), {
    starting_point: { date: "2026-12-01", study_hours: 6, work_hours: 30 },
  });
  assert.deepStrictEqual(hoursChanges(freeze({ now: { study: null, work: 12 }, aim: {} }), freeze(base), today), {
    starting_point: { date: "2026-12-01", study_hours: 5, work_hours: 12 },
  });
  assert.deepStrictEqual(hoursChanges(freeze({ now: { study: 0, work: 0 }, aim: {} }), freeze(base), today), {
    starting_point: { date: "2026-12-01", study_hours: 0, work_hours: 0 },
  });

  const fresh = settings({ starting_point: null });
  assert.deepStrictEqual(hoursChanges(freeze({ now: { study: null, work: 0 }, aim: {} }), freeze(fresh), today), {
    starting_point: { date: today, study_hours: null, work_hours: 0 },
  });
});

test("a module that is off ignores both its now hours and its aim", () => {
  const base = settings({ modules: ["study"], targets: [{ area_id: "study", target: 10, mode: "up" }], work: { ...WORK, schedule: null } });
  const today = "2026-12-25";
  assert.deepStrictEqual(hoursChanges(freeze({ now: { study: 4, work: 20 }, aim: { study: 12, work: 35 } }), freeze(base), today), {
    starting_point: { date: "2026-12-01", study_hours: 4, work_hours: 30 },
    targets: [{ area_id: "study", target: 12, mode: "up" }],
  });
  assert.deepStrictEqual(hoursChanges(freeze({ now: { work: 20 }, aim: { work: 35 } }), freeze(base), today), {});
});

test("an aim changes its target keeping the mode, or adds one with mode up", () => {
  const today = "2026-12-25";
  const base = settings();
  assert.deepStrictEqual(hoursChanges(freeze({ aim: { study: 12 } }), freeze(base), today), {
    targets: [
      { area_id: "sleep", target: 8, mode: "up" },
      { area_id: "study", target: 12, mode: "up" },
      { area_id: "work", target: 40, mode: "limit" },
    ],
  });
  const limited = settings({ targets: [{ area_id: "study", target: 10, mode: "limit" }] });
  assert.deepStrictEqual(hoursChanges(freeze({ aim: { study: 12 } }), freeze(limited), today), {
    targets: [{ area_id: "study", target: 12, mode: "limit" }],
  });
  const fresh = settings({ targets: [] });
  assert.deepStrictEqual(hoursChanges(freeze({ aim: { study: 8 } }), freeze(fresh), today), {
    targets: [{ area_id: "study", target: 8, mode: "up" }],
  });
  assert.deepStrictEqual(hoursChanges(freeze({ aim: { study: 10 } }), freeze(base), today), {});
});

test("a work aim applies only without set work hours", () => {
  const today = "2026-12-25";
  const withTimes = settings();
  assert.deepStrictEqual(hoursChanges(freeze({ aim: { work: 35 } }), freeze(withTimes), today), {});

  const varying = settings({ work: { ...WORK, schedule: null, hours_vary: true } });
  assert.deepStrictEqual(hoursChanges(freeze({ aim: { work: 35 } }), freeze(varying), today), {
    targets: [
      { area_id: "sleep", target: 8, mode: "up" },
      { area_id: "study", target: 10, mode: "up" },
      { area_id: "work", target: 35, mode: "limit" },
    ],
  });
  const noWork = settings({ modules: ["sleep", "study"], work: { ...WORK, schedule: null } });
  assert.deepStrictEqual(hoursChanges(freeze({ aim: { work: 35 } }), freeze(noWork), today), {});
});

test("hour checks accept 0 to 168 and require an aim above zero", () => {
  for (const blank of [null, undefined]) {
    assert.strictEqual(checkHours(blank, false), null);
    assert.strictEqual(checkHours(blank, true), null);
  }
  assert.strictEqual(checkHours(0, false), null);
  assert.ok(checkHours(0, true));
  assert.strictEqual(checkHours(0.5, true), null);
  assert.strictEqual(checkHours(168, false), null);
  assert.strictEqual(checkHours(168, true), null);
  assert.ok(checkHours(-1, false));
  assert.ok(checkHours(168.1, false));
  assert.ok(checkHours(168.1, true));
  assert.ok(checkHours("5", false));
  assert.ok(checkHours("", false));
  assert.ok(checkHours(NaN, false));
  assert.ok(checkHours(Infinity, true));
});

// --- 8. The AI draft ---

test("an empty draft leaves every saved answer in place and asks nothing", () => {
  const base = freeze(settings());
  const result = placeDraft({}, base);
  assert.strictEqual(result.improve, null);
  assert.deepStrictEqual(result.day, {
    sleep: { bedtime: "23:00", wake_time: "07:00" },
    work: { days: [0, 1, 2, 3, 4], start: "09:00", end: "17:00" },
    kind: "employed",
    focus: "morning",
    commitments: [{ name: "Gym", days: [0, 2, 4], start: "18:00", end: "19:00" }],
    filled: [],
    asks: [],
  });
  assert.deepStrictEqual(result.goals, { items: goalItems(base), asks: [] });
  assert.deepStrictEqual(result.unused, []);
  assert.notStrictEqual(result.day.commitments, base.commitments);
  assert.deepStrictEqual(placeDraft(null, base), result);
});

test("without a draft, sleep and work fall back from times to hours to the default", () => {
  const minimal = freeze(settings({
    modules: ["sleep"],
    sleep_schedule: null,
    work: { ...WORK, schedule: null, hours_vary: true },
    targets: [{ area_id: "sleep", target: 7.5, mode: "up" }, { area_id: "work", target: 35, mode: "up" }],
    study_goals: [],
    goals: [],
    habits: [],
    commitments: [],
    starting_point: null,
  }));
  const withSleepTarget = placeDraft({}, minimal);
  assert.deepStrictEqual(withSleepTarget.day.sleep, { hours: 7.5 });
  assert.strictEqual(withSleepTarget.day.work, null);
  assert.strictEqual(withSleepTarget.day.kind, "employed");
  assert.strictEqual(withSleepTarget.day.focus, "morning");
  assert.deepStrictEqual(withSleepTarget.goals.items, []);
  assert.deepStrictEqual(withSleepTarget.day.commitments, []);

  const noSleep = placeDraft({}, freeze({ ...minimal, modules: [] }));
  assert.deepStrictEqual(noSleep.day.sleep, { bedtime: "23:00", wake_time: "07:00" });
  assert.strictEqual(noSleep.day.work, null);

  const varying = placeDraft({}, freeze({ ...minimal, modules: ["sleep", "work"] }));
  assert.deepStrictEqual(varying.day.work, { hours: 35 });

  const fixed = placeDraft({}, freeze({ ...minimal, modules: ["work"], work: { ...WORK, schedule: null, hours_vary: false } }));
  assert.strictEqual(fixed.day.work, null);
});

test("a full draft fills the day, adds only new commitments and keeps unclear asks first", () => {
  const base = freeze(settings());
  const draft = freeze({
    improve_first: "work",
    sleep_schedule: { bedtime: "22:30", wake_time: "06:30", wind_down: true },
    work_schedule: { days: [0, 1, 2, 3, 4], start: "08:00", end: "16:00" },
    work: { kind: "freelance", role: "Designer", goal: "Launch", focus: "evening" },
    commitments: [
      { name: "  gym ", days: [1], start: "18:00", end: "19:00" },
      { name: "Yoga", days: [5], start: "10:00", end: "11:00" },
      { name: "yoga", days: [6], start: "10:00", end: "11:00" },
    ],
    study_goals: [
      { name: "anatomy", date: "2027-02-01", hours: 10 },
      { name: "Biology", date: null, hours: 5 },
      { name: "biology", date: "2027-03-01", hours: 8 },
    ],
    goals: [
      { name: "Run 5k", percent: 0, detail: "dup" },
      { name: "Read more", percent: 0, detail: "Books" },
    ],
    habits: ["Walk", "  Stretch  ", "walk"],
    unclear: [{ screen: "day", text: "Work days?" }, { screen: "goals", text: "Study hours?" }],
    skipped: [{ screen: "day", text: "Fixed times" }, { screen: "goals", text: "Habits" }],
  });
  const result = placeDraft(draft, base);
  assert.strictEqual(result.improve, "work");
  assert.deepStrictEqual(result.day, {
    sleep: { bedtime: "22:30", wake_time: "06:30" },
    work: { days: [0, 1, 2, 3, 4], start: "08:00", end: "16:00" },
    kind: "freelance",
    focus: "evening",
    commitments: [
      { name: "Gym", days: [0, 2, 4], start: "18:00", end: "19:00" },
      { name: "Yoga", days: [5], start: "10:00", end: "11:00" },
    ],
    filled: ["sleep", "work", "kind", "focus", "commitment:Yoga"],
    asks: [
      { type: "unclear", text: "Work days?" },
      { type: "skipped", text: "Fixed times" },
    ],
  });
  assert.deepStrictEqual(result.goals, {
    items: [
      { kind: "study", value: { name: "Anatomy", date: "2027-01-15", hours: 20, steps: [], topics: [] } },
      { kind: "work", value: { goal: "Launch", role: "Designer", derailers: ["phone"] }, filled: true },
      { kind: "personal", value: { name: "Run 5k", percent: 20, detail: "Slow" } },
      { kind: "habit", value: { id: "h1", name: "Walk" } },
      { kind: "study", value: { name: "Biology", date: null, hours: 5 }, filled: true },
      { kind: "personal", value: { name: "Read more", percent: 0, detail: "Books" }, filled: true },
      { kind: "habit", value: { name: "Stretch" }, filled: true },
    ],
    asks: [
      { type: "unclear", text: "Study hours?" },
      { type: "skipped", text: "Habits" },
    ],
  });
  assert.deepStrictEqual(result.unused, []);
});

test("a drafted work goal or role goes over the saved work item, keeping what the draft lacks", () => {
  const roleOnly = placeDraft(freeze({
    work: { kind: null, role: "Head Nurse", goal: null, focus: null },
  }), freeze(settings()));
  assert.deepStrictEqual(roleOnly.goals.items[1], {
    kind: "work",
    value: { goal: "Finish the course", role: "Head Nurse", derailers: ["phone"] },
    filled: true,
  });
  assert.strictEqual(roleOnly.day.kind, "employed");
  assert.strictEqual(roleOnly.day.focus, "morning");
  assert.deepStrictEqual(roleOnly.day.filled, []);

  const goalOnly = placeDraft(freeze({
    work: { kind: "employed", role: null, goal: "Pass the exam", focus: null },
  }), freeze(settings()));
  assert.deepStrictEqual(goalOnly.goals.items[1].value, {
    goal: "Pass the exam", role: "Nurse", derailers: ["phone"],
  });

  const base = settings({ work: { ...WORK, goal: null, role: null } });
  const first = placeDraft(freeze({
    work: { kind: "freelance", role: "Designer", goal: "Launch", focus: "evening" },
  }), freeze(base));
  assert.deepStrictEqual(first.goals.items.map((i) => i.kind), ["study", "personal", "habit", "work"]);
  assert.deepStrictEqual(first.goals.items[3].value, { goal: "Launch", role: "Designer", derailers: [] });
});

test("drafted goals never pass the limits of their kind", () => {
  const studies = Array.from({ length: 5 }, (_, i) => ({ name: `Study ${i}`, date: null, hours: null }));
  const goals = Array.from({ length: 3 }, (_, i) => ({ name: `Goal ${i}`, percent: 0, detail: "" }));
  const habits = Array.from({ length: 10 }, (_, i) => ({ id: `h${i}`, name: `Habit ${i}` }));
  const base = freeze(settings({ study_goals: studies, goals, habits, work: { ...WORK, goal: null, role: null } }));
  const result = placeDraft(freeze({
    study_goals: [{ name: "One more", date: null, hours: 2 }],
    goals: [{ name: "One more", percent: 0, detail: "" }],
    habits: ["One more"],
    work: { kind: "employed", goal: "New work", role: "New role", focus: null },
  }), base);
  assert.strictEqual(result.goals.items.filter((i) => i.kind === "study").length, 5);
  assert.strictEqual(result.goals.items.filter((i) => i.kind === "personal").length, 3);
  assert.strictEqual(result.goals.items.filter((i) => i.kind === "habit").length, 10);
  assert.strictEqual(result.goals.items.filter((i) => i.kind === "work").length, 1);
  assert.deepStrictEqual(result.goals.items.find((i) => i.kind === "work").value, {
    goal: "New work", role: "New role", derailers: [],
  });
});

test("drafted parts for areas that are off are listed as unused, and work stays null without Work", () => {
  const base = freeze(settings({ modules: ["sleep"], study_goals: [], work: { ...WORK, goal: null, role: null } }));
  const draft = freeze({
    improve_first: "study",
    sleep_schedule: { bedtime: "22:00", wake_time: "06:00" },
    work_schedule: { days: [0, 1], start: "09:00", end: "17:00" },
    work: { kind: "employed", role: "Dev", goal: "Ship", focus: "morning" },
    study_goals: [{ name: "Maths", date: "2027-01-01", hours: 10 }],
  });
  const result = placeDraft(draft, base);
  assert.strictEqual(result.improve, null);
  assert.strictEqual(result.day.work, null);
  assert.strictEqual(result.day.sleep.bedtime, "22:00");
  assert.strictEqual(result.day.kind, "employed");
  assert.strictEqual(result.day.focus, "morning");
  assert.deepStrictEqual(result.day.filled, ["sleep", "work", "kind", "focus"]);
  assert.deepStrictEqual(result.goals.items, goalItems(base));
  assert.deepStrictEqual(result.unused, ["study", "work"]);
});

test("a drafted commitment for a supplied name with different case and spaces is not added twice", () => {
  const base = freeze(settings({ commitments: [{ name: "  Evening Walk ", days: [0], start: "18:00", end: "19:00" }] }));
  const result = placeDraft(freeze({
    commitments: [{ name: "evening walk", days: [1], start: "18:00", end: "19:00" }],
  }), base);
  assert.strictEqual(result.day.commitments.length, 1);
  assert.strictEqual(result.day.commitments[0].name, "  Evening Walk ");
  assert.deepStrictEqual(result.day.filled, []);
});

test("a newly drafted commitment keeps its name trimmed in the day and filled list", () => {
  const result = placeDraft(freeze({
    commitments: [{ name: "  Yoga  ", days: [5], start: "10:00", end: "11:00" }],
  }), freeze(settings({ commitments: [] })));
  assert.deepStrictEqual(result.day.commitments, [{ name: "Yoga", days: [5], start: "10:00", end: "11:00" }]);
  assert.deepStrictEqual(result.day.filled, ["commitment:Yoga"]);
});

test("an empty work schedule does not count as a drafted work part without Work", () => {
  const base = freeze(settings({
    modules: ["sleep"],
    work: { ...WORK, schedule: { ...WORK.schedule, days: [...WORK.schedule.days] }, goal: null, role: null },
  }));
  assert.deepStrictEqual(placeDraft(freeze({ work_schedule: {}, work: {} }), base).unused, []);
  assert.deepStrictEqual(placeDraft(freeze({ work_schedule: { days: [], start: "", end: "" }, work: { kind: "  " } }), base).unused, []);
  assert.deepStrictEqual(placeDraft(freeze({ work: { focus: "morning" } }), base).unused, []); // Study uses it too
  assert.deepStrictEqual(placeDraft(freeze({ work_schedule: { days: [1] } }), base).unused, ["work"]);
});

test("improve first from the draft follows the same rule as the screen", () => {
  const studyOnly = freeze(settings({ modules: ["study"] }));
  assert.strictEqual(placeDraft(freeze({ improve_first: "study" }), studyOnly).improve, null);
  assert.strictEqual(placeDraft(freeze({ improve_first: "study" }), freeze(settings({ modules: ["sleep", "study"] }))).improve, "study");
  assert.strictEqual(placeDraft(freeze({ improve_first: "study" }), freeze(settings({ modules: ["sleep", "work"] }))).improve, null);
  assert.strictEqual(placeDraft(freeze({ improve_first: "sleep" }), freeze(settings({ modules: ["sleep", "work"] }))).improve, "sleep");
});

test("the draft lives in session storage under its own key and survives plain objects only", () => {
  const store = memoryStorage();
  const get = () => store;
  assert.strictEqual(readDraft(get), null);
  keepDraft({ improve_first: "study" }, get);
  assert.strictEqual(store.data.get("compass.setup.draft"), '{"improve_first":"study"}');
  assert.deepStrictEqual(readDraft(get), { improve_first: "study" });
  dropDraft(get);
  assert.strictEqual(readDraft(get), null);

  for (const bad of ["{oops", "[]", "null", "42", '"text"', "true"]) {
    store.setItem("compass.setup.draft", bad);
    assert.strictEqual(readDraft(get), null);
  }
});

test("a throwing or missing storage never throws", () => {
  const throws = () => {
    throw new Error("blocked");
  };
  const badStorage = () => ({ getItem: throws, setItem: throws, removeItem: throws });
  for (const get of [throws, badStorage]) {
    assert.doesNotThrow(() => keepDraft({ a: 1 }, get));
    assert.strictEqual(readDraft(get), null);
    assert.doesNotThrow(() => dropDraft(get));
  }
  const empty = () => null;
  assert.doesNotThrow(() => keepDraft({ a: 1 }, empty));
  assert.strictEqual(readDraft(empty), null);
  assert.doesNotThrow(() => dropDraft(empty));
  // The default storage is absent in plain Node; it must fail quietly too.
  assert.doesNotThrow(() => keepDraft({ a: 1 }));
  assert.doesNotThrow(() => dropDraft());
  assert.doesNotThrow(() => readDraft());
});

// --- 9. Last night ---

test("last night saves both times when they are readable and different", () => {
  assert.deepStrictEqual(lastNight({ bedtime: "23:15", wake_time: "07:05" }), {
    changes: { bedtime: "23:15", wake_time: "07:05" },
  });
  assert.deepStrictEqual(lastNight({ bedtime: " 22:40 ", wake_time: " 06:50 " }), {
    changes: { bedtime: "22:40", wake_time: "06:50" },
  });
});

test("last night skipped is a gap, never a zero", () => {
  assert.deepStrictEqual(lastNight({ bedtime: "", wake_time: "" }), { changes: null });
  assert.deepStrictEqual(lastNight({ bedtime: null, wake_time: null }), { changes: null });
  assert.deepStrictEqual(lastNight({ bedtime: "  ", wake_time: "" }), { changes: null });
  assert.deepStrictEqual(lastNight({}), { changes: null });
  assert.deepStrictEqual(lastNight(), { changes: null });
});

test("last night refuses one missing time, an unreadable time, or the same times", () => {
  for (const input of [
    { bedtime: "23:00", wake_time: "" },
    { bedtime: "", wake_time: "07:00" },
    { bedtime: null, wake_time: "07:00" },
    { bedtime: "23:00" },
    { bedtime: "7:00", wake_time: "07:00" },
    { bedtime: "23:00", wake_time: "24:00" },
    { bedtime: "23:60", wake_time: "07:00" },
    { bedtime: "23:00", wake_time: "23:00" },
  ]) {
    const result = lastNight(input);
    assert.ok(typeof result.error === "string" && result.error.length > 0, JSON.stringify(input));
    assert.ok(!("changes" in result));
  }
});

// --- 10. Your first plan and finishing ---

test("plan rows run from wake-up in order, with work kind and steps by where they came from", () => {
  assert.deepStrictEqual(planRows(null), []);
  assert.deepStrictEqual(planRows({ wake: null, bed: null, busy: [], sessions: [], warnings: [] }), []);

  const plan = freeze({
    wake: "07:00",
    bed: "23:00",
    busy: [
      { label: "Work", start: "09:00", end: "17:00" },
      { label: "Gym", start: "18:00", end: "19:00" },
      { label: "Work", start: "22:00", end: "22:30" },
    ],
    sessions: [
      { goal: "Anatomy", start: "19:30", end: "20:00", minutes: 30 },
      { goal: "Late review", start: "23:30", end: "00:00", minutes: 30 },
    ],
    warnings: [{ text: "Late night" }],
  });
  assert.deepStrictEqual(planRows(plan), [
    { kind: "wake", label: "Wake up", start: "07:00", end: null, step: "day" },
    { kind: "work", label: "Work", start: "09:00", end: "17:00", step: "day" },
    { kind: "fixed", label: "Gym", start: "18:00", end: "19:00", step: "day" },
    { kind: "session", label: "Anatomy", start: "19:30", end: "20:00", step: "goals" },
    { kind: "work", label: "Work", start: "22:00", end: "22:30", step: "day" },
    { kind: "bed", label: "Bed", start: "23:00", end: null, step: "day" },
    { kind: "session", label: "Late review", start: "23:30", end: "00:00", step: "goals" },
  ]);
});

test("plan rows put 00:30 after 23:00 because the day starts at wake-up", () => {
  const rows = planRows(freeze({
    wake: "07:00",
    bed: null,
    busy: [{ label: "Gym", start: "23:00", end: "23:30" }],
    sessions: [{ goal: "Night", start: "00:30", end: "01:00", minutes: 30 }],
    warnings: [],
  }));
  assert.deepStrictEqual(rows.map((r) => [r.kind, r.label]), [["wake", "Wake up"], ["fixed", "Gym"], ["session", "Night"]]);

  const late = planRows(freeze({
    wake: "07:00",
    bed: "23:00",
    busy: [],
    sessions: [{ goal: "After bed", start: "23:30", end: "00:00", minutes: 30 }],
    warnings: [],
  }));
  assert.deepStrictEqual(late.map((r) => r.kind), ["wake", "bed", "session"]);
});

test("plan rows with no wake time start from 00:00, and null wake or bed have no row", () => {
  const rows = planRows(freeze({
    wake: null,
    bed: null,
    busy: [{ label: "Work", start: "09:00", end: "10:00" }],
    sessions: [{ goal: "Study", start: "00:30", end: "01:00", minutes: 30 }],
    warnings: [],
  }));
  assert.deepStrictEqual(rows.map((r) => r.start), ["00:30", "09:00"]);
  assert.ok(rows.every((r) => r.kind !== "wake" && r.kind !== "bed"));

  const noBed = planRows(freeze({ wake: "08:00", bed: null, busy: [], sessions: [] }));
  assert.deepStrictEqual(noBed, [{ kind: "wake", label: "Wake up", start: "08:00", end: null, step: "day" }]);
  const noWake = planRows(freeze({ wake: null, bed: "22:00", busy: [], sessions: [] }));
  assert.deepStrictEqual(noWake, [{ kind: "bed", label: "Bed", start: "22:00", end: null, step: "day" }]);
});

test("a block already running at wake-up comes right after the wake row", () => {
  const rows = planRows(freeze({
    wake: "07:00",
    bed: null,
    busy: [
      { label: "Gym", start: "09:00", end: "10:00" },
      { label: "Work", start: "06:00", end: "08:00" },
    ],
    sessions: [],
    warnings: [],
  }));
  assert.deepStrictEqual(rows.map((r) => [r.kind, r.label, r.start]), [
    ["wake", "Wake up", "07:00"],
    ["work", "Work", "06:00"],
    ["fixed", "Gym", "09:00"],
  ]);

  const overnight = planRows(freeze({
    wake: "07:00",
    bed: null,
    busy: [{ label: "Night shift", start: "23:00", end: "08:00" }],
    sessions: [],
    warnings: [],
  }));
  assert.deepStrictEqual(overnight.map((r) => r.kind), ["wake", "fixed"]);
});

test("several blocks running through wake-up follow the wake row, soonest end first", () => {
  const rows = planRows(freeze({
    wake: "07:00",
    bed: null,
    busy: [
      { label: "Long", start: "23:00", end: "08:30" },
      { label: "Gym", start: "09:00", end: "10:00" },
      { label: "Short", start: "06:00", end: "08:00" },
    ],
    sessions: [{ goal: "Morning review", start: "06:15", end: "08:15", minutes: 120 }],
    warnings: [],
  }));
  assert.deepStrictEqual(rows.map((r) => r.label), ["Wake up", "Short", "Morning review", "Long", "Gym"]);
  assert.strictEqual(rows[2].step, "goals");
  assert.strictEqual(rows[3].step, "day");
});

test("ties put wake first and bed last, and a commitment can also be called Work", () => {
  const rows = planRows(freeze({
    wake: "07:00",
    bed: "23:00",
    busy: [
      { label: "Morning", start: "07:00", end: "08:00" },
      { label: "Evening", start: "23:00", end: "23:30" },
    ],
    sessions: [],
    warnings: [],
  }));
  assert.deepStrictEqual(rows.map((r) => r.label), ["Wake up", "Morning", "Evening", "Bed"]);
  assert.strictEqual(rows[0].kind, "wake");
  assert.strictEqual(rows[3].kind, "bed");

  const work = planRows(freeze({
    wake: null,
    bed: null,
    busy: [{ label: "Work", start: "09:00", end: "17:00" }],
    sessions: [],
  }));
  assert.deepStrictEqual(work, [{ kind: "work", label: "Work", start: "09:00", end: "17:00", step: "day" }]);
});

test("needs dates is true with Study only when no study goal has both a date and hours", () => {
  assert.strictEqual(needsDates({ modules: [], study_goals: [] }), false);
  assert.strictEqual(needsDates({ modules: ["study"], study_goals: [] }), true);
  assert.strictEqual(needsDates({ modules: ["study"], study_goals: [{ name: "A", date: "2027-01-01", hours: null }] }), true);
  assert.strictEqual(needsDates({ modules: ["study"], study_goals: [{ name: "A", date: null, hours: 5 }] }), true);
  assert.strictEqual(needsDates({ modules: ["study"], study_goals: [{ name: "A", date: "  ", hours: 5 }] }), true);
  assert.strictEqual(needsDates({ modules: ["study"], study_goals: [{ name: "A", date: "2027-01-01", hours: 0 }] }), true);
  assert.strictEqual(needsDates({ modules: ["study"], study_goals: [{ name: "A", date: "2027-01-01", hours: 5 }] }), false);
  assert.strictEqual(needsDates({
    modules: ["study"],
    study_goals: [{ name: "A", date: null, hours: null }, { name: "B", date: "2027-01-01", hours: 5 }],
  }), false);
});

test("the first action is a 25-minute session in the chosen area when possible, else home", () => {
  assert.deepStrictEqual(firstAction(["study", "work"], "work"), { kind: "session", area: "work", minutes: 25, other: 15 });
  assert.deepStrictEqual(firstAction(["study", "work"], "study"), { kind: "session", area: "study", minutes: 25, other: 15 });
  assert.deepStrictEqual(firstAction(["study", "work"], "sleep"), { kind: "session", area: "study", minutes: 25, other: 15 });
  assert.deepStrictEqual(firstAction(["work", "study"], null), { kind: "session", area: "study", minutes: 25, other: 15 });
  assert.deepStrictEqual(firstAction(["study"], "work"), { kind: "session", area: "study", minutes: 25, other: 15 });
  assert.deepStrictEqual(firstAction(["work"], "study"), { kind: "session", area: "work", minutes: 25, other: 15 });
  assert.deepStrictEqual(firstAction(["sleep", "work"], "sleep"), { kind: "session", area: "work", minutes: 25, other: 15 });
  assert.deepStrictEqual(firstAction(["sleep"], "sleep"), { kind: "home" });
  assert.deepStrictEqual(firstAction([], null), { kind: "home" });
});

test("finishing marks the person onboarded and clears the saved step", () => {
  const done = finishChanges();
  assert.deepStrictEqual(done, { onboarded: true, onboarding_step: null });
  assert.notStrictEqual(finishChanges(), done);
});

// --- Arguments stay untouched ---

test("every function leaves its deep-frozen arguments unchanged", () => {
  const base = freeze(settings());
  const draft = freeze({
    sleep: { bedtime: "22:30", wake_time: "06:30" },
    work: { days: [0, 1], start: "09:00", end: "17:00" },
    kind: "employed",
    focus: "evening",
    commitments: [{ name: "Gym", days: [1], start: "18:00", end: "19:00" }],
  });
  const plan = freeze({
    wake: "07:00",
    bed: "23:00",
    busy: [{ label: "Work", start: "09:00", end: "17:00" }],
    sessions: [{ goal: "Anatomy", start: "19:00", end: "19:30", minutes: 30 }],
    warnings: [],
  });
  const before = JSON.stringify({ base, draft, plan });
  dayChanges(draft, base);
  checkDay(draft, base.modules);
  goalsChanges(goalItems(base), base, () => "new");
  hoursChanges({ now: { study: 6, work: 7 }, aim: { study: 12, work: 35 } }, base, "2026-12-25");
  placeDraft(freeze({ study_goals: [{ name: "New", date: null, hours: 3 }], commitments: [{ name: "Yoga", days: [5], start: "10:00", end: "11:00" }] }), base);
  dayTotals({ sleep: { bedtime: "23:00", wake_time: "07:00" }, work: { days: [0], start: "09:00", end: "17:00" }, commitments: base.commitments });
  planRows(plan);
  needsDates(base);
  firstAction(base.modules, "work");
  lastNight({ bedtime: "22:30", wake_time: "06:30" });
  assert.strictEqual(JSON.stringify({ base, draft, plan }), before);
});

// --- Ideas from other apps, 2026-12-25 ---

test("the day's fit names what overlaps sleep and where the hours sit in the usual range", () => {
  const sleep = { bedtime: "23:00", wake_time: "07:00" };
  assert.deepStrictEqual(dayFit({ sleep }), { clash: [], sleep: "in" });
  assert.strictEqual(dayFit({ sleep }, [8.5, 10]).sleep, "under");
  assert.deepStrictEqual(dayFit({ sleep: { bedtime: "00:30", wake_time: "07:00" } }), { clash: [], sleep: "under" });
  assert.strictEqual(dayFit({ sleep: { bedtime: "21:00", wake_time: "07:00" } }).sleep, "over");
  assert.deepStrictEqual(dayFit({ sleep: { hours: 8 } }), { clash: [], sleep: null });
  const work = { days: [0], start: "06:00", end: "14:00" };
  const commitments = [{ name: "Gym", days: [1], start: "07:00", end: "08:00" }, { name: "", days: [2], start: "22:00", end: "23:30" }, { name: "Off", days: [], start: "01:00", end: "02:00" }];
  assert.deepStrictEqual(dayFit({ sleep, work, commitments }).clash, ["Work", "A fixed time"]);
  assert.deepStrictEqual(dayFit({ sleep, work: { days: [0], start: "22:00", end: "08:00" } }).clash, ["Work"]);
});

test("winding down comes 30 minutes before bed, and tasks sit at their time or last", () => {
  const rows = planRows(freeze({ wake: "07:00", bed: "00:15", busy: [], sessions: [] }),
    { windDown: true, tasks: [{ text: "Any" }, { text: "Call", at: "08:00" }] });
  assert.deepStrictEqual(rows.map((r) => [r.label, r.start]),
    [["Wake up", "07:00"], ["Call", "08:00"], ["Start winding down", "23:45"], ["Bed", "00:15"], ["Any", null]]);
  assert.ok(!planRows({ wake: "07:00", bed: null }, { windDown: true }).some((r) => r.kind === "wind_down"));
});

test("a free time keeps clear of waking, bed and everything else", () => {
  const day = { wake: "07:00", bed: "23:00", busy: [], sessions: [] };
  assert.strictEqual(freeStart(freeze(day)), "08:00");
  assert.strictEqual(freeStart({ ...day, busy: [{ start: "08:30", end: "17:00" }] }), "17:15");
  assert.strictEqual(freeStart({ ...day, busy: [{ start: "22:00", end: "09:00" }] }), "09:15");
  assert.strictEqual(freeStart({ ...day, busy: [{ start: "07:00", end: "22:50" }] }), null);
  assert.strictEqual(freeStart({ wake: null, bed: null, busy: [], sessions: [] }), "09:00");
  assert.strictEqual(freeStart({ wake: "19:00", bed: "11:00", busy: [{ start: "20:00", end: "23:50" }] }), "00:05");
});

test("things to do come from their own goals first, four at most", () => {
  const ideas = thingIdeas(freeze({ modules: ["study", "work"], study_goals: [{ name: "Piano" }], work: { goal: "Finish the site" }, goals: [{ name: "Run 5 km" }, { name: "Save" }] }));
  assert.deepStrictEqual(ideas, ["Start on Piano", "Finish the site", "Run 5 km", "Plan my week"]);
  assert.deepStrictEqual(thingIdeas({ modules: ["sleep"], study_goals: [{ name: "Piano" }], work: null, goals: [] }), ["Plan my week", "Tidy my desk", "Go for a walk"]);
  assert.ok(isHabit({ kind: "habit", value: { name: " read" } }, "Read") && !isHabit({ kind: "personal", value: { name: "Read" } }, "Read"));
});

test("focus time is asked only where it changes something, and is kept without Work", () => {
  assert.deepStrictEqual([asksFocus(["study"], null), asksFocus(["work"], "employed"), asksFocus(["work"], "freelance"), asksFocus(["study", "work"], "employed"), asksFocus(["sleep"], null)], [true, false, true, true, false]);
  const saved = settings({ modules: ["study"], work: { goal: "Kept" } });
  const sleep = { bedtime: "23:00", wake_time: "07:00" };
  assert.deepStrictEqual(dayChanges({ sleep, focus: "evening", commitments: [] }, saved).work, { goal: "Kept", focus: "evening" });
  assert.ok(!("work" in dayChanges({ sleep, focus: null, commitments: [] }, saved)));
});

test("reminders are saved as they were answered", () => {
  const draft = { sleep: { bedtime: "23:00", wake_time: "07:00" }, work: { days: [0], start: "09:00", end: "17:00" }, commitments: [], windDown: false, stopReminder: false };
  const patch = dayChanges(draft, settings({ modules: ["sleep", "work"] }));
  assert.strictEqual(patch.sleep_schedule.wind_down, false);
  assert.strictEqual(patch.work.stop_reminder, false);
});

test("the weekly need adds up dated study goals only", () => {
  const goal = (date, hours, kind = "study") => ({ kind, value: { name: "x", date, hours } });
  assert.strictEqual(weeklyNeed([], "2026-12-25"), null);
  assert.strictEqual(weeklyNeed([goal(null, 5), goal("2027-01-01", null), goal("2026-12-01", 9), goal("2027-01-08", 9, "personal")], "2026-12-25"), null);
  assert.strictEqual(weeklyNeed([goal("2027-01-08", 20)], "2026-12-25"), 10);
  assert.strictEqual(weeklyNeed([goal("2027-01-08", 20), goal("2026-12-27", 3)], "2026-12-25"), 13);
});

test("your day asks only what the areas need, in order", () => {
  assert.deepEqual(setup.dayStops(["sleep", "study", "work"], null), ["sleep", "kind", "hours", "focus", "fixed"]);
  assert.deepEqual(setup.dayStops(["sleep"], null), ["sleep", "fixed"]);
  assert.deepEqual(setup.dayStops(["work"], "employed"), ["sleep", "kind", "hours", "fixed"]);
  assert.deepEqual(setup.dayStops(["work"], "freelance"), ["sleep", "kind", "hours", "focus", "fixed"]);
  assert.deepEqual(["sleep", "kind", "hours", "focus", "fixed"].map(setup.partOfStop), ["sleep", "work", "work", "focus", "fixed"]);
});

test("a problem with the day names the question that can put it right", () => {
  const fine = { sleep: { bedtime: "23:00", wake_time: "07:00" }, work: null, commitments: [] };
  const gym = { name: "Gym", days: [1], start: "18:00", end: "19:00" };
  assert.equal(setup.dayProblem(fine, ["work"]), null);
  assert.equal(setup.dayProblem({ ...fine, sleep: { bedtime: "", wake_time: "07:00" } }, ["work"]).stop, "sleep");
  assert.equal(setup.dayProblem({ ...fine, work: { days: [], start: "09:00", end: "17:00" } }, ["work"]).stop, "hours");
  const wrong = setup.dayProblem({ ...fine, commitments: [gym, { ...gym, days: [] }] }, []);
  assert.deepEqual([wrong.stop, wrong.fixed], ["fixed", 1]);
  assert.match(wrong.message, /at least one day/);
});
