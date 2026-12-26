// The new onboarding's shell: which screen shows, Back / Skip / Next, saving, and coming back to the same screen.
// The rules are in setup.js; each screen is a file in onboarding/ with the same shape:
//   { title, next?, skip?, ahead?, waiting?(ctx), place?(ctx), load?(ctx), draw(ctx), bind(body, ctx)?, save?(ctx), within?(ctx, by), past?(ctx) }
// Every screen draws the ring first, so it can travel from one screen to the next (ring.js). parts.js has what they share.
// title, next (the button's words, or null for no button), skip and ahead may be functions of ctx.
// place: "in" when the question stands inside the ring, "aside" when it stands beside it.
// waiting: true while the screen is busy with something of its own; Next is off then.
// within: a screen that asks one thing at a time moves by 1 or -1 itself and returns true, or false when it is at its end.
// ahead: the words of a quiet button that saves what is there and goes straight to the next screen, "" to hide it.
// past: what that button does instead, when it returns true.
// save returns an error to show, or nothing when all is well.

import * as api from "./api.js";
import { addDays } from "./dates.js";
import { dropDraft, finishChanges, keepDraft, placeDraft, readDraft, resumeStep, setupSteps, STEPS, stepAfter, stepBefore } from "./setup.js";
import { escapeHtml } from "./render.js";
import { focus } from "./onboarding/focus.js";
import { bindClock } from "./onboarding/clock.js";
import { assistant } from "./onboarding/assistant.js";
import { day } from "./onboarding/day.js";
import { goals } from "./onboarding/goals.js";
import { lastNight } from "./onboarding/last-night.js";
import { plan } from "./onboarding/plan.js";
import { carryRing, holdRing, travel } from "./onboarding/ring.js";

// Rome from night to sunrise, a step on each screen (data-near, 1 to 6): three pictures of Home's view, one over the
// other. Each is img/sky/<name>-web.webp and -phone.webp, so a picture can be changed without code.
function romeBehind() {
  document.querySelector(".setup-rome")?.remove();
  const rome = document.createElement("div");
  rome.className = "setup-rome";
  rome.setAttribute("aria-hidden", "true");
  document.querySelector(".shell").prepend(rome);
  return rome;
}

// near: the screen, 1 to 6. The pictures are big, so each is fetched a little before it is needed.
const ROME = { night: 1, "first-light": 2, sunrise: 4 };
const ROME_SKY = { night: "midnight", "first-light": "dawn", sunrise: "sunrise" };
function dressRome(rome, near) {
  for (const [name, from] of Object.entries(ROME)) {
    if (from > near || rome.querySelector(`.rome-${name}`)) continue;
    const file = ROME_SKY[name];
    rome.insertAdjacentHTML("beforeend", `<picture class="rome-${name}">
      <source media="(max-width: 799px)" srcset="img/sky/${file}-phone.webp" type="image/webp">
      <img src="img/sky/${file}-web.webp" alt="" width="2560" height="1440" decoding="async"></picture>`);
  }
}

