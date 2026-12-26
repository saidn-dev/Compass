// Onboarding, Your day: one 24-hour ring, with the question in its middle. Next goes through the questions one at a time
// (dayStops in setup.js): sleep, kind of work, work hours, best focus time, fixed times. The tabs under the ring jump.
// Everything on the ring can be dragged or typed. On a phone the ring is smaller and the question stands under it.
// Its answers: { sleep, work, kind, focus, commitments, filled, asks }, as setup.js's placeDraft gives them.

import { getSleepSuggestion } from "../api.js";
import { clockOf, minutesOf } from "../dial.js";
import { timeField } from "../fields.js";
import { icon } from "../icons.js";
import { durationText, escapeHtml } from "../render.js";
import { asksFocus, dayChanges, dayFit, dayProblem, dayStops, dayTotals, DEFAULT_SLEEP, partOfStop } from "../setup.js";
import { askHtml, asksHtml, choice, pills, swapper, syncTabs, tabsHtml } from "./parts.js";
import { bindRing, renderRing, updateRing } from "./ring.js";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
// [value, words, icon]
const KINDS = [["employed", "Employed", "building"], ["freelance", "Self-employed", "laptop"], ["student", "Working while studying", "school"], ["job_hunting", "Looking for work", "search"], ["other", "Something else", "more"]];
const FOCUS = [["morning", "Morning", "sunrise"], ["afternoon", "Afternoon", "sun"], ["evening", "Evening", "moon"], ["varies", "It varies", "shuffle"]];
const AGES = [["under_18", "Under 18"], ["18_25", "18 to 25"], ["26_64", "26 to 64"], ["65_plus", "65 or over"]];
// Tapping one names a new fixed time; "" is the person's own.
const FIXED = [["Class", "Class", "school"], ["Prayer", "Prayer", "pray"], ["Gym", "Gym", "barbell"], ["School run", "School run", "bus"], ["", "Something else", "pencil"]];
// The planner's own hours for each answer (FOCUS_TIMES in server/app/day_plan.py).
const FOCUS_HOURS = { morning: { start: "05:00", end: "12:00" }, afternoon: { start: "12:00", end: "17:00" }, evening: { start: "17:00", end: "00:00" } };
const HABITS = [["alcohol", "Alcohol", "glass"], ["caffeine", "Caffeine after midday", "coffee"], ["screens", "Screens in bed", "phone"], ["naps", "Long or late naps", "bed"], ["late_meals", "Heavy meals late", "meal"], ["nicotine", "Nicotine", "smoking"]];

const has = (ctx, area) => ctx.settings.modules.includes(area);
const isHours = (value) => Boolean(value && "hours" in value);

function start(ctx) {
  const day = ctx.begin("day");
  const target = (area) => {
    const saved = ctx.settings.targets.find((t) => t.area_id === area) ?? {};
    return saved.target ?? ctx.areas.find((a) => a.id === area)?.default_target ?? null;
  };
  // A new Sleep area comes with a target in hours that nobody chose, so until they do, the arc is shown.
  const passed = ["goals", "last_night", "plan"].includes(ctx.settings.onboarding_step);
  const untouched = target("sleep") === ctx.areas.find((a) => a.id === "sleep")?.default_target;
  if (isHours(day.sleep) && !passed && untouched) day.sleep = { ...DEFAULT_SLEEP };
  const stops = dayStops(ctx.settings.modules, day.kind);
  return {
    ...day,
    stop: ctx.way < 0 ? stops.at(-1) : stops[0], // coming back from Goals, it opens at its end
    done: new Set(passed ? stops : []), // the stops they have been through, for the ticks
    open: day.commitments.length ? 0 : null, // the fixed time in hand
    // The other way of answering, kept so switching back and forth loses nothing.
    spare: { sleepTimes: { ...DEFAULT_SLEEP }, sleepHours: { hours: target("sleep") }, workTimes: { days: [0, 1, 2, 3, 4], start: "09:00", end: "17:00" }, workHours: { hours: target("work") } },
    windDown: ctx.settings.sleep_schedule?.wind_down ?? true,
    stopReminder: ctx.settings.work?.stop_reminder ?? true,
    answers: { age: "", shifts: false, habits: [] },
    advice: null,
  };
}

