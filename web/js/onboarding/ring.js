// The onboarding's 24-hour ring, midnight at the top: one or more arcs whose ends, or the whole arc, can be dragged.
// It holds no times itself. The screen keeps them, is told of each move, and calls updateRing with the new ones.
// An arc: { id, label, start, end, ends: [start's name, end's name], tone?, on?, icons?, fixed? }, times as "HH:MM".
//   on: false = dimmed, without handles; a tap on it calls pick(id). icons: one for each end. fixed: can't be moved.
// words: { label, figure, note, minutes? }, said in the middle; with minutes, the figure counts to its new value, in
//   every [data-ring-figure] on the screen. band: { start, end }, a thin line inside the arcs; on: brighter.

import { arcPath, clockOf, minutesAt, minutesOf, pointAt, spanOf } from "../dial.js";
import { icon } from "../icons.js";
import { durationText, escapeHtml } from "../render.js";
import { moveArc } from "../setup.js";

const RADIUS = 166; // in a drawing of 400 by 400
const BAND = 150;
const PAD = 9; // the arcs have round ends, so their line stops this much short of the time
const GLIDE = 460; // ms
const ARROWS = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5, PageUp: 60, PageDown: -60 };
const DAY = 1440;

const wrap = (m) => ((m % DAY) + DAY) % DAY;
const valid = (arc) => minutesOf(arc.start) !== null && minutesOf(arc.end) !== null;
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function line(from, till) {
  const span = spanOf(from, till);
  const pad = Math.min((PAD * DAY) / (2 * Math.PI * RADIUS), span * 0.49);
  return arcPath(from + pad, till - pad, RADIUS);
}
const place = (minutes) => pointAt(minutes, RADIUS).map((n) => `${Math.round(n * 25) / 100}%`);

const pathHtml = (arc) => `<path class="ring-arc" data-arc="${escapeHtml(arc.id)}" data-tone="${escapeHtml(arc.tone ?? arc.id)}" data-part="whole"${arc.fixed ? " data-fixed" : ""}${arc.on === false ? "" : " data-on"}
    d="${valid(arc) ? line(minutesOf(arc.start), minutesOf(arc.end)) : ""}"/>`;

function handle(arc, part) {
  const [left, top] = place(minutesOf(arc[part]));
  const end = part === "start" ? 0 : 1;
  return `<span class="ring-handle" role="slider" tabindex="0" data-arc="${escapeHtml(arc.id)}" data-part="${part}"
    aria-label="${escapeHtml(arc.ends[end])}" aria-valuemin="0" aria-valuemax="${DAY - 1}"
    aria-valuenow="${minutesOf(arc[part]) ?? 0}" aria-valuetext="${escapeHtml(arc[part])}" style="left: ${left}; top: ${top}"><b aria-hidden="true">${escapeHtml(arc[part])}</b><i>${arc.icons ? icon(arc.icons[end]) : ""}</i></span>`;
}
const handles = (arcs) => arcs.filter((arc) => !arc.fixed && arc.on !== false && valid(arc)).map((arc) => handle(arc, "start") + handle(arc, "end")).join("");

function face() {
  let marks = "";
  for (let hour = 0; hour < 24; hour += 1) {
    if (hour % 6 === 0) continue; // the number stands there
    const [x1, y1] = pointAt(hour * 60, 190);
    const [x2, y2] = pointAt(hour * 60, 193);
    marks += `<path class="ring-tick" d="M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}"/>`;
  }
  for (const hour of [0, 6, 12, 18]) {
    const [x, y] = pointAt(hour * 60, 191);
    marks += `<text class="ring-hour" x="${x}" y="${y}">${String(hour).padStart(2, "0")}</text>`;
  }
  return marks;
}
const bandLine = (band) => (band ? arcPath(minutesOf(band.start), minutesOf(band.end), BAND) : "");

export function renderRing({ arcs, words, band = null }) {
  return `<div class="ring">
    <svg viewBox="0 0 400 400" aria-hidden="true"><circle class="ring-track" cx="200" cy="200" r="${RADIUS}"/>${face()}<path class="ring-band" d="${bandLine(band)}"/><g class="ring-arcs">${arcs.map(pathHtml).join("")}</g></svg>
    <div class="ring-read"><p class="ring-label">${escapeHtml(words.label)}</p><p class="ring-figure" data-ring-figure>${escapeHtml(words.figure)}</p><p class="ring-note">${escapeHtml(words.note)}</p></div>
    <div class="ring-handles">${handles(arcs)}</div>
  </div>`;
}

// --- Moving what is drawn ---

// What a ring shows at this moment: { shown: Map(id -> [from, till]), minutes, frame, carried }.
const memos = new WeakMap();

function memoOf(ring) {
  if (!memos.has(ring)) memos.set(ring, { shown: new Map(), minutes: null, frame: 0 });
  return memos.get(ring);
}

