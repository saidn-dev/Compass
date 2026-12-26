// The rules behind Compass's onboarding, as pure functions: which screen comes next, the day's
// sleep and work arithmetic, saved changes, the AI draft, and the first plan. "Today" is passed in.

import { minutesOf, clockOf, spanOf } from "./dial.js";

const DAY = 1440;
const DRAFT_KEY = "compass.setup.draft";

const list = (value) => (Array.isArray(value) ? value : []);
const on = (modules, area) => list(modules).includes(area);
const number = (value) => typeof value === "number" && Number.isFinite(value);
const text = (value) => (typeof value === "string" ? value.trim() : "");
const blank = (value) => text(value) === "";
const nameKey = (value) => text(value).toLowerCase();
const round2 = (n) => Math.round(n * 100) / 100;
const wrap = (minutes) => ((Math.round(minutes) % DAY) + DAY) % DAY;
const copy = (value) => (value && typeof value === "object" ? { ...value } : {});
const copyCommitments = (items) =>
  list(items).filter((c) => c && typeof c === "object").map((c) => ({ ...c, days: [...list(c.days)] }));

// --- 1. Screens ---

export const STEPS = ["focus", "assistant", "day", "goals", "last_night", "plan"];

export function setupSteps(modules) {
  return STEPS.filter((step) => step !== "last_night" || on(modules, "sleep"));
}

export function stepAfter(step, modules) {
  const steps = setupSteps(modules);
  const i = steps.indexOf(step);
  return i === -1 || i === steps.length - 1 ? null : steps[i + 1];
}

export function stepBefore(step, modules) {
  const steps = setupSteps(modules);
  const i = steps.indexOf(step);
  return i <= 0 ? null : steps[i - 1];
}

export function resumeStep(saved, modules) {
  if (list(modules).length === 0) return "focus";
  if (!STEPS.includes(saved)) return "focus";
  return setupSteps(modules).includes(saved) ? saved : "plan"; // last_night is "plan" without Sleep
}

// --- 2. Which area to improve first ---

export function asksImprove(modules) {
  return new Set(list(modules)).size >= 2;
}

export function improveChoice(choice, modules) {
  return asksImprove(modules) && list(modules).includes(choice) ? choice : null;
}

// --- 3. The sleep arc ---

export const DEFAULT_SLEEP = { bedtime: "23:00", wake_time: "07:00" };

const MIN_ARC = 15;
const MAX_ARC = DAY - MIN_ARC;

const fitSpan = (span) => Math.min(MAX_ARC, Math.max(MIN_ARC, span));
// From one time to another the short way round, -720 to 719.
const shift = (from, to) => ((to - from + DAY + DAY / 2) % DAY) - DAY / 2;

// Moves one end (or the whole arc) on a 24-hour ring. An end dragged past the other one stops 15 minutes from it,
// however far the pointer goes on, instead of turning a short arc into a long one.
export function moveArc({ start, end }, part, to) {
  const from = wrap(start);
  const till = wrap(end);
  const span = spanOf(from, till);
  if (part === "whole") {
    const at = wrap(to);
    return { start: at, end: wrap(at + span) };
  }
  if (part === "start") {
    const kept = fitSpan(span - shift(from, wrap(to)));
    return { start: wrap(till - kept), end: till };
  }
  if (part === "end") {
    const kept = fitSpan(span + shift(till, wrap(to)));
    return { start: from, end: wrap(from + kept) };
  }
  return { start: from, end: till };
}

// --- 4. Hours and the free day ---

export function weekHours({ days, start, end } = {}) {
  const from = minutesOf(start);
  const till = minutesOf(end);
  if (from === null || till === null) return 0;
  const span = spanOf(from, till);
  const count = [0, 1, 2, 3, 4, 5, 6].filter((day) => list(days).includes(day)).length;
  return round2((count * span) / 60);
}

const hasHours = (value) => value && Object.prototype.hasOwnProperty.call(value, "hours") && !("bedtime" in value);
const hasTimes = (value) => value && minutesOf(value.bedtime) !== null && minutesOf(value.wake_time) !== null;

