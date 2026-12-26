import test from "node:test";
import assert from "node:assert/strict";

import { focus } from "../js/onboarding/focus.js";
import { goals } from "../js/onboarding/goals.js";
import { lastNight } from "../js/onboarding/last-night.js";
import { plan } from "../js/onboarding/plan.js";
import { assistant } from "../js/onboarding/assistant.js";
import { BRANDS, PROVIDERS } from "../js/ai-providers.js";

const AREAS = [
  { id: "sleep", label: "Sleep" },
  { id: "study", label: "Study" },
  { id: "work", label: "Work" },
];

function makeCtx(modules, overrides = {}) {
  const calls = { saveAreas: [], save: [], go: [], finish: [], errors: [] };
  const settings = {
    modules: [...modules],
    improve_first: null,
    targets: [],
    starting_point: null,
    sleep_schedule: null,
    work: {},
    study_goals: [],
    goals: [],
    habits: [],
    ...(overrides.settings || {}),
  };
  const draft = overrides.draft || { items: [], asks: [] };
  let hasState = false;
  let currentState;
  const ctx = {
    areas: AREAS,
    settings,
    today: "2026-12-25",
    tomorrow: "2026-12-26",
    calls,
    state(start) {
      if (!hasState) {
        currentState = start();
        hasState = true;
      }
      return currentState;
    },
    getState() {
      return currentState;
    },
    begin() {
      return draft;
    },
    redraw() {
      calls.redraw = (calls.redraw || 0) + 1;
    },
    error(message) {
      calls.errors.push(message);
    },
    async save(changes) {
      calls.save.push(changes);
    },
    async saveAreas(ids) {
      calls.saveAreas.push([...ids]);
    },
    async go(step) {
      calls.go.push(step);
    },
    async finish(session) {
      calls.finish.push(session);
    },
  };
  return ctx;
}

async function loadPlan(planValue, ctx) {
  const original = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ plan: planValue }),
  });
  try {
    await plan.load(ctx);
  } finally {
    globalThis.fetch = original;
  }
}

test("focus draw works with one, two and three modules", () => {
  for (const modules of [["sleep"], ["study", "work"], ["sleep", "study", "work"]]) {
    const ctx = makeCtx(modules);
    const html = focus.draw(ctx);
    assert.ok(html.includes("What do you want to work on?") && html.includes('name="focus-area" value="sleep"'));
    // "Improve first" has its own tab and question only with two areas or more.
    assert.equal(html.includes('data-part-tab="first"'), modules.length >= 2);
    ctx.getState().stop = "tone";
    assert.ok(focus.draw(ctx).includes('name="focus-tone" value="direct"'));
    if (modules.length < 2) continue;
    ctx.getState().stop = "first";
    assert.equal([...focus.draw(ctx).matchAll(/name="focus-improve"/g)].length, modules.length);
  }
});

test("goals draw works with one, two and three modules", () => {
  for (const modules of [["sleep"], ["study", "work"], ["sleep", "study", "work"]]) {
    const ctx = makeCtx(modules);
    const html = goals.draw(ctx);
    assert.ok(html.includes('data-add-goal="personal"'));
    for (const area of ["study", "work"]) assert.equal(html.includes(`data-add-goal="${area}"`), modules.includes(area));
    ctx.getState().stop = "habits";
    const habits = goals.draw(ctx);
    assert.ok(habits.includes("Go for a walk") && habits.includes("data-own-habit"));
    assert.equal(habits.includes('data-part-tab="hours"'), modules.length > 1); // Sleep alone has no hours to aim for
    if (modules.length < 2) continue;
    ctx.getState().stop = "hours";
    const hours = goals.draw(ctx);
    assert.ok(hours.includes('data-aim="study"') && hours.includes('data-aim="work"') && hours.includes("data-add-now"));
  }
});

