// Onboarding, Goals: what they work towards, small daily habits and hours a week, one at a time beside the ring, which keeps
// the day they just set. Adding or editing a goal takes the question's place, and the gold button becomes "Add goal".

import { providerOf } from "../ai-providers.js";
import { getAi, postAiTopics } from "../api.js";
import { dayField } from "../fields.js";
import { parseDate, shortDate } from "../dates.js";
import { icon } from "../icons.js";
import { escapeHtml, renderProjection } from "../render.js";
import { canAdd, checkGoalItem, checkHours, firstKind, goalsChanges, HABIT_IDEAS, hoursChanges, isHabit, setupSteps, STEPS, weeklyNeed } from "../setup.js";
import { asking, askHtml, asksHtml, dayRing, link, pills } from "./parts.js";

const MAX_TOPICS = 40;
let aiOn = null; // the connected AI's words (ai-providers.js), so an outline can be read into topics

const esc = (value) => escapeHtml(value ?? "");
// [kind, words, icon, what it changes]
const KINDS = [
  ["study", "Something to study", "study", "Shows on your Study page. With a date and hours, Compass plans your sessions."],
  ["work", "A work goal", "work", "Shows on your Work card."],
  ["personal", "A personal goal", "target", "Shows on Home."],
]; // habits have their own question
const KIND = Object.fromEntries(KINDS.map(([kind, words, sign, why]) => [kind, { words, sign, why }]));
const DERAILERS = [
  ["priorities", "Unclear priorities", "flag"],
  ["procrastination", "Putting things off", "hourglass"],
  ["interruptions", "Interruptions", "bell"],
  ["energy", "Low energy", "battery"],
  ["projects", "Too many projects", "modules"],
];
// The icons of HABIT_IDEAS, in its order.
const HABIT_SIGNS = ["droplet", "walk", "stretch", "study", "sparkles", "calendar", "pencil", "phone"];