// A name for each fixed time that stays with it when another one is removed.
const names = new WeakMap();
let named = 0;
function nameOf(commitment) {
  if (!names.has(commitment)) names.set(commitment, `c${(named += 1)}`);
  return names.get(commitment);
}

// The object and the two fields behind an arc: "sleep", "work" or a fixed time's own name.
function behind(state, id) {
  if (id === "sleep") return [state.sleep, "bedtime", "wake_time"];
  if (id === "work") return [state.work, "start", "end"];
  return [state.commitments.find((c) => nameOf(c) === id), "start", "end"];
}

const partsOf = (ctx, state) => [...new Set(dayStops(ctx.settings.modules, state.kind).map(partOfStop))];

function ringOf(ctx, state) {
  const arcs = [];
  if (!isHours(state.sleep)) arcs.push({ id: "sleep", label: "Sleep", start: state.sleep.bedtime, end: state.sleep.wake_time, ends: ["Bedtime", "Wake up"], icons: ["moon", "sun"], on: state.stop === "sleep" });
  if (state.work && !isHours(state.work)) arcs.push({ id: "work", label: "Work", start: state.work.start, end: state.work.end, ends: ["Work starts", "Work ends"], on: partOfStop(state.stop) === "work" });
  state.commitments.forEach((c, i) => {
    const name = c.name.trim() || "Fixed time";
    arcs.push({ id: nameOf(c), tone: "fixed", label: name, start: c.start, end: c.end, ends: [`${name} starts`, `${name} ends`], on: state.stop === "fixed" && state.open === i });
  });
  const { freeMinutes } = dayTotals(state);
  const band = asksFocus(ctx.settings.modules, state.kind) && FOCUS_HOURS[state.focus] ? { ...FOCUS_HOURS[state.focus], on: state.stop === "focus" } : null;
  return { arcs, band, words: { label: "Free time", figure: durationText(freeMinutes), note: "a day, on average", minutes: freeMinutes } };
}

const hoursText = (hours) => `${Math.round(hours * 10) / 10} h`;

function totalsHtml(ctx, state) {
  const { sleepMinutes, workHours } = dayTotals(state);
  return `<li><b>${durationText(sleepMinutes)}</b> of sleep a night</li>
    ${has(ctx, "work") && state.work ? `<li><b>${hoursText(workHours)}</b> of work a week</li>` : ""}`;
}

// One line that says whether the day works, kept up to date while an arc is dragged.
function fitText(ctx, state) {
  const open = state.commitments[state.open];
  if (state.stop === "fixed" && open && open.days.length === 0) return `Pick the days for ${open.name.trim() || "it"}.`;
  if (state.stop === "kind") return state.kind === "employed" ? "Your hours are a limit to keep." : state.kind ? "Your hours are something to reach." : "";
  const range = state.advice?.range ?? "7-9 h";
  const { clash, sleep } = dayFit(state, range.match(/[\d.]+/g).map(Number));
  if (clash.length) return `${clash.join(" and ")} ${clash.length === 1 ? "overlaps" : "overlap"} your sleep.`;
  if (sleep === null || state.stop !== "sleep") return "";
  return `That's ${{ under: "less than", in: "in", over: "more than" }[sleep]} the usual ${range} of sleep${state.advice ? "" : " for adults"}.`;
}

const timeBox = (key, label, value, sign) => {
  const id = `setup-${key.replaceAll(".", "-")}`;
  return `<div class="field"><label for="${id}">${sign ? icon(sign) : ""}${label}</label>
    ${timeField(`<input id="${id}" data-key="${key}" type="text" inputmode="numeric" autocomplete="off" maxlength="5" placeholder="--:--" data-time value="${escapeHtml(value ?? "")}">`, label.toLowerCase())}</div>`;
};