test("last night draw works with one, two and three modules", () => {
  for (const modules of [["sleep"], ["study", "work"], ["sleep", "study", "work"]]) {
    const ctx = makeCtx(modules);
    const html = lastNight.draw(ctx);
    assert.ok(html.includes("Last night"));
    assert.ok(html.includes("23:00 to 07:00"));
    assert.ok(html.includes("data-night=\"bedtime\""));
    assert.ok(html.includes("data-night=\"wake_time\""));
  }
});

test("plan draw works with one, two and three modules", async () => {
  for (const modules of [["sleep"], ["study", "work"], ["sleep", "study", "work"]]) {
    const ctx = makeCtx(modules);
    await loadPlan({ wake: "07:00", bed: "23:00", busy: [], sessions: [], warnings: [] }, ctx);
    plan.draw(ctx);
    ctx.getState().stop = "plan";
    const html = plan.draw(ctx);
    assert.ok(html.includes("Wake up"));
    assert.ok(html.includes("Bed"));
  }
});

test("names and other user text are escaped", async () => {
  const ctx = makeCtx(["study"], {
    draft: {
      items: [{
        kind: "study",
        value: { name: "<b>x", date: "2027-01-02", hours: 5, steps: [], topics: [{ text: "<i>y</i>" }] },
      }],
      asks: [{ type: "skipped", text: "<script>x</script>" }],
    },
  });
  const html = goals.draw(ctx);
  assert.ok(html.includes("&lt;b&gt;x"));
  assert.ok(!html.includes("<b>x"));
  assert.ok(html.includes("&lt;script&gt;x&lt;/script&gt;"));

  const state = ctx.getState();
  state.editing = {
    index: null,
    kind: "study",
    value: { name: "<b>x", date: null, hours: null, steps: [], topics: [] },
    dateText: "",
  };
  const editor = goals.draw(ctx);
  assert.ok(editor.includes('value="&lt;b&gt;x"'));
  assert.equal(goals.next(ctx), "Add goal"); // the gold button saves the goal in hand

  const pctx = makeCtx(["study"]);
  await loadPlan({
    wake: "07:00",
    bed: "23:00",
    busy: [],
    sessions: [{ goal: "<b>x", start: "09:00", end: "10:00" }],
    warnings: [{ text: "<i>w</i>" }],
  }, pctx);
  const phtml = plan.draw(pctx);
  assert.ok(phtml.includes("&lt;b&gt;x"));
  assert.ok(!phtml.includes("<b>x"));
  assert.ok(phtml.includes("&lt;i&gt;w&lt;/i&gt;"));
});

test("focus save refuses no areas and otherwise saves areas first, then improve first", async () => {
  const none = makeCtx([]);
  assert.equal(await focus.save(none), "Pick at least one area.");
  assert.deepEqual(none.calls.saveAreas, []);
  assert.deepEqual(none.calls.save, []);

  const ctx = makeCtx(["study", "work"], { settings: { improve_first: "work", tone: "supportive" } });
  const order = [];
  ctx.saveAreas = async (ids) => {
    order.push(["areas", ids]);
    ctx.settings.modules = [];
  };
  ctx.save = async (changes) => {
    order.push(["save", changes]);
  };
  assert.equal(await focus.save(ctx), undefined);
  assert.deepEqual(order, [
    ["areas", ["study", "work"]],
    ["save", { improve_first: "work", tone: "supportive" }],
  ]);

  const one = makeCtx(["study"], { settings: { improve_first: "work", tone: "supportive" } });
  assert.equal(await focus.save(one), undefined);
  assert.deepEqual(one.calls.save, [{ improve_first: null, tone: "supportive" }]);
});

