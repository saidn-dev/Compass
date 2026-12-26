// The Sleep page's dial: a whole day on one 24-hour ring, midnight at the top. On the ring, last night and
// today's energy; on the orbit outside it, tonight's plan with a gold point at bedtime; a hand marks now.
// The moon and the sun at the ends of the night are sliders: moving one writes its time into the log's own
// box, and typing in the box moves it back. Nothing is saved until Save. modules.css styles it.

import { icon } from "./icons.js";
import { durationText, escapeHtml } from "./render.js";
import { isTwelve, putTime, showHour, showTime, timeIn } from "./times.js";

const DAY = 1440;
const MIDDLE = 200; // the drawing is 400 by 400
const RING = 142;
const ORBIT = 178;
const STEP = 5; // minutes a drag snaps to, and an arrow key moves

const HANDLES = {
  bedtime: { name: "In bed", icon: "moon" },
  wake_time: { name: "Up", icon: "sun" },
};

export function minutesOf(time) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time || "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
export function clockOf(minutes) {
  const m = ((Math.round(minutes) % DAY) + DAY) % DAY;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}
// Minutes from one time to the next, past midnight when it has to.
export const spanOf = (from, to) => (to - from + DAY) % DAY;

// Where a minute of the day sits on a circle of that radius.
export function pointAt(minutes, radius) {
  const angle = (minutes / DAY) * 2 * Math.PI;
  return [MIDDLE + radius * Math.sin(angle), MIDDLE - radius * Math.cos(angle)];
}
// The other way round: the time a point on the screen means, given its distance from the dial's middle.
export function minutesAt(x, y, step = STEP) {
  const turn = Math.atan2(x, -y) / (2 * Math.PI);
  return (Math.round((((turn + 1) % 1) * DAY) / step) * step) % DAY;
}

const round = (n) => Math.round(n * 100) / 100;
// An arc clockwise from one time to another; "" when it has no length.
export function arcPath(from, to, radius) {
  const span = spanOf(from, to);
  if (span === 0) return "";
  const [x1, y1] = pointAt(from, radius).map(round);
  const [x2, y2] = pointAt(to, radius).map(round);
  return `M${x1} ${y1}A${radius} ${radius} 0 ${span > DAY / 2 ? 1 : 0} 1 ${x2} ${y2}`;
}

// What the middle says: { label, figure, note }.
// hours: a night logged as hours alone.
export function dialWords({ bedtime, wake_time, hours = null, label = "Last night" }) {
  const bed = minutesOf(bedtime);
  const wake = minutesOf(wake_time);
  if (bed !== null && wake !== null) return { label, figure: durationText(spanOf(bed, wake)), note: `${showTime(bedtime)} to ${showTime(wake_time)}` };
  if (bed !== null) return { label, figure: showTime(bedtime), note: "in bed, no wake-up yet" };
  if (wake !== null) return { label, figure: showTime(wake_time), note: "up, no bedtime yet" };
  if (hours !== null && hours !== undefined) return { label, figure: durationText(hours * 60), note: "" };
  return { label, figure: "\u2013", note: "not logged" };
}

// How to use it: the first drag of the day logs the night, later ones correct it.
const hintFor = ({ bedtime, wake_time }) =>
  minutesOf(bedtime) === null && minutesOf(wake_time) === null ? "Drag the moon and the sun to log it" : "Drag the moon or the sun to correct it";

const spot = (minutes) => pointAt(minutes, RING).map((n) => `${round(n / 4)}%`);

function handle(field, time, rest) {
  const at = minutesOf(time) ?? minutesOf(rest) ?? 0;
  const [left, top] = spot(at);
  const { name, icon: glyph } = HANDLES[field];
  return `<span class="dial-handle" role="slider" tabindex="0" id="dial-${field}" data-handle="${field}" data-rest="${escapeHtml(rest)}"${time ? "" : " data-unset"} aria-label="${name}"
        aria-valuemin="0" aria-valuemax="${DAY - 1}" aria-valuenow="${at}" aria-valuetext="${time ? escapeHtml(showTime(time)) : "not logged"}" style="left: ${left}; top: ${top}">${icon(glyph)}</span>`;
}