// Adds a repeating block to each weekday's minutes of the day; a block past midnight gives its tail to the next day.
function addBlock(intervals, block, days) {
  const from = minutesOf(block.start);
  const till = minutesOf(block.end);
  if (from === null || till === null) return;
  const span = spanOf(from, till);
  if (span === 0) return;
  for (const day of days) {
    const finish = from + span;
    if (finish <= DAY) intervals[day].push([from, finish]);
    else {
      intervals[day].push([from, DAY]);
      intervals[(day + 1) % 7].push([0, finish - DAY]);
    }
  }
}

function busyMinutes(intervals) {
  const sorted = intervals.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let total = 0;
  let from = -1;
  let till = -1;
  for (const [a, b] of sorted) {
    if (a > till) {
      if (till > from) total += till - from;
      from = a;
      till = b;
    } else if (b > till) till = b;
  }
  if (till > from) total += till - from;
  return total;
}

export function dayTotals({ sleep, work, commitments } = {}) {
  const blocked = Array.from({ length: 7 }, () => []);
  const sleepHours = hasHours(sleep) ? Number(sleep.hours) : null;
  const workHours = hasHours(work) ? Number(work.hours) : null;
  const sleepMinutes = sleepHours !== null ? sleepHours * 60
    : hasTimes(sleep) ? spanOf(minutesOf(sleep.bedtime), minutesOf(sleep.wake_time)) : 0;

  if (hasTimes(sleep)) addBlock(blocked, { start: sleep.bedtime, end: sleep.wake_time }, [0, 1, 2, 3, 4, 5, 6]);
  if (work && !hasHours(work)) addBlock(blocked, work, list(work.days).filter((d) => [0, 1, 2, 3, 4, 5, 6].includes(d)));
  for (const c of list(commitments)) if (c) addBlock(blocked, c, list(c.days).filter((d) => [0, 1, 2, 3, 4, 5, 6].includes(d)));

  // Hours alone have no place on the clock, so they come off each day after the blocks.
  const offEach = (sleepHours ?? 0) * 60 + (workHours ?? 0) * 60 / 7;
  const byDay = blocked.map((intervals) => Math.max(0, DAY - busyMinutes(intervals) - offEach));
  const average = byDay.reduce((sum, m) => sum + m, 0) / 7;
  return {
    sleepMinutes,
    workHours: !work ? 0 : workHours !== null ? workHours : weekHours(work),
    freeMinutes: Math.round(average / 5) * 5,
    byDay,
  };
}

// Does the day work? clash: what overlaps the sleep times, by name. sleep: "under", "in" or "over" the usual
// range of hours, null without sleep times. Not compared with the sleep target: that is set from these same times.
export function dayFit({ sleep, work, commitments } = {}, [least, most] = [7, 9]) {
  if (!hasTimes(sleep)) return { clash: [], sleep: null };
  const bed = minutesOf(sleep.bedtime);
  const night = spanOf(bed, minutesOf(sleep.wake_time));
  const overlaps = (block) => {
    const from = minutesOf(block?.start);
    const till = minutesOf(block?.end);
    if (from === null || till === null || list(block.days).length === 0) return false;
    return wrap(from - bed) < night || wrap(bed - from) < spanOf(from, till);
  };
  const blocks = [...(work ? [{ ...work, name: "Work" }] : []), ...list(commitments).filter(Boolean)];
  return {
    clash: blocks.filter(overlaps).map((block) => text(block.name) || "A fixed time"),
    sleep: night < least * 60 ? "under" : night > most * 60 ? "over" : "in",
  };
}

// --- 5. Your day: saved changes and checks ---

// "When do you focus best?" places study sessions and times the work tip. For employed people without Study it changes
// nothing (their brief says when to stop), so it isn't asked.
export const asksFocus = (modules, kind) => on(modules, "study") || (on(modules, "work") && kind !== "employed");