test("goals save keeps a study goal, gives a habit an id, and saves aims and starting hours", async () => {
  const ctx = makeCtx(["study"], { draft: { items: [], asks: [] } });
  goals.draw(ctx);
  const state = ctx.getState();
  state.items.push({
    kind: "study",
    value: {
      name: "Maths",
      date: "2027-01-10",
      hours: 12,
      steps: [{ text: "Read" }],
      topics: [{ text: "Algebra" }],
    },
  });
  state.items.push({ kind: "habit", value: { name: "Walk" } });
  state.now.study = 3;
  state.aim.study = 8;

  assert.equal(await goals.save(ctx), undefined);
  assert.equal(ctx.calls.save.length, 1);
  const saved = ctx.calls.save[0];
  assert.deepEqual(saved.study_goals, [{
    name: "Maths",
    date: "2027-01-10",
    hours: 12,
    steps: [{ text: "Read" }],
    topics: [{ text: "Algebra" }],
  }]);
  assert.equal(saved.habits.length, 1);
  assert.equal(saved.habits[0].name, "Walk");
  assert.match(saved.habits[0].id, /^h[0-9a-f]{12}$/);
  assert.ok(saved.targets.some((t) => t.area_id === "study" && t.target === 8));
  assert.equal(saved.starting_point.study_hours, 3);
  assert.equal(saved.starting_point.date, "2026-12-25");
  assert.equal(saved.onboarding_step, "plan");
});

test("goals save refuses to save over a goal editor with typed text", async () => {
  const ctx = makeCtx(["study"]);
  goals.draw(ctx);
  ctx.getState().editing = {
    index: null,
    kind: "study",
    value: { name: "Maths", date: null, hours: null, steps: [], topics: [] },
    dateText: "",
  };
  assert.equal(await goals.save(ctx), "Add or cancel the goal you're editing first.");
  assert.equal(ctx.calls.save.length, 0);
});

test("editing study topics keeps an unchanged topic object and its rating", () => {
  const topic = { text: "Algebra", rating: 4 };
  const ctx = makeCtx(["study"], {
    draft: {
      items: [{
        kind: "study",
        value: { name: "Maths", date: null, hours: null, steps: [], topics: [topic] },
      }],
      asks: [],
    },
  });
  goals.draw(ctx);
  const state = ctx.getState();
  state.editing = {
    index: 0,
    kind: "study",
    value: { ...state.items[0].value, topics: [topic] },
    topics: [topic], // the saved ones, as Edit keeps them
    dateText: "",
  };
  const listeners = {};
  const body = {
    addEventListener(type, fn) {
      listeners[type] = fn;
    },
    querySelector() {
      return null;
    },
    querySelectorAll() {
      return [];
    },
  };
  goals.bind(body, ctx);
  const target = {
    dataset: { goalField: "topics" },
    value: "Algebra\nCalculus",
    tagName: "TEXTAREA",
    matches() {
      return false;
    },
    closest(selector) {
      return selector === "[data-goal-field]" ? target : null;
    },
  };
  // Changed, and changed back: the rating is still there.
  target.value = "Algebr";
  listeners.input({ target });
  target.value = "Algebra\nCalculus\nAlgebra";
  listeners.input({ target });
  assert.equal(state.editing.value.topics.length, 2);
  assert.equal(state.editing.value.topics[0], topic);
  assert.equal(state.editing.value.topics[0].rating, 4);
  assert.deepEqual(state.editing.value.topics[1], { text: "Calculus" });
});

test("last night saves both blank as nothing and one blank as an error", async () => {
  const original = globalThis.fetch;
  let fetched = false;
  globalThis.fetch = async () => {
    fetched = true;
    return { ok: true, status: 200, json: async () => ({}) };
  };
  try {
    const blank = makeCtx(["sleep"]);
    lastNight.draw(blank);
    Object.assign(blank.getState(), { bedtime: "", wake_time: "" });
    assert.equal(await lastNight.save(blank), undefined);
    assert.equal(fetched, false);

    const one = makeCtx(["sleep"]);
    lastNight.draw(one);
    Object.assign(one.getState(), { bedtime: "23:00", wake_time: "" });
    assert.equal(await lastNight.save(one), "Enter both bedtime and wake-up time.");
    assert.equal(fetched, false);
  } finally {
    globalThis.fetch = original;
  }
});

test("plan shows Pick an area first when there is no plan", async () => {
  const ctx = makeCtx(["study"]);
  await loadPlan(null, ctx);
  const html = plan.draw(ctx);
  assert.ok(html.includes("Pick an area first"));
  assert.ok(html.includes('data-go="focus"'));
  assert.equal(plan.next(ctx), null);
});

