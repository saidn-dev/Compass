// What the menu shows where: which links the phone's bar has room for, and what a running timer says there.
// No DOM; render.js draws it.
import { elapsedMs, isPaused, remainingMs } from "./timer.js";

// The window that gets the bar. Everything else gets the column.
export const BAR = "(max-width: 799px), (max-height: 479px)";

const MOST_LINKS = 5; // up to this many all fit, with no More
const SLOTS = 3;      // between Home and More
const AREAS = { study: "Study", work: "Work" };

// Every link, in the order every form of the menu keeps. modules: the ids switched on, in order.
export function navOrder(modules) {
  const focus = modules.some((id) => id in AREAS) ? ["focus"] : [];
  return ["home", ...focus, ...modules, "insights", "settings"];
}

// The bar's modules: the ones picked, then the next in order until the slots are full.
export function barModules(modules, picked = []) {
  const chosen = [...new Set(picked.filter((id) => modules.includes(id)))].slice(0, SLOTS);
  for (const id of modules) {
    if (chosen.length < SLOTS && !chosen.includes(id)) chosen.push(id);
  }
  return modules.filter((id) => chosen.includes(id));
}

// { links: the bar's links in order, more: whether More stands after them }.
export function barLinks(modules, picked = []) {
  const all = navOrder(modules);
  if (all.length <= MOST_LINKS) return { links: all, more: false };
  const slots = barModules(modules, picked);
  for (const spare of ["focus", "insights"]) {
    if (slots.length < SLOTS && all.includes(spare)) slots.push(spare);
  }
  return { links: all.filter((id) => id === "home" || slots.includes(id)), more: true };
}

// The running timer as the menu says it, or null when none is.
// strip: on the phone's bar; said: for a screen reader, in whole minutes.
export function navTimer(timer, now) {
  const area = AREAS[timer.area];
  if (!area || !["focus", "break", "away", "watch"].includes(timer.phase)) return null;
  if (timer.phase === "away") {
    return { state: "away", watch: false, strip: "Save your session?", said: "Focus, Save your session?" };
  }
  const watch = timer.phase === "watch";
  const [state, line] = timer.waiting ? ["ready", "Ready to start"]
    : isPaused(timer) ? ["paused", "Paused"]
      : watch ? ["running", `${area} stopwatch`]
        : timer.phase === "break" ? ["break", "Break"]
          : ["running", `${area} session`];
  const minutes = watch ? Math.floor(elapsedMs(timer, now) / 60000) : Math.ceil(remainingMs(timer, now) / 60000);
  const unit = minutes === 1 ? "minute" : "minutes";
  const counted = state === "ready" ? "" : watch ? " counted" : " left";
  return { state, watch, strip: line, said: `Focus, ${line}, ${minutes} ${unit}${counted}` };
}