const hoursBox = (key, label, value, max) => {
  const id = `setup-${key.replace(".", "-")}`;
  return `<div class="field"><label for="${id}">${label}</label>
    <div class="input-unit"><input id="${id}" data-key="${key}" type="number" inputmode="decimal" min="0" max="${max}" step="0.25" value="${escapeHtml(value ?? "")}"><span class="unit">h</span></div></div>`;
};

const dayBoxes = (name, days, words) => `<fieldset class="setup-days"><legend class="visually-hidden">${escapeHtml(words)}</legend>
  ${pills(name, DAYS.map((label, i) => [String(i), label]), days.map(String), "checkbox")}</fieldset>`;

// --- The questions, one for each stop ---

// title and why are said above the controls; html is what the answers are given with.
const QUESTIONS = {
  sleep(ctx, state) {
    const on = has(ctx, "sleep");
    const vary = isHours(state.sleep);
    return {
      title: "When do you sleep?",
      why: on ? "Sets your sleep target, tonight's bedtime and your energy forecast." : "So your plan never books you while you sleep.",
      filled: state.filled.includes("sleep"),
      html: `${on ? choice("sleep-mode", [["times", "Set times"], ["hours", "My times vary"]], vary ? "hours" : "times") : ""}
        <div class="day-more">${moreHtml(ctx, state)}</div>`,
    };
  },
  kind: (ctx, state) => ({
    title: "What kind of work do you do?",
    why: "Decides whether your work hours are something to reach or a limit to keep.",
    filled: state.filled.includes("kind"),
    html: pills("work-kind", KINDS, state.kind),
  }),
  hours: (ctx, state) => ({
    title: "When do you work?",
    why: "Keeps your plan clear of work and shows your balance.",
    filled: state.filled.includes("work"),
    html: `${choice("work-mode", [["times", "Set hours"], ["hours", "Hours vary"], ["none", "Not now"]], !state.work ? "none" : isHours(state.work) ? "hours" : "times")}
      <div class="day-more">${moreHtml(ctx, state)}</div>`,
  }),
  focus(ctx, state) {
    const study = has(ctx, "study");
    const tip = has(ctx, "work") && state.kind !== "employed";
    return {
      title: "When do you focus best?",
      why: `${study ? "Your study sessions go here first." : ""}${study && tip ? " " : ""}${tip ? "Your daily brief times its work tip to this." : ""}`,
      filled: state.filled.includes("focus"),
      html: pills("work-focus", FOCUS, state.focus),
    };
  },
  fixed: (ctx, state) => ({
    title: "What else is fixed in your week?",
    why: "Your plan works around these times.",
    filled: Boolean(state.commitments[state.open] && state.filled.includes(`commitment:${state.commitments[state.open].name}`)),
    html: `<div class="day-more">${moreHtml(ctx, state)}</div>`,
  }),
};