test("plan with rows shows warnings, rows and the finish buttons", async () => {
  const ctx = makeCtx(["study"], { settings: { improve_first: "study", tone: "supportive" } });
  await loadPlan({
    wake: "07:00",
    bed: "23:00",
    busy: [{ label: "Work", start: "09:00", end: "17:00" }],
    sessions: [{ goal: "Maths", start: "18:00", end: "19:00" }],
    warnings: [{ text: "Deadline soon" }],
  }, ctx);
  const html = plan.draw(ctx);
  for (const part of [
    "Wake up", "Work", "Maths", "Bed", "07:00", "09:00 to 17:00",
    "Deadline soon",
    "Add a date and hours to a study goal to see sessions here.",
  ]) {
    assert.ok(html.includes(part), part);
  }
  assert.match(html, /data-go="goals"/);
  assert.match(html, /name="plan-minutes" value="15"/);
  assert.equal(plan.next(ctx), "Start 25 minutes");
  assert.equal(plan.ahead(ctx), "Go to Home");
  ctx.getState().minutes = 15;
  assert.equal(plan.next(ctx), "Start 15 minutes");
});

test("plan with only Sleep has Go to Home as its only finish button", async () => {
  const ctx = makeCtx(["sleep"]);
  await loadPlan({ wake: "07:00", bed: "23:00", busy: [], sessions: [], warnings: [] }, ctx);
  const html = plan.draw(ctx);
  assert.ok(html.includes("one thing you want to get done"));
  ctx.getState().stop = "plan";
  const rows = plan.draw(ctx);
  assert.ok(rows.includes("Wake up") && rows.includes("Bed") && rows.includes("data-ask-thing"));
  assert.equal(plan.next(ctx), "Go to Home");
  assert.equal(plan.ahead(ctx), "");
  assert.ok(!html.includes("Add a date and hours"));
});

test("work with set hours shows no aim box, and still asks for the hours done now", async () => {
  const ctx = makeCtx(["work"], { settings: { work: { schedule: { days: [0], start: "09:00", end: "17:00" } }, targets: [{ area_id: "work", target: 8, mode: "up" }] } });
  goals.draw(ctx);
  Object.assign(ctx.getState(), { stop: "hours" });
  const html = goals.draw(ctx);
  assert.doesNotMatch(html, /data-aim="work"/);
  assert.match(html, /data-now="work"/);
  assert.match(html, /8 h a week, from Your day/);
  ctx.getState().now.work = 6;
  await goals.save(ctx);
  assert.equal(ctx.calls.save[0].starting_point.work_hours, 6);
});

test("the AI screen names no company before one is picked, and each one's terms sit beside its yes", async () => {
  const fetched = globalThis.fetch;
  const place = globalThis.location;
  globalThis.location = { hostname: "127.0.0.1" };
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ connected: false, provider: null, monthly_cap: 2, spent: 0 }) });
  try {
    const ctx = makeCtx(["sleep"]);
    await assistant.load();
    const first = assistant.draw(ctx);
    assert.ok(first.includes("Not now") && !first.includes("setup-key") && !first.includes("sent to Anthropic"));
    assert.strictEqual(assistant.next(ctx), null);
    ctx.getState().stop = "company";
    for (const one of BRANDS) assert.ok(assistant.draw(ctx).includes(`value="${one.name}"`));
    assert.ok(!assistant.draw(ctx).includes("setup-plan"));
    ctx.getState().brand = "Gemini";
    assert.ok(assistant.draw(ctx).includes('value="gemini_paid"') && !assistant.draw(ctx).includes('value="openrouter_free"'));
    await assistant.within(ctx, 1);
    assert.match(ctx.calls.errors.at(-1), /free or paid/);
    for (const one of PROVIDERS) {
      Object.assign(ctx.getState(), { company: one.id, stop: "terms", agreed: false });
      const terms = assistant.draw(ctx);
      assert.ok(terms.includes(one.agree) && one.agree.includes(`sent to ${one.company}`) && terms.includes(one.keeps) && terms.includes(one.cost));
      assert.strictEqual(terms.includes("people there may read it"), one.brand === "Gemini");
      assert.ok((one.warning ?? []).every((line) => terms.includes(line)));
      assert.ok(terms.includes("data-other-ai"));
      // The yes comes before the key is asked for.
      assert.equal(await assistant.within(ctx, 1), true);
      assert.match(ctx.calls.errors.at(-1), /Tick the box/);
      ctx.getState().stop = "key";
      const key = assistant.draw(ctx);
      assert.ok(key.includes(one.keysPage) && key.includes("setup-key"));
      assert.equal(assistant.next(ctx), "Connect");
      assert.ok(key.includes("data-other-ai"));
    }
  } finally {
    globalThis.fetch = fetched;
    globalThis.location = place;
  }
});