// The old screen moves off before the new one comes in, all but its ring; the class's animation is in onboarding-day.css.
function leave(form, way) {
  if (!form || matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
  form.style.setProperty("--way", way);
  form.classList.add("is-leaving");
  return new Promise((done) => setTimeout(done, 150));
}

const SCREENS = { focus, assistant, day, goals, last_night: lastNight, plan };

// host: the element to draw in; changed(settings): told after every save;
// finish({ area, minutes, task }): leaves onboarding, starting a session when an area is given.
// askForNotifications(): the browser's own question, when a reminder is wanted.
export function openSetup({ host, areas, settings, today, changed, finish, askForNotifications }) {
  let step = null;
  let memory = {}; // what each screen holds that isn't saved yet, so Back doesn't lose it
  let turn = 0;
  let busy = false;
  let way = 1; // 1 going on, -1 going back
  const rome = romeBehind();

  const said = (value) => (typeof value === "function" ? value(ctx) : value);
  const find = (selector) => host.querySelector(selector);

  function error(message) {
    const box = find(".setup-error");
    if (!box) return;
    box.textContent = message || "";
    box.hidden = !message;
  }

  const ctx = {
    areas,
    today,
    tomorrow: addDays(today, 1),
    get settings() { return settings; },
    error,
    askForNotifications,
    get way() { return way; },
    // The two ways on follow the question, when the screen moves by itself.
    actions() {
      const screen = SCREENS[step];
      const put = (button, words, off = false) => {
        if (!button) return;
        button.hidden = !words;
        button.disabled = off;
        if (words && button.textContent !== words) button.textContent = words;
      };
      put(find(".setup-actions [data-setup-ahead]"), said(screen.ahead));
      put(find(".btn-main"), screen.next === undefined ? "Next" : said(screen.next), Boolean(screen.waiting?.(ctx)));
    },
    // This screen's unsaved answers. start() makes them the first time.
    state: (start) => (memory[step] ??= start()),
    // What a screen ("day" or "goals") starts from: what is saved, with the AI's draft on top until that screen is saved.
    begin(part) {
      const kept = readDraft();
      return placeDraft(kept && !kept.saved.includes(part) ? kept.draft : null, settings)[part];
    },
    // A new AI draft: the screens it fills start again from it.
    fill(draft) {
      keepDraft({ draft, saved: [] });
      delete memory.day;
      delete memory.goals;
      return placeDraft(draft, settings);
    },
    async save(changes) {
      const keys = Object.keys(changes).filter((key) => JSON.stringify(changes[key]) !== JSON.stringify(settings[key]));
      if (keys.length === 0) return;
      settings = await api.patchSettings(Object.fromEntries(keys.map((key) => [key, changes[key]])));
      changed(settings);
    },
    // The areas have their own call: a new one gets its default target.
    async saveAreas(ids) {
      if (JSON.stringify(ids) === JSON.stringify(settings.modules)) return;
      settings = await api.postOnboarding(ids);
      memory = {};
      changed(settings);
    },
    go,
    redraw() {
      find(".setup-body").innerHTML = SCREENS[step].draw(ctx);
      drawActions();
    },
    async finish(session = {}) {
      await ctx.save(finishChanges());
      dropDraft();
      const form = find("form.setup");
      await leave(form, 1);
      try {
        await finish(session);
        rome.remove();
      } catch (problem) {
        form?.classList.remove("is-leaving");
        throw problem;
      }
    },
  };

  function drawActions() {
    const screen = SCREENS[step];
    const next = screen.next === undefined ? "Next" : said(screen.next);
    const skip = said(screen.skip);
    const ahead = screen.ahead !== undefined;
    find(".setup-actions").innerHTML = `
      ${stepBefore(step, settings.modules) ? `<button type="button" class="btn btn-ghost btn-back" data-setup-back>Back</button>` : ""}
      ${skip ? `<button type="button" class="btn btn-ghost btn-ahead" data-setup-skip>${escapeHtml(skip)}</button>` : ""}
      ${ahead ? `<button type="button" class="btn btn-ghost btn-ahead" data-setup-ahead${said(screen.ahead) ? "" : " hidden"}>${escapeHtml(said(screen.ahead) || "")}</button>` : ""}
      <button type="submit" class="btn btn-main"${next ? "" : " hidden"}${screen.waiting?.(ctx) ? " disabled" : ""}>${escapeHtml(next || "")}</button>`;
  }

  async function go(name) {
    if (step) way = setupSteps(settings.modules).indexOf(name) < setupSteps(settings.modules).indexOf(step) ? -1 : 1;
    const mine = ++turn;
    const screen = SCREENS[name];
    let failed = "";
    try {
      await screen.load?.(ctx);
    } catch (problem) {
      failed = problem.message;
    }
    if (mine !== turn) return; // another screen was opened meanwhile
    await leave(find("form.setup"), way);
    if (mine !== turn) return;
    step = name;
    const steps = setupSteps(settings.modules);
    // Before any area is picked the number of screens isn't known yet.
    const place = settings.modules.length ? `Step ${steps.indexOf(name) + 1} of ${steps.length}` : "Step 1";
    const near = STEPS.indexOf(name) + 1;
    dressRome(rome, near);
    rome.dataset.near = near;
    setTimeout(() => dressRome(rome, near + 2), 1500);
    const held = holdRing(host);
    host.innerHTML = `<form class="setup is-entering" style="--way: ${way}" data-step="${name}" data-ring="${said(screen.place) ?? "in"}" novalidate aria-labelledby="setup-title">
      <p class="step-label">${place}</p>
      <h1 id="setup-title" tabindex="-1">${escapeHtml(said(screen.title))}</h1>
      <div class="setup-body"></div>
      <p class="form-error setup-error" role="alert" hidden></p>
      <div class="form-actions setup-actions"></div>
    </form>`;
    ctx.redraw();
    carryRing(host, held);
    travel(host, held?.box);
    bindClock(find("form.setup"));
    screen.bind?.(find(".setup-body"), ctx);
    error(failed);
    window.scrollTo(0, 0);
    find("#setup-title").focus({ preventScroll: true });
  }

  // Runs one thing at a time, and says what went wrong under the screen.
  async function run(action) {
    if (busy) return;
    busy = true;
    error("");
    try {
      await action();
    } catch (problem) {
      error(problem.message || "Something went wrong.");
    } finally {
      busy = false;
    }
  }

  async function onward(save, ahead = false) {
    const from = step;
    if (save && !ahead && (await SCREENS[from].within?.(ctx, 1))) return;
    if (save) {
      const problem = await SCREENS[from].save?.(ctx);
      if (problem) return error(problem);
      delete memory[from];
      const kept = readDraft();
      if (kept) keepDraft({ ...kept, saved: [...kept.saved, from] });
    }
    const next = stepAfter(from, settings.modules);
    await ctx.save({ onboarding_step: next });
    await go(next);
  }

  // Properties, not listeners: opening it again must not leave two of them.
  host.oninput = () => error("");
  host.onsubmit = (event) => {
    event.preventDefault();
    run(() => onward(true));
  };
  host.onclick = (event) => {
    if (event.target.closest("[data-setup-back]")) run(async () => {
      if (await SCREENS[step].within?.(ctx, -1)) return;
      await go(stepBefore(step, settings.modules));
    });
    if (event.target.closest("[data-setup-ahead]")) run(async () => {
      if (await SCREENS[step].past?.(ctx)) return;
      await onward(true, true);
    });
    if (event.target.closest("[data-setup-skip]")) run(() => onward(false));
  };

  return go(resumeStep(settings.onboarding_step, settings.modules));
}
