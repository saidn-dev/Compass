// Movement for the pages in the marble look; the styles that go with it are at the end of marble.css.
// The page is always put in its final state first and the way there is played on top, so a movement
// that is cut short, or never starts, still leaves the page right.

// The pages that wear the marble look. A page joins by being named here and in index.html's first script;
// app.js then puts data-look="marble" on <body>, which marble.css and modules.css are scoped to.
import { BAR } from "./nav.js";
import { logoDone } from "./opening.js";

export const LOOK = new Set(["home", "settings", "focus", "focus-stats", "sleep", "study", "work", "insights"]);

const OUT = "cubic-bezier(.23, 1, .32, 1)";
const GLIDE = "cubic-bezier(.5, 0, .2, 1)";
const DIGIT = "cubic-bezier(.2, .8, .2, 1)";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const wide = () => matchMedia("(min-width: 800px)").matches;
const all = (selector, box = document) => [...box.querySelectorAll(selector)];
const shown = (el) => el.getClientRects().length > 0;
const fade = (el, duration, more = {}, options = {}) => el.animate([{ opacity: 0, ...more }, {}], { duration, easing: OUT, ...options });

// A tap or click just now. Shortcuts press the same links and buttons, and those act at once, without movement.
let tapAt = -Infinity;
for (const type of ["pointerdown", "pointerup"]) addEventListener(type, () => { tapAt = performance.now(); }, true);
export const byHand = () => performance.now() - tapAt < 700;

// An iPhone shows :active only where something listens for touches.
for (const id of ["dashboard-view", "settings-view", "focus-view", "focus-stats-view"]) {
  document.getElementById(id).addEventListener("touchstart", () => {}, { passive: true });
}

// --- Drawing again without replacing what stayed the same ---

const isMark = (node) => node.nodeType === 1 && node.classList.contains("mark");

function patch(old, next) {
  if (old.nodeName !== next.nodeName) return old.replaceWith(next);
  if (old.nodeType !== 1) {
    if (old.data !== next.data) old.data = next.data;
    return;
  }
  for (const { name } of [...old.attributes]) {
    if (!next.hasAttribute(name) && name !== "open") old.removeAttribute(name);
  }
  for (const { name, value } of [...next.attributes]) {
    if (old.getAttribute(name) !== value) old.setAttribute(name, value);
  }
  if ("checked" in old) old.checked = next.hasAttribute("checked");
  const was = [...old.childNodes].filter((node) => !isMark(node));
  const now = [...next.childNodes];
  now.forEach((node, i) => (was[i] ? patch(was[i], node) : old.append(node)));
  was.slice(now.length).forEach((node) => node.remove());
}

export function redraw(box, html) {
  const next = box.cloneNode(false);
  next.innerHTML = html;
  patch(box, next);
}

// --- Figures: only the characters that changed roll, as on the timer ---

const rolling = new Map(); // element -> the text it is rolling to

function settle(box) {
  for (const [el, text] of rolling) {
    if (!box.contains(el)) continue;
    el.textContent = text;
    rolling.delete(el);
  }
}

// "1 h 5 min" as 65, "62" as 62: which way a figure rolls.
function amount(text) {
  const [, h] = text.match(/([\d.]+)\s*h\b/) || [];
  const [, min] = text.match(/(\d+)\s*min/) || [];
  return h || min ? Number(h || 0) * 60 + Number(min || 0) : parseFloat(text) || 0;
}

function roll(el, was) {
  const text = el.textContent;
  if (was === text || calm()) return;
  const way = amount(text) >= amount(was) ? 1 : -1;
  if (was.length !== text.length) {
    fade(el, 200, { transform: `translateY(${way * 0.4}em)` });
    return;
  }
  const row = document.createElement("span");
  row.className = "roll";
  let last;
  [...text].forEach((ch, i) => {
    const slot = row.appendChild(document.createElement("span"));
    const fresh = slot.appendChild(document.createElement("span"));
    fresh.textContent = ch;
    if (ch === was[i]) return;
    const old = slot.appendChild(document.createElement("span"));
    old.className = "was";
    old.setAttribute("aria-hidden", "true");
    old.textContent = was[i];
    last = fresh.animate([{ opacity: 0, filter: "blur(4px)", transform: `translateY(${way * 0.3}em)` }, {}], { duration: 340, easing: DIGIT });
    old.animate([{}, { opacity: 0, filter: "blur(4px)", transform: `translateY(${way * -0.3}em)` }], { duration: 280, easing: DIGIT, fill: "forwards" });
  });
  el.replaceChildren(row);
  rolling.set(el, text);
  last.finished.then(() => el.firstChild === row && settle(el), () => {});
}