test("with an AI connected, another one can be picked, and Back returns to it", async () => {
  const fetched = globalThis.fetch;
  const place = globalThis.location;
  globalThis.location = { hostname: "127.0.0.1" };
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ connected: true, provider: "gemini", model: "m", monthly_cap: 2, spent: 0 }) });
  try {
    const ctx = makeCtx(["sleep"]);
    await assistant.load();
    assert.ok(assistant.draw(ctx).includes("data-other-ai"));
    Object.assign(ctx.getState(), { changing: true, stop: "company", brand: "Gemini", company: "gemini" });
    const html = assistant.draw(ctx);
    assert.ok(html.includes("Your current AI stays connected until the new key works.") && html.includes('value="OpenRouter"'));
    assert.equal(assistant.next(ctx), "Next");
  } finally {
    globalThis.fetch = fetched;
    globalThis.location = place;
  }
});

test("a plan without study sessions asks for one thing, and one with them does not", async () => {
  const empty = { wake: "07:00", bed: "23:00", busy: [], sessions: [], warnings: [] };
  const ctx = makeCtx(["work"], { settings: { sleep_schedule: { wind_down: true } } });
  await loadPlan(empty, ctx);
  assert.ok(plan.draw(ctx).includes("one thing you want to get done"));
  assert.equal(plan.next(ctx), "Add it");
  assert.equal(plan.place(ctx), "in");
  ctx.getState().stop = "plan";
  assert.ok(plan.draw(ctx).includes("Start winding down"));
  assert.equal(plan.place(ctx), "aside");
  const other = makeCtx(["work"]);
  await loadPlan({ ...empty, sessions: [{ goal: "Maths", start: "09:00", end: "09:50" }] }, other);
  assert.ok(!plan.draw(other).includes("one thing you want to get done"));
});

test("the time picker reads a point on its rings, and one ring leaves the other alone", async () => {
  const { spotAt, timeWith, skyAt, clockHtml } = await import("../js/onboarding/clock.js");
  assert.deepEqual(spotAt(0, -136, 320), { turn: 0, unit: "hour" });
  assert.deepEqual(spotAt(95, 0, 320), { turn: 0.25, unit: "minute" });
  assert.equal(spotAt(20, 20, 320).unit, "");
  assert.equal(timeWith(23 * 60 + 7, "hour", 6), "06:07");
  assert.equal(timeWith(23 * 60 + 7, "minute", 55), "23:55");
  assert.deepEqual([0, 6, 12, 18, 22].map(skyAt), ["moon", "sunrise", "sun", "sunset", "moon"]);
  assert.ok(clockHtml("<b>").includes("&lt;b&gt;"));
});