function withTarget(targets, area, value, mode) {
  let found = false;
  const next = list(targets).map((t) => {
    if (!t || t.area_id !== area) return copy(t);
    found = true;
    return { ...t, target: value, mode };
  });
  if (!found) next.push({ area_id: area, target: value, mode });
  return next;
}

function oldTarget(settings, area) {
  return list(settings.targets).find((t) => t && t.area_id === area) || null;
}

export function dayChanges(draft, settings) {
  const modules = settings.modules;
  const old = settings.work || {};
  const oldSleep = settings.sleep_schedule || null;
  const patch = {};
  let targets = null;

  const sleep = draft.sleep || {};
  const setTarget = (area, value, mode) => {
    const saved = oldTarget(settings, area);
    if (saved && saved.target === value && saved.mode === mode) return;
    targets = withTarget(targets ?? settings.targets, area, value, mode);
  };

  if (hasHours(sleep)) {
    patch.sleep_schedule = null;
    setTarget("sleep", sleep.hours, "up");
  } else {
    patch.sleep_schedule = {
      bedtime: sleep.bedtime,
      wake_time: sleep.wake_time,
      wind_down: draft.windDown ?? oldSleep?.wind_down ?? true,
    };
  }

  if (on(modules, "work")) {
    const kind = draft.kind === undefined ? old.kind ?? null : draft.kind;
    const focus = draft.focus === undefined ? old.focus ?? null : draft.focus;
    const work = { ...old, kind, focus };
    if (draft.stopReminder !== undefined) work.stop_reminder = draft.stopReminder;
    if (Array.isArray(old.goal_steps)) work.goal_steps = [...old.goal_steps];
    if (Array.isArray(old.derailers)) work.derailers = [...old.derailers];
    const picked = draft.work;
    if (picked && hasHours(picked)) {
      work.schedule = null;
      work.hours_vary = true;
      const saved = oldTarget(settings, "work");
      const mode = kind === "employed" ? "limit" : kind !== null ? "up" : saved?.mode ?? "up";
      setTarget("work", picked.hours, mode);
    } else if (picked) {
      work.schedule = { days: [...list(picked.days)], start: picked.start, end: picked.end };
      work.hours_vary = false;
    } else {
      work.schedule = null;
      work.hours_vary = false;
    }
    patch.work = work;
  } else if (on(modules, "study") && draft.focus !== undefined && draft.focus !== (old.focus ?? null)) {
    patch.work = { ...old, focus: draft.focus }; // kept with the work answers, and used for study sessions too
  }

  if (targets !== null) patch.targets = targets;
  patch.commitments = copyCommitments(draft.commitments);
  patch.onboarding_step = "goals";
  return patch;
}

function badTime(value) {
  return minutesOf(value) === null;
}

export function checkDay(draft, modules) {
  const sleep = draft.sleep || {};
  if (hasHours(sleep)) {
    const h = sleep.hours;
    if (!(number(h) && h > 0 && h <= 24)) return "Sleep hours must be above 0 and at most 24.";
  } else {
    if (badTime(sleep.bedtime) || badTime(sleep.wake_time)) return "Bedtime and wake-up time need HH:MM times.";
    if (sleep.bedtime === sleep.wake_time) return "Bedtime and wake-up time can't be the same.";
  }

  const work = draft.work;
  if (work && on(modules, "work")) {
    if (hasHours(work)) {
      const h = work.hours;
      if (!(number(h) && h > 0 && h <= 168)) return "Work hours must be above 0 and at most 168.";
    } else {
      if (badTime(work.start) || badTime(work.end)) return "Work start and end need HH:MM times.";
      if (work.start === work.end) return "Work start and end can't be the same.";
      if (list(work.days).length === 0) return "Pick at least one work day.";
    }
  }

  for (const c of list(draft.commitments)) {
    if (!c) continue;
    const name = text(c.name);
    if (name === "") return "A fixed time needs a name.";
    if (list(c.days).length === 0) return `"${name}" needs at least one day.`;
    if (badTime(c.start) || badTime(c.end)) return `"${name}" needs HH:MM start and end times.`;
    if (c.start === c.end) return `"${name}" can't start and end at the same time.`;
  }
  return null;
}

