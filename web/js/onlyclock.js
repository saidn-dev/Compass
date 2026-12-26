// Only the clock: the full view a session runs in. Light goes out once through the marble's veins, the page fades
// under dark stone, and the clock is all that stays. app.js says when; this file knows no timer rules.
// It is a modal dialog, so the page behind it can't be reached by keyboard or screen reader while it is up.

import { redraw } from "./motion.js";

const OUT = "cubic-bezier(.23, 1, .32, 1)";
const GLIDE = "cubic-bezier(.5, 0, .2, 1)";
const SPREAD = "cubic-bezier(.35, .15, .6, 1)";
const AWAKE_MS = 4000; // how long the buttons stay after the last move, tap or key

const root = document.documentElement;
const layer = document.getElementById("only-clock");
const part = (name) => layer.querySelector(`.oc-${name}`);
const [stone, light, clock, controls, said] = ["stone", "light", "clock", "controls", "said"].map(part);
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

let state = "closed"; // "opening", "open" or "leaving"
let turn = 0;         // goes up with every change, so a movement that was cut short finishes nothing
let runs = [];
let left = () => {};
let sleepTimer = 0;
let rested = null;    // where the pointer was, so a hand resting on the mouse doesn't count
let scrolled = 0;

export const isOpen = () => state === "opening" || state === "open";

const play = (el, frames, options) => {
  const run = el.animate(frames, { fill: "both", ...options });
  run.finished.catch(() => {}); // cancelled
  runs.push(run);
  return run;
};
const stop = () => {
  for (const run of runs) run.cancel();
  runs = [];
};

// The clock's own parts, drawn small and off centre where the page's dial is.
function placeOf(dial) {
  const to = dial?.getBoundingClientRect();
  if (!to?.width || to.top < 0 || to.bottom > innerHeight) return null;
  const mine = clock.querySelector(".focus-card-dial");
  const [size, x, y] = [mine.offsetWidth, layer.clientWidth / 2, layer.clientHeight / 2];
  const share = (el, width) => parseFloat(getComputedStyle(el.querySelector(".focus-card-time")).fontSize) / width;
  return {
    dial: `translate(${to.left + to.width / 2 - x}px, ${to.top + to.height / 2 - y}px) scale(${to.width / size})`,
    time: `scale(${share(dial, to.width) / share(mine, size)})`,
    x: to.left + to.width / 2,
    y: to.top + to.height / 2,
  };
}

function spread(x, y, duration) {
  light.style.setProperty("--x", `${x}px`);
  light.style.setProperty("--y", `${y}px`);
  return play(light, [{ "--reach": "8%", opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.6 }, { "--reach": "155%", opacity: 0 }],
    { duration, easing: SPREAD });
}

function wake() {
  if (!isOpen()) return;
  layer.dataset.awake = "";
  clearTimeout(sleepTimer);
  sleepTimer = setTimeout(sleep, AWAKE_MS);
}

function sleep() {
  clearTimeout(sleepTimer);
  if (layer.querySelector("[data-paused]")) return; // paused: the way on stays in sight
  if (controls.contains(document.activeElement)) layer.focus({ preventScroll: true });
  delete layer.dataset.awake;
  rested = null;
}

// Draws the clock and the buttons again; what stayed the same is not replaced.
export function draw({ clock: face, buttons }) {
  const paused = Boolean(layer.querySelector("[data-paused]"));
  redraw(clock, face);
  redraw(controls, buttons);
  if (Boolean(layer.querySelector("[data-paused]")) !== paused) wake();
}

export const say = (text) => { said.textContent = text; };

