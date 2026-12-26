// The new onboarding's time picker: a small dial like the big one, hours round the outside and minutes inside, both
// 00 at the top. Tap or drag round a ring, use the arrow keys, or type an exact time in the middle. Every move is
// written into the field at once, so the big ring follows. The other pages keep the picker in fields.js, whose
// button and box this one uses. onboarding-day.css styles it.

import { minutesOf } from "../dial.js";
import { icon } from "../icons.js";
import { escapeHtml } from "../render.js";

const HOURS = 0.425; // how far from the middle the numbers stand, as a part of the dial's width
const MINUTES = 0.297;
const EDGES = [0.23, 0.361]; // where the middle ends and where the hours begin
const REST = 12 * 60; // where the hands wait while the field is empty
const two = (n) => String(n).padStart(2, "0");
const wrap = (n, all) => ((n % all) + all) % all;

// What the sky does at that hour.
export const skyAt = (hour) => (hour < 5 || hour >= 21 ? "moon" : hour < 9 ? "sunrise" : hour < 17 ? "sun" : "sunset");

// How far round a point is, 0 to 1 from the top, and which ring it is on ("" for the middle).
export function spotAt(x, y, width) {
  const far = Math.hypot(x, y) / width;
  return { turn: (Math.atan2(x, -y) / (2 * Math.PI) + 1) % 1, unit: far < EDGES[0] ? "" : far < EDGES[1] ? "minute" : "hour" };
}

// The time after one ring is set: the other part stays as it was.
export function timeWith(minutes, unit, value) {
  const [hour, minute] = [Math.floor(minutes / 60), minutes % 60];
  return unit === "hour" ? `${two(value)}:${two(minute)}` : `${two(hour)}:${two(value)}`;
}

const numbers = (list, radius, all, main) => list.map((n) => {
  const angle = (n / all) * 2 * Math.PI;
  return `<span${main(n) ? " data-main" : ""} style="left: ${(50 + radius * 100 * Math.sin(angle)).toFixed(2)}%; top: ${(50 - radius * 100 * Math.cos(angle)).toFixed(2)}%">${two(n)}</span>`;
}).join("");

const hand = (unit, name, max) => `<div class="clock-hand" data-unit="${unit}"><b role="slider" tabindex="0" aria-label="${name}" aria-valuemin="0" aria-valuemax="${max}"></b></div>`;

export function clockHtml(label) {
  const hours = Array.from({ length: 24 }, (_, n) => n);
  return `<div class="clock-numbers" aria-hidden="true">${numbers(hours, HOURS, 24, (n) => n % 6 === 0)}${numbers(hours.slice(0, 12).map((n) => n * 5), MINUTES, 60, (n) => n % 15 === 0)}</div>
    ${hand("hour", "Hour", 23)}${hand("minute", "Minute", 59)}
    <div class="clock-middle"><span class="clock-sky">${["moon", "sunrise", "sun", "sunset"].map((name) => icon(name)).join("")}</span>
      <label for="setup-clock-time">${escapeHtml(label)}</label>
      <input id="setup-clock-time" type="text" inputmode="numeric" autocomplete="off" maxlength="5" placeholder="--:--">
      <button type="button" class="clock-done" data-clock-done>${icon("check")}Done</button></div>`;
}