function face() {
  let marks = "";
  for (let m = 0; m < DAY; m += 30) {
    const long = m % 180 === 0;
    const [x1, y1] = pointAt(m, 121).map(round);
    const [x2, y2] = pointAt(m, m % 60 ? 119 : long ? 111 : 115).map(round);
    marks += `<path class="dial-tick${long ? " is-long" : ""}" d="M${x1} ${y1}L${x2} ${y2}"/>`;
  }
  // On a 12-hour clock the sixes go without AM and PM: the figure in the middle needs the room.
  for (const h of [0, 6, 12, 18]) {
    const [x, y] = pointAt(h * 60, 98).map(round);
    marks += `<text class="dial-hour" x="${x}" y="${y}">${isTwelve() && h % 12 ? 6 : showHour(h)}</text>`;
  }
  return marks;
}

// Where a word goes beside a point outside the ring, on the side that has room. A phone has little to spare past the
// drawing, so a word that would run further than SPARE slides in, and up or down the ring until it is clear of it.
const SPARE = 6;
function placeOf(minutes, text) {
  let [x, y] = pointAt(minutes, 194);
  const side = Math.sin((minutes / DAY) * 2 * Math.PI);
  const anchor = side > 0.25 ? "start" : side < -0.25 ? "end" : "middle";
  const wide = text.length * 5.6 + 9;
  const inner = anchor === "start" ? Math.min(x, 2 * MIDDLE + SPARE - wide) : anchor === "end" ? Math.max(x, wide - SPARE) : x;
  const across = Math.abs(inner - MIDDLE);
  if (inner !== x && across < ORBIT) {
    y = MIDDLE + (y > MIDDLE ? 1 : -1) * Math.max(Math.abs(y - MIDDLE), Math.sqrt(190 ** 2 - across ** 2));
  }
  return { x: inner, y, anchor, left: inner - { start: 0, middle: wide / 2, end: wide }[anchor], wide };
}

const meet = (a, b) => Math.abs(a.y - b.y) < 16 && a.left < b.left + b.wide && b.left < a.left + a.wide;

const wordAt = ({ x, y, anchor }, text, className) =>
  `<text class="${className}" x="${round(x)}" y="${round(y)}" text-anchor="${anchor}">${escapeHtml(text)}</text>`;

