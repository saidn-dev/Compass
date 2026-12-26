// The app's own time and calendar pickers, in place of the browser's. A field stays a text box you can
// type in ("2300", "5 Dec", "yesterday"); the button at its end opens the picker, which writes into the
// same box and says so with the usual input and change events, so forms read their values as before.
// Used by every page; controls.css styles it. Lists are real <select>s, styled in the same file.

import { addDays, parseDate, parsePastDate, shortDate } from "./dates.js";
import { icon } from "./icons.js";
import { isTwelve, putTime, showTime, timeBox, timeIn } from "./times.js";

const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const two = (n) => String(n).padStart(2, "0");
const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const safe = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESCAPES[c]);

const opener = (kind, label) => `<button type="button" class="pick-open" data-pick="${kind}" aria-haspopup="dialog" aria-label="${safe(label)}">${icon(kind === "time" ? "clock" : "calendar")}</button>`;

// A time box with its button. input: the <input data-time> as HTML; label: what the time is, for the button's name.
export const timeField = (input, label) => `<span class="pick-field">${timeBox(input)}${opener("time", `Pick a time, ${label}`)}</span>`;

// A text box that already takes dates in words (a study goal's date), with a calendar beside it.
export const dayField = (input, label, { min = "" } = {}) => `<span class="pick-field pick-field-day" data-min="${safe(min)}">${input}${opener("date", `Pick a day, ${label}`)}</span>`;

// A date that a form reads as "YYYY-MM-DD" from the hidden input `id`; the box people see is `${id}-text`.
export function dateField({ id, name, label, value = "", min = "", max = "" }) {
  return `<span class="pick-field pick-field-day" data-min="${safe(min)}" data-max="${safe(max)}">
      <input id="${safe(id)}-text" type="text" autocomplete="off" placeholder="5 Dec" data-date-text value="${value ? shortDate(value) : ""}">
      ${opener("date", `Pick a day, ${label}`)}
      <input id="${safe(id)}" name="${safe(name)}" type="hidden" value="${safe(value)}">
    </span>`;
}

// Puts a day into a dateField from code, so both of its boxes agree.
export function setDate(real, day) {
  const text = document.getElementById(`${real.id}-text`);
  real.value = day;
  text.value = day ? shortDate(day) : "";
  text.removeAttribute("aria-invalid");
}

// --- The calendar's days, worked out without a clock ---

// The weeks of a day's month, Monday first; days of other months are "".
export function weeksOf(day) {
  const first = `${day.slice(0, 7)}-01`;
  const lead = (new Date(`${first}T00:00Z`).getUTCDay() + 6) % 7;
  const cells = Array(lead).fill("");
  for (let one = first; one.slice(0, 7) === day.slice(0, 7); one = addDays(one, 1)) cells.push(one);
  while (cells.length % 7) cells.push("");
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

// The same day some months on, or that month's last day when it is shorter.
export function addMonths(day, n) {
  const [y, m, d] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0));
  return `${last.getUTCFullYear()}-${two(last.getUTCMonth() + 1)}-${two(Math.min(d, last.getUTCDate()))}`;
}

const inside = (day, min, max) => (min && day < min ? min : max && day > max ? max : day);
const longDay = (day) => `${WEEK[(new Date(`${day}T00:00Z`).getUTCDay() + 6) % 7]} ${shortDate(day)}`;

function monthHtml(at, picked, today, min, max) {
  const month = `${MONTHS[Number(at.slice(5, 7)) - 1]} ${at.slice(0, 4)}`;
  const day = (one) => (one === "" ? "<td></td>" : `<td><button type="button" class="pick-cell" data-day="${one}" tabindex="${one === at ? 0 : -1}" aria-pressed="${one === picked}"
      aria-label="${longDay(one)}${one === today ? ", today" : ""}"${one === today ? " data-now" : ""}${inside(one, min, max) === one ? "" : " disabled"}>${Number(one.slice(8))}</button></td>`);
  const step = (n, name, words, off) => `<button type="button" class="pick-step" data-month="${n}" aria-label="${words}"${off ? " disabled" : ""}>${icon(name)}</button>`;
  return `<div class="pick-head"><b aria-live="polite">${month}</b>
      ${step(-1, "back", "Month before", min && at.slice(0, 7) <= min.slice(0, 7))}${step(1, "next", "Month after", max && at.slice(0, 7) >= max.slice(0, 7))}</div>
    <table class="pick-month"><thead><tr>${WEEK.map((name) => `<th scope="col">${name}</th>`).join("")}</tr></thead>
      <tbody>${weeksOf(at).map((week) => `<tr>${week.map(day).join("")}</tr>`).join("")}</tbody></table>
    <div class="pick-foot">${inside(today, min, max) === today ? `<button type="button" class="pick-text" data-day="${today}">Today</button>` : ""}
      ${picked ? `<button type="button" class="pick-text" data-clear>Clear</button>` : ""}</div>`;
}