// The same ring goes through all the screens: the old one is held before its screen goes, and the new one begins where
// it was, with its arcs, so updateRing takes them on from there.
export function holdRing(root) {
  const ring = root.querySelector(".ring");
  return ring && { box: ring.getBoundingClientRect(), memo: memoOf(ring), arcs: ring.querySelector(".ring-arcs").cloneNode(true) };
}

export function carryRing(root, held) {
  const ring = root.querySelector(".ring");
  if (!ring || !held) return;
  const paths = ring.querySelector(".ring-arcs");
  for (const path of [...held.arcs.children]) if (!paths.querySelector(`[data-arc="${CSS.escape(path.dataset.arc)}"]`)) paths.append(path);
  memos.set(ring, { shown: new Map(held.memo.shown), minutes: held.memo.minutes, frame: 0, carried: true });
}

// The ring travels from where it was to where it is now, and grows or shrinks on the way.
export function travel(root, from) {
  const ring = root.querySelector(".ring");
  if (!ring || !from || still()) return;
  const to = ring.getBoundingClientRect();
  if (!to.width || (Math.abs(to.left - from.left) < 1 && Math.abs(to.top - from.top) < 1 && Math.abs(to.width - from.width) < 1)) return;
  const x = from.left + from.width / 2 - to.left - to.width / 2;
  const y = from.top + from.height / 2 - to.top - to.height / 2;
  ring.animate([{ transform: `translate(${x}px, ${y}px) scale(${from.width / to.width})` }, { transform: "none" }], { duration: 520, easing: "cubic-bezier(0.32, 0.72, 0, 1)" });
}

// The layout changes under the ring, and the ring follows.
export function moveRing(root, change) {
  const from = root.querySelector(".ring")?.getBoundingClientRect();
  change();
  travel(root, from);
}

function paint(root, ring, words) {
  const memo = memoOf(ring);
  for (const [id, [from, till]] of memo.shown) {
    const at = `[data-arc="${CSS.escape(id)}"]`;
    ring.querySelector(`.ring-arc${at}`)?.setAttribute("d", line(from, till));
    for (const grip of ring.querySelectorAll(`.ring-handle${at}`)) {
      [grip.style.left, grip.style.top] = place(grip.dataset.part === "start" ? from : till);
    }
  }
  if (memo.minutes !== null) {
    const figure = durationText(Math.round(memo.minutes / 5) * 5);
    for (const box of root.querySelectorAll("[data-ring-figure]")) if (box.textContent !== figure) box.textContent = figure;
  } else ring.querySelector(".ring-figure").textContent = words.figure;
}

// Brings the ring to a new state, keeping its elements, so a drag never loses its handle.
// glide: everything travels to its new place, a new arc grows from its start and a removed one shrinks back to it.
// from: "nothing" draws every arc in from its start, for the first time the ring is seen; not for a carried ring.
export function updateRing(root, { arcs, words, band = null }, { glide = false, from = "" } = {}) {
  const ring = root.querySelector(".ring");
  if (!ring) return;
  const memo = memoOf(ring);
  cancelAnimationFrame(memo.frame);
  const paths = ring.querySelector(".ring-arcs");
  const goal = new Map();
  for (const arc of arcs) {
    let path = paths.querySelector(`[data-arc="${CSS.escape(arc.id)}"]`);
    if (!path) {
      paths.insertAdjacentHTML("beforeend", pathHtml(arc));
      path = paths.lastElementChild;
    }
    path.toggleAttribute("data-on", arc.on !== false);
    if (valid(arc)) goal.set(arc.id, [minutesOf(arc.start), minutesOf(arc.end)]);
  }

  // Handles are drawn again only when they belong to other arcs than before.
  const holder = ring.querySelector(".ring-handles");
  const wanted = arcs.filter((arc) => !arc.fixed && arc.on !== false && valid(arc));
  if ([...holder.children].map((grip) => grip.dataset.arc).join() !== wanted.flatMap((arc) => [arc.id, arc.id]).join()) holder.innerHTML = handles(arcs);
  for (const arc of wanted) {
    for (const grip of holder.querySelectorAll(`[data-arc="${CSS.escape(arc.id)}"]`)) {
      const part = grip.dataset.part;
      const time = clockOf(minutesOf(arc[part]));
      grip.setAttribute("aria-label", arc.ends[part === "start" ? 0 : 1]);
      grip.setAttribute("aria-valuenow", minutesOf(arc[part]));
      grip.setAttribute("aria-valuetext", time);
      grip.firstElementChild.textContent = time;
    }
  }
  ring.querySelector(".ring-band").setAttribute("d", bandLine(band));
  ring.querySelector(".ring-band").toggleAttribute("data-on", Boolean(band?.on));
  ring.querySelector(".ring-label").textContent = words.label;
  ring.querySelector(".ring-note").textContent = words.note;

  const kept = new Set(arcs.map((arc) => arc.id));
  const drop = () => {
    for (const path of [...paths.children]) if (!kept.has(path.dataset.arc)) path.remove();
  };
  const settle = () => {
    memo.shown = goal;
    memo.minutes = words.minutes ?? null;
    drop();
    paint(root, ring, words);
  };
  if (!glide || still()) return settle();

  const fresh = from === "nothing" && !memo.carried;
  memo.carried = false;
  // An arc that comes under another name on the next screen, at the same times, is the same arc.
  const twins = new Map();
  for (const [id, times] of goal) {
    if (fresh || memo.shown.has(id)) continue;
    const twin = [...memo.shown].find(([one, was]) => !kept.has(one) && was[0] === times[0] && was[1] === times[1] && ![...twins.values()].includes(one));
    if (twin) twins.set(id, twin[0]);
  }
  for (const one of twins.values()) paths.querySelector(`[data-arc="${CSS.escape(one)}"]`)?.remove();
  const start = new Map([...goal].map(([id, [at]]) => [id, (!fresh && memo.shown.get(twins.get(id) ?? id)) || [at, at]]));
  for (const [id, times] of memo.shown) {
    if (kept.has(id) || [...twins.values()].includes(id)) continue;
    start.set(id, times);
    goal.set(id, [times[0], times[0]]);
  }
  const before = words.minutes === undefined ? null : memo.minutes ?? words.minutes;
  const began = performance.now();
  const time = fresh ? GLIDE * 1.7 : GLIDE;
  const step = (now) => {
    const part = Math.min(1, Math.max(0, (now - began) / time));
    if (part === 1) {
      for (const id of [...goal.keys()]) if (!kept.has(id)) goal.delete(id);
      return settle();
    }
    const eased = 1 - (1 - part) ** 4;
    memo.shown = new Map([...goal].map(([id, [at, till]]) => {
      const [at0, till0] = start.get(id);
      const turn = wrap(at - at0 + DAY / 2) - DAY / 2; // the short way round
      const now0 = wrap(at0 + turn * eased);
      return [id, [now0, wrap(now0 + spanOf(at0, till0) + (spanOf(at, till) - spanOf(at0, till0)) * eased)]];
    }));
    memo.minutes = before === null ? null : before + (words.minutes - before) * eased;
    paint(root, ring, words);
    memo.frame = requestAnimationFrame(step);
  };
  step(began);
}