test("the answers to tap have icons, and keep their words", async () => {
  const { day } = await import("../js/onboarding/day.js");
  const draft = { sleep: { bedtime: "23:00", wake_time: "07:00" }, work: null, kind: null, focus: null, commitments: [], filled: [], asks: [] };
  const ctx = makeCtx(["sleep", "study", "work"], { draft });
  const signs = { sleep: ["moon", "sun", "bell", "help"], kind: ["building", "laptop", "school", "search", "more"], focus: ["sunrise", "sun", "moon", "shuffle"], fixed: ["school", "pray", "barbell", "bus", "pencil"] };
  day.draw(ctx);
  for (const [stop, names] of Object.entries(signs)) {
    ctx.getState().stop = stop;
    const html = day.draw(ctx).split('class="day-question"')[1];
    for (const name of names) assert.ok(html.includes(`aria-hidden="true" data-icon="${name}"`), `${stop}: ${name}`);
  }
});

test("your day opens at sleep, shows only the parts the areas need, and at its end when coming back", async () => {
  const { day } = await import("../js/onboarding/day.js");
  const draft = { sleep: { bedtime: "23:00", wake_time: "07:00" }, work: null, kind: null, focus: null, commitments: [], filled: [], asks: [] };
  const tabs = (html) => [...html.matchAll(/data-part-tab="(\w+)"/g)].map((m) => m[1]);
  const all = makeCtx(["sleep", "study", "work"], { draft: { ...draft } });
  const html = day.draw(all);
  assert.deepEqual(tabs(html), ["sleep", "work", "focus", "fixed"]);
  assert.ok(html.includes("When do you sleep?"));
  assert.equal(day.ahead(all), "Skip to Goals");
  assert.deepEqual(tabs(day.draw(makeCtx(["sleep"], { draft: { ...draft } }))), ["sleep", "fixed"]);
  const back = makeCtx(["sleep", "work"], { draft: { ...draft } });
  back.way = -1;
  assert.ok(day.draw(back).includes("What else is fixed in your week?"));
  assert.equal(day.ahead(back), "");
});

test("your day keeps every answer the plain version asked for", async () => {
  const { day } = await import("../js/onboarding/day.js");
  const draft = { sleep: { bedtime: "23:00", wake_time: "07:00" }, work: { days: [0], start: "09:00", end: "17:00" }, kind: "other", focus: null, commitments: [{ name: "<b>Gym", days: [1], start: "18:00", end: "19:00" }], filled: [], asks: [] };
  const ctx = makeCtx(["sleep", "study", "work"], { draft });
  let html = day.draw(ctx);
  for (const stop of ["kind", "hours", "focus", "fixed"]) {
    ctx.getState().stop = stop;
    html += day.draw(ctx);
  }
  for (const piece of ["My times vary", 'value="windDown"', "data-help", "sleep.bedtime", "Something else", "Looking for work", "Hours vary", "Not now", 'name="work-day"', 'value="stopReminder"', "It varies", "c.0.name", 'name="fixed-day-0"', "data-remove-fixed", "data-new-fixed"]) assert.ok(html.includes(piece), piece);
  assert.ok(!html.includes("<b>Gym"));
});

test("the AI screen opens at its offer when they come back to it", async () => {
  const [fetched, place] = [globalThis.fetch, globalThis.location];
  globalThis.location = { hostname: "127.0.0.1" };
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ connected: false, provider: null, monthly_cap: 2, spent: 0 }) });
  try {
    const ctx = makeCtx(["sleep"]);
    ctx.way = -1;
    await assistant.load();
    assert.ok(assistant.draw(ctx).includes("Describe your life and skip the typing"));
    assert.equal(assistant.place(ctx), "in");
  } finally {
    [globalThis.fetch, globalThis.location] = [fetched, place];
  }
});

test("the day on the ring leaves out what has no times, and names what it shows", async () => {
  const { dayArcs, keyHtml } = await import("../js/onboarding/parts.js");
  const arcs = dayArcs({ sleep: { hours: 8 }, work: { start: "09:00", end: "17:00" }, commitments: [{ name: "<b>Choir", start: "19:00", end: "21:00" }, { name: "x", start: "", end: "10:00" }] });
  assert.deepEqual(arcs.map((arc) => arc.id), ["work", "fixed-0"]);
  assert.ok(keyHtml(arcs).includes("&lt;b&gt;Choir") && keyHtml(arcs).includes("09:00–17:00"));
});