// form: the onboarding's screen, drawn anew for each step, so the listeners go with it.
export function bindClock(form) {
  let open = null; // { pop, button, box, turns: { hour, minute } }
  let shut = null; // the button of a picker that this very press has closed

  const now = () => minutesOf(open.box.value) ?? REST;
  const write = (time) => {
    if (time === open.box.value) return;
    open.box.value = time;
    open.box.dispatchEvent(new Event("change", { bubbles: true })); // app.js tidies what was typed and says "input"
    paint();
  };

  function paint() {
    const { pop, box, turns } = open;
    const minutes = now();
    const parts = { hour: [Math.floor(minutes / 60), 24], minute: [minutes % 60, 60] };
    pop.toggleAttribute("data-unset", minutesOf(box.value) === null);
    pop.dataset.sky = skyAt(parts.hour[0]);
    for (const [unit, [value, all]] of Object.entries(parts)) {
      const goal = value / all;
      turns[unit] += wrap(goal - turns[unit] + 0.5, 1) - 0.5; // the short way round
      const holder = pop.querySelector(`[data-unit="${unit}"]`);
      holder.style.setProperty("--turn", `${turns[unit]}turn`);
      holder.firstElementChild.textContent = two(value);
      holder.firstElementChild.setAttribute("aria-valuenow", value);
      holder.firstElementChild.setAttribute("aria-valuetext", two(value));
    }
    const text = pop.querySelector("input");
    text.value = box.value;
    if (box.getAttribute("aria-invalid")) text.setAttribute("aria-invalid", "true");
    else text.removeAttribute("aria-invalid");
  }

  // In the middle of the big ring when the question is in there too; else over the question, or under a ring that has none.
  function place() {
    const { pop, button } = open;
    const size = pop.offsetWidth * Number(getComputedStyle(pop).getPropertyValue("--size")); // as drawn
    const field = button.closest(".pick-field").getBoundingClientRect();
    const ring = form.querySelector(".ring")?.getBoundingClientRect();
    const asked = form.querySelector(".day-question")?.getBoundingClientRect();
    const middle = (box) => [box.left + box.width / 2, box.top + box.height / 2];
    let [x, y] = middle(field);
    const within = ring && x < ring.right && x > ring.left && y < ring.bottom && ring.width * 0.735 > size;
    if (within) [x, y] = middle(ring);
    else if (asked) [x, y] = middle(asked);
    else if (ring) [x, y] = [middle(ring)[0], ring.bottom + 8 + size / 2];
    const keep = (at, room) => Math.max(8, Math.min(at - size / 2, room - size - 8)) + (size - pop.offsetWidth) / 2;
    pop.style.left = `${keep(x, document.documentElement.clientWidth)}px`;
    pop.style.top = `${keep(y, window.innerHeight)}px`;
  }

  function show(button) {
    const field = button.closest(".pick-field");
    const label = field.parentElement.querySelector("label")?.textContent.trim() ?? "Time";
    const pop = document.createElement("div");
    pop.className = "clock";
    pop.popover = "auto";
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", label);
    pop.innerHTML = clockHtml(label);
    field.append(pop);
    open = { pop, button, box: field.querySelector("input"), turns: { hour: 0, minute: 0 } };
    const minutes = now();
    open.turns = { hour: minutes / 1440, minute: (minutes % 60) / 60 };
    paint();
    addEventListener("resize", place);
    pop.addEventListener("toggle", (event) => {
      if (event.newState !== "closed") return;
      removeEventListener("resize", place);
      if (open?.pop === pop) open = null;
      setTimeout(() => pop.remove(), 180); // after it has faded
    });
    pop.showPopover();
    place();
    pop.querySelector("[role=slider]").focus({ preventScroll: true });
  }

  function close() {
    const { pop, button } = open;
    pop.hidePopover();
    button.focus({ preventScroll: true });
  }

  document.addEventListener("pointerdown", function press(event) {
    if (!form.isConnected) return document.removeEventListener("pointerdown", press, true);
    shut = open && event.target.closest?.("[data-pick]") === open.button ? open.button : null;
  }, true);

  form.addEventListener("click", (event) => {
    const button = event.target.closest('[data-pick="time"]');
    if (button) {
      event.stopPropagation(); // fields.js would open its own
      if (shut !== button) show(button);
      shut = null;
    } else if (event.target.closest("[data-clock-done]")) close();
  });

  form.addEventListener("pointerdown", (event) => {
    if (!open?.pop.contains(event.target) || event.button !== 0 || event.target.closest(".clock-middle")) return;
    const { pop } = open;
    const { left, top, width } = pop.getBoundingClientRect();
    const spot = (at) => spotAt(at.clientX - left - width / 2, at.clientY - top - width / 2, width);
    const { unit } = spot(event);
    if (!unit) return;
    event.preventDefault();
    const slider = pop.querySelector(`[data-unit="${unit}"] [role=slider]`);
    slider.focus({ preventScroll: true });
    const set = (at) => open?.pop === pop && write(timeWith(now(), unit, unit === "hour" ? Math.round(spot(at).turn * 24) % 24 : (Math.round(spot(at).turn * 12) % 12) * 5));
    pop.setPointerCapture(event.pointerId);
    pop.dataset.held = unit;
    set(event);
    const end = () => {
      delete pop.dataset.held;
      pop.removeEventListener("pointermove", set);
      for (const type of ["pointerup", "pointercancel"]) pop.removeEventListener(type, end);
    };
    pop.addEventListener("pointermove", set);
    for (const type of ["pointerup", "pointercancel"]) pop.addEventListener(type, end);
  });

  form.addEventListener("keydown", (event) => {
    if (!open?.pop.contains(event.target)) return;
    if (event.key === "Escape" || (event.key === "Enter" && !event.target.closest("button"))) {
      event.preventDefault(); // Enter would send the form
      event.stopPropagation();
      if (event.target.matches("input")) write(event.target.value);
      if (event.key === "Escape" || !open.box.getAttribute("aria-invalid")) close();
      return;
    }
    const unit = event.target.closest(".clock-hand")?.dataset.unit;
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key];
    if (!unit || !by) return;
    event.preventDefault();
    const minutes = now();
    if (unit === "hour") return write(timeWith(minutes, unit, wrap(Math.floor(minutes / 60) + by, 24)));
    const five = (minutes % 60) / 5; // from 07 the next is 10, or 05 going back
    write(timeWith(minutes, unit, wrap(by > 0 ? Math.floor(five) + 1 : Math.ceil(five) - 1, 12) * 5));
  });

  form.addEventListener("change", (event) => {
    if (event.target.id !== "setup-clock-time") return;
    event.stopPropagation();
    if (open) write(event.target.value);
  }, true);
}