const finite = (value) => typeof value === "number" && Number.isFinite(value);
const hoursAttr = (value) => (finite(value) ? String(value) : "");
const clockText = (date) => {
  const text = String(date ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  try {
    return shortDate(text);
  } catch {
    return text;
  }
};

function cloneValue(value) {
  const copy = value && typeof value === "object" ? { ...value } : {};
  if (Array.isArray(copy.topics)) {
    copy.topics = copy.topics.map((topic) => (topic && typeof topic === "object" ? { ...topic } : { text: String(topic ?? "") }));
  }
  if (Array.isArray(copy.derailers)) copy.derailers = [...copy.derailers];
  if (Array.isArray(copy.steps)) copy.steps = copy.steps.map((step) => (step && typeof step === "object" ? { ...step } : step));
  return copy;
}

function emptyValue(kind) {
  if (kind === "study") return { name: "", date: null, hours: null, steps: [], topics: [] };
  if (kind === "work") return { goal: "", role: "", derailers: [] };
  if (kind === "personal") return { name: "", percent: 0, detail: "" };
  if (kind === "habit") return { name: "" };
  return {};
}

const hourAreas = (settings) => ["study", "work"].filter((area) => on(settings, area));
// Work's aim is left out when its hours are set: they come from Your day.
const on = (settings, area) => Array.isArray(settings?.modules) && settings.modules.includes(area);

function aimAreas(settings = {}) {
  const areas = [];
  if (on(settings, "study")) areas.push("study");
  if (on(settings, "work") && !settings.work?.schedule) areas.push("work");
  return areas;
}

function targetOf(settings, area) {
  const found = (Array.isArray(settings.targets) ? settings.targets : []).find((t) => t && t.area_id === area);
  return found && finite(found.target) ? found.target : null;
}

function start(ctx) {
  const fromDraft = ctx.begin("goals") || { items: [], asks: [] };
  const settings = ctx.settings || {};
  const point = settings.starting_point || {};
  return {
    items: (Array.isArray(fromDraft.items) ? fromDraft.items : []).map((item) => ({
      ...item,
      value: cloneValue(item.value),
    })),
    asks: (Array.isArray(fromDraft.asks) ? fromDraft.asks : []).map((ask) => ({ ...ask })),
    editing: null,
    now: {
      study: finite(point.study_hours) ? point.study_hours : null,
      work: finite(point.work_hours) ? point.work_hours : null,
    },
    aim: { study: targetOf(settings, "study"), work: targetOf(settings, "work") },
    showNow: false,
    dropped: new Map(), // habits tapped off here, so tapping one on again keeps its id and its log
  };
}

const topicText = (topic) => (topic && typeof topic === "object" ? String(topic.text ?? "") : String(topic ?? ""));
const topicsText = (topics) => (Array.isArray(topics) ? topics.map(topicText).join("\n") : "");

// Keeps an existing topic object when its text is unchanged, so its rating and other data survive.
function mergeTopics(existing, text) {
  const pool = (Array.isArray(existing) ? existing : [])
    .map((topic) => (topic && typeof topic === "object" ? topic : { text: String(topic ?? "") }));
  const lines = String(text ?? "").split(/\r?\n/).map((line) => line.trim());
  const used = new Set();
  const merged = [];
  for (const line of new Set(lines)) {
    if (line === "") continue;
    const at = pool.findIndex((topic, i) => !used.has(i) && topicText(topic) === line);
    if (at !== -1) {
      used.add(at);
      merged.push(pool[at]);
    } else {
      merged.push({ text: line });
    }
  }
  return merged;
}

// The kinds with room for one more, the area to improve first in front.
function availableKinds(ctx, state) {
  const modules = ctx.settings?.modules || [];
  const first = firstKind(ctx.settings?.improve_first, modules);
  return KINDS.filter(([kind]) => canAdd(kind, state.items, modules)).sort(([a], [b]) => (b === first) - (a === first));
}

function nameOf(item) {
  const value = item.value || {};
  if (item.kind === "work") return String(value.goal ?? "").trim() || String(value.role ?? "").trim() || "Work goal";
  return String(value.name ?? "");
}

function detailOf(item) {
  const value = item.value || {};
  if (item.kind === "study") {
    const parts = [];
    if (value.date) parts.push(clockText(value.date));
    if (finite(value.hours)) parts.push(`${value.hours} h`);
    const count = Array.isArray(value.topics) ? value.topics.length : 0;
    if (count) parts.push(`${count} ${count === 1 ? "topic" : "topics"}`);
    return parts.join(" · ");
  }
  if (item.kind === "work") {
    return String(value.goal ?? "").trim() && String(value.role ?? "").trim() ? String(value.role) : "";
  }
  if (item.kind === "personal") {
    if (finite(value.percent) && value.percent > 0) return `${value.percent}%`;
    return String(value.detail ?? "");
  }
  return "";
}

function rowHtml(item, index) {
  const detail = detailOf(item);
  return `<li class="setup-goal-row"${item.kind === "personal" ? "" : ` data-tone="${item.kind}"`}>${icon(KIND[item.kind].sign)}
    <div class="setup-goal-words"><b>${esc(nameOf(item))}</b><small>${esc(detail || KIND[item.kind].words)}</small>${item.filled ? `<span class="from-ai">From your description</span>` : ""}</div>
    <div class="setup-goal-ways">${link(`data-edit-goal="${index}" aria-label="Edit ${esc(nameOf(item))}"`, "", "Edit")}${link(`data-remove-goal="${index}" aria-label="Remove ${esc(nameOf(item))}"`, "", "Remove")}</div>
  </li>`;
}

function field(id, label, key, value, hint, extra = "") {
  return `<div class="field day-wide">
    <label for="${id}">${esc(label)}</label>
    <input id="${id}" data-goal-field="${key}" type="text" autocomplete="off" value="${esc(value ?? "")}"${extra}>
    ${hint ? `<p class="hint">${esc(hint)}</p>` : ""}
  </div>`;
}

function studyFields(editing) {
  const value = editing.value || {};
  const hours = finite(value.hours) ? String(value.hours) : "";
  const dateInput = `<input id="goal-study-date" data-goal-field="date" type="text" autocomplete="off" placeholder="5 Dec" value="${esc(editing.dateText ?? "")}">`;
  return `${field("goal-study-name", "Name", "name", value.name, "", ' maxlength="100" placeholder="An exam, a course or a book"')}
    <div class="day-pair"><div class="field">
      <label for="goal-study-date">${icon("calendar")}Date</label>
      ${dayField(dateInput, "study goal date")}
    </div>
    <div class="field">
      <label for="goal-study-hours">${icon("clock")}Hours needed</label>
      <div class="input-unit">
        <input id="goal-study-hours" data-goal-field="hours" type="number" inputmode="decimal" min="0" step="0.5" value="${esc(hours)}">
        <span class="unit">h</span>
      </div>
    </div></div>
    <div class="field day-wide">
      <label for="goal-study-topics">Topics, one a line</label>
      <textarea id="goal-study-topics" data-goal-field="topics" rows="4">${esc(topicsText(value.topics))}</textarea>
      <p class="hint">Up to ${MAX_TOPICS}. You can add them later.</p>
    </div>
    ${aiOn ? `<div class="day-more">${outlineHtml(editing)}</div>` : ""}`;
}

function outlineHtml(editing) {
  if (editing.outline === undefined) return link("data-outline", "list", "Paste a course outline");
  return `<div class="field day-wide">
    <label for="goal-outline">Course outline</label>
    <textarea id="goal-outline" rows="6" maxlength="20000"${editing.reading ? " readonly" : ""}>${esc(editing.outline)}</textarea>
    <p class="hint" role="status">${editing.reading ? "Reading. This can take up to a minute." : esc(editing.outlineSaid ?? `Sent to ${aiOn.company}. ${aiOn.name} picks out the topics for you to check.`)}</p>
    ${aiOn.reminder ? `<p class="hint">${esc(aiOn.reminder)}</p>` : ""}
    <button type="button" class="day-chip" data-read-outline${editing.reading ? " disabled" : ""}>${icon("list")}Find the topics</button>
  </div>`;
}

function workFields(editing, settings) {
  const value = editing.value || {};
  const chosen = Array.isArray(value.derailers) ? value.derailers : [];
  return `${field("goal-work-goal", "Work goal", "goal", value.goal, "", ' maxlength="100"')}
    ${field("goal-work-role", "Your role", "role", value.role, "", ' maxlength="100"')}
    ${settings.work?.kind === "employed" ? "" : `<fieldset class="day-wide">
      <legend>What usually gets in the way?</legend>
      <p class="hint">Your daily brief takes them in turn, one tip a day.</p>
      ${pills("goal-derailer", DERAILERS, chosen, "checkbox")}
    </fieldset>`}`;
}

function personalFields(editing) {
  const value = editing.value || {};
  return `${field("goal-personal-name", "Goal", "name", value.name, "", ' maxlength="100"')}
    ${field("goal-personal-detail", "One line of context", "detail", value.detail, "", ' maxlength="200"')}`;
}

// A goal being added or edited, in the question's place. Next saves it.
function editorHtml(ctx, state) {
  const { editing } = state;
  const habit = editing.kind === "habit";
  return askHtml({
    stop: state.stop,
    title: habit ? "Your own daily habit" : KIND[editing.kind].words,
    why: habit ? "Shows on Home, to tick off each day." : KIND[editing.kind].why,
    html: `${habit ? field("goal-habit-name", "Habit", "name", editing.value?.name, "", ' maxlength="100"')
      : editing.kind === "study" ? studyFields(editing) : editing.kind === "work" ? workFields(editing, ctx.settings || {}) : personalFields(editing)}
      ${link("data-cancel-goal", "", editing.index === null ? "Cancel" : "Cancel the changes")}`,
  });
}

function goalsHtml(ctx, state) {
  const rows = state.items.map((item, i) => (item.kind === "habit" ? "" : rowHtml(item, i))).join("");
  const kinds = availableKinds(ctx, state);
  return askHtml({
    stop: "goals",
    title: "What are you working towards?",
    why: "Your plan, your pages and your daily brief work from these.",
    html: `${rows ? `<ul class="setup-goal-rows">${rows}</ul>` : ""}
      <div class="setup-pills setup-goal-adds" role="group" aria-label="Add a goal">${kinds.map(([kind, words, sign]) => `<button type="button" class="day-chip${rows ? " day-chip-add" : ""}" data-add-goal="${kind}">${icon(rows ? "plus" : sign)}${words}</button>`).join("")}</div>`,
    after: asksHtml(state.asks),
  });
}

function habitsHtml(ctx, state) {
  const room = canAdd("habit", state.items, ctx.settings?.modules || []);
  // The ideas, then their own; one tapped off stays here to tap on again.
  const own = [...state.items.filter((item) => item.kind === "habit").map(nameOf), ...state.dropped.keys()];
  const names = [...HABIT_IDEAS];
  for (const name of own) if (!names.some((one) => isHabit({ kind: "habit", value: { name: one } }, name))) names.push(name);
  const chips = names.map((name, i) => {
    const picked = state.items.some((item) => isHabit(item, name));
    return `<button type="button" class="day-chip" data-habit="${esc(name)}" aria-pressed="${picked}"${picked || room ? "" : " disabled"}>${HABIT_SIGNS[i] && i < HABIT_IDEAS.length ? icon(HABIT_SIGNS[i]) : ""}<span>${esc(name)}</span></button>`;
  }).join("");
  return askHtml({
    stop: "habits",
    title: "Small things to do every day?",
    why: "Tap any you want. They show on Home, to tick off each day.",
    filled: state.items.some((item) => item.kind === "habit" && item.filled),
    html: `<div class="setup-pills">${chips}<button type="button" class="day-chip day-chip-add" data-own-habit${room ? "" : " disabled"}>${icon("plus")}Your own</button></div>`,
    fit: room ? "" : "That's 10, the most Compass keeps. Tap one off to change it.",
  });
}

function hoursField(which, area, label, value, hint) {
  const id = `setup-${which}-${area}`;
  return `<div class="field">
    <label for="${id}">${label}</label>
    <div class="input-unit">
      <input id="${id}" data-${which}="${area}" type="number" inputmode="decimal" min="0" step="0.5" value="${esc(hoursAttr(value))}">
      <span class="unit">h a week</span>
    </div>
    ${hint ? `<p class="hint">${esc(hint)}</p>` : ""}
  </div>`;
}

function projectionHtml(ctx, state) {
  const settings = ctx.settings || {};
  const targets = (Array.isArray(settings.targets) ? settings.targets : [])
    .filter(Boolean)
    .map((target) => ({ ...target }));
  for (const area of aimAreas(settings)) {
    const aim = state.aim[area];
    if (!finite(aim)) continue;
    const found = targets.find((target) => target.area_id === area);
    if (found) found.target = aim;
    else targets.push({ area_id: area, target: aim, mode: "up" });
  }
  const estimates = {
    study: finite(state.now.study) ? state.now.study : null,
    work: finite(state.now.work) ? state.now.work : null,
  };
  return renderProjection(estimates, targets);
}

// What their dated goals add up to, so the weekly aim needn't be a guess.
function needHtml(ctx, state) {
  const need = weeklyNeed(state.items, ctx.today);
  if (need === null || need === state.aim.study) return "";
  if (need > 42) return `<p class="hint">Your dated goals need about ${need} h a week, more than the 6 h a day Compass plans. Cut the hours or move a date.</p>`;
  return `<button type="button" class="day-chip" data-use-need="${need}">${icon("bulb")}<span>Your dated goals need about ${need} h a week. Use that</span></button>`;
}

function hoursHtml(ctx, state) {
  const areas = hourAreas(ctx.settings || {});
  const aims = aimAreas(ctx.settings || {});
  // Work's own hours can be all there is to aim for: then only the hours they do now are asked.
  const now = state.showNow || !aims.length;
  const rows = areas.map((area) => `<div class="setup-aim-row" data-tone="${area}">
    <p class="setup-aim-name">${icon(area)}${area === "study" ? "Study" : "Work"}</p>
    <div class="day-pair">${now ? hoursField("now", area, "Now", state.now[area], "") : ""}${aims.includes(area) ? hoursField("aim", area, "Aim for", state.aim[area], "") : `<p class="day-small setup-aim-set">${esc(hoursAttr(targetOf(ctx.settings, area)))} h a week, from Your day.</p>`}</div>
    ${area === "study" ? needHtml(ctx, state) : ""}
  </div>`).join("");
  return askHtml({
    stop: "hours",
    title: aims.length ? "How many hours a week do you want?" : "How many hours do you do now?",
    why: aims.length ? "Sets your weekly targets." : "You can leave it empty. It is used for your yearly estimate.",
    html: `<div class="setup-aim-rows">${rows}</div>
      ${now ? "" : link("data-add-now", "plus", "Add the hours you do now")}
      <div class="setup-projection">${projectionHtml(ctx, state)}</div>`,
  });
}

const newId = () => `h${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`;

function hasEditorInput(editing) {
  if (!editing || !editing.kind) return false;
  const value = editing.value || {};
  if (editing.kind === "study") {
    return String(value.name ?? "").trim() !== ""
      || String(editing.dateText ?? "").trim() !== ""
      || (value.hours !== null && value.hours !== undefined && String(value.hours) !== "")
      || topicsText(value.topics).trim() !== "";
  }
  if (editing.kind === "work") {
    return String(value.goal ?? "").trim() !== ""
      || String(value.role ?? "").trim() !== ""
      || (Array.isArray(value.derailers) && value.derailers.length > 0);
  }
  if (editing.kind === "personal") {
    return String(value.name ?? "").trim() !== "" || String(value.detail ?? "").trim() !== "";
  }
  return String(value.name ?? "").trim() !== "";
}

const nextScreen = (ctx) => (setupSteps(ctx.settings?.modules || []).includes("last_night") ? "Last night" : "your plan");
const countText = (n, none) => (n ? `${n} added` : none);

const screen = asking({
  later: STEPS.slice(4),
  start,
  stops: (ctx) => ["goals", "habits", ...(hourAreas(ctx.settings || {}).length ? ["hours"] : [])],
  question: (ctx, state) => (state.editing ? editorHtml(ctx, state) : { goals: goalsHtml, habits: habitsHtml, hours: hoursHtml }[state.stop](ctx, state)),
  ring: (ctx) => dayRing(ctx.begin("day") ?? {}),
  place: () => "aside",
  tabs(ctx, state) {
    const habits = state.items.filter((item) => item.kind === "habit").length;
    const aims = aimAreas(ctx.settings || {}).map((area) => state.aim[area]).filter(finite);
    return {
      goals: { label: "Goals", sign: "target", value: countText(state.items.length - habits, "None yet") },
      habits: { label: "Habits", sign: "repeat", value: habits ? `${habits} a day` : "None yet" },
      hours: { label: "Hours", sign: "clock", value: aims.length ? `${aims.reduce((sum, n) => sum + n, 0)} h a week` : "From your day" },
    };
  },
  check(ctx, state) {
    if (state.stop !== "hours") return null;
    const aims = aimAreas(ctx.settings || {});
    return hourAreas(ctx.settings || {}).map((area) => (aims.includes(area) && checkHours(state.aim[area], true)) || checkHours(state.now[area], false)).find(Boolean) ?? null;
  },
});

let shown = null; // what bind() lends to Next and Back: { save, cancel }

export const goals = {
  title: "Goals",
  place: screen.place,
  draw: screen.draw,

  next(ctx) {
    const { editing } = screen.stateOf(ctx);
    if (!editing) return "Next";
    return editing.index !== null ? "Save goal" : editing.kind === "habit" ? "Add habit" : "Add goal";
  },
  ahead(ctx) {
    const state = screen.stateOf(ctx);
    const last = hourAreas(ctx.settings || {}).length ? "hours" : "habits";
    return state.editing || state.stop === last ? "" : `Skip to ${nextScreen(ctx)}`;
  },

  async load() {
    const ai = await getAi().catch(() => null);
    aiOn = ai?.connected ? providerOf(ai.provider) : null;
  },

  bind(body, ctx) {
    const { show, more, sync, now: stateOf } = screen.open(body, ctx);
    const find = (selector) => body.querySelector(selector);
    const again = (focusOn) => show(stateOf().stop, { focusOn });

    async function readOutline() {
      const editing = stateOf().editing;
      const redraw = (focusOn) => more(() => outlineHtml(editing), focusOn);
      if (!editing.outline.trim()) {
        editing.outlineSaid = "Paste the outline first.";
        return redraw("#goal-outline");
      }
      editing.reading = true;
      redraw("#goal-outline");
      let found = false;
      try {
        const { topics } = await postAiTopics(editing.outline, ctx.today);
        const had = topicsText(editing.value.topics);
        editing.value.topics = mergeTopics(editing.topics, [had, ...topics].join("\n")).slice(0, MAX_TOPICS);
        found = topics.length > 0;
        editing.outlineSaid = found ? `Found ${topics.length}. Check them in the list above.` : "No topics found in that.";
      } catch (problem) {
        editing.outlineSaid = problem.message;
      }
      editing.reading = false;
      // They may have closed the editor or left the screen meanwhile.
      if (!body.isConnected || stateOf().editing !== editing) return;
      find("#goal-study-topics").value = topicsText(editing.value.topics);
      redraw(found ? null : "#goal-outline");
      if (found) find("#goal-study-topics").focus();
    }

    const edit = (editing) => {
      stateOf().editing = { dateText: "", ...editing };
      show(stateOf().stop, { focusOn: "[data-goal-field]", way: 1 });
    };

    // Puts the goal in hand into the list, or answers what is wrong with it.
    const save = () => {
      const state = stateOf();
      const { editing } = state;
      const { kind, value } = editing;
      const topics = Array.isArray(value.topics) ? value.topics : [];
      const read = kind === "study" ? parseDate(editing.dateText ?? "", ctx.today) : {};
      const problem = read === null ? "Use a date like 5 Dec or next Monday."
        : checkGoalItem(kind, value)
          || (kind === "habit" && state.items.some((item) => isHabit(item, value.name)) && "You already have that one.")
          || (topics.length > MAX_TOPICS && `Add at most ${MAX_TOPICS} topics.`)
          || (topics.some((topic) => topicText(topic).length > 100) && "Keep each topic to 100 characters or fewer.");
      if (problem) return ctx.error(problem);
      if (kind === "study") value.date = read.date;
      if (editing.index === null) state.items.push({ kind, value });
      else if (state.items[editing.index]) state.items[editing.index] = { ...state.items[editing.index], kind, value };
      state.editing = null;
      show(state.stop, { way: -1 });
    };
    const cancel = () => {
      stateOf().editing = null;
      show(stateOf().stop, { way: -1 });
    };
    shown = { save, cancel };

    body.addEventListener("click", (event) => {
      const button = event.target.closest?.("button");
      if (!button) return;
      const data = button.dataset;
      const state = stateOf();
      if (data.addGoal !== undefined) edit({ index: null, kind: data.addGoal, value: emptyValue(data.addGoal) });
      else if (data.editGoal !== undefined) {
        const index = Number(data.editGoal);
        const item = state.items[index];
        if (item) edit({ index, kind: item.kind, value: cloneValue(item.value), dateText: item.kind === "study" ? clockText(item.value?.date) : "", topics: cloneValue(item.value).topics });
      } else if (data.removeGoal !== undefined) {
        state.items.splice(Number(data.removeGoal), 1);
        again("[data-add-goal]");
      } else if (data.habit !== undefined) {
        const at = state.items.findIndex((item) => isHabit(item, data.habit));
        if (at === -1) {
          state.items.push(state.dropped.get(data.habit) ?? { kind: "habit", value: { name: data.habit } });
          state.dropped.delete(data.habit);
        } else state.dropped.set(data.habit, state.items.splice(at, 1)[0]);
        // Only the chips change, where they stand.
        const room = canAdd("habit", state.items, ctx.settings?.modules || []);
        button.setAttribute("aria-pressed", String(at === -1));
        for (const one of body.querySelectorAll("[data-habit], [data-own-habit]")) one.disabled = !room && one.getAttribute("aria-pressed") !== "true";
        find(".day-fit").textContent = room ? "" : "That's 10, the most Compass keeps. Tap one off to change it.";
        sync();
      } else if ("ownHabit" in data) edit({ index: null, kind: "habit", value: emptyValue("habit") });
      else if ("cancelGoal" in data) cancel();
      else if ("outline" in data) {
        state.editing.outline = "";
        more(() => outlineHtml(state.editing), "#goal-outline");
      } else if ("readOutline" in data) readOutline();
      else if (data.useNeed !== undefined) {
        state.aim.study = Number(data.useNeed);
        again('[data-aim="study"]');
      } else if ("addNow" in data) {
        state.showNow = true;
        again("[data-now]");
      }
    });

    body.addEventListener("input", (event) => {
      const box = event.target;
      const state = stateOf();
      const { editing } = state;
      if (box.id === "goal-outline") {
        editing.outline = box.value;
        return;
      }
      const field = box.closest?.("[data-goal-field]");
      if (field) {
        if (!editing) return;
        const key = field.dataset.goalField;
        if (key === "date") editing.dateText = field.value;
        else if (key === "hours") editing.value.hours = field.value === "" ? null : Number(field.value);
        else if (key === "topics") editing.value.topics = mergeTopics(editing.topics, field.value);
        else editing.value[key] = field.value;
        return;
      }
      const { aim, now } = box.dataset || {};
      if (!aim && !now) return;
      state[aim ? "aim" : "now"][aim || now] = box.value === "" ? null : Number(box.value);
      find(".setup-projection").innerHTML = projectionHtml(ctx, state);
      sync();
    });

    body.addEventListener("change", (event) => {
      const { editing } = stateOf();
      if (event.target.name !== "goal-derailer" || !editing) return;
      editing.value.derailers = [...body.querySelectorAll('input[name="goal-derailer"]:checked')].map((one) => one.value);
    });
  },

  within(ctx, by) {
    if (!screen.stateOf(ctx).editing) return screen.within(ctx, by);
    if (by > 0) shown.save();
    else shown.cancel();
    return true;
  },

  async save(ctx) {
    const state = screen.stateOf(ctx);
    if (hasEditorInput(state.editing)) return "Add or cancel the goal you're editing first.";
    const settings = ctx.settings || {};
    for (const area of hourAreas(settings)) {
      const aimProblem = aimAreas(settings).includes(area) ? checkHours(state.aim[area], true) : null;
      if (aimProblem) return aimProblem;
      const nowProblem = checkHours(state.now[area], false);
      if (nowProblem) return nowProblem;
    }
    const changes = {
      ...goalsChanges(state.items, settings, newId),
      ...hoursChanges({ now: state.now, aim: state.aim }, settings, ctx.today),
    };
    await ctx.save(changes);
  },
};