// The part of a question that changes with the choice above it.
function moreHtml(ctx, state) {
  if (state.stop === "sleep") {
    const on = has(ctx, "sleep");
    if (isHours(state.sleep)) return hoursBox("sleep.hours", "Hours a night to aim for", state.sleep.hours, 24) + helpButton(state);
    return `<div class="setup-times">${timeBox("sleep.bedtime", "Bedtime", state.sleep.bedtime, "moon")}${timeBox("sleep.wake_time", "Wake up", state.sleep.wake_time, "sun")}</div>
      ${on ? remindBox("windDown", "Remind me 30 minutes before bed", state.windDown) + helpButton(state) : ""}`;
  }
  if (state.stop === "hours") {
    if (!state.work) return `<p class="day-none">Your plan won't hold any time for work.</p>`;
    if (isHours(state.work)) return hoursBox("work.hours", "Hours a week", state.work.hours, 168);
    return `${dayBoxes("work-day", state.work.days, "Work days")}
      <div class="setup-times">${timeBox("work.start", "Work starts", state.work.start)}${timeBox("work.end", "Work ends", state.work.end)}</div>
      ${remindBox("stopReminder", "Remind me when work is about to end", state.stopReminder)}`;
  }
  const c = state.commitments[state.open];
  if (!c) {
    return `<div class="setup-pills">${FIXED.map(([value, label, sign]) => `<button type="button" class="day-chip" data-add-fixed="${value}">${icon(sign)}${label}</button>`).join("")}</div>
      ${state.commitments.length ? `<button type="button" class="day-link" data-open-fixed="${state.commitments.length - 1}">Back to the ones added</button>` : ""}`;
  }
  const i = state.open;
  return `<div class="day-names" role="group" aria-label="Your fixed times">${state.commitments.map((one, at) => (at !== i ? `<button type="button" class="day-chip" data-open-fixed="${at}">${signOf(one.name)}<span>${escapeHtml(one.name.trim() || "New")}</span></button>`
      : `<label class="visually-hidden" for="setup-c-${i}-name">Name</label><input id="setup-c-${i}-name" class="day-chip" data-key="c.${i}.name" type="text" maxlength="100" autocomplete="off" placeholder="Name it" value="${escapeHtml(c.name)}">`)).join("")}
      <button type="button" class="day-chip day-chip-add" data-new-fixed>${icon("plus")}Add</button></div>
    ${dayBoxes(`fixed-day-${i}`, c.days, "Days")}
    <div class="setup-times">${timeBox(`c.${i}.start`, "Starts", c.start)}${timeBox(`c.${i}.end`, "Ends", c.end)}</div>
    <button type="button" class="day-link" data-remove-fixed="${i}">${icon("trash")}<span>Remove ${escapeHtml(c.name.trim() || "this")}</span></button>`;
}

const signOf = (name) => {
  const known = FIXED.find(([value]) => value && value === name.trim());
  return known ? icon(known[2]) : "";
};

const helpButton = (state) => `<button type="button" class="day-link" data-help aria-haspopup="dialog">${icon("help")}${state.advice ? "See your sleep tips" : "Not sure how much sleep you need?"}</button>`;

// What the AI couldn't read stands beside the ring where there is room, else under the question. Only one of the two shows.
function questionHtml(ctx, state) {
  return askHtml({ stop: state.stop, ...QUESTIONS[state.stop](ctx, state), fit: fitText(ctx, state), after: asksHtml(state.asks) });
}

// --- The tabs: each part, its answer, and a tick once they have been through it ---

const TABS = {
  sleep: ["Sleep", "sleep", (state) => (isHours(state.sleep) ? `${state.sleep.hours ?? "–"} h` : `${state.sleep.bedtime || "–"}–${state.sleep.wake_time || "–"}`)],
  work: ["Work", "work", (state) => (state.work ? `${hoursText(dayTotals(state).workHours)} a week` : "No hours")],
  focus: ["Focus", "target", (state) => FOCUS.find(([value]) => value === state.focus)?.[1] ?? "Not set"],
  fixed: ["Fixed times", "clock", (state) => (state.commitments.length === 1 ? state.commitments[0].name.trim() || "1 added" : state.commitments.length ? `${state.commitments.length} added` : "None")],
};
// Been through, nothing wrong with it, and answered: a tick beside "Not set" would say the wrong thing.
const isDone = (ctx, state, part) => dayStops(ctx.settings.modules, state.kind).filter((stop) => partOfStop(stop) === part)
  .every((stop) => state.done.has(stop) && !(stop in { kind: 1, focus: 1 } && !state[stop]));

const tabsOf = (ctx, state) => tabsHtml(partsOf(ctx, state).map((part) => {
  const [label, sign, value] = TABS[part];
  return { id: part, label, sign, value: value(state), here: partOfStop(state.stop) === part, done: isDone(ctx, state, part) };
}));

const remindBox = (key, label, checked) => `<label class="check-option"><input type="checkbox" name="remind" value="${key}"${checked ? " checked" : ""}> ${icon("bell")}<span>${label}</span></label>`;