// read(id): the arc's times now, { start, end }; write(id, { start, end }): told of every move.
// pick(id): an arc that isn't the one in hand was tapped or taken hold of.
export function bindRing(root, { read, write, pick }) {
  const move = (id, part, to) => {
    const now = read(id);
    if (!now || minutesOf(now.start) === null || minutesOf(now.end) === null) return;
    const next = moveArc({ start: minutesOf(now.start), end: minutesOf(now.end) }, part, to);
    write(id, { start: clockOf(next.start), end: clockOf(next.end) });
  };

  root.addEventListener("pointerdown", (event) => {
    const grip = event.target.closest(".ring-handle, .ring-arc:not([data-fixed])");
    if (!grip || event.button !== 0) return;
    const { arc: id, part } = grip.dataset;
    const now = read(id);
    if (minutesOf(now?.start) === null || minutesOf(now?.end) === null) return;
    event.preventDefault();
    if (part === "whole" && !("on" in grip.dataset)) pick?.(id);
    if (part !== "whole") grip.focus({ preventScroll: true });
    grip.setPointerCapture(event.pointerId);
    const ring = grip.closest(".ring");
    const box = ring.getBoundingClientRect();
    const timeAt = (at) => minutesAt(at.clientX - box.left - box.width / 2, at.clientY - box.top - box.height / 2);
    // A whole arc keeps the distance between its start and the point it was picked up by.
    const offset = part === "whole" ? timeAt(event) - minutesOf(now.start) : 0;
    const from = [event.clientX, event.clientY];
    let going = false;
    grip.classList.add("is-held");
    const onMove = (at) => {
      if (!going && Math.hypot(at.clientX - from[0], at.clientY - from[1]) > 3) { // a tap alone changes nothing
        going = true;
        // A whole arc shows both its times while it moves.
        for (const one of part === "whole" ? ring.querySelectorAll(`.ring-handle[data-arc="${CSS.escape(id)}"]`) : [grip]) one.classList.add("is-moving");
      }
      if (going) move(id, part, timeAt(at) - offset);
    };
    const onEnd = () => {
      grip.classList.remove("is-held");
      for (const one of ring.querySelectorAll(".is-moving")) one.classList.remove("is-moving");
      grip.removeEventListener("pointermove", onMove);
      for (const type of ["pointerup", "pointercancel"]) grip.removeEventListener(type, onEnd);
    };
    grip.addEventListener("pointermove", onMove);
    for (const type of ["pointerup", "pointercancel"]) grip.addEventListener(type, onEnd);
  });

  root.addEventListener("keydown", (event) => {
    const grip = event.target.closest(".ring-handle");
    const by = grip && ARROWS[event.key];
    if (!by) return;
    event.preventDefault();
    const { arc: id, part } = grip.dataset;
    const at = minutesOf(read(id)?.[part]);
    if (at !== null) move(id, part, at + by);
  });
}
