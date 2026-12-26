// Onboarding, Your first plan: the ring filled in as tomorrow. First, when no study session is planned, one thing to get
// done, which goes on the ring at a free time; then tomorrow's rows beside it, and a way to start or go Home.

import { getDay, getPlan, patchDay } from "../api.js";
import { shortDate } from "../dates.js";
import { clockOf, minutesOf } from "../dial.js";
import { icon } from "../icons.js";
import { escapeHtml } from "../render.js";
import { firstAction, freeStart, needsDates, planRows, thingIdeas } from "../setup.js";
import { asking, askHtml, choice, link } from "./parts.js";

const TASK_MINUTES = 25;
const SIGNS = { wake: "sunrise", work: "work", fixed: "clock", session: "study", task: "check", wind_down: "moon", bed: "bed" };
const TONES = { wake: "sleep", bed: "sleep", wind_down: "sleep", work: "work", session: "study" };

const esc = (value) => escapeHtml(value ?? "");
let currentPlan = null;
let tasks = []; // tomorrow's
let busy = false;
const undone = () => tasks.filter((task) => !task.done);
const thing = () => undone()[0] ?? null; // what they want to get done

const actionOf = (ctx) => firstAction(ctx.settings?.modules || [], ctx.settings?.improve_first ?? null);
const minutesFor = (ctx, state) => (state.minutes === actionOf(ctx).other ? state.minutes : actionOf(ctx).minutes);
const rowsOf = (ctx) => planRows(currentPlan, { windDown: ctx.settings?.sleep_schedule?.wind_down === true, tasks: undone() });
const asksThing = () => Boolean(currentPlan) && !thing() && !currentPlan.sessions?.length;

// The row and the arc it lights go by the same name.
function nameOf(row, i) {
  if (["wake", "bed", "wind_down"].includes(row.kind)) return "sleep";
  return row.kind === "work" ? "work" : `row-${i}`;
}

function ringOf(ctx) {
  const rows = rowsOf(ctx);
  const arcs = rows.flatMap((row, i) => {
    const end = row.kind === "task" && row.start ? clockOf(minutesOf(row.start) + TASK_MINUTES) : row.end;
    return row.start && end ? [{ id: nameOf(row, i), tone: TONES[row.kind] ?? (row.kind === "task" ? "task" : "fixed"), label: row.label, sign: SIGNS[row.kind], start: row.start, end, ends: ["", ""], fixed: true }] : [];
  });
  const { wake, bed } = currentPlan ?? {};
  if (minutesOf(wake) !== null && minutesOf(bed) !== null) arcs.unshift({ id: "sleep", label: "Sleep", sign: "sleep", start: bed, end: wake, ends: ["", ""], fixed: true });
  return { arcs, words: { label: "Tomorrow", figure: shortDate(ctx.tomorrow).replace(/ \d{4}$/, ""), note: minutesOf(wake) === null ? "" : `Up at ${wake}` } };
}

const thingHtml = (ctx, state) => askHtml({
  stop: "thing",
  title: "What's one thing you want to get done?",
  why: "It goes in tomorrow's plan at a free time.",
  html: `<div class="setup-pills">${thingIdeas(ctx.settings || {}).map((name) => `<button type="button" class="day-chip" data-thing="${esc(name)}"><span>${esc(name)}</span></button>`).join("")}</div>
    <div class="field setup-thing"><label for="setup-thing">Or write your own</label><input id="setup-thing" type="text" autocomplete="off" maxlength="200" value="${esc(state.typed)}"></div>`,
});

function rowHtml(row, i) {
  const face = `${icon(SIGNS[row.kind])}<span class="setup-plan-time">${row.start ? esc(row.start) : "Any time"}${row.end ? ` to ${esc(row.end)}` : ""}</span><span class="setup-plan-label">${esc(row.label)}</span>`;
  const tone = TONES[row.kind] ? ` data-tone="${TONES[row.kind]}"` : "";
  return `<li class="setup-plan-row" data-lights="${nameOf(row, i)}"${tone}>${row.kind === "task" ? `<div class="setup-plan-face">${face}</div>${link(`data-remove-thing="${esc(row.label)}" aria-label="Remove ${esc(row.label)}"`, "trash", "Remove")}`
    : `<button type="button" class="setup-plan-face" data-go="${esc(row.step)}" title="Change it">${face}</button>`}</li>`;
}

function planHtml(ctx, state) {
  const action = actionOf(ctx);
  const warnings = (Array.isArray(currentPlan.warnings) ? currentPlan.warnings : []).filter((one) => one?.text);
  const doing = thing();
  const minutes = minutesFor(ctx, state);
  return askHtml({
    stop: "plan",
    title: "This is tomorrow, from your answers",
    why: "Tap a row to change it.",
    html: `${warnings.length ? `<ul class="setup-plan-warnings">${warnings.map((one) => `<li>${icon("alert")}<span>${esc(one.text)}</span></li>`).join("")}</ul>` : ""}
      <ol class="setup-plan-rows">${rowsOf(ctx).map(rowHtml).join("")}</ol>
      ${asksThing() ? link("data-ask-thing", "plus", "Add one thing to get done") : ""}
      ${needsDates(ctx.settings || {}) ? `<p class="day-why">Add a date and hours to a study goal to see sessions here.</p>` : ""}
      ${action.kind === "session" ? `<div class="setup-plan-start"><p><b>Start with ${action.area === "study" ? "Study" : "Work"} now</b>${doing ? `<small>It does “${esc(doing.text)}” today instead of tomorrow.</small>` : ""}</p>
        ${choice("plan-minutes", [action.minutes, action.other].map((n) => [String(n), `${n} min`]), String(minutes), "Session length")}</div>` : ""}`,
  });
}

