// The logo's opening, The Duel, over the page while Compass loads behind it. duel.js draws it and stays unedited.
// index.html sets html[data-duel="wait"] before the first paint: "wait" until there is something to show,
// "play" while it runs, "reveal" while the cut marble parts, or "skip" while it fades; then the attribute goes.

const DAY_KEY = "compass.opening.day"; // the last day the full version played
const ART = "img/duel/";
const LOAD_LIMIT = 2000; // ms: any longer and the app matters more
const STILL_STANDS = 600;
const SKIP_FADE = 200; // the same as duel.css
const SKIP_SHOWS = 600;

// Which version plays. last: the day the full one last played, null for never, undefined when storage is blocked.
// asked: ?opening= in the address, for development.
export function whichOpening({ asked = null, reduced = false, today, last }) {
  if (["full", "short", "still", "off"].includes(asked)) return asked;
  if (reduced) return "still";
  return last === undefined || last === today ? "short" : "full";
}

function lastDay() {
  try {
    return localStorage.getItem(DAY_KEY);
  } catch {
    return undefined;
  }
}

function keepDay(day) {
  try {
    localStorage.setItem(DAY_KEY, day);
  } catch {
    // Blocked: the short version plays every time.
  }
}

const root = globalThis.document?.documentElement;
let finish = () => {};
let appIsDrawn = () => {};
const appReady = new Promise((go) => { appIsDrawn = go; });

// Resolves once what is behind the logo can be seen: true if it was skipped (then what follows it is skipped too).
export const logoDone = root?.dataset.duel ? open() : Promise.resolve(false);

// The first page is drawn. Until then the finished logo waits, so the marble never opens on an empty page.
export const appShown = () => appIsDrawn();

// Straight to the app, for an error that can't wait.
export const endLogo = () => finish(true);

async function open() {
  clearTimeout(window.duelTimeout);
  const layer = document.getElementById("duel");
  const canvas = layer.querySelector("canvas");
  const skip = layer.querySelector(".duel-skip");
  const timers = [];
  const later = (what, ms) => timers.push(setTimeout(what, ms));
  let duel = null;
  let over = false;
  let seen;
  const done = new Promise((resolve) => { seen = resolve; });

  // The page is the person's again: keys, focus and what follows the logo.
  function handOver(skipped) {
    timers.splice(0).forEach(clearTimeout);
    removeEventListener("keydown", onKey, true);
    if (layer.contains(document.activeElement)) document.getElementById("app").focus({ preventScroll: true });
    skip.hidden = true;
    seen(skipped);
  }

  // Runs once, however it ends. A skip fades quickly; the outro has already uncovered the page.
  finish = (skipped) => {
    if (over) return;
    over = true;
    const fades = skipped && root.dataset.duel === "play";
    root.dataset.duel = "skip";
    handOver(skipped);
    setTimeout(() => {
      duel?.destroy();
      delete root.dataset.duel;
      layer.remove();
    }, fades ? SKIP_FADE : 0);
  };

  function onKey(event) {
    if (!["Escape", "Enter", " "].includes(event.key)) return;
    event.preventDefault(); // it only skips: nothing behind is pressed
    event.stopImmediatePropagation();
    finish(true);
  }
  addEventListener("keydown", onKey, true);
  layer.addEventListener("click", () => finish(true));

  // Opened in a background tab: it starts when it is looked at.
  if (document.hidden) await new Promise((go) => document.addEventListener("visibilitychange", go, { once: true }));
  if (over) return done;

  const today = new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD, by this device's clock
  const version = whichOpening({
    asked: new URLSearchParams(location.search).get("opening"),
    reduced: matchMedia("(prefers-reduced-motion: reduce)").matches, today, last: lastDay(),
  });
  later(() => finish(false), LOAD_LIMIT);
  // The layer turns see-through here, so only once there is a picture on it.
  const show = () => {
    if (over || root.dataset.duel !== "wait") return;
    timers.splice(0).forEach(clearTimeout);
    root.dataset.duel = "play";
    later(() => { skip.hidden = false; }, SKIP_SHOWS);
  };

  try {
    if (version === "still") {
      const still = new Image();
      still.alt = "";
      still.src = `${ART}still.webp`;
      await still.decode();
      if (over) return done;
      layer.prepend(still);
      show();
      later(() => finish(false), STILL_STANDS);
      return done;
    }
    const { createDuel } = await import("./duel.js");
    const made = await createDuel(canvas, { assets: ART, onFrame: show });
    if (over) {
      made.destroy();
      return done;
    }
    duel = made;
    canvas.addEventListener("webglcontextlost", () => finish(false));
    if (version === "full") keepDay(today);
    // The halves are about to part: the page behind can be used from now on.
    const onReveal = () => {
      if (over) return;
      root.dataset.duel = "reveal";
      handOver(false);
    };
    const onDone = () => finish(false);
    let waiting = false;
    duel.play({ variant: version, onReveal, onDone: () => (duel.outro ? onDone() : (waiting = true)) });
    // The outro joins on when the page is drawn, or starts then if the logo is already standing there.
    appReady.then(() => {
      if (over) return;
      if (waiting) duel.leave({ onReveal, onDone });
      else duel.outro = true;
    });
  } catch {
    finish(false); // no WebGL2, or an image didn't load
  }
  return done;
}