// Your day asks one thing at a time. A stop is one question; a part is what a tab names: Work has two stops.
export function dayStops(modules, kind) {
  return ["sleep", ...(on(modules, "work") ? ["kind", "hours"] : []), ...(asksFocus(modules, kind) ? ["focus"] : []), "fixed"];
}
export const partOfStop = (stop) => (stop === "kind" || stop === "hours" ? "work" : stop);

// The first thing wrong with the day, and the stop that can put it right: { stop, message, fixed? }, or null.
// fixed: which of the fixed times it is about.
export function dayProblem(draft, modules) {
  const fine = { sleep: DEFAULT_SLEEP, work: null, commitments: [] };
  const say = (stop, part, more = {}) => {
    const message = checkDay({ ...fine, ...part }, modules);
    return message && { stop, message, ...more };
  };
  return say("sleep", { sleep: draft.sleep }) || say("hours", { work: draft.work })
    || list(draft.commitments).map((c, i) => say("fixed", { commitments: [c] }, { fixed: i })).find(Boolean) || null;
}

// --- 6. Goals ---

export const GOAL_LIMITS = { study: 5, work: 1, personal: 3, habit: 10 };

export function goalItems(settings) {
  const items = [];
  const modules = settings.modules;
  if (on(modules, "study")) {
    for (const goal of list(settings.study_goals)) items.push({ kind: "study", value: { ...goal } });
  }
  const work = settings.work || {};
  if (on(modules, "work") && (!blank(work.goal) || !blank(work.role))) {
    items.push({
      kind: "work",
      value: { goal: work.goal ?? null, role: work.role ?? null, derailers: [...list(work.derailers)] },
    });
  }
  for (const goal of list(settings.goals)) items.push({ kind: "personal", value: { ...goal } });
  for (const habit of list(settings.habits)) items.push({ kind: "habit", value: { ...habit } });
  return items;
}

export function canAdd(kind, items, modules) {
  if (!Object.prototype.hasOwnProperty.call(GOAL_LIMITS, kind)) return false;
  if ((kind === "study" || kind === "work") && !on(modules, kind)) return false;
  return list(items).filter((item) => item && item.kind === kind).length < GOAL_LIMITS[kind];
}

export function firstKind(improve, modules) {
  return (improve === "study" || improve === "work") && on(modules, improve) ? improve : null;
}

export function checkGoalItem(kind, value) {
  const v = value || {};
  if (!Object.prototype.hasOwnProperty.call(GOAL_LIMITS, kind)) return "Choose a kind of goal.";
  if (kind === "work") {
    if (blank(v.goal) && blank(v.role)) return "Add a work goal or a role.";
    if (text(v.goal).length > 100 || text(v.role).length > 100) return "Keep the work goal and role to 100 characters or fewer.";
  } else {
    if (blank(v.name)) return "Add a name.";
    if (text(v.name).length > 100) return "Keep the name to 100 characters or fewer.";
  }
  if (kind === "study" && v.hours !== null && v.hours !== undefined && v.hours !== "") {
    if (!(number(v.hours) && v.hours > 0 && v.hours <= 1000)) return "Study hours must be above 0 and at most 1000.";
  }
  if (kind === "personal" && text(v.detail).length > 200) return "Keep the detail to 200 characters or fewer.";
  return null;
}

// Small habits that suit anyone, offered to tap instead of type.
export const HABIT_IDEAS = ["Drink enough water", "Go for a walk", "Stretch", "Read", "Tidy up for 10 minutes", "Plan tomorrow", "Write a few lines", "No screens before bed"];

export const isHabit = (item, name) => item?.kind === "habit" && nameKey(item.value?.name) === nameKey(name);