// --- Home's scores: the arc, its point, the rings and the figures go from what was last seen to what is true ---

const LINES = ".gauge-fill, .ring-fill";
const FIGURES = ".hero-number, .score-chip-number, #habit-completion";
const WORDS = ".hero-headline, .hero-status";
const nameOf = (el) => (el.closest(".score-chip")?.getAttribute("href") || "") + (el.id || el.classList[0]);
// A gap of 200 keeps the round end of an empty line from showing at its far end.
const draws = (from, to) => [{ strokeDasharray: `${from} 200` }, { strokeDasharray: `${to} 200` }];
const lengthOf = (line) => parseFloat(line.getAttribute("stroke-dasharray")) || 0;
let lastSeen = null;

export function drawScores(view, draw) {
  settle(view);
  if (!lastSeen && view.querySelector(LINES)) {
    lastSeen = new Map();
    for (const line of all(LINES, view)) {
      const moving = line.getAnimations().length > 0;
      lastSeen.set(nameOf(line), moving ? parseFloat(getComputedStyle(line).strokeDasharray) : lengthOf(line));
    }
    for (const el of all(`${FIGURES}, ${WORDS}`, view)) lastSeen.set(nameOf(el), el.textContent);
  }
  draw();
  if (shown(view)) scoresMove(view);
}

// Also called when Home comes back into view with scores that changed while it was away.
export function scoresMove(view) {
  const from = lastSeen;
  lastSeen = null;
  if (!from || calm()) return;
  const timing = { duration: 420, easing: GLIDE };
  for (const line of all(LINES, view)) {
    const was = from.get(nameOf(line));
    const to = lengthOf(line);
    const point = line.matches(".gauge-fill") && view.querySelector(".gauge-here");
    for (const run of [...line.getAnimations(), ...(point ? point.getAnimations() : [])]) run.cancel();
    if (was === undefined || Math.abs(was - to) < 0.05) continue;
    line.animate(draws(was, to), timing);
    if (point) point.animate([{ transform: `rotate(${(was - to) * 1.8}deg)` }, { transform: "rotate(0deg)" }], timing);
  }
  for (const el of all(FIGURES, view)) {
    const was = from.get(nameOf(el));
    if (was && el.textContent) roll(el, was);
  }
  for (const el of all(WORDS, view)) {
    const was = from.get(nameOf(el));
    if (was !== undefined && was !== el.textContent) el.animate([{ opacity: 0.15 }, {}], { duration: 200, easing: OUT });
  }
}

// --- The mark that travels: one lit shape that moves to the chosen link or choice ---

const GROUPS = "#nav-links, #dashboard-view .mood-options, #focus-view .mood-options";
// The menu holds links the phone's bar doesn't show, so the chosen one is the first that is drawn.
const chosenIn = (group) => [...group.querySelectorAll('[aria-current="page"], input:checked + span')]
  .find((el) => el.getClientRects().length > 0);
let markedAt = -Infinity;
const sizes = new ResizeObserver((entries) => {
  for (const { target } of entries) if (target.isConnected) placeMark(target, performance.now() - markedAt > 400);
});

function placeMark(group, still) {
  if (!LOOK.has(document.body.dataset.page) || !shown(group)) return;
  let mark = all(":scope > .mark", group)[0];
  if (!mark) {
    mark = document.createElement("span");
    mark.className = "mark";
    mark.setAttribute("aria-hidden", "true");
    mark.dataset.none = "";
    group.append(mark);
    group.dataset.marked = "";
    sizes.observe(group);
  }
  const chosen = chosenIn(group);
  if (!chosen) {
    mark.dataset.none = "";
    return;
  }
  const box = group.getBoundingClientRect();
  const spot = chosen.getBoundingClientRect();
  const to = { left: spot.left - box.left, top: spot.top - box.top, right: box.right - spot.right, bottom: box.bottom - spot.bottom };
  const hidden = "none" in mark.dataset;
  const moved = Object.keys(to).filter((side) => Math.abs(to[side] - (parseFloat(mark.style[side]) || 0)) > 0.4);
  if (!hidden && moved.length === 0) return;
  mark.dataset.way = moved.some((side) => (side === "left" || side === "top") && to[side] < parseFloat(mark.style[side])) ? "back" : "on";
  mark.toggleAttribute("data-still", still || hidden || calm());
  for (const side in to) mark.style[side] = `${to[side]}px`;
  if ("still" in mark.dataset) {
    void mark.offsetWidth;
    delete mark.dataset.still;
  }
  delete mark.dataset.none;
}