// parts: { clock, buttons } as HTML; from: the page's dial; still: no movement, for a reload.
export function enter(parts, { from = null, still = false } = {}) {
  finish();
  const mine = ++turn;
  state = "opening";
  scrolled = scrollY;
  rested = null;
  said.textContent = "";
  clock.innerHTML = parts.clock;
  controls.innerHTML = parts.buttons;
  layer.showModal();
  layer.focus({ preventScroll: true });
  const settled = () => {
    if (turn !== mine) return;
    stop();
    state = "open";
    layer.dataset.full = "";
    root.dataset.onlyClock = "full"; // the page behind stops being painted
  };
  if (layer.querySelector("[data-paused]")) wake();
  if (still || document.hidden) return settled();
  if (calm()) {
    play(clock, [{ opacity: 0 }, {}], { duration: 200 });
    play(stone, [{ opacity: 0 }, { opacity: 1 }], { duration: 200 }).onfinish = settled;
    return;
  }
  const place = placeOf(from);
  const dial = clock.querySelector(".focus-card-dial");
  if (place) {
    root.dataset.onlyClock = "moving"; // the page's own dial steps aside for this one
    const glide = { duration: 800, delay: 350, easing: GLIDE };
    play(dial, [{ transform: place.dial }, { transform: "none" }], glide);
    play(clock.querySelector(".focus-digits"), [{ transform: place.time }, { transform: "none" }], glide);
  } else {
    play(clock, [{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: 350, easing: OUT });
  }
  play(stone, [{ opacity: 0 }, { opacity: 1 }], { duration: 700, delay: 350, easing: "ease-in-out" });
  spread(place?.x ?? layer.clientWidth / 2, place?.y ?? layer.clientHeight / 2, 1700).onfinish = settled;
}

// Back to the page. way: "page" (the session goes on: the clock glides back to its place), "done" (a session was
// saved: the veins light once more) or "drop" (it just fades). to: the page's dial; text: what a done clock shows.
export function leave(way, { to = null, text = "" } = {}) {
  if (!isOpen()) return;
  const mine = ++turn;
  const dial = clock.querySelector(".focus-card-dial");
  const digits = clock.querySelector(".focus-digits");
  const seen = { stone: getComputedStyle(stone).opacity, dial: getComputedStyle(dial).transform, digits: getComputedStyle(digits).transform };
  stop();
  state = "leaving";
  layer.focus({ preventScroll: true }); // or the pressed button's focus ring outlives it
  clearTimeout(sleepTimer);
  delete layer.dataset.awake;
  delete layer.dataset.full;
  if (way !== "page") {
    // This clock is over: it keeps what it says while the page's own goes on.
    for (const el of clock.querySelectorAll("[data-timer-text], [data-timer-digits], [data-timer-ring]")) {
      for (const name of ["data-timer-text", "data-timer-digits", "data-timer-ring"]) el.removeAttribute(name);
    }
    if (text) [...digits.children].forEach((slot, i, all) => { slot.textContent = text.padStart(all.length, "0")[i]; });
  }
  scrollTo({ top: scrolled, behavior: "instant" });
  const over = () => turn === mine && finish();
  if (document.hidden) return over();
  if (calm()) {
    delete root.dataset.onlyClock;
    play(clock, [{ opacity: 1 }, { opacity: 0 }], { duration: 200 });
    play(stone, [{ opacity: seen.stone }, { opacity: 0 }], { duration: 200 }).onfinish = over;
    return;
  }
  const place = way === "page" ? placeOf(to) : null;
  if (place) {
    root.dataset.onlyClock = "moving";
    const glide = { duration: 460, easing: GLIDE };
    play(dial, [{ transform: seen.dial }, { transform: place.dial }], glide);
    play(digits, [{ transform: seen.digits }, { transform: place.time }], glide);
    play(stone, [{ opacity: seen.stone }, { opacity: 0 }], { duration: 460, easing: "ease-in-out" }).onfinish = over;
    return;
  }
  delete root.dataset.onlyClock;
  const wait = way === "done" ? 550 : 0;
  play(clock, [{ opacity: 1 }, { opacity: 0 }], { duration: 400, delay: wait, easing: "ease-out" });
  const fade = play(stone, [{ opacity: seen.stone }, { opacity: 0 }], { duration: wait ? 650 : 420, delay: wait, easing: "ease-in-out" });
  if (way !== "done") {
    fade.onfinish = over;
    return;
  }
  spread(layer.clientWidth / 2, layer.clientHeight / 2, 1800).onfinish = over;
  // The page can be used as soon as it is back; the last of the light plays over it.
  fade.onfinish = () => {
    if (turn !== mine) return;
    layer.dataset.tail = "";
    close();
  };
}

function close() {
  if (!layer.open) return;
  layer.close();
  left(said.textContent);
}

// Everything is where it belongs, at once. Safe to call at any time.
export function finish() {
  if (state === "closed") return;
  turn += 1;
  state = "closed";
  clearTimeout(sleepTimer);
  delete layer.dataset.awake;
  delete layer.dataset.full;
  delete root.dataset.onlyClock;
  close();
  delete layer.dataset.tail;
  stop();
}

// press: a button with data-focus was pressed; out: the person asked for the page;
// onLeft: the page is back (with the last words said here, so they can be said there too).
export function bind({ press, out, onLeft }) {
  left = onLeft;
  layer.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || !isOpen()) return;
    if (button.dataset.focus) press(button.dataset.focus);
    else out();
  });
  layer.addEventListener("cancel", (event) => {
    if (event.target !== layer) return;
    event.preventDefault();
    out();
  });
  // Chrome closes a dialog by itself on a second Escape.
  layer.addEventListener("close", () => { if (!layer.open && isOpen()) { finish(); left(""); } });
  layer.addEventListener("pointermove", (event) => {
    if (state !== "open" || event.pointerType === "touch") return;
    rested ??= [event.clientX, event.clientY];
    if (layer.dataset.awake !== undefined || Math.hypot(event.clientX - rested[0], event.clientY - rested[1]) > 6) wake();
  });
  layer.addEventListener("pointerdown", wake);
  layer.addEventListener("keydown", (event) => {
    if (event.key === "Escape") return;
    const asleep = layer.dataset.awake === undefined;
    if (event.key !== "Tab") {
      if (!asleep) wake();
      return;
    }
    wake();
    if (!asleep) return;
    event.preventDefault();
    controls.querySelector("button")?.focus();
  });
}