// newId: makes the id of a habit that has none. It must be new for good: the logs are kept under it.
export function goalsChanges(items, settings, newId) {
  const modules = settings.modules;
  const all = list(items);
  const changes = {};

  if (on(modules, "study")) {
    changes.study_goals = all.filter((i) => i && i.kind === "study").map((i) => copy(i.value));
  }
  changes.goals = all.filter((i) => i && i.kind === "personal").map((i) => copy(i.value));

  changes.habits = all.filter((i) => i && i.kind === "habit").map((i) => {
    const habit = copy(i.value);
    return habit.id ? habit : { ...habit, id: newId() };
  });

  if (on(modules, "work")) {
    const old = settings.work || {};
    const work = { ...old };
    if (Array.isArray(old.goal_steps)) work.goal_steps = [...old.goal_steps];
    const item = all.find((i) => i && i.kind === "work");
    work.goal = item ? item.value?.goal ?? null : null;
    work.role = item ? item.value?.role ?? null : null;
    work.derailers = item ? [...list(item.value?.derailers)] : [];
    changes.work = work;
  }

  changes.onboarding_step = on(modules, "sleep") ? "last_night" : "plan";
  return changes;
}

// --- 7. Hours now and the weekly aim ---

// Hours a week the study goals with a date and hours need, to the next half hour, or null without any.
export function weeklyNeed(items, today) {
  const dayOf = (key) => Date.parse(`${key}T00:00:00Z`) / 86_400_000;
  let hours = 0;
  for (const { kind, value } of list(items)) {
    if (kind !== "study" || blank(value?.date) || !number(value.hours)) continue;
    const left = dayOf(value.date) - dayOf(today);
    if (left >= 0) hours += (value.hours / Math.max(1, left)) * Math.min(7, Math.max(1, left));
  }
  return hours > 0 ? Math.ceil(hours * 2) / 2 : null;
}

export function checkHours(value, isAim) {
  if (value === null || value === undefined) return null;
  if (!number(value)) return "Enter hours as a number.";
  if (value < 0 || value > 168 || (isAim && value === 0)) {
    return isAim ? "Aim for more than 0 and at most 168 hours." : "Hours must be from 0 to 168.";
  }
  return null;
}

export function hoursChanges({ now, aim } = {}, settings, today) {
  const modules = settings.modules;
  const patch = {};
  const oldStart = settings.starting_point || null;
  const current = now || {};
  const wanted = aim || null;

  const nowStudy = on(modules, "study") && number(current.study) ? current.study : null;
  const nowWork = on(modules, "work") && number(current.work) ? current.work : null;
  if (nowStudy !== null || nowWork !== null) {
    patch.starting_point = {
      date: oldStart?.date ?? today,
      study_hours: nowStudy !== null ? nowStudy : oldStart?.study_hours ?? null,
      work_hours: nowWork !== null ? nowWork : oldStart?.work_hours ?? null,
    };
  }

  let targets = null;
  const setAim = (area, value) => {
    if (!number(value)) return;
    const saved = oldTarget(settings, area);
    if (saved && saved.target === value) return;
    targets = withTarget(targets ?? settings.targets, area, value, saved?.mode ?? "up");
  };
  if (on(modules, "study")) setAim("study", wanted?.study);
  if (on(modules, "work") && !settings.work?.schedule) setAim("work", wanted?.work);
  if (targets !== null) patch.targets = targets;

  return patch;
}

// --- 8. The AI draft ---

function draftTimes(value) {
  return Boolean(value && minutesOf(value.bedtime) !== null && minutesOf(value.wake_time) !== null);
}

function draftSchedule(value) {
  return Boolean(value && list(value.days).length > 0 && !badTime(value.start) && !badTime(value.end));
}

function placeSleep(draft, settings) {
  if (draftTimes(draft.sleep_schedule)) return { sleep: { bedtime: draft.sleep_schedule.bedtime, wake_time: draft.sleep_schedule.wake_time }, filled: true };
  if (draftTimes(settings.sleep_schedule)) return { sleep: { bedtime: settings.sleep_schedule.bedtime, wake_time: settings.sleep_schedule.wake_time }, filled: false };
  const target = oldTarget(settings, "sleep");
  if (on(settings.modules, "sleep") && target && number(target.target)) return { sleep: { hours: target.target }, filled: false };
  return { sleep: { ...DEFAULT_SLEEP }, filled: false };
}