export function placeMarks() {
  for (const group of all(GROUPS)) placeMark(group, true);
}

// A choice was tapped: the mark goes at once, before the answer is saved.
export function moveMark(group, hand = byHand()) {
  if (hand) markedAt = performance.now();
  if (group) placeMark(group, !hand);
}
document.addEventListener("change", (event) => {
  const group = event.target.closest(GROUPS);
  if (group) moveMark(group);
});
document.fonts?.ready.then(placeMarks);

// --- A page coming into focus ---

export function pageArrives(view) {
  const soft = wide() && !calm() ? { filter: "blur(6px)" } : {};
  for (const part of view.children) if (shown(part)) fade(part, 200, soft);
}

// --- Rows that make room ---

const FLAT = { height: "0px", minHeight: "0px", paddingTop: "0px", paddingBottom: "0px", marginTop: "0px", marginBottom: "0px", borderTopWidth: "0px", borderBottomWidth: "0px" };
const sizeOf = (el) => {
  const css = getComputedStyle(el);
  return { ...Object.fromEntries(Object.keys(FLAT).map((key) => [key, css[key]])), height: `${el.offsetHeight}px`, minHeight: "0px" };
};

function openRow(row, { slow = false } = {}) {
  if (calm() || !shown(row)) return;
  row.style.overflow = "clip";
  row.style.overflowClipMargin = "8px";
  fade(row, slow ? 420 : 180, slow ? { transform: "translateY(-6px)" } : {}, { delay: slow ? 120 : 70, fill: "backwards" });
  row.animate([FLAT, sizeOf(row)], { duration: slow ? 340 : 240, easing: OUT })
    .finished.finally(() => { row.style.overflow = row.style.overflowClipMargin = ""; }).catch(() => {});
}

// Fades a row out and lets the ones below close up. The row is already gone for everything but the eye.
export function closeRow(row) {
  row.inert = true;
  row.dataset.leaving = "";
  row.setAttribute("aria-hidden", "true");
  for (const el of [row, ...all("*", row)]) {
    el.removeAttribute("id");
    for (const key of Object.keys(el.dataset)) if (key !== "leaving" && key !== "area") delete el.dataset[key];
  }
  if (calm() || !shown(row)) return row.remove();
  row.style.overflow = "clip";
  row.animate([{}, { opacity: 0 }], { duration: 120, easing: OUT, fill: "forwards" });
  row.animate([sizeOf(row), FLAT], { duration: 240, easing: GLIDE, fill: "forwards" }).finished.finally(() => row.remove()).catch(() => {});
}

// Puts a removed row back where it was, to close from there.
function leaveFrom(row, before, kept) {
  const next = before.slice(before.indexOf(row) + 1).map((old) => kept.get(old)).find(Boolean);
  const list = next?.parentElement || [...kept.values()].pop()?.parentElement;
  if (!list) return;
  if (next) next.before(row);
  else list.append(row);
  closeRow(row);
}

// More rows than this changing at once is a new list, not a change to follow.
const FEW = 3;

// Settings' habits and goals. A row keeps its place when only its words change ("Reading" to "Reading removed, Undo").
export function drawRows(box, html) {
  const rows = () => all("li:not([data-leaving])", box);
  const nameIn = (row) => row.querySelector("span").textContent.replace(/ removed$| \(\d+(\.\d+)?%\)$/, "");
  const before = shown(box) && box.firstElementChild ? rows() : null;
  box.innerHTML = html;
  if (!before || calm()) return;
  const now = rows();
  const free = [...now];
  const kept = new Map();
  for (const row of before) {
    const at = free.findIndex((other) => nameIn(other) === nameIn(row));
    if (at >= 0) kept.set(row, free.splice(at, 1)[0]);
  }
  const gone = before.filter((row) => !kept.has(row));
  if (free.length > FEW || gone.length > FEW) return;
  for (const [old, row] of kept) {
    if (old.textContent !== row.textContent) for (const part of row.children) fade(part, 180);
  }
  free.forEach((row) => openRow(row));
  gone.forEach((row) => leaveFrom(row, before, kept));
}

// Home's tasks: the ones added since the last drawing open up.
export function openNew(box, selector, had) {
  const rows = all(selector, box);
  if (rows.length - had <= FEW) rows.slice(had).forEach((row) => openRow(row));
}