const screen = asking({
  later: [],
  start: () => ({ minutes: null, typed: "", stop: asksThing() ? "thing" : "plan" }),
  stops: (ctx, state) => (asksThing() || state.stop === "thing" ? ["thing", "plan"] : ["plan"]),
  question: (ctx, state) => (state.stop === "thing" ? thingHtml(ctx, state) : planHtml(ctx, state)),
  ring: ringOf,
  place: (ctx, state) => (state.stop === "thing" ? "in" : "aside"),
});

let shown = null; // what bind() lends to Next: { add, begin, home }

export const plan = {
  title: "Your first plan",
  place: (ctx) => (currentPlan ? screen.place(ctx) : "in"),
  next(ctx) {
    if (!currentPlan) return null;
    const state = screen.stateOf(ctx);
    if (state.stop === "thing") return "Add it";
    return actionOf(ctx).kind === "session" ? `Start ${minutesFor(ctx, state)} minutes` : "Go to Home";
  },
  ahead(ctx) {
    if (!currentPlan) return "";
    if (screen.stateOf(ctx).stop === "thing") return "Not now";
    return actionOf(ctx).kind === "session" ? "Go to Home" : "";
  },
  waiting: () => busy,

  async load(ctx) {
    currentPlan = null;
    tasks = [];
    const [data, day] = await Promise.all([getPlan(ctx.tomorrow), getDay(ctx.tomorrow)]);
    currentPlan = data?.plan ?? null;
    tasks = Array.isArray(day?.tasks) ? day.tasks : [];
  },

  draw(ctx) {
    if (currentPlan) return screen.draw(ctx);
    return `<div class="day-question">${askHtml({ stop: "none", title: "Pick an area first", why: "Your plan is made from your areas and your day.", html: `<button type="button" class="day-chip" data-go="focus">Choose your areas</button>` })}</div>`;
  },

  bind(body, ctx) {
    const live = currentPlan ? screen.open(body, ctx) : null;

    async function saveTasks(next, stop, focusOn) {
      if (busy) return;
      busy = true;
      ctx.actions();
      try {
        tasks = (await patchDay(ctx.tomorrow, { tasks: next })).tasks;
        if (body.isConnected) live.show(stop, { focusOn });
      } catch (problem) {
        ctx.error(problem.message || "Something went wrong.");
      } finally {
        busy = false;
        if (body.isConnected) ctx.actions();
      }
    }

    function add(words) {
      const text = words.trim();
      if (!text) return ctx.error("Write something first, or tap one above.");
      const { area } = actionOf(ctx);
      const at = freeStart(currentPlan);
      live.now().typed = "";
      return saveTasks([...tasks, { text, done: false, ...(area && { area }), ...(at && { at }) }], "plan");
    }

    // Started now, it belongs to today: added there first, so a failure can't lose it.
    async function moveToToday(task) {
      const { at, ...now } = task;
      const day = await getDay(ctx.today);
      if (!day.tasks.some((one) => one.text === task.text)) await patchDay(ctx.today, { tasks: [...day.tasks, now] });
      tasks = (await patchDay(ctx.tomorrow, { tasks: tasks.filter((one) => one !== task) })).tasks;
    }

    shown = {
      add: () => add(live.now().typed),
      show: (stop) => live.show(stop),
      async begin() {
        const { area } = actionOf(ctx);
        const doing = thing();
        const minutes = minutesFor(ctx, live.now());
        if (doing) await moveToToday(doing);
        await ctx.finish({ area, minutes, ...(doing && { task: doing.text }) });
      },
    };

    body.addEventListener("input", (event) => {
      if (event.target.id === "setup-thing") live.now().typed = event.target.value;
    });
    body.addEventListener("change", (event) => {
      if (event.target.name !== "plan-minutes") return;
      live.now().minutes = Number(event.target.value);
      ctx.actions();
    });
    // A row lights its own arc.
    const light = (event) => {
      const row = event.type === "pointerout" || event.type === "focusout" ? null : event.target.closest?.("[data-lights]");
      for (const arc of body.querySelectorAll(".ring-arc")) arc.toggleAttribute("data-quiet", Boolean(row) && arc.dataset.arc !== row.dataset.lights);
    };
    for (const type of ["pointerover", "pointerout", "focusin", "focusout"]) body.addEventListener(type, light);
    body.addEventListener("click", async (event) => {
      const button = event.target.closest?.("button");
      if (!button) return;
      const { go, thing: idea, removeThing } = button.dataset;
      if (idea !== undefined) return add(idea);
      if ("askThing" in button.dataset) return live.show("thing");
      if (removeThing !== undefined) return saveTasks(tasks.filter((task) => task.done || task.text !== removeThing), "plan", "[data-ask-thing]");
      if (!go) return;
      try {
        await ctx.go(go);
      } catch (problem) {
        ctx.error(problem.message || "Something went wrong.");
      }
    });
  },

  // Next adds the thing, then starts; Back goes from the plan to the thing only when it is still asked.
  async within(ctx, by) {
    if (!currentPlan) return by > 0;
    const { stop } = screen.stateOf(ctx);
    if (by < 0) return screen.within(ctx, by);
    if (stop === "thing") shown.add();
    else if (actionOf(ctx).kind === "session") await shown.begin();
    else await ctx.finish();
    return true;
  },
  async past(ctx) {
    if (screen.stateOf(ctx).stop === "thing") shown.show("plan");
    else await ctx.finish();
    return true;
  },
};