function placeWork(draft, settings) {
  const given = draftSchedule(draft.work_schedule);
  if (!on(settings.modules, "work")) return { work: null, filled: given };
  if (given) {
    return { work: { days: [...draft.work_schedule.days], start: draft.work_schedule.start, end: draft.work_schedule.end }, filled: true };
  }
  const old = settings.work || {};
  if (old.schedule) return { work: { days: [...list(old.schedule.days)], start: old.schedule.start, end: old.schedule.end }, filled: false };
  if (old.hours_vary) {
    const target = oldTarget(settings, "work");
    if (target && number(target.target)) return { work: { hours: target.target }, filled: false };
  }
  return { work: null, filled: false };
}

function draftAsks(draft, screen) {
  const pick = (items, type) => list(items).filter((item) => item && item.screen === screen).map((item) => ({ type, text: item.text }));
  return [...pick(draft.unclear, "unclear"), ...pick(draft.skipped, "skipped")];
}

function draftWorkText(work, key) {
  return !blank(work && work[key]) ? text(work[key]) : null;
}

function placeGoals(draft, settings) {
  const modules = settings.modules;
  const items = goalItems(settings);
  const names = (kind) => new Set(items.filter((i) => i.kind === kind).map((i) => nameKey(i.value?.name)));
  const count = (kind) => items.filter((i) => i.kind === kind).length;

  if (on(modules, "study")) {
    const seen = names("study");
    for (const goal of list(draft.study_goals)) {
      const key = nameKey(goal && goal.name);
      if (!key || seen.has(key) || count("study") >= GOAL_LIMITS.study) continue;
      seen.add(key);
      items.push({ kind: "study", value: { ...goal }, filled: true });
    }
  }

  if (on(modules, "work")) {
    const draftedGoal = draftWorkText(draft.work, "goal");
    const draftedRole = draftWorkText(draft.work, "role");
    if (draftedGoal !== null || draftedRole !== null) {
      const at = items.findIndex((i) => i.kind === "work");
      if (at !== -1) {
        const saved = items[at].value;
        items[at] = {
          kind: "work",
          value: {
            goal: draftedGoal !== null ? draftedGoal : saved.goal ?? null,
            role: draftedRole !== null ? draftedRole : saved.role ?? null,
            derailers: [...list(saved.derailers)],
          },
          filled: true,
        };
      } else {
        items.push({
          kind: "work",
          value: { goal: draftedGoal, role: draftedRole, derailers: [] },
          filled: true,
        });
      }
    }
  }

  const seenPersonal = names("personal");
  for (const goal of list(draft.goals)) {
    const key = nameKey(goal && goal.name);
    if (!key || seenPersonal.has(key) || count("personal") >= GOAL_LIMITS.personal) continue;
    seenPersonal.add(key);
    items.push({ kind: "personal", value: { ...goal }, filled: true });
  }

  const seenHabits = names("habit");
  for (const entry of list(draft.habits)) {
    const name = text(entry);
    const key = name.toLowerCase();
    if (!key || seenHabits.has(key) || count("habit") >= GOAL_LIMITS.habit) continue;
    seenHabits.add(key);
    items.push({ kind: "habit", value: { name }, filled: true });
  }

  return { items, asks: draftAsks(draft, "goals") };
}

function placeCommitments(draft, settings) {
  const commitments = copyCommitments(settings.commitments);
  const seen = new Set(commitments.map((c) => nameKey(c.name)));
  const added = [];
  for (const c of list(draft.commitments)) {
    if (!c) continue;
    const name = text(c.name);
    const key = name.toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    commitments.push({ ...c, name, days: [...list(c.days)] });
    added.push(`commitment:${name}`);
  }
  return { commitments, added };
}