// The Focus record: a session that was just saved lands in it, and a removed one lets go.
export function swapRecord(old, next) {
  const idOf = (row) => row.querySelector("[data-session-remove]").dataset.sessionRemove;
  const before = all(".focus-record-item", old).filter((row) => !row.closest("[data-leaving]"));
  const ids = new Set(before.map(idOf));
  const days = (box) => all(".focus-log-day:not([data-leaving])", box);
  const dayOf = (day) => day.querySelector("h3").firstChild.data;
  const hadDays = days(old);
  const hadPrompt = old.querySelector(".focus-note-prompt");
  const visible = shown(old) && !calm();
  old.replaceWith(next);
  if (!visible) return;
  const now = all(".focus-record-item", next);
  const added = now.filter((row) => !ids.has(idOf(row)));
  const byId = new Map(now.map((row) => [idOf(row), row]));
  const kept = new Map(before.filter((row) => byId.has(idOf(row))).map((row) => [row, byId.get(idOf(row))]));
  const gone = before.filter((row) => !kept.has(row));
  const prompt = next.querySelector(".focus-note-prompt");
  if (prompt && !hadPrompt) openRow(prompt, { slow: true });
  if (added.length <= FEW) {
    for (const row of added) {
      const day = row.closest(".focus-log-day");
      const freshDay = !hadDays.some((other) => dayOf(other) === dayOf(day));
      openRow(freshDay ? day : row, { slow: true });
      // The day below only now gets its distance from the one above.
      if (freshDay && !day.previousElementSibling?.matches(".focus-log-day")) day.nextElementSibling?.animate([{ marginTop: "0px" }, {}], { duration: 340, easing: OUT });
      row.animate([{ boxShadow: "0 0 0 0 rgb(255 241 210 / .55)" }, { boxShadow: "0 0 14px 5px rgb(255 241 210 / 0)" }], { pseudoElement: "::before", duration: 1100, delay: 420, easing: OUT });
    }
  }
  if (gone.length <= FEW) {
    for (const row of gone) {
      const day = row.closest(".focus-log-day");
      const same = days(next).find((other) => dayOf(other) === dayOf(day));
      if (same) leaveFrom(row, before.filter((other) => other.closest(".focus-log-day") === day), kept);
      else if (!day.isConnected) leaveFrom(day, hadDays, new Map(hadDays.map((d) => [d, days(next).find((other) => dayOf(other) === dayOf(d))])));
    }
  }
}

// The Focus page's figures, drawn again in place: they roll, the goal's bar grows and the words fade over.
export function redrawFigures(old, next) {
  const TEXTS = ".focus-stat-value, .focus-stat-detail, .focus-goal-head span:last-child, .focus-goal-note";
  settle(old);
  const was = all(TEXTS, old).map((el) => el.textContent);
  patch(old, next);
  if (calm() || !shown(old)) return;
  all(TEXTS, old).forEach((el, i) => {
    if (was[i] === undefined || was[i] === el.textContent) return;
    if (el.matches(".focus-stat-value")) roll(el, was[i]);
    else fade(el, 220);
  });
}

// --- Focus stats: week to week ---

export function stepPeriod(section, html, way) {
  const TEXTS = ".focus-stat-value, .focus-stat-detail, .week-bar-value, .focus-donut figcaption > *, .task-rank-row";
  const texts = () => all(TEXTS, section);
  const was = texts().map((el) => el.textContent);
  const next = document.createElement("template");
  next.innerHTML = html;
  patch(section, next.content.firstElementChild);
  if (calm()) return;
  fade(section.querySelector("h2"), 220, { transform: `translateX(${way * 8}px)` });
  texts().forEach((el, i) => { if (el.textContent !== was[i]) el.animate([{ opacity: 0.2 }, {}], { duration: 180, easing: OUT }); });
}

// --- Save answers on its own button ---

const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path pathLength="1" d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
const saidUntil = new WeakMap();

export function saySaved(button) {
  let say = button.querySelector(".say");
  if (!say) {
    say = document.createElement("span");
    say.className = "say";
    const label = say.appendChild(document.createElement("span"));
    label.append(...button.childNodes);
    say.insertAdjacentHTML("beforeend", `<span aria-hidden="true">Saved ${TICK}</span>`);
    button.replaceChildren(say);
    void say.offsetWidth;
  }
  say.dataset.done = "";
  clearTimeout(saidUntil.get(button));
  saidUntil.set(button, setTimeout(() => delete say.dataset.done, 1800));
}

// --- Focus: the room dims around the dial, and lights up when a session is done ---

let dim = null;
let light = null;
const dialNow = () => document.querySelector("#focus-view .focus-card[data-state='running'] .focus-card-dial");