// night: { bedtime, wake_time, hours }, the saved log; rest: where an unset moon or sun waits (your usual times);
// tonight: { bedtime, wake_time } or null; windows: today's energy, from the server; now: minutes since midnight.
// movable: false without a sleep schedule, when the log asks for hours and there are no times to move.
export function renderDial({ night, rest = {}, tonight = null, windows = [], now = null, movable = true }) {
  const bed = minutesOf(night.bedtime);
  const wake = minutesOf(night.wake_time);
  const energy = windows.map((w) => {
    const down = w.id === "wind-down";
    return `<path class="dial-energy" data-window="${escapeHtml(w.id)}" d="${arcPath(minutesOf(w.start), minutesOf(w.end), down ? ORBIT : RING)}"/>`;
  }).join("");
  const bedAt = tonight && minutesOf(tonight.bedtime);
  const tonightWords = tonight && `Tonight ${showTime(tonight.bedtime)}`;
  const plan = tonight && { text: tonightWords, at: placeOf(bedAt, tonightWords) };
  const orbit = tonight ? (() => {
    const [x, y] = pointAt(bedAt, ORBIT).map(round);
    return `<path class="dial-plan" d="${arcPath(bedAt, minutesOf(tonight.wake_time), ORBIT)}"/>
      <circle class="dial-point-ring" cx="${x}" cy="${y}" r="8"/><circle class="dial-point" cx="${x}" cy="${y}" r="3.2"/>
      ${wordAt(plan.at, plan.text, "dial-word dial-word-tonight")}`;
  })() : "";
  // Close to tonight's bedtime, or where the two words would meet, the hand goes without its word.
  const near = tonight && now !== null && (Math.min(spanOf(now, bedAt), spanOf(bedAt, now)) < 75 || meet(placeOf(now, "Now"), plan.at));
  const hand = now === null ? "" : (() => {
    const [x1, y1] = pointAt(now, 124).map(round);
    const [x2, y2] = pointAt(now, 162).map(round);
    return `<path class="dial-now" d="M${x1} ${y1}L${x2} ${y2}"/>${near ? "" : wordAt(placeOf(now, "Now"), "Now", "dial-word dial-word-now")}`;
  })();
  const words = dialWords(night);
  return `<div class="dial" data-hours="${escapeHtml(night.hours ?? "")}">
    <svg viewBox="0 0 400 400" aria-hidden="true">
      <defs><linearGradient id="dial-night" x1="0" y1="0" x2="1" y2="1"><stop class="dial-from" offset="0"/><stop class="dial-to" offset="1"/></linearGradient></defs>
      <circle class="dial-ring" cx="${MIDDLE}" cy="${MIDDLE}" r="${RING}"/>
      ${face()}${energy}${orbit}
      <path class="dial-night" d="${bed !== null && wake !== null ? arcPath(bed, wake, RING) : ""}"/>
      ${hand}
    </svg>
    <div class="dial-read"><p class="dial-label">${words.label}</p><p class="dial-figure">${words.figure}</p><p class="dial-note">${words.note}</p></div>
    ${movable ? handle("bedtime", night.bedtime, rest.bedtime) + handle("wake_time", night.wake_time, rest.wake_time) : ""}
  </div>
  <div class="dial-actions">
    ${movable ? `<p class="hint dial-hint">${hintFor(night)}</p>
    <button type="submit" class="btn btn-small" form="module-log-form" data-dial-save hidden>Save</button>
    <button type="button" class="btn btn-small btn-ghost" data-dial-undo hidden>Undo</button>` : `<button type="button" class="btn btn-small" data-set-schedule>Set a sleep schedule</button>`}
    <button type="button" class="btn btn-small" data-dial-back hidden>Back to last night</button>
  </div>`;
}

// --- Moving it ---

