// Onboarding, Your first plan: the ring filled in as tomorrow. First, when no study session is planned, one thing to get
// done, which goes on the ring at a free time; then tomorrow's rows beside it, and the way to Home.

import { getDay, getPlan, patchDay } from "../api.js";
import { shortDate } from "../dates.js";
import { clockOf, minutesOf } from "../dial.js";
import { icon } from "../icons.js";
import { escapeHtml } from "../render.js";
import { firstArea, freeStart, needsDates, planRows, thingIdeas } from "../setup.js";
import { asking, askHtml, link } from "./parts.js";

const TASK_MINUTES = 25;
const SIGNS = { wake: "sunrise", work: "work", fixed: "clock", session: "study", task: "check", wind_down: "moon", bed: "bed" };
const TONES = { wake: "sleep", bed: "sleep", wind_down: "sleep", work: "work", session: "study" };

const esc = (value) => escapeHtml(value ?? "");
let currentPlan = null;
let tasks = []; // tomorrow's
let busy = false;
const undone = () => tasks.filter((task) => !task.done);
const thing = () => undone()[0] ?? null; // what they want to get done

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

function planHtml(ctx) {
  const warnings = (Array.isArray(currentPlan.warnings) ? currentPlan.warnings : []).filter((one) => one?.text);
  return askHtml({
    stop: "plan",
    title: "This is tomorrow, from your answers",
    why: "Tap a row to change it.",
    html: `${warnings.length ? `<ul class="setup-plan-warnings">${warnings.map((one) => `<li>${icon("alert")}<span>${esc(one.text)}</span></li>`).join("")}</ul>` : ""}
      <ol class="setup-plan-rows">${rowsOf(ctx).map(rowHtml).join("")}</ol>
      ${asksThing() ? link("data-ask-thing", "plus", "Add one thing to get done") : ""}
      ${needsDates(ctx.settings || {}) ? `<p class="day-why">Add a date and hours to a study goal to see sessions here.</p>` : ""}`,
  });
}

const screen = asking({
  later: [],
  start: () => ({ typed: "", stop: asksThing() ? "thing" : "plan" }),
  stops: (ctx, state) => (asksThing() || state.stop === "thing" ? ["thing", "plan"] : ["plan"]),
  question: (ctx, state) => (state.stop === "thing" ? thingHtml(ctx, state) : planHtml(ctx)),
  ring: ringOf,
  place: (ctx, state) => (state.stop === "thing" ? "in" : "aside"),
});

let shown = null; // what bind() lends to Next: { add, begin, home }

export const plan = {
  title: "Your first plan",
  place: (ctx) => (currentPlan ? screen.place(ctx) : "in"),
  next(ctx) {
    if (!currentPlan) return null;
    return screen.stateOf(ctx).stop === "thing" ? "Add it" : "Go to Home";
  },
  ahead(ctx) {
    return currentPlan && screen.stateOf(ctx).stop === "thing" ? "Not now" : "";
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
      const area = firstArea(ctx.settings?.modules || [], ctx.settings?.improve_first ?? null);
      const at = freeStart(currentPlan);
      live.now().typed = "";
      return saveTasks([...tasks, { text, done: false, ...(area && { area }), ...(at && { at }) }], "plan");
    }

    shown = {
      add: () => add(live.now().typed),
      show: (stop) => live.show(stop),
    };

    body.addEventListener("input", (event) => {
      if (event.target.id === "setup-thing") live.now().typed = event.target.value;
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

  // Next adds the thing, then goes Home; Back goes from the plan to the thing only when it is still asked.
  async within(ctx, by) {
    if (!currentPlan) return by > 0;
    const { stop } = screen.stateOf(ctx);
    if (by < 0) return screen.within(ctx, by);
    if (stop === "thing") shown.add();
    else await ctx.finish();
    return true;
  },
  async past(ctx) {
    if (screen.stateOf(ctx).stop === "thing") shown.show("plan");
    else await ctx.finish();
    return true;
  },
};