function layers() {
  if (dim) return;
  [dim, light] = ["room-dim", "room-light"].map((name) => {
    const layer = document.createElement("div");
    layer.className = `room ${name}`;
    layer.setAttribute("aria-hidden", "true");
    document.querySelector(".shell").append(layer);
    return layer;
  });
  addEventListener("resize", aimRoom);
  document.fonts?.ready.then(aimRoom);
}

// Both layers are centred on the dial. The light also has to know where the words are, to stay faint behind them.
const LIT_WORDS = [".focus-card-head", ".focus-card-actions", ".focus-message", ".focus-energy", ".focus-page-title", ".focus-page-tools"]
  .map((name) => `#focus-view ${name}`).join() + ", .side-nav .brand, .site-header .today, .site-header .wind-down";
export function aimRoom() {
  const dial = dim && dialNow();
  if (!dial || !shown(dial)) return;
  const d = dial.getBoundingClientRect();
  const rail = document.querySelector("#focus-view .focus-rail").getBoundingClientRect();
  const beside = rail.width > 0 && rail.left > d.right;
  for (const layer of [dim, light]) {
    const box = layer.getBoundingClientRect();
    const set = (name, value) => layer.style.setProperty(name, `${value}px`);
    set("--room-x", d.left + d.width / 2 - box.left);
    set("--room-y", d.top + d.height / 2 - box.top);
    set("--dial", d.width / 2);
    set("--rail", rail.width === 0 ? 9999 : beside ? rail.left - box.left : rail.top - box.top);
    layer.toggleAttribute("data-beside", beside);
  }
  const box = light.getBoundingClientRect();
  const holes = all(LIT_WORDS).filter(shown).map((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const r = range.getBoundingClientRect();
    return `radial-gradient(${r.width + 24}px ${r.height + 24}px at ${r.left + r.width / 2 - box.left}px ${r.top + r.height / 2 - box.top}px, rgb(0 0 0 / .14) 72%, #000)`;
  });
  light.style.setProperty("--holes", holes.join());
}

export function dimRoom(on) {
  if (!on && !dim) return;
  layers();
  aimRoom();
  dim.style.transitionDuration = `${on ? 1400 : 400}ms, 420ms, 420ms`; // the dimming, then the glow's place, which keeps up with the dial
  dim.toggleAttribute("data-on", on);
}

let lightOwed = 0;
export function lightRoom() {
  if (calm()) return;
  // Compass is often in the background when a session ends: the light waits for you, for as long as a short break.
  if (document.hidden) {
    if (!lightOwed) {
      document.addEventListener("visibilitychange", () => {
        const late = Date.now() - lightOwed > 300_000;
        lightOwed = 0;
        if (!late && dialNow() && shown(dialNow())) lightRoom();
      }, { once: true });
    }
    lightOwed = Date.now();
    return;
  }
  layers();
  aimRoom();
  dim.style.transitionDuration = "1100ms, 420ms, 420ms";
  const ring = document.createElement("span");
  ring.className = "leaving-ring";
  ring.setAttribute("aria-hidden", "true");
  dialNow()?.append(ring);
  ring.animate([{ opacity: 0.95, transform: "scale(1)" }, { opacity: 0, transform: "scale(1.12)" }], { duration: 900, easing: OUT })
    .finished.finally(() => ring.remove()).catch(() => {});
  light.animate([{ "--reach": "8%", opacity: 0 }, { opacity: 1, offset: 0.1 }, { opacity: 1, offset: 0.65 }, { "--reach": "155%", opacity: 0 }],
    { duration: 2200, easing: "cubic-bezier(.35, .15, .6, 1)" });
}

// --- The menu: a mark closes into its check, and the phone's strip slides up ---

// What the menu shows before it is drawn again.
export const navNow = (links) => ({
  drawn: links.childElementCount > 0,
  strip: Boolean(links.querySelector("a.nav-strip")),
  open: all(".nav-mark.is-open", links).map((mark) => mark.closest("a").getAttribute("href")),
});

export function navMoves(links, was) {
  if (!was.drawn) return;
  for (const mark of all(".nav-mark.is-logged", links)) {
    if (was.open.includes(mark.closest("a").getAttribute("href")) && shown(mark)) closeMark(mark);
  }
  const strip = links.querySelector("a.nav-strip");
  if (!strip || was.strip || !shown(strip)) return;
  // On a phone on its side the strip stands in the row, so there is nothing to slide out of.
  if (calm() || matchMedia("(max-height: 479px)").matches) {
    fade(strip, 150);
    return;
  }
  const high = strip.offsetHeight;
  strip.animate([{ transform: `translateY(${high}px)`, clipPath: `inset(0 0 ${high}px)` }, { transform: "none", clipPath: "inset(0)" }], { duration: 260, easing: OUT });
  links.parentElement.animate([{ clipPath: `inset(${high}px 0 0)` }, { clipPath: "inset(0)" }], { duration: 260, easing: OUT });
}