// Its own sheet over the page, so the question under it stays short.
function helpHtml(state) {
  const { answers, advice } = state;
  const choose = (name, label, options) => `<div class="field"><label for="setup-${name}">${label}</label>
    <select id="setup-${name}" data-answer="${name}"><option value="">Skip</option>${options.map(([value, words]) => `<option value="${value}"${answers[name] === value ? " selected" : ""}>${words}</option>`).join("")}</select></div>`;
  return `<h2 id="day-help-title">How much sleep do you need?</h2>
    ${advice ? `<div class="day-advice"><p>Usual range: ${escapeHtml(advice.range)} a night.</p>
      ${advice.tips.length ? `<ul>${advice.tips.map((tip) => `<li>${escapeHtml(tip)}</li>`).join("")}</ul>` : ""}
      ${advice.notes.map((note) => `<p>${escapeHtml(note)}</p>`).join("")}<p class="hint">General guidance, not medical advice.</p></div>` : ""}
    <p class="hint">Answer what you like. These answers are not saved. The suggestion keeps your wake-up time.</p>
    ${choose("age", "Age", AGES)}
    <label class="check-option"><input type="checkbox" name="shifts"${answers.shifts ? " checked" : ""}> <span>I work shifts</span></label>
    <fieldset><legend>Habits that affect sleep</legend>${pills("sleep-habit", HABITS, answers.habits, "checkbox")}</fieldset>
    <p class="form-error day-help-error" role="alert" hidden></p>
    <div class="form-actions form-actions-end"><button type="button" class="btn btn-ghost" data-help-close>Close</button>
      <button type="button" class="btn btn-primary" data-suggest>Put it on the dial</button></div>`;
}

// What a typed box belongs to: [object, field].
function ownerOf(state, key) {
  const [part, a, b] = key.split(".");
  return part === "c" ? [state.commitments[Number(a)], b] : [state[part], a];
}

// The screen that is showing: what within() and save() move. Set by bind().
let shown = null;