// view: the module page's element. Everything is delegated, so a redraw needs no new wiring.
export function bindDial(view) {
  const find = (selector) => view.querySelector(selector);
  const boxOf = (field) => find(`#mod-log-${field}`);
  let shown = null; // another night than the last one: { label, bedtime, wake_time }
  let moved = "bedtime"; // the handle that moved last; focus goes back to it once Save is gone

  // Draws what the log's boxes say now, or the night that was picked in the chart.
  function sync() {
    const dial = find(".dial");
    if (!dial) return;
    const boxes = { bedtime: boxOf("bedtime"), wake_time: boxOf("wake_time") };
    const typed = { bedtime: boxes.bedtime ? timeIn(boxes.bedtime) : "", wake_time: boxes.wake_time ? timeIn(boxes.wake_time) : "" };
    const night = shown || typed;
    const [bed, wake] = [minutesOf(night.bedtime), minutesOf(night.wake_time)];
    find(".dial-night").setAttribute("d", bed !== null && wake !== null ? arcPath(bed, wake, RING) : "");
    const words = dialWords({ ...night, hours: shown || dial.dataset.hours === "" ? null : Number(dial.dataset.hours), label: shown?.label });
    for (const part of ["label", "figure", "note"]) find(`.dial-${part}`).textContent = words[part];
    dial.toggleAttribute("data-other", Boolean(shown));
    for (const slider of dial.querySelectorAll(".dial-handle")) {
      const time = typed[slider.dataset.handle];
      const at = minutesOf(time);
      const where = at ?? minutesOf(slider.dataset.rest) ?? 0;
      [slider.style.left, slider.style.top] = spot(where);
      slider.toggleAttribute("data-unset", at === null);
      slider.setAttribute("aria-valuenow", where);
      slider.setAttribute("aria-valuetext", at === null ? "not logged" : showTime(time));
    }
    const changed = !shown && Object.values(boxes).some((box) => box && box.value !== box.defaultValue && minutesOf(timeIn(box)) !== null);
    const set = (selector, off) => { const el = find(selector); if (el) el.hidden = off; };
    set("[data-dial-save]", !changed);
    set("[data-dial-undo]", !changed);
    set(".dial-hint", changed || Boolean(shown));
    set("[data-set-schedule]", Boolean(shown));
    const hint = find(".dial-hint");
    if (hint) hint.textContent = hintFor(typed);
    set("[data-dial-back]", !shown);
    // The chart is often too far down to see the dial from, so the picked night is said under it too.
    const said = find(".night-said");
    if (said) said.textContent = shown ? `${shown.label}: ${words.figure}, ${words.note}` : said.dataset.hint;
    for (const pick of view.querySelectorAll("[data-night]")) pick.setAttribute("aria-pressed", String(shown?.date === pick.dataset.night));
  }

  function write(field, minutes, done) {
    const box = boxOf(field);
    const time = clockOf(minutes);
    moved = field;
    if (timeIn(box) !== time) {
      putTime(box, time);
      box.removeAttribute("aria-invalid");
      box.dispatchEvent(new Event("input", { bubbles: true }));
    }
    if (done) box.dispatchEvent(new Event("change", { bubbles: true }));
  }

  view.addEventListener("pointerdown", (event) => {
    const slider = event.target.closest(".dial-handle");
    if (!slider || event.button !== 0) return;
    event.preventDefault(); // no text selection, and the page stays still under a finger
    slider.focus({ preventScroll: true });
    slider.setPointerCapture(event.pointerId);
    slider.dataset.held = "";
    const box = slider.parentElement.getBoundingClientRect();
    const move = (at) => write(slider.dataset.handle, minutesAt(at.clientX - box.left - box.width / 2, at.clientY - box.top - box.height / 2));
    const from = [event.clientX, event.clientY];
    let going = false;
    const onMove = (at) => {
      going ||= Math.hypot(at.clientX - from[0], at.clientY - from[1]) > 3; // a tap alone changes nothing
      if (going) move(at);
    };
    const onEnd = () => {
      delete slider.dataset.held;
      for (const type of ["pointermove", "pointerup", "pointercancel"]) slider.removeEventListener(type, type === "pointermove" ? onMove : onEnd);
      if (going) boxOf(slider.dataset.handle)?.dispatchEvent(new Event("change", { bubbles: true }));
    };
    slider.addEventListener("pointermove", onMove);
    slider.addEventListener("pointerup", onEnd);
    slider.addEventListener("pointercancel", onEnd);
  });

  view.addEventListener("keydown", (event) => {
    const slider = event.target.closest(".dial-handle");
    if (!slider) return;
    const by = { ArrowRight: STEP, ArrowUp: STEP, ArrowLeft: -STEP, ArrowDown: -STEP, PageUp: 60, PageDown: -60 }[event.key];
    if (!by) return;
    event.preventDefault();
    // The first key on an unset moon or sun logs the time it is resting on.
    const at = Number(slider.getAttribute("aria-valuenow"));
    write(slider.dataset.handle, "unset" in slider.dataset ? at : at + by, true);
  });

  view.addEventListener("input", (event) => {
    if (!event.target.closest("#module-log-form") || !("time" in event.target.dataset)) return;
    shown = null; // correcting last night shows last night
    sync();
  });

  view.addEventListener("click", (event) => {
    const pick = event.target.closest("[data-night]");
    if (pick) {
      const { night: date, bed, wake, label, last } = pick.dataset;
      shown = last !== undefined || shown?.date === date ? null : { date, bedtime: bed, wake_time: wake, label };
      return sync();
    }
    if (event.target.closest("[data-dial-save]")) {
      find(`#dial-${moved}`)?.focus({ preventScroll: true }); // the click still sends the form
    } else if (event.target.closest("[data-dial-back]")) {
      shown = null;
      sync();
      find(".dial-handle")?.focus({ preventScroll: true });
    } else if (event.target.closest("[data-dial-undo]")) {
      for (const field of Object.keys(HANDLES)) {
        const box = boxOf(field);
        if (box) box.value = box.defaultValue;
      }
      boxOf("bedtime")?.dispatchEvent(new Event("input", { bubbles: true }));
      find(".dial-handle")?.focus({ preventScroll: true });
    }
  });

  // After a redraw the dial starts from last night again.
  return { reset() { shown = null; sync(); } };
}