function closeMark(mark) {
  const check = mark.querySelector("svg");
  if (calm()) {
    fade(check, 150);
    return;
  }
  const ring = document.createElement("span");
  ring.className = "nav-ring";
  mark.append(ring); // a new drawing of the menu takes it away too
  ring.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(0.2)" }], { duration: 140, easing: "ease-in", fill: "forwards" })
    .finished.catch(() => {}).then(() => ring.remove());
  const line = check.querySelector("path");
  const length = line.getTotalLength();
  line.animate([{ strokeDasharray: `${length} ${length + 4}`, strokeDashoffset: length + 2 }, { strokeDasharray: `${length} ${length + 4}`, strokeDashoffset: 0 }],
    { duration: 160, delay: 80, easing: OUT, fill: "backwards" });
}

// --- The task goes to the timer ---

let flight = null;
let flying = null;

export function takeOff(name) {
  flight = null;
  if (!name || !byHand() || calm()) return;
  const range = document.createRange();
  range.selectNodeContents(name.firstChild);
  const css = getComputedStyle(name);
  flight = { text: range.toString().trim(), box: range.getClientRects()[0], size: parseFloat(css.fontSize), color: css.color,
    style: { font: css.font, letterSpacing: css.letterSpacing } };
}

export function land() {
  flying?.finish();
  const from = flight;
  flight = null;
  const label = from && all("#focus-view [data-task-pop-label]").find(shown);
  if (!label || label.textContent.trim() !== from.text || !from.box) return;
  const to = label.getBoundingClientRect();
  const css = getComputedStyle(label);
  const scale = parseFloat(css.fontSize) / from.size;
  const ghost = document.createElement("span");
  ghost.className = "flying-task";
  ghost.setAttribute("aria-hidden", "true");
  ghost.textContent = from.text;
  Object.assign(ghost.style, from.style, { maxWidth: `${Math.ceil(to.width / scale) + 1}px` });
  document.body.append(ghost);
  const tall = ghost.offsetHeight;
  const at = (box, k) => `translate(${box.left}px, ${box.top + box.height / 2 - (tall * k) / 2}px) scale(${k})`;
  label.style.opacity = "0";
  flying = ghost.animate([{ transform: at(from.box, 1), color: from.color }, { transform: at(to, scale), color: css.color }], { duration: 460, easing: GLIDE, fill: "forwards" });
  flying.finished.finally(() => {
    label.style.opacity = "";
    ghost.remove();
    flying = null;
  }).catch(() => {});
}

// --- A badge turns over the first time it is seen earned ---

export function turnBadges(badges, seen) {
  if (calm()) {
    badges.forEach(({ id }) => seen(id));
    return;
  }
  const waiting = new Map();
  const watch = new IntersectionObserver((entries) => {
    entries.filter((entry) => entry.isIntersecting && waiting.has(entry.target)).forEach((entry, i) => {
      watch.unobserve(entry.target);
      waiting.get(entry.target)(350 + i * 220);
    });
  }, { threshold: 0.6 });
  for (const { id, badge } of badges) {
    const mark = badge.querySelector(".badge-mark");
    const back = mark.cloneNode(true);
    back.classList.add("is-back");
    const spot = document.createElement("span");
    spot.className = "badge-spot";
    spot.setAttribute("aria-hidden", "true");
    spot.innerHTML = '<span class="badge-coin"></span><span class="badge-halo"></span>';
    mark.replaceWith(spot);
    const front = mark.cloneNode(false);
    spot.firstChild.append(front, back);
    badge.removeAttribute("data-earned");
    badge.dataset.turning = "";
    waiting.set(badge, (delay) => {
      seen(id);
      const run = (el, frames, duration, wait, easing) => el.animate(frames, { duration, delay: delay + wait, easing, fill: "both" });
      const turn = run(spot.firstChild, [{ transform: "rotateY(0deg) scale(1)" }, { transform: "rotateY(100deg) scale(1.18)", offset: 0.5 }, { transform: "rotateY(180deg) scale(1)" }], 750, 0, "cubic-bezier(.45, 0, .15, 1)");
      const css = getComputedStyle(badge);
      run(badge, [{ color: css.color }, { color: css.getPropertyValue("--text") }], 300, 350, OUT);
      const halo = run(spot.lastChild, [{ opacity: 0, transform: "scale(1)" }, { opacity: 0.9, transform: "scale(1.02)", offset: 0.1 }, { opacity: 0, transform: "scale(1.7)" }], 800, 560, OUT);
      turn.finished.then(() => { badge.dataset.earned = ""; }, () => {});
      halo.finished.then(() => {
        spot.replaceWith(mark);
        delete badge.dataset.turning;
        badge.getAnimations().forEach((a) => a.cancel());
      }, () => {});
    });
    watch.observe(badge);
  }
}