export function placeDraft(draft, settings) {
  const d = draft || {};
  const oldWork = settings.work || {};
  const sleep = placeSleep(d, settings);
  const work = placeWork(d, settings);
  const { commitments, added } = placeCommitments(d, settings);
  const draftedKind = draftWorkText(d.work, "kind");
  const draftedFocus = draftWorkText(d.work, "focus");

  const filled = [];
  if (sleep.filled) filled.push("sleep");
  if (work.filled) filled.push("work");
  if (draftedKind !== null) filled.push("kind");
  if (draftedFocus !== null) filled.push("focus");
  filled.push(...added);

  const day = {
    sleep: sleep.sleep,
    work: work.work,
    kind: draftedKind !== null ? draftedKind : oldWork.kind ?? null,
    focus: draftedFocus !== null ? draftedFocus : oldWork.focus ?? null,
    commitments,
    filled,
    asks: draftAsks(d, "day"),
  };

  const goals = placeGoals(d, settings);

  const unused = [];
  if (!on(settings.modules, "study") && list(d.study_goals).length > 0) unused.push("study");
  if (!on(settings.modules, "work") && draftHasWorkPart(d)) unused.push("work");

  return { improve: improveChoice(d.improve_first, settings.modules), day, goals, unused };
}

function draftHasWorkPart(draft) {
  const schedule = draft.work_schedule;
  const scheduleGiven = schedule != null && (typeof schedule === "object"
    ? list(schedule.days).length > 0 || !blank(schedule.start) || !blank(schedule.end)
    : !blank(schedule));
  return scheduleGiven || ["kind", "role", "goal"].some((key) => draftWorkText(draft.work, key) !== null);
}

const storageOf = (storage) => {
  try {
    return (storage || (() => sessionStorage))();
  } catch {
    return null;
  }
};

export function keepDraft(draft, storage) {
  try {
    const store = storageOf(storage);
    if (store) store.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // The draft is a convenience; a full or blocked store just means no draft is kept.
  }
}

