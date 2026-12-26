// Home's sky by the device clock: a pure table and blend (skyAt), and the drawing part for index.html.
// The table and dims are repeated in index.html's pre-paint script so the first paint is right.

export const SKY = [
  [0, "midnight"],
  [240, "dawn"],
  [360, "sunrise"],
  [480, "morning"],
  [600, "forenoon"],
  [720, "noon"],
  [780, "afternoon"],
  [1050, "dusk"],
  [1140, "twilight"],
  [1200, "evening"],
  [1320, "night"],
];

// [phone, wide] overlay alpha on Home's blurred ground.
export const DIM = {
  midnight: [0.72, 0.36],
  dawn: [0.74, 0.38],
  sunrise: [0.82, 0.46],
  morning: [0.86, 0.52],
  forenoon: [0.86, 0.52],
  noon: [0.84, 0.5],
  afternoon: [0.82, 0.46],
  dusk: [0.78, 0.42],
  twilight: [0.78, 0.42],
  evening: [0.74, 0.38],
  night: [0.72, 0.36],
};

const DAY = 1440;
const HALF = 15;
const PRELOAD = 5;

const wrap = (minutes) => ((minutes % DAY) + DAY) % DAY;
const offset = (minutes, from) => {
  let d = minutes - from;
  if (d < -DAY / 2) d += DAY;
  else if (d >= DAY / 2) d -= DAY;
  return d;
};

// minutes of the day -> { now, next, mix }. During a blend now is the picture before the change and
// next the one after it; mix runs 0 to 1 over the 30 minutes centred on its table time.
export function skyAt(minutes) {
  const m = wrap(Number(minutes));
  let current = 0;
  for (let i = 0; i < SKY.length; i++) {
    const [from, name] = SKY[i];
    const d = offset(m, from);
    if (d >= -HALF && d < HALF) {
      return { now: SKY[(i + SKY.length - 1) % SKY.length][1], next: name, mix: (d + HALF) / (HALF * 2) };
    }
    if (from <= m) current = i;
  }
  return { now: SKY[current][1], next: null, mix: 0 };
}

// The next picture to fetch five minutes before its blend starts, else null.
export function skyPreload(minutes) {
  const m = wrap(Number(minutes));
  for (const [from, name] of SKY) {
    const d = offset(m, from);
    if (d >= -(HALF + PRELOAD) && d < -HALF) return name;
  }
  return null;
}

// ?sky=HH:MM before the #, for checking; null when absent or invalid.
export function parseSkyQuery(search) {
  const match = /^(\d{1,2}):([0-5]\d)$/.exec(new URLSearchParams(search).get("sky") || "");
  if (!match) return null;
  const hours = Number(match[1]);
  return hours < 24 ? hours * 60 + Number(match[2]) : null;
}

export function clockMinutes(date = new Date()) {
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
}