// --- The opening: Rome and its line, then Home ---

// It follows the logo (opening.js) the first time Compass is opened on Home, or every time if Settings says so.
// index.html sets html[data-opening="wait"] before the first paint:
// "wait" until Rome can be shown, "rome" while its line stands, "home" while Home's parts arrive.
const root = document.documentElement;
const SOFT = "cubic-bezier(.35, 0, .15, 1)"; // slow at both ends
const LINE_STANDS = 3700; // ms from Rome appearing to Home, if Home is ready by then
const SKIPS = ["pointerdown", "keydown", "wheel", "touchmove"];
let arrivals = [];
let homeIsDrawn = false;
let lineIsRead = false;

const ROME_KEY = "compass.rome"; // "seen" once it has played, "always" to play it every time

export function romeAlways() {
  try {
    return localStorage.getItem(ROME_KEY) === "always";
  } catch {
    return false;
  }
}

export function keepRome(always) {
  try {
    localStorage.setItem(ROME_KEY, always ? "always" : "seen");
  } catch {
    // Blocked: Rome doesn't play.
  }
}

if (root.dataset.opening) {
  clearTimeout(window.openingTimeout);
  // Skipping the logo goes straight to the app, so Rome waits for the next open.
  logoDone.then((skipped) => (skipped ? endOpening() : openWithRome()));
}

// The setup is done: Rome and its line, then Home for the first time, whether or not they have played here before.
export function openAfterSetup() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  homeIsDrawn = false;
  lineIsRead = false;
  root.dataset.opening = "wait";
  history.scrollRestoration = "manual";
  scrollTo(0, 0);
  document.querySelector(".opening").animate([{ opacity: 0 }, {}], { duration: 700, easing: SOFT }); // over the setup's own sky
  openWithRome();
}

async function openWithRome() {
  if (!root.dataset.opening) return; // onboarding, another page or an error came first
  for (const type of SKIPS) addEventListener(type, skipOpening, { capture: true, passive: type !== "keydown" });
  // Opened in a background tab: it starts when it is looked at.
  if (document.hidden) await new Promise((go) => document.addEventListener("visibilitychange", go, { once: true }));
  // Each letter gets its number, so the light finds them one by one.
  const line = document.querySelector(".tagline");
  let n = 0;
  for (const part of line.querySelectorAll("span")) {
    part.innerHTML = [...part.textContent].map((letter) => (letter === " " ? " " : `<i style="--n:${n++}">${letter}</i>`)).join("");
  }
  const ready = Promise.allSettled([document.querySelector(".opening img").decode(), document.fonts.load(getComputedStyle(line).font, "Rome")]);
  await Promise.race([ready, new Promise((go) => setTimeout(go, 1200))]);
  if (root.dataset.opening !== "wait") return;
  root.dataset.opening = "rome";
  if (!romeAlways()) keepRome(false);
  if (root.dataset.duel) root.dataset.romeCut = ""; // seen between the halves of the marble, so it is there at once
  setTimeout(() => {
    lineIsRead = true;
    homeArrives();
  }, LINE_STANDS);
}

// Home's data is drawn: it arrives as soon as the line has been read.
export function homeReady() {
  homeIsDrawn = true;
  homeArrives();
}