// Hours and minutes as two small grids, all of it in sight. A minute that isn't on a five shows in the head only.
// A 12-hour clock shows half a day's hours, with AM and PM above them; pm: which half that is.
function clockHtml(value, pm) {
  const [hour, minute] = /^\d\d:\d\d$/.test(value) ? value.split(":") : ["", ""];
  const words = (unit, n) => (unit === "hour" && isTwelve() ? Number(n) % 12 || 12 : n);
  const grid = (unit, name, list, on) => {
    const stop = list.includes(on) ? on : list[0];
    return `<div class="pick-grid" role="group" aria-label="${name}" data-unit="${unit}"><p class="pick-label" aria-hidden="true">${name}</p>
      ${list.map((n) => `<button type="button" class="pick-cell" data-${unit}="${n}" tabindex="${n === stop ? 0 : -1}" aria-pressed="${n === on}">${words(unit, n)}</button>`).join("")}</div>`;
  };
  return `<div class="pick-head"><b aria-live="polite">${hour ? showTime(value) : "--:--"}</b>
      <button type="button" class="pick-text" data-clock-now>Now</button>${hour ? `<button type="button" class="pick-text" data-clear>Clear</button>` : ""}</div>
    ${isTwelve() ? `<div class="pick-halves" role="group" aria-label="Half of the day">${["AM", "PM"].map((name, i) => `<button type="button" class="pick-cell" data-half="${i}" aria-pressed="${pm === Boolean(i)}">${name}</button>`).join("")}</div>
    ${grid("hour", "Hour", Array.from({ length: 12 }, (_, n) => two(n + (pm ? 12 : 0))), hour)}` : grid("hour", "Hour", Array.from({ length: 24 }, (_, n) => two(n)), hour)}
    ${grid("minute", "Minute", Array.from({ length: 12 }, (_, n) => two(n * 5)), minute)}`;
}

// --- Opening, picking, keys ---

const KEYS = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 };

