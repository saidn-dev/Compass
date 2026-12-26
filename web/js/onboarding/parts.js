// What the onboarding's screens are made of: the answers to tap, the question block, the tabs, the day on the ring, and
// asking(), which makes a screen that asks one thing at a time. onboarding-day.css styles all of it.

import { minutesOf } from "../dial.js";
import { icon } from "../icons.js";
import { durationText, escapeHtml } from "../render.js";
import { dayTotals } from "../setup.js";
import { moveRing, renderRing, updateRing } from "./ring.js";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// --- Answers ---

export const filledTag = (on) => (on ? ` <span class="from-ai">From your description</span>` : "");

// options: [value, words, icon?]. chosen: a value, or a list of them for checkboxes.
export const pills = (name, options, chosen, type = "radio") => `<div class="setup-pills">${options.map(([value, label, sign]) => `<label class="setup-pill">
    <input type="${type}" name="${name}" value="${value}"${(type === "radio" ? chosen === value : chosen.includes(value)) ? " checked" : ""}><span>${sign ? icon(sign) : ""}${label}</span></label>`).join("")}</div>`;

// Two or three answers side by side, with one lit pill that slides to the chosen one.
export const choice = (name, options, chosen, label = "") => `<div class="setup-choose" role="radiogroup"${label ? ` aria-label="${label}"` : ""} style="--of: ${options.length}">${options.map(([value, words]) => `<label>
    <input type="radio" name="${name}" value="${value}"${chosen === value ? " checked" : ""}><span>${words}</span></label>`).join("")}</div>`;

// Answers that need a line of their own. options: { value, label, line, sign?, mark?, tone?, after? }. after: what opens under one.
export const picks = (name, options, chosen, type = "radio") => `<div class="day-picks">${options.map(({ value, label, line, sign, mark = "", tone, after = "" }) => `<label class="day-pick"${tone ? ` data-tone="${tone}"` : ""}>
    <input type="${type}" name="${name}" value="${escapeHtml(value)}"${(type === "radio" ? chosen === value : chosen.includes(value)) ? " checked" : ""}>
    <span class="day-pick-face">${mark}${sign ? icon(sign) : ""}<span><b>${escapeHtml(label)}</b><small>${escapeHtml(line)}</small></span>${icon("check", "icon day-pick-tick")}</span></label>${after}`).join("")}</div>`;

// A quiet action in words. attribute: what the screen listens for, "data-help" or "data-remove=...".
export const link = (attribute, sign, words, more = "") => `<button type="button" class="day-link" ${attribute}${more}>${sign ? icon(sign) : ""}<span>${words}</span></button>`;