function homeArrives() {
  if (root.dataset.opening !== "rome" || !homeIsDrawn || !lineIsRead) return;
  root.dataset.opening = "home";
  const $ = (selector) => document.querySelector(selector);
  const run = (el, frames, duration, delay = 0, easing = OUT, pseudoElement = undefined) => {
    if (el) arrivals.push(el.animate(frames, { duration, delay, easing, pseudoElement, fill: "backwards" }));
  };
  const appear = [{ opacity: 0 }, {}];
  const rise = (px) => [{ opacity: 0, transform: `translateY(${px}px)` }, {}];

  // Rome is still dissolving over all of this, so each part starts late and takes its time.
  run($(".shell"), [{ boxShadow: "0 2rem 6rem transparent" }, {}], 1400, 300, SOFT);
  for (const part of ["::before", "::after"]) run($(".shell"), appear, 1600, 400, SOFT, part);
  run($(".shell-main"), appear, 1400, 300, SOFT, "::before");
  if (!matchMedia(BAR).matches) run($(".side-nav"), appear, 1400, 600, SOFT); // the bar is already up
  run($(".site-header"), appear, 1400, 600, SOFT);

  // The arc draws and its point rides along the end of it.
  const fill = $("#today-hero .gauge-fill");
  const to = fill ? lengthOf(fill) : 0;
  run($("#today-hero .gauge-track"), appear, 1200, 500, SOFT);
  run(fill, draws(0, to), 2000, 900, SOFT);
  run(fill, appear, 400, 900, SOFT);
  run($("#today-hero .gauge-here"), [{ opacity: 0, transform: `rotate(${-1.8 * to}deg)` }, { opacity: 1, offset: 0.2 }, { transform: "rotate(0deg)" }], 2000, 900, SOFT);
  run($("#today-hero .hero-kicker"), appear, 1100, 600, SOFT);
  run($("#today-hero .hero-value"), [{ opacity: 0, filter: "blur(8px)" }, {}], 1400, 700, SOFT);
  run($("#today-hero .hero-headline"), rise(10), 1300, 850, SOFT);
  run($("#today-hero .hero-status"), rise(10), 1300, 1000, SOFT);

  // The general rises with the gold card, and light crosses it once.
  const brief = $(".panel-brief");
  const sheen = document.createElement("span");
  sheen.className = "sheen";
  sheen.setAttribute("aria-hidden", "true");
  brief.append(sheen);
  run(brief, rise(28), 1600, 800, SOFT);
  run(brief, [{ transform: "translateY(26%)", clipPath: "inset(-10% 0 26% 0)" }, { transform: "none", clipPath: "inset(-10% 0 0 0)" }], 1900, 1000, SOFT, "::after");
  run(sheen, [{ transform: "translateX(-155%) skewX(-10deg)" }, { transform: "translateX(330%) skewX(-10deg)" }], 1700, 1500, "cubic-bezier(.45, 0, .3, 1)", "::before");

  run($("#score-chips"), rise(20), 1500, 1000, SOFT);
  all("#score-chips .ring-fill").forEach((ring, i) => {
    run(ring, draws(0, lengthOf(ring)), 1500, 1200 + Math.min(i, 2) * 130, SOFT);
  });
  run($("#dashboard-view .page-layout"), rise(20), 1500, 1150, SOFT);
  Promise.allSettled(arrivals.map((a) => a.finished)).then(endOpening);
}

// Everything is where it belongs, at once. Safe to call at any time.
export function endOpening() {
  if (!root.dataset.opening) return;
  delete root.dataset.opening;
  delete root.dataset.romeCut;
  for (const a of arrivals) a.finish();
  arrivals = [];
  document.querySelector(".sheen")?.remove();
  for (const type of SKIPS) removeEventListener(type, skipOpening, true);
  history.scrollRestoration = "auto";
}

// Home is finished and works from the first moment; what still shows of Rome fades quickly off the top of it.
function fadeOpening() {
  const rome = document.querySelector(".opening");
  const from = getComputedStyle(rome).opacity;
  root.dataset.skipped = root.dataset.opening;
  const fades = rome.animate([{ opacity: from }, { opacity: 0 }], { duration: 320, easing: "ease-out", fill: "both" });
  // Home takes a moment to be drawn the first time: Rome holds until it is, so the fade itself is never cut short.
  fades.pause();
  let frames = 3;
  const next = () => (--frames ? requestAnimationFrame(next) : fades.play());
  requestAnimationFrame(next);
  fades.finished.finally(() => delete root.dataset.skipped);
}

// Any tap, click or key goes straight to the finished page. Before Home shows, that is all it does:
// it never also presses something that couldn't be seen yet.
function skipOpening(event) {
  // The phone's bar stands over the opening, so a press on it goes through.
  const onBar = matchMedia(BAR).matches && event.target.closest?.(".side-nav");
  const unseen = root.dataset.opening !== "home" && !onBar;
  fadeOpening();
  endOpening();
  if (!unseen) return;
  const swallow = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };
  if (event.type === "keydown" && [" ", "Enter"].includes(event.key)) swallow(event);
  if (event.type === "pointerdown") {
    addEventListener("click", swallow, { capture: true, once: true });
    const letGo = () => setTimeout(() => removeEventListener("click", swallow, true), 80);
    for (const type of ["pointerup", "pointercancel"]) addEventListener(type, letGo, { once: true });
  }
}