// root: where the fields live (document). today: a function giving today's date.
export function bindFields(root, today) {
  let open = null; // { pop, button, box, field, at }

  const say = (box, ...types) => types.forEach((type) => box.dispatchEvent(new Event(type, { bubbles: true })));
  // The first of these that is there takes the keyboard.
  const focusOn = (...selectors) => {
    for (const selector of selectors) {
      const target = open.pop.querySelector(selector);
      if (target) return target.focus({ preventScroll: true });
    }
  };

  function close() {
    const { pop, button } = open;
    if (pop.contains(document.activeElement)) button.focus({ preventScroll: true });
    if (pop.matches(":popover-open")) pop.hidePopover();
  }

  const dates = () => {
    const { min = "", max = "" } = open.field.dataset;
    const real = open.field.querySelector('input[type="hidden"]');
    const read = real ? real.value : parseDate(open.box.value, today())?.date;
    return { min, max, real, picked: read || "" };
  };
  const drawMonth = () => {
    const { min, max, picked } = dates();
    open.at = inside(open.at, min, max);
    open.pop.innerHTML = monthHtml(open.at, picked, today(), min, max);
  };
  const picked = () => (/^\d\d:\d\d$/.test(timeIn(open.box)) ? timeIn(open.box) : ""); // the box's time, or ""
  const drawClock = () => {
    const time = picked();
    if (time) open.pm = time >= "12:00";
    open.pop.innerHTML = clockHtml(time, open.pm);
  };

  function writeDate(day) {
    const { real } = dates();
    if (real) real.value = day;
    open.box.value = day ? shortDate(day) : "";
    open.box.removeAttribute("aria-invalid");
    say(open.box, "input", "change");
    close();
  }
  function writeTime(time) {
    putTime(open.box, time);
    say(open.box, "change"); // app.js checks the time and says "input" itself
  }

  function show(button) {
    const field = button.closest(".pick-field");
    const kind = button.dataset.pick;
    const pop = document.createElement("div");
    pop.className = `picker picker-${kind}`;
    pop.popover = "auto";
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", button.getAttribute("aria-label"));
    field.append(pop); // inside the field, so a tap in it is a tap in the same form or dialog
    open = { pop, button, field, box: field.querySelector("input:not([type=hidden])"), kind, at: today(), pm: new Date().getHours() >= 12 };
    if (kind === "date") {
      open.at = dates().picked || today();
      drawMonth();
    } else drawClock();
    pop.addEventListener("toggle", (event) => {
      if (event.newState !== "closed") return;
      if (open?.pop === pop) open = null;
      pop.remove();
    });
    pop.showPopover();
    focusOn('.pick-cell[tabindex="0"]');
  }

  // A tap on the button of an open picker closes it: the browser has already done so by the time of the click.
  let shut = null;
  root.addEventListener("pointerdown", (event) => { shut = open && event.target.closest?.("[data-pick]") === open.button ? open.button : null; }, true);

  root.addEventListener("click", (event) => {
    const button = event.target.closest("[data-pick]");
    if (button) {
      if (shut !== button) show(button);
      shut = null;
      return;
    }
    if (!open?.pop.contains(event.target)) return;
    const hit = event.target.closest("button");
    if (!hit) return;
    const { month, day, hour, minute, half } = hit.dataset;
    if (month) {
      open.at = addMonths(open.at, Number(month));
      drawMonth();
      focusOn(`[data-month="${month}"]:enabled`, '.pick-cell[tabindex="0"]');
    } else if (day) writeDate(day);
    else if ("clear" in hit.dataset) {
      if (open.kind === "date") writeDate("");
      else {
        writeTime("");
        close();
      }
    } else if (half) {
      open.pm = half === "1";
      const time = picked();
      if (time) writeTime(`${two((Number(time.slice(0, 2)) % 12) + (open.pm ? 12 : 0))}:${time.slice(3)}`);
      drawClock();
      focusOn(`[data-half="${half}"]`);
    } else if (hour) {
      writeTime(`${hour}:${picked().slice(3) || "00"}`);
      drawClock();
      focusOn(`[data-hour="${hour}"]`);
    } else if (minute) {
      writeTime(`${picked().slice(0, 2) || two(new Date().getHours())}:${minute}`);
      close();
    } else {
      const now = new Date();
      writeTime(`${two(now.getHours())}:${two(now.getMinutes())}`);
      close();
    }
  });

  root.addEventListener("keydown", (event) => {
    if (!open?.pop.contains(event.target)) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation(); // only the picker closes, not the form or dialog under it
      return close();
    }
    const cell = event.target.closest(".pick-cell");
    if (!cell) return;
    if (open.kind === "date") {
      const days = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
      const months = { PageUp: -1, PageDown: 1 }[event.key];
      if (!days && !months) return;
      event.preventDefault();
      open.at = days ? addDays(open.at, days) : addMonths(open.at, months);
      drawMonth();
      return focusOn('.pick-cell[tabindex="0"]');
    }
    const way = KEYS[event.key];
    if (!way) return;
    event.preventDefault();
    const cells = [...cell.parentElement.querySelectorAll(".pick-cell")];
    const next = cells[(cells.indexOf(cell) + way * (event.key.endsWith("Up") || event.key.endsWith("Down") ? 6 : 1) + cells.length) % cells.length];
    cell.tabIndex = -1;
    next.tabIndex = 0;
    next.focus();
  }, true);

  // A date that was typed: read it, tidy it, and keep the form's own value beside it.
  root.addEventListener("change", (event) => {
    const box = event.target;
    if (!box.matches?.("input[data-date-text]")) return;
    const field = box.closest(".pick-field");
    const { min, max } = field.dataset;
    const read = (max ? parsePastDate : parseDate)(box.value, today());
    const day = read?.date ?? "";
    const ok = read !== null && (day === "" || inside(day, min, max) === day);
    field.querySelector('input[type="hidden"]').value = ok ? day : "";
    if (ok && day) box.value = shortDate(day);
    box.toggleAttribute("aria-invalid", false);
    if (!ok) box.setAttribute("aria-invalid", "true");
  });
}