// What the AI couldn't read.
export function asksHtml(asks) {
  const lines = (asks ?? []).map((ask) => `<li>${escapeHtml(ask.type === "skipped" ? `Couldn't add: ${ask.text}` : ask.text)}</li>`).join("");
  return lines && `<div class="day-asks"><p>Still to check, from your description:</p><ul>${lines}</ul></div>`;
}

// One question: a title, one line on what it changes, the controls, and one live line on what the answer means.
export const askHtml = ({ stop, title, why = "", filled = false, html, fit = "", after = "" }) => `<div class="day-ask" data-stop="${stop}" role="group" aria-labelledby="day-title">
    <h2 id="day-title" tabindex="-1">${title}</h2>
    ${why || filled ? `<p class="day-why">${why}${filledTag(filled)}</p>` : ""}
    ${html}
    <p class="day-fit" role="status">${escapeHtml(fit)}</p>
    ${after}
  </div>`;

// --- The tabs: each part, its answer, and a tick once they have been through it ---

// tabs: { id, label, sign, value, here, done, tone? }
export const tabsHtml = (tabs) => tabs.map(({ id, label, sign, value, here, done, tone }) => `<button type="button" class="day-tab" data-part-tab="${id}"${tone ? ` data-tone="${tone}"` : ""}${here ? ` aria-current="step"` : ""}${done ? " data-done" : ""}>
      <span class="day-tab-sign">${icon(sign)}${icon("check", "icon day-tick")}</span>
      <span class="day-tab-words"><b>${label}</b>${done ? `<span class="visually-hidden">, done</span>` : ""}<small>${escapeHtml(value)}</small></span></button>`).join("");

// Keeps the tabs' elements, unless there are more or fewer of them, so a drag or a movement goes on.
export function syncTabs(box, html) {
  if (!box) return;
  const fresh = document.createElement("div");
  fresh.innerHTML = html;
  if (fresh.children.length !== box.children.length) return box.replaceChildren(...fresh.children);
  [...fresh.children].forEach((tab, i) => {
    for (const name of ["aria-current", "data-done"]) {
      if (tab.hasAttribute(name)) box.children[i].setAttribute(name, tab.getAttribute(name));
      else box.children[i].removeAttribute(name);
    }
    const [old, words] = [box.children[i], tab].map((one) => one.querySelector(".day-tab-words"));
    if (old.innerHTML !== words.innerHTML) old.innerHTML = words.innerHTML;
  });
}

// --- Movement ---

// Changes part of the screen: what was there goes, then the new comes in. focusOn(): what takes the focus after.
// first(): done just before the new is drawn. Asked again meanwhile, only the last one is drawn.
export function swapper(body) {
  let turn = 0;
  return (selector, html, way, focusOn, first) => {
    const mine = ++turn;
    const old = body.querySelector(selector)?.firstElementChild ? body.querySelector(selector) : null;
    const put = () => {
      if (mine !== turn || !body.isConnected) return;
      first?.();
      const box = body.querySelector(selector);
      box.innerHTML = html();
      box.scrollTop = 0;
      box.style.setProperty("--way", way);
      box.classList.remove("is-leaving", "is-coming");
      void box.offsetWidth; // start the movement again
      box.classList.add("is-coming");
      focusOn?.()?.focus({ preventScroll: true });
    };
    if (!old || calm()) return put();
    old.style.setProperty("--way", way);
    old.classList.add("is-leaving");
    setTimeout(put, 110);
  };
}

// --- The day, once it is known ---

const timed = (one, from, till) => one && minutesOf(one[from]) !== null && minutesOf(one[till]) !== null;

// day: { sleep, work, commitments }, as setup.js's placeDraft gives it. The arcs can't be moved here.
export function dayArcs({ sleep, work, commitments } = {}) {
  return [
    ...(timed(sleep, "bedtime", "wake_time") ? [{ id: "sleep", label: "Sleep", sign: "sleep", start: sleep.bedtime, end: sleep.wake_time }] : []),
    ...(timed(work, "start", "end") ? [{ id: "work", label: "Work", sign: "work", start: work.start, end: work.end }] : []),
    ...(commitments ?? []).map((c, i) => ({ id: `fixed-${i}`, tone: "fixed", label: c.name, sign: "clock", start: c.start, end: c.end })).filter((arc) => timed(arc, "start", "end")),
  ].map((arc) => ({ ...arc, ends: ["", ""], fixed: true }));
}

export function dayRing(day) {
  const minutes = dayTotals(day).freeMinutes;
  return { arcs: dayArcs(day), words: { label: "Free time", figure: durationText(minutes), note: "a day, on average", minutes } };
}

// The arcs in words, under a ring that stands beside the question.
export const keyHtml = (arcs) => arcs.map((arc) => `<li data-tone="${arc.tone ?? arc.id}">${icon(arc.sign)}<span>${escapeHtml(arc.label)}</span><b>${arc.start}–${arc.end}</b></li>`).join("");

// --- A screen that asks one thing at a time ---

// start(ctx): the answers it begins with; asking() adds stop, the question showing, and done, the ones been through.
// stops(ctx, state): the questions' names, in order. question(ctx, state): askHtml's, for state.stop.
// ring(ctx, state): renderRing's. place(ctx, state): "in" for a question inside the ring, "aside" for one beside it.
// tabs(ctx, state): { stop: { label, sign, value, answered?, tone? } }, left out when there is one question.
// flanks(ctx, state): [left, right], said beside the ring where there is room.
// check(ctx, state): what is wrong with the question showing, asked on Next.
export function asking({ later, start, stops, question, ring, place = () => "in", tabs = null, flanks = () => ["", ""], check = () => null }) {
  let live = null; // the screen that is showing
  const stateOf = (ctx) => ctx.state(() => {
    const state = { stop: null, done: null, ...start(ctx) };
    const all = stops(ctx, state);
    const passed = later.includes(ctx.settings.onboarding_step);
    state.done ??= new Set(passed ? all : []);
    state.stop ??= ctx.way < 0 ? all.at(-1) : all[0]; // coming back, it opens at its end
    return state;
  });
  const tabsOf = (ctx, state) => {
    const all = tabs && stops(ctx, state);
    if (!all || all.length < 2) return "";
    const named = tabs(ctx, state);
    return tabsHtml(all.map((stop) => ({ id: stop, ...named[stop], here: state.stop === stop, done: state.done.has(stop) && named[stop].answered !== false })));
  };
  const flanksOf = (ctx, state) => (place(ctx, state) === "in" ? flanks(ctx, state) : ["", ""]);

  return {
    stateOf,
    place: (ctx) => place(ctx, stateOf(ctx)),

    draw(ctx) {
      const state = stateOf(ctx);
      const drawn = ring(ctx, state);
      const [left, right] = flanksOf(ctx, state);
      const words = tabsOf(ctx, state);
      return `${renderRing(drawn)}
        <ul class="ring-key">${keyHtml(drawn.arcs)}</ul>
        <div class="day-free">${left}</div>
        ${words ? `<div class="day-tabs" role="group" aria-label="Questions on this screen">${words}</div>` : ""}
        <div class="day-question">${question(ctx, state)}</div>
        <div class="day-side">${right}</div>`;
    },

    // Call it from bind(). Answers { sync, show, more, now }:
    //   sync(glide): the ring, tabs and buttons follow the answers. show(stop, { focusOn, way }): opens a question.
    //   more(html, focusOn): draws the part under a choice (.day-more) again.
    open(body, ctx) {
      const swap = swapper(body);
      const now = () => stateOf(ctx);
      const find = (selector) => body.querySelector(selector);
      const sync = (glide = true) => {
        const state = now();
        const drawn = ring(ctx, state);
        updateRing(body, drawn, { glide });
        const key = keyHtml(drawn.arcs);
        if (find(".ring-key") && find(".ring-key").innerHTML !== key) find(".ring-key").innerHTML = key;
        flanksOf(ctx, state).forEach((html, i) => {
          const box = find([".day-free", ".day-side"][i]);
          if (box && !box.querySelector("[data-ring-figure]") && box.innerHTML !== html) box.innerHTML = html;
        });
        syncTabs(find(".day-tabs"), tabsOf(ctx, state));
        ctx.actions();
      };
      const show = (stop, { focusOn = "#day-title", way } = {}) => {
        const state = now();
        const all = stops(ctx, state);
        const by = way ?? Math.sign(all.indexOf(stop) - all.indexOf(state.stop));
        state.stop = stop;
        ctx.error("");
        sync();
        const where = place(ctx, state);
        const form = body.closest("form.setup");
        swap(".day-question", () => question(ctx, now()), by, () => find(focusOn) ?? find("#day-title"),
          form.dataset.ring === where ? null : () => moveRing(form, () => { form.dataset.ring = where; }));
      };
      const more = (html, focusOn) => {
        sync();
        swap(".day-more", html, 0, focusOn && (() => find(focusOn)));
      };
      live = { sync, show, more, now };
      body.addEventListener("click", (event) => {
        const stop = event.target.closest?.("[data-part-tab]")?.dataset.partTab;
        const state = stop && now();
        if (!stop || stop === state.stop || state.editing) return;
        state.done[check(ctx, state) ? "delete" : "add"](state.stop);
        show(stop);
      });
      updateRing(body, ring(ctx, now()), { glide: true, from: "nothing" });
      return live;
    },

    // Next and Back inside the screen: true when it moved or said what is wrong, false at its end.
    within(ctx, by) {
      const state = stateOf(ctx);
      const wrong = by > 0 && check(ctx, state);
      if (wrong) {
        ctx.error(wrong);
        return true;
      }
      if (by > 0) state.done.add(state.stop);
      const all = stops(ctx, state);
      const next = all[all.indexOf(state.stop) + by];
      if (!next) return false;
      live.show(next);
      return true;
    },
  };
}