export function readDraft(storage) {
  try {
    const store = storageOf(storage);
    const raw = store && store.getItem(DRAFT_KEY);
    if (raw === null || raw === undefined) return null;
    const value = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

export function dropDraft(storage) {
  try {
    const store = storageOf(storage);
    if (store) store.removeItem(DRAFT_KEY);
  } catch {
    // Nothing to remove when the store is unavailable.
  }
}

// --- 9. Last night ---

export function lastNight({ bedtime, wake_time } = {}) {
  const bed = text(bedtime);
  const wake = text(wake_time);
  if (bed === "" && wake === "") return { changes: null };
  if (bed === "" || wake === "") return { error: "Enter both bedtime and wake-up time." };
  if (minutesOf(bed) === null || minutesOf(wake) === null) return { error: "Use HH:MM times like 23:00 and 07:00." };
  if (bed === wake) return { error: "Bedtime and wake-up time can't be the same." };
  return { changes: { bedtime: clockOf(minutesOf(bed)), wake_time: clockOf(minutesOf(wake)) } };
}

// --- 10. Your first plan and finishing ---

const WIND_DOWN = 30; // minutes, as in winddown.js

// windDown: show when to start winding down. tasks: tomorrow's tasks, at their time or last without one.
export function planRows(plan, { windDown = false, tasks = [] } = {}) {
  if (!plan) return [];
  const wake = minutesOf(plan.wake);
  const bed = minutesOf(plan.bed);
  const base = wake ?? 0;
  const sorted = [];

  const addBlock = (kind, label, start, end, step) => {
    const from = minutesOf(start);
    if (from === null) return;
    const till = minutesOf(end);
    const span = till === null ? 0 : spanOf(from, till);
    const offset = (base - from + DAY) % DAY;
    const row = { kind, label, start, end: end ?? null, step };
    if (wake !== null && span > 0 && offset > 0 && offset < span) {
      // Started before wake-up and still running: it comes right after the wake row, soonest end first.
      sorted.push({ row, key: 0, rank: 1, extra: span - offset });
    } else {
      sorted.push({ row, key: (from - base + DAY) % DAY, rank: 2, extra: 0 });
    }
  };

  for (const b of list(plan.busy)) {
    if (b) addBlock(b.label === "Work" ? "work" : "fixed", b.label ?? "", b.start, b.end, "day");
  }
  for (const s of list(plan.sessions)) {
    if (s) addBlock("session", s.goal ?? "", s.start, s.end ?? null, "goals");
  }
  if (wake !== null) {
    sorted.push({ row: { kind: "wake", label: "Wake up", start: plan.wake, end: null, step: "day" }, key: 0, rank: 0, extra: 0 });
  }
  if (bed !== null) {
    sorted.push({ row: { kind: "bed", label: "Bed", start: plan.bed, end: null, step: "day" }, key: (bed - base + DAY) % DAY, rank: 3, extra: 0 });
  }

  if (bed !== null && windDown) {
    const at = wrap(bed - WIND_DOWN);
    sorted.push({ row: { kind: "wind_down", label: "Start winding down", start: clockOf(at), end: null, step: "day" }, key: (at - base + DAY) % DAY, rank: 3, extra: 0 });
  }
  for (const task of list(tasks)) {
    const at = minutesOf(task.at);
    sorted.push({ row: { kind: "task", label: task.text, start: at === null ? null : task.at, end: null, step: null }, key: at === null ? DAY : (at - base + DAY) % DAY, rank: 2, extra: 0 });
  }

  sorted.sort((a, b) => a.key - b.key || a.rank - b.rank || a.extra - b.extra);
  return sorted.map((entry) => entry.row);
}

// The first free time of the plan's day that fits this many minutes, "HH:MM", or null. Like the server's day plan it
// leaves the hour after waking and before bed alone, and 15 minutes around everything else.
export function freeStart(plan, minutes = 25) {
  const wake = minutesOf(plan?.wake) ?? 8 * 60;
  const awake = spanOf(wake, minutesOf(plan?.bed) ?? 22 * 60) || DAY;
  const taken = [];
  for (const block of [...list(plan?.busy), ...list(plan?.sessions)]) {
    const from = minutesOf(block?.start);
    const till = minutesOf(block?.end);
    if (from === null || till === null) continue;
    const at = wrap(from - wake);
    const span = spanOf(from, till);
    // Once for this day, and once for a block still running from the night before.
    taken.push([at - 15, at + span + 15], [at - DAY - 15, at - DAY + span + 15]);
  }
  taken.sort((a, b) => a[0] - b[0]);
  let free = 60;
  for (const [from, till] of [...taken, [awake - 60, DAY]]) {
    if (Math.min(from, awake - 60) - free >= minutes) break;
    free = Math.max(free, Math.ceil(till / 5) * 5);
  }
  return free + minutes <= awake - 60 ? clockOf(wrap(wake + free)) : null;
}

// Things to get done, from their own goals first.
export function thingIdeas(settings) {
  const modules = settings.modules;
  const own = [
    ...(on(modules, "study") ? list(settings.study_goals).map((g) => `Start on ${text(g?.name)}`) : []),
    ...(on(modules, "work") && !blank(settings.work?.goal) ? [text(settings.work.goal)] : []),
    ...list(settings.goals).map((g) => text(g?.name)),
  ].filter(Boolean);
  const names = new Map([...own.slice(0, 3), "Plan my week", "Tidy my desk", "Go for a walk"].map((name) => [nameKey(name), name]));
  return [...names.values()].slice(0, 4);
}

// With Study on, no goal has both a date and hours, so the plan has no sessions to place.
export function needsDates(settings) {
  if (!on(settings.modules, "study")) return false;
  return !list(settings.study_goals).some((goal) => goal && !blank(goal.date) && number(goal.hours) && goal.hours > 0);
}

export function firstAction(modules, improve) {
  const areas = ["study", "work"].filter((area) => on(modules, area));
  if (areas.length === 0) return { kind: "home" };
  const area = (improve === "study" || improve === "work") && areas.includes(improve) ? improve : areas[0];
  return { kind: "session", area, minutes: 25, other: 15 };
}

export function finishChanges() {
  return { onboarded: true, onboarding_step: null };
}