const rgb = (channels, alpha) => `rgb(${channels} / ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;

function dimCss(name, index) {
  const a = DIM[name] || DIM.midnight;
  return rgb(index === 0 ? "14 11 8" : "10 8 6", a[index]);
}

// --- drawing part ---

const soft = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const skySrc = (name, isSoft, device) => `img/sky/${name}-${device}${isSoft ? "-soft" : ""}.webp`;

let stacks = null;
let backdrop = null;
let active = false;
let listening = false;
let timer = 0;
let lastTick = 0;
let current = null;
let setupPending = null;
let queue = Promise.resolve();
const loads = new WeakMap();
const tokens = new WeakMap();
const blurLoads = new Map();

function elements() {
  if (!stacks) {
    stacks = [];
    for (const [selector, isSoft] of [[".opening", false], [".home-backdrop", false], [".rome-soft", true]]) {
      const root = document.querySelector(selector);
      if (!root) continue;
      const base = root.querySelector(":scope > .sky-now");
      const over = root.querySelector(":scope > .sky-next");
      if (!base || !over) continue;
      stacks.push({ root, base, over, soft: isSoft });
      if (selector === ".home-backdrop") backdrop = root;
    }
  }
  return { body: document.body, backdrop };
}

function keyOf(name, isSoft) {
  return `${name}${isSoft ? "-soft" : ""}`;
}

function loadPicture(pic, name, isSoft) {
  if (!pic) return Promise.resolve(false);
  const img = pic.querySelector("img");
  const source = pic.querySelector("source");
  if (!img) return Promise.resolve(false);
  const key = keyOf(name, isSoft);
  const src = skySrc(name, isSoft, "web");
  if (pic.dataset.sky !== name || pic.dataset.variant !== key || img.getAttribute("src") !== src) {
    if (source) source.srcset = skySrc(name, isSoft, "phone");
    img.src = src;
    pic.dataset.sky = name;
    pic.dataset.variant = key;
    pic.dataset.ready = "";
  }
  if (pic.dataset.ready === "1") return Promise.resolve(true);
  const cached = loads.get(pic);
  if (cached?.key === key && cached.src === src) return cached.promise;
  const token = (tokens.get(pic) || 0) + 1;
  tokens.set(pic, token);
  const promise = img.decode().then(
    () => {
      if (tokens.get(pic) !== token || pic.dataset.variant !== key) return false;
      pic.dataset.ready = "1";
      return true;
    },
    () => {
      if (loads.get(pic)?.promise === promise) loads.delete(pic);
      return false;
    },
  );
  loads.set(pic, { key, src, promise });
  return promise;
}

function clearPicture(pic) {
  if (!pic) return;
  const img = pic.querySelector("img");
  const source = pic.querySelector("source");
  if (img?.getAttribute("src")) img.removeAttribute("src");
  if (source?.getAttribute("srcset")) source.removeAttribute("srcset");
  delete pic.dataset.sky;
  delete pic.dataset.variant;
  delete pic.dataset.ready;
  loads.delete(pic);
  tokens.set(pic, (tokens.get(pic) || 0) + 1);
  pic.style.visibility = "hidden";
}

const hide = (pic) => { pic.style.visibility = "hidden"; };
const show = (pic) => { pic.style.visibility = ""; };

function swapStack(stack) {
  const { base, over } = stack;
  base.classList.replace("sky-now", "sky-next");
  over.classList.replace("sky-next", "sky-now");
  stack.base = over;
  stack.over = base;
}

// Leaves the stack showing exactly now (base) and over (hidden or blended), with every picture decoded first.
async function setStack(stack, frame) {
  const { soft: isSoft } = stack;
  if (stack.base.dataset.sky !== frame.now) {
    if (stack.over.dataset.sky !== frame.now) {
      hide(stack.over);
      if (!(await loadPicture(stack.over, frame.now, isSoft))) return false;
    } else if (!(await loadPicture(stack.over, frame.now, isSoft))) {
      return false;
    }
    show(stack.over);
    swapStack(stack);
    hide(stack.over);
  } else if (!(await loadPicture(stack.base, frame.now, isSoft))) {
    return false;
  }
  show(stack.base);
  if (frame.over) {
    const key = keyOf(frame.over, isSoft);
    if (stack.over.dataset.sky !== frame.over || stack.over.dataset.variant !== key) {
      hide(stack.over);
      if (!(await loadPicture(stack.over, frame.over, isSoft))) return false;
    } else if (!(await loadPicture(stack.over, frame.over, isSoft))) {
      return false;
    }
  } else {
    hide(stack.over);
    clearPicture(stack.over);
  }
  return true;
}

function revealOver(frame) {
  if (!stacks) return;
  for (const stack of stacks) {
    if (frame.over) show(stack.over);
    else hide(stack.over);
  }
}

function loadBlur(name) {
  if (blurLoads.has(name)) return blurLoads.get(name);
  const image = new Image();
  image.src = `img/sky/${name}-blur.webp`;
  let promise;
  promise = image.decode().then(
    () => true,
    () => {
      if (blurLoads.get(name) === promise) blurLoads.delete(name);
      return false;
    },
  );
  blurLoads.set(name, promise);
  return promise;
}

async function loadBlurs(frame) {
  const names = frame.over ? [frame.now, frame.over] : [frame.now];
  const ready = await Promise.all(names.map(loadBlur));
  return ready.every(Boolean);
}

function applyVars(el, frame) {
  el.style.setProperty("--sky-mix", frame.next ? frame.mix.toFixed(4) : "0");
  el.style.setProperty("--sky-blur", `url("img/sky/${frame.now}-blur.webp")`);
  el.style.setProperty("--sky-dim-phone", dimCss(frame.now, 0));
  el.style.setProperty("--sky-dim-wide", dimCss(frame.now, 1));
  const other = frame.over || frame.now;
  el.style.setProperty("--sky-blur-next", `url("img/sky/${other}-blur.webp")`);
  el.style.setProperty("--sky-dim-next-phone", dimCss(other, 0));
  el.style.setProperty("--sky-dim-next-wide", dimCss(other, 1));
}

function makePicture(name, isSoft = false) {
  const pic = document.createElement("picture");
  pic.className = "sky-now";
  const source = document.createElement("source");
  source.media = "(max-width: 799px)";
  source.type = "image/webp";
  source.srcset = skySrc(name, isSoft, "phone");
  const img = document.createElement("img");
  img.alt = "";
  img.decoding = "async";
  img.src = skySrc(name, isSoft, "web");
  pic.append(source, img);
  return pic;
}

function makeFadeOverlay(frame) {
  if (!backdrop) return null;
  const wrapper = document.createElement("div");
  wrapper.className = "sky-fade";
  wrapper.style.setProperty("--sky-mix", frame.next ? frame.mix.toFixed(4) : "0");
  wrapper.style.opacity = "0";
  const base = makePicture(frame.now, false);
  wrapper.append(base);
  let over = null;
  if (frame.next) {
    over = makePicture(frame.next, false);
    over.className = "sky-next";
    wrapper.append(over);
  }
  backdrop.append(wrapper);
  return { wrapper, pics: [base, over].filter(Boolean) };
}

function makeGroundFade(frame) {
  const ground = document.createElement("div");
  ground.className = "sky-ground-fade";
  ground.style.opacity = "0";
  applyVars(ground, frame);
  document.body.append(ground);
  return ground;
}

function frameOf(minutes) {
  const sky = skyAt(minutes);
  const preload = skyPreload(minutes);
  return { now: sky.now, next: sky.next, over: sky.next || preload || null, mix: sky.next ? sky.mix : 0 };
}

function sameFrame(a, b) {
  return Boolean(a) && a.now === b.now && a.next === b.next && a.over === b.over && Math.abs(a.mix - b.mix) < 0.0001;
}

async function commitFrame(frame, { overlay = null, ground = null } = {}) {
  const drop = () => {
    overlay?.wrapper.remove();
    ground?.remove();
  };
  if (!(await loadBlurs(frame))) {
    drop();
    return false;
  }
  for (const stack of stacks || []) {
    if (!(await setStack(stack, frame))) {
      drop();
      return false;
    }
  }
  revealOver(frame);
  applyVars(document.body, frame);
  current = frame;
  drop();
  return true;
}

async function fadeOverlay(frame) {
  const overlay = makeFadeOverlay(frame);
  if (!overlay) return commitFrame(frame);
  const ground = makeGroundFade(frame);
  const imgs = overlay.pics.map((pic) => pic.querySelector("img"));
  const ready = await Promise.all(imgs.map((img) => img.decode().then(() => true, () => false)));
  const blurred = await loadBlurs(frame);
  if (!ready.every(Boolean) || !blurred) {
    overlay.wrapper.remove();
    ground.remove();
    return false;
  }
  const timing = { duration: 1000, easing: "ease-out", fill: "forwards" };
  const runs = [
    overlay.wrapper.animate([{ opacity: 0 }, { opacity: 1 }], timing),
    ground.animate([{ opacity: 0 }, { opacity: 1 }], timing),
  ];
  try {
    await Promise.all(runs.map((run) => run.finished));
  } catch {
    // The tab changed: finish the change now.
  }
  return commitFrame(frame, { overlay, ground });
}

function visibleChange(from, to) {
  if (!from) return false;
  if (from.now !== to.now) return true;
  if (from.next && to.next) return Math.abs(from.mix - to.mix) >= 0.0001;
  if (from.next && !to.next) return true;
  return !from.next && Boolean(to.next) && to.mix > 0;
}

async function apply(minutes, { fade = false } = {}) {
  const frame = frameOf(minutes);
  if (sameFrame(current, frame)) return true;
  const changedBase = Boolean(current) && current.now !== frame.now;
  const promote = Boolean(current) && current.next === frame.now;
  if (current && !soft()) {
    if (fade && visibleChange(current, frame)) return fadeOverlay(frame);
    if (!fade && changedBase && !promote) return fadeOverlay(frame);
  }
  return commitFrame(frame);
}

function enqueue(task) {
  queue = queue.then(task, task).catch(() => {});
  return queue;
}

function minutesNow() {
  return parseSkyQuery(location.search) ?? clockMinutes();
}

function schedule() {
  clearTimeout(timer);
  timer = 0;
  if (!active || document.hidden) return;
  const wait = 60000 - (Date.now() % 60000) + 50;
  timer = setTimeout(() => {
    if (!active || document.hidden) return;
    const now = Date.now();
    const gap = now - lastTick;
    lastTick = now;
    enqueue(() => apply(minutesNow(), { fade: gap > 75000 }));
    schedule();
  }, wait);
}

function onVisibility() {
  if (!active) return;
  if (document.hidden) {
    clearTimeout(timer);
    timer = 0;
    return;
  }
  lastTick = Date.now();
  enqueue(() => apply(minutesNow(), { fade: true }));
  schedule();
}

async function prepareSetup() {
  const setup = document.querySelector(".shell > .setup-rome:not(.sky-setup)");
  if (!setup) return;
  document.querySelectorAll(".shell > .sky-setup").forEach((old) => old.remove());
  if (soft()) return;
  const clone = setup.cloneNode(true);
  clone.classList.add("sky-setup");
  const shellMain = document.querySelector(".shell > .shell-main");
  if (shellMain) shellMain.before(clone);
  else setup.parentElement?.append(clone);
  const imgs = [...clone.querySelectorAll("img")];
  if (imgs.length === 0) {
    clone.remove();
    return;
  }
  const ready = await Promise.all(imgs.map((img) => img.decode().then(() => true, () => false)));
  if (!ready.every(Boolean)) {
    clone.remove();
    return;
  }
  setupPending = clone;
}

function fadeSetup() {
  const clone = setupPending;
  setupPending = null;
  if (!clone?.isConnected) return;
  if (soft()) {
    clone.remove();
    return;
  }
  const animation = clone.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: 1200,
    easing: "ease-out",
    fill: "forwards",
  });
  animation.finished.catch(() => {}).then(() => clone.remove());
}

// Loads and shows the current sky while Home is still hidden (or behind the first paint), and prepares
// the setup sunrise for its fade. Call before showing Home.
export async function prepareHomeSky() {
  const { backdrop: box } = elements();
  if (!box) return false;
  const ok = await enqueue(async () => {
    const frame = frameOf(minutesNow());
    if (sameFrame(current, frame)) return true;
    return commitFrame(frame);
  });
  if (ok) await prepareSetup();
  return ok;
}

// Home is showing: start the minute clock and fade setup's sunrise into the current sky.
export function showHomeSky() {
  const { backdrop: box } = elements();
  if (!box) return;
  active = true;
  if (!listening) {
    listening = true;
    document.addEventListener("visibilitychange", onVisibility);
  }
  lastTick = Date.now();
  enqueue(async () => {
    const ok = await apply(minutesNow());
    if (!setupPending) return;
    if (ok) fadeSetup();
    else {
      setupPending.remove();
      setupPending = null;
    }
  });
  schedule();
}

export function hideHomeSky() {
  active = false;
  clearTimeout(timer);
  timer = 0;
}