export const day = {
  title: "Your day",
  ahead: (ctx) => (ctx.state(() => start(ctx)).stop === dayStops(ctx.settings.modules, ctx.state(() => start(ctx)).kind).at(-1) ? "" : "Skip to Goals"),

  draw(ctx) {
    const state = ctx.state(() => start(ctx));
    const ring = ringOf(ctx, state);
    return `${renderRing(ring)}
      <div class="day-free" aria-hidden="true"><p>Free time</p><p class="day-free-figure" data-ring-figure>${escapeHtml(ring.words.figure)}</p><p>a day, on average</p></div>
      <div class="day-tabs" role="group" aria-label="Parts of your day">${tabsOf(ctx, state)}</div>
      <div class="day-question">${questionHtml(ctx, state)}</div>
      <div class="day-side"><ul class="setup-totals">${totalsHtml(ctx, state)}</ul>
        ${asksHtml(state.asks)}</div>
      <dialog class="dialog day-help" aria-labelledby="day-help-title"></dialog>`;
  },

  bind(body, ctx) {
    const now = () => ctx.state(() => start(ctx));
    const find = (selector) => body.querySelector(selector);

    const sync = (glide = false) => {
      const state = now();
      updateRing(body, ringOf(ctx, state), { glide });
      find(".setup-totals").innerHTML = totalsHtml(ctx, state);
      const fit = fitText(ctx, state);
      if (find(".day-fit") && find(".day-fit").textContent !== fit) find(".day-fit").textContent = fit;
      syncTabs(find(".day-tabs"), tabsOf(ctx, state));
      ctx.actions();
    };

    const swap = swapper(body);

    // Opens a stop. quiet: an arc was tapped, so the focus stays with the pointer.
    const show = (stop, { focusOn, quiet = false, fixed } = {}) => {
      const state = now();
      const stops = dayStops(ctx.settings.modules, state.kind);
      const way = Math.sign(stops.indexOf(stop) - stops.indexOf(state.stop)) || 1;
      if (fixed !== undefined) state.open = fixed;
      state.stop = stop;
      ctx.error("");
      sync(true);
      swap(".day-question", () => questionHtml(ctx, now()), way, quiet ? null : () => find(focusOn ?? "#day-title"));
    };
    // The controls under a choice, or the fixed time in hand, changed: the ring follows and the rest stands still.
    const more = (focusOn) => {
      sync(true);
      swap(".day-more", () => moreHtml(ctx, now()), 0, focusOn && (() => find(focusOn)));
    };

    const wrongAt = (state, stop) => {
      const problem = dayProblem(state, ctx.settings.modules);
      return problem?.stop === stop ? problem : null;
    };
    // Leaving a stop ticks it, when nothing on it is wrong.
    const leaving = (state) => state.done[wrongAt(state, state.stop) ? "delete" : "add"](state.stop);

    shown = {
      show,
      within(by) {
        if (find(".day-help").open) return true;
        const state = now();
        const stops = dayStops(ctx.settings.modules, state.kind);
        const wrong = by > 0 && wrongAt(state, state.stop);
        if (wrong) {
          if (wrong.fixed !== undefined && wrong.fixed !== state.open) {
            state.open = wrong.fixed;
            more();
          }
          ctx.error(wrong.message);
          return true;
        }
        leaving(state);
        const next = stops[stops.indexOf(state.stop) + by];
        if (!next) return false;
        show(next);
        return true;
      },
    };

    bindRing(body, {
      read(id) {
        const [owner, from, till] = behind(now(), id);
        return owner && { start: owner[from], end: owner[till] };
      },
      write(id, times) {
        const state = now();
        const [owner, from, till] = behind(state, id);
        owner[from] = times.start;
        owner[till] = times.end;
        const key = id === "sleep" || id === "work" ? id : `c.${state.commitments.indexOf(owner)}`;
        for (const field of [from, till]) {
          const box = find(`[data-key="${key}.${field}"]`);
          if (!box) continue; // its question is still on its way in
          box.value = owner[field];
          box.removeAttribute("aria-invalid");
        }
        ctx.error("");
        sync();
      },
      pick(id) {
        const state = now();
        leaving(state);
        if (id === "sleep") show("sleep", { quiet: true });
        else if (id === "work") show("hours", { quiet: true });
        else show("fixed", { quiet: true, fixed: state.commitments.findIndex((c) => nameOf(c) === id) });
      },
    });

    body.addEventListener("input", (event) => {
      const box = event.target;
      if (!box.dataset.key) return;
      const [owner, field] = ownerOf(now(), box.dataset.key);
      if (!owner) return;
      owner[field] = field !== "hours" ? box.value : box.value === "" ? null : Number(box.value);
      if (field === "name") find("[data-remove-fixed] span").textContent = `Remove ${box.value.trim() || "this"}`;
      sync(true);
    });

    body.addEventListener("change", (event) => {
      const box = event.target;
      const state = now();
      const { name, value } = box;
      const ticked = () => [...body.querySelectorAll(`input[name="${name}"]:checked`)].map((one) => one.value);
      if (box.dataset.answer) state.answers[box.dataset.answer] = value;
      else if (name === "sleep-habit") state.answers.habits = ticked();
      else if (name === "shifts") state.answers.shifts = box.checked;
      else if (name === "remind") state[value] = box.checked;
      else if (name === "work-kind") {
        state.kind = value; // whether the focus question is asked depends on it
        sync(true);
      } else if (name === "work-focus") {
        state.focus = value;
        sync(true);
      } else if (name === "work-day") {
        state.work.days = ticked().map(Number);
        sync(true);
      } else if (name.startsWith("fixed-day-")) {
        state.commitments[Number(name.slice(10))].days = ticked().map(Number);
        ctx.error("");
        sync(true);
      } else if (name === "sleep-mode") {
        state.spare[isHours(state.sleep) ? "sleepHours" : "sleepTimes"] = state.sleep;
        state.sleep = state.spare[value === "hours" ? "sleepHours" : "sleepTimes"];
        more();
      } else if (name === "work-mode") {
        if (state.work) state.spare[isHours(state.work) ? "workHours" : "workTimes"] = state.work;
        state.work = value === "none" ? null : state.spare[value === "hours" ? "workHours" : "workTimes"];
        more();
      }
    });

    const sheet = find(".day-help");
    const openHelp = () => {
      sheet.innerHTML = helpHtml(now());
      if (!sheet.open) sheet.showModal();
    };
    async function suggest(button) {
      const state = now();
      const { age, shifts, habits } = state.answers;
      const wakeUp = isHours(state.sleep) ? null : minutesOf(state.sleep.wake_time);
      const answers = { habits, ...(age && { age }), ...(shifts && { role: "shift_worker" }), ...(wakeUp !== null && { wake_time: clockOf(wakeUp) }) };
      button.disabled = true;
      try {
        const advice = await getSleepSuggestion(answers);
        if (!body.isConnected) return;
        state.advice = advice;
        if (advice.bedtime) {
          state.sleep = { bedtime: advice.bedtime, wake_time: advice.wake_time };
        } else if (isHours(state.sleep)) {
          state.sleep = { hours: advice.hours };
        } else {
          // Only a length was suggested: keep the wake-up time and move bedtime.
          const wake = minutesOf(state.sleep.wake_time) ?? minutesOf(DEFAULT_SLEEP.wake_time);
          state.sleep = { bedtime: clockOf(wake - advice.hours * 60), wake_time: clockOf(wake) };
        }
        sheet.close();
        show("sleep", { focusOn: "[data-help]" });
      } catch (problem) {
        const box = sheet.querySelector(".day-help-error");
        if (!box) return;
        box.textContent = problem.message;
        box.hidden = false;
      } finally {
        button.disabled = false;
      }
    }

    body.addEventListener("click", (event) => {
      const state = now();
      if (event.target === sheet) { // the dark round it, not the sheet's own edge
        const { left, right, top, bottom } = sheet.getBoundingClientRect();
        if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) sheet.close();
        return;
      }
      const button = event.target.closest("button");
      if (!button) return;
      const { dataset } = button;
      if ("partTab" in dataset) {
        const part = dataset.partTab;
        if (partOfStop(state.stop) === part) return;
        leaving(state);
        show(dayStops(ctx.settings.modules, state.kind).find((stop) => partOfStop(stop) === part));
      } else if ("addFixed" in dataset) {
        state.commitments.push({ name: dataset.addFixed, days: [], start: "18:00", end: "19:00" });
        state.open = state.commitments.length - 1;
        more(dataset.addFixed ? `[name="fixed-day-${state.open}"]` : `#setup-c-${state.open}-name`);
      } else if ("openFixed" in dataset) {
        state.open = Number(dataset.openFixed);
        more(`#setup-c-${state.open}-name`);
      } else if ("newFixed" in dataset) {
        state.open = null;
        more("[data-add-fixed]");
      } else if ("removeFixed" in dataset) {
        state.commitments.splice(Number(dataset.removeFixed), 1);
        state.open = state.commitments.length ? Math.max(0, Number(dataset.removeFixed) - 1) : null;
        ctx.error("");
        more(state.open === null ? "[data-add-fixed]" : `#setup-c-${state.open}-name`);
      } else if ("help" in dataset) openHelp();
      else if ("helpClose" in dataset) sheet.close();
      else if ("suggest" in dataset) suggest(button);
    });

    updateRing(body, ringOf(ctx, now()), { glide: true, from: "nothing" });
  },

  within: (ctx, by) => shown?.within(by) ?? false,

  async save(ctx) {
    const state = ctx.state(() => start(ctx));
    const problem = dayProblem(state, ctx.settings.modules);
    if (problem) {
      if (problem.stop !== state.stop || (problem.fixed ?? state.open) !== state.open) shown?.show(problem.stop, { fixed: problem.fixed });
      return problem.message;
    }
    // Asked now, while the press still counts as theirs; the browser only asks once.
    const bedtime = has(ctx, "sleep") && !isHours(state.sleep) && state.windDown;
    const stop = has(ctx, "work") && state.work && !isHours(state.work) && state.stopReminder;
    if (bedtime || stop) ctx.askForNotifications();
    await ctx.save(dayChanges(state, ctx.settings));
  },
};
