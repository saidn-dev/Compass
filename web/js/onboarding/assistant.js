// Onboarding, the AI assistant: the offer inside the ring, then, only for those who want it: a company, what it gets, the
// key, and a few sentences that fill in the next screens. What was found shows on the ring before anything is saved.
// Always optional. The key is sent once to Compass's own server and never kept on the page.

import { BRANDS, brandOf, canAddKey as onLaptop, fullName, GETS, hasPlans, keyPlace as place, markOf, PICK_PLAN, pickBrand, providerOf, spentText, stepsOf, termsOf, termsTitle } from "../ai-providers.js";
import { deleteAiKey, getAi, postAiSetup, putAiCap, putAiKey } from "../api.js";
import { icon } from "../icons.js";
import { escapeHtml } from "../render.js";
import { STEPS } from "../setup.js";
import { asking, askHtml, dayArcs, link, picks } from "./parts.js";

const NAMES = { sleep: "Sleep", study: "Study", work: "Work" };
let ai = null; // GET /api/ai: { connected, provider, monthly_cap, spent }, or null when it couldn't be read

// It always opens at its beginning, also when they come back to it.
const start = () => ({ stop: ai?.connected ? "describe" : "offer", brand: null, company: null, agreed: false, text: "", read: "", preview: null, busy: "", found: null, lead: true, changing: false });
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const connected = () => providerOf(ai?.provider);
const capital = (words) => `${words[0].toUpperCase()}${words.slice(1)}`;

const signs = (rows) => `<ul class="day-lines">${rows.map(([sign, words]) => `<li>${icon(sign)}<span>${words}</span></li>`).join("")}</ul>`;
const otherAi = () => link("data-other-ai", "sparkles", "Choose a different AI");
const privacy = () => `Your data stays on ${place()}. Only if you connect an AI are the parts you agree to sent to the company you pick.`;

function offerHtml() {
  if (!ai) return askHtml({ stop: "offer", title: "AI can't be reached right now", why: "Everything works without it.", html: "" });
  if (!onLaptop()) return askHtml({ stop: "offer", title: "Add your key on your laptop", why: "For safety, a key can only be added on the computer Compass runs on. You can go on here and add it later.", html: `<p class="day-small">${privacy()}</p>` });
  return askHtml({
    stop: "offer",
    title: "Describe your life and skip the typing",
    why: "Turn on the AI assistant? Compass works fully without it.",
    html: `${signs([["pencil", "Fills in the next two screens from a few sentences about your week."], ["list", "Turns a course outline into a list of topics."], ["check", "Saves nothing until you have checked it."]])}
      <div class="day-two"><button type="button" class="day-chip" data-connect-ai>Connect an AI</button><button type="button" class="day-chip" data-setup-ahead>Not now</button></div>
      <p class="day-small">${privacy()}</p>`,
  });
}

// The free and paid ways, right under the company they belong to.
const plansHtml = ({ brand, company }) => (hasPlans(brand) ? `<div class="ai-plans" role="radiogroup" aria-label="${brand}: free or paid">${picks("setup-plan", BRANDS.find((one) => one.name === brand).plans.map((one) => ({ value: one.id, label: one.plan, line: one.line })), company)}</div>` : "");

const companyHtml = (state) => askHtml({
  stop: "company",
  title: "Which AI do you want to use?",
  why: connected() ? "Your current AI stays connected until the new key works." : "You connect it with a key from its own site.",
  html: picks("setup-company", BRANDS.map((one) => ({ value: one.name, label: one.name, line: one.line, mark: markOf(one), after: state.brand === one.name ? plansHtml(state) : "" })), state.brand),
});

function termsHtml(state) {
  const one = providerOf(state.company);
  return askHtml({
    stop: "terms",
    title: termsTitle(one),
    html: `${signs(termsOf(one))}
      <details class="day-fold"><summary>What does ${one.company} get?</summary>
        <p>${GETS}</p>
        <p>${one.keeps}</p><p>Before you send your description, you can see exactly what is sent.</p></details>
      <label class="check-option day-agree"><input type="checkbox" id="setup-agree"${state.agreed ? " checked" : ""}> <span>${one.agree}</span></label>
      ${otherAi()}`,
  });
}

function keyHtml(state) {
  const one = providerOf(state.company);
  return askHtml({
    stop: "key",
    title: `Get your ${one.brand} key`,
    why: `Compass keeps it on ${place()} and sends it only to ${one.company}.`,
    html: `<ol class="day-steps">${stepsOf(one).map((step) => `<li><span>${step}</span></li>`).join("")}</ol>
      <div class="field day-wide"><label for="setup-key">${icon("key")}${one.brand} API key</label><input id="setup-key" type="password" autocomplete="off" spellcheck="false" maxlength="300" placeholder="${one.looksLike}"></div>
      ${otherAi()}`,
  });
}

function accountHtml() {
  const one = connected();
  if (!onLaptop()) return "";
  return `<details class="day-fold"><summary>Connected: ${one ? fullName(one) : "your AI"}</summary>
    ${one?.free ? `<p>${one.cost}</p>` : `<div class="field"><label for="setup-cap">Most to spend a month, in US dollars</label>
      <div class="day-row"><input id="setup-cap" type="number" inputmode="decimal" min="0.5" max="100" step="0.5" value="${ai.monthly_cap}"><button type="button" class="day-chip" data-cap>Save limit</button></div></div>
      <p>Used this month, by Compass's own count: ${spentText(ai.spent)}. The bill is on ${one?.company}'s own site.</p>`}
    ${link("data-remove-key", "trash", "Remove key")}
    <p role="status" data-cap-said></p></details>`;
}

const previewHtml = ({ preview }) => (preview ? `<div class="setup-preview" tabindex="0" role="region" aria-label="What is sent"><p>To ${escapeHtml(preview.to)}, ${escapeHtml(preview.model)}. Nothing has been sent yet.</p>
  <h3>Your text</h3><pre>${escapeHtml(preview.text)}</pre><h3>Compass's instructions</h3><pre>${escapeHtml(preview.instructions)}</pre></div>` : "");

const describeHtml = (state) => askHtml({
  stop: "describe",
  title: "Describe your life in a few sentences",
  why: "When you sleep and work, anything at a fixed time, what you're working towards, and small things you want to do every day.",
  html: `<div class="field day-wide"><label for="setup-text" class="visually-hidden">About your week</label>
      <textarea id="setup-text" rows="6" maxlength="4000"${state.busy ? " readonly" : ""} placeholder="I sleep around 23:30 and get up at 7. I work Monday to Friday, 9 to 5, and have choir on Wednesday evenings...">${escapeHtml(state.text)}</textarea></div>
    ${connected()?.reminder ? `<p class="day-small day-remind">${icon("eye")}<span>${connected().reminder}</span></p>` : ""}
    <div class="day-more">${previewHtml(state)}</div>
    ${link("data-preview", "eye", "See exactly what is sent")}
    ${onLaptop() ? otherAi() : ""}
    ${accountHtml()}`,
  fit: state.busy ? "This can take up to a minute. Stay on this screen." : "",
});

function foundHtml(ctx, state) {
  const { day, goals, improve, unused } = state.found;
  const count = (kind) => goals.items.filter((item) => item.filled && item.kind === kind).length;
  const fixed = day.filled.filter((part) => part.startsWith("commitment:")).length;
  const lines = [
    day.filled.includes("sleep") && ["sleep", "your sleep times"],
    day.filled.includes("work") && ["work", "your work hours"],
    fixed && ["clock", plural(fixed, "fixed time", "fixed times")],
    count("study") && ["study", plural(count("study"), "study goal", "study goals")],
    count("work") && ["flag", "your work goal"],
    count("personal") && ["target", plural(count("personal"), "personal goal", "personal goals")],
    count("habit") && ["repeat", plural(count("habit"), "daily habit", "daily habits")],
  ].filter(Boolean);
  const asks = day.asks.length + goals.asks.length;
  return askHtml({
    stop: "found",
    title: lines.length ? "Filled in" : "Nothing to fill in",
    why: lines.length ? "Nothing is saved yet. Check it on the next screens." : `${connected()?.brand ?? "The AI"} found no times or goals in that. Go back to add some, or go on and fill it in yourself.`,
    html: `${lines.length ? signs(lines.map(([sign, words]) => [sign, capital(words)])) : ""}
      ${asks ? `<p class="day-small">${plural(asks, "thing", "things")} to check, shown where you answer it.</p>` : ""}
      ${unused.map((area) => `<p class="day-small">You mentioned ${NAMES[area].toLowerCase()}, but ${NAMES[area]} is off. Go back to the first screen to turn it on.</p>`).join("")}
      ${onLaptop() ? otherAi() : ""}
      ${improve && !ctx.settings.improve_first ? `<label class="check-option"><input type="checkbox" id="setup-lead"${state.lead ? " checked" : ""}> <span>Your daily brief leads with ${NAMES[improve]}, from your description</span></label>` : ""}`,
  });
}

// Only what was read from their words is on the ring; the rest of the day is still theirs to fill.
function ringOf(ctx, state) {
  const day = state.found?.day;
  const has = (part) => day?.filled.includes(part);
  const arcs = day ? dayArcs({ sleep: has("sleep") && day.sleep, work: has("work") && day.work, commitments: day.commitments.filter((one) => has(`commitment:${one.name}`)) }) : [];
  return { arcs, words: { label: "Your day", figure: "24 h", note: arcs.length ? "from your description" : "to fill in next" } };
}

const screen = asking({
  later: STEPS.slice(2),
  start,
  stops: (ctx, state) => (state.changing ? ["company", "terms", "key"] : ai?.connected ? ["describe", ...(state.found ? ["found"] : [])] : ai && onLaptop() ? ["offer", "company", "terms", "key"] : ["offer"]),
  question: (ctx, state) => ({ offer: offerHtml, company: () => companyHtml(state), terms: () => termsHtml(state), key: () => keyHtml(state), describe: () => describeHtml(state), found: () => foundHtml(ctx, state) })[state.stop](),
  ring: ringOf,
  place: (ctx, state) => (state.stop === "offer" ? "in" : "aside"),
  check(ctx, state) {
    if (state.stop === "company" && !state.company) return state.brand ? PICK_PLAN : "Pick an AI first, or choose Not now.";
    if (state.stop === "terms" && !state.agreed) return "Tick the box to agree, or choose Not now.";
    return null;
  },
});

// Without a connection the offer's own two buttons are the way on, both the same.
const isOffer = (ctx) => Boolean(ai) && !ai.connected && onLaptop() && screen.stateOf(ctx).stop === "offer";
// The same words are not read twice.
const isRead = (state) => Boolean(state.found) && state.text.trim() === state.read;

let shown = null; // what bind() lends to Next and Back: { connect, read, back }

export const assistant = {
  title: "AI assistant",
  place: screen.place,
  draw: screen.draw,
  waiting: (ctx) => Boolean(screen.stateOf(ctx).busy),

  next(ctx) {
    const state = screen.stateOf(ctx);
    if (state.busy) return state.busy;
    if (!ai || (!ai.connected && !onLaptop())) return "Continue without AI";
    if (isOffer(ctx)) return null;
    if (state.stop === "key") return "Connect";
    return state.stop === "describe" && !isRead(state) ? "Fill it in for me" : "Next";
  },
  ahead(ctx) {
    const { stop } = screen.stateOf(ctx);
    if (!ai || stop === "offer" || stop === "found") return "";
    return "Not now";
  },

  async load() {
    ai = null;
    ai = await getAi();
  },

  bind(body, ctx) {
    const { show, more, now, sync } = screen.open(body, ctx);
    const find = (selector) => body.querySelector(selector);
    // Runs on its own, so Back still works meanwhile; Next waits and says what is going on.
    async function during(words, action) {
      const state = now();
      if (state.busy) return;
      state.busy = words;
      ctx.error("");
      sync();
      try {
        await action(state);
      } catch (problem) {
        if (body.isConnected) ctx.error(problem.message);
      } finally {
        state.busy = "";
        if (body.isConnected) sync();
      }
    }

    shown = {
      back: () => show("describe", { way: -1 }),
      connect: () => {
        const key = find("#setup-key").value.trim();
        if (!key) return ctx.error("Paste your key first, or choose Not now.");
        return during("Checking...", async ({ company, agreed }) => {
          ai = await putAiKey(company, key, agreed);
          Object.assign(now(), { busy: "", changing: false, found: null, read: "", preview: null });
          if (body.isConnected) show("describe", { focusOn: "#setup-text", way: 1 });
        });
      },
      read: () => {
        if (!now().text.trim()) return ctx.error("Write a few sentences first, or choose Not now.");
        return during("Reading...", async (state) => {
          const box = find("#setup-text");
          const fit = find(".day-fit");
          box.readOnly = true;
          fit.textContent = "This can take up to a minute. Stay on this screen.";
          state.preview = null;
          const text = state.text.trim();
          try {
            const { draft } = await postAiSetup(state.text, ctx.today);
            if (!body.isConnected) return; // they left the screen
            Object.assign(state, { found: ctx.fill(draft), read: text, lead: true });
            show("found", { way: 1 });
          } finally {
            box.readOnly = false;
            fit.textContent = "";
            ai = await getAi().catch(() => ai);
          }
        });
      },
    };

    const actions = {
      // From anywhere after picking one. A connected key stays until another one works.
      otherAi() {
        const state = now();
        if (state.busy) return;
        state.changing = Boolean(ai?.connected);
        state.company ??= ai?.provider ?? null;
        state.brand = brandOf(state.company) ?? state.brand;
        show("company", { way: -1 });
      },
      connectAi: () => show("company"),
      async preview() {
        const state = now();
        if (!state.text.trim()) return ctx.error("Write a few sentences first.");
        state.preview = (await postAiSetup(state.text, ctx.today, true)).preview;
        more(() => previewHtml(now()), ".setup-preview");
      },
      async cap() {
        ai = await putAiCap(Number(find("#setup-cap").value));
        find("[data-cap-said]").textContent = `Saved. Compass stops at $${ai.monthly_cap} a month.`;
      },
      async removeKey() {
        ai = await deleteAiKey();
        Object.assign(now(), { agreed: false, found: null });
        show("company", { way: -1 });
      },
    };

    body.addEventListener("click", async (event) => {
      const button = event.target.closest("button");
      const action = button && Object.keys(actions).find((name) => name in button.dataset);
      if (!action) return;
      ctx.error("");
      try {
        await actions[action]();
      } catch (problem) {
        if (body.isConnected) ctx.error(problem.message);
      }
    });
    body.addEventListener("change", ({ target: box }) => {
      const state = now();
      if (box.name === "setup-company") {
        Object.assign(state, pickBrand(box.value));
        find(".ai-plans")?.remove();
        box.closest("label").insertAdjacentHTML("afterend", plansHtml(state));
        find(".ai-plans")?.scrollIntoView({ block: "nearest" });
      }
      if (box.name === "setup-plan") Object.assign(state, { company: box.value, agreed: false }); // another plan, another yes
      if (box.id === "setup-agree") state.agreed = box.checked;
      if (box.id === "setup-lead") state.lead = box.checked;
    });
    // Enter in the limit's box saves the limit, and never goes on.
    body.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.target.id !== "setup-cap") return;
      event.preventDefault();
      find("[data-cap]").click();
    });
    body.addEventListener("input", (event) => {
      if (event.target.id !== "setup-text") return;
      now().text = event.target.value;
      ctx.actions();
    });
  },

  within(ctx, by) {
    const state = screen.stateOf(ctx);
    if (by < 0 && state.changing && state.stop === "company") {
      state.changing = false;
      shown.back();
      return true;
    }
    if (by > 0 && state.stop === "key") {
      shown.connect();
      return true;
    }
    if (by > 0 && state.stop === "describe" && !isRead(state)) {
      shown.read();
      return true;
    }
    return screen.within(ctx, by);
  },

  async save(ctx) {
    const state = screen.stateOf(ctx);
    if (state.busy === "Reading...") return `${connected()?.brand ?? "The AI"} is still reading. Wait a moment, or go back.`;
    const improve = state.found?.improve;
    if (improve && state.lead && !ctx.settings.improve_first) await ctx.save({ improve_first: improve });
  },
};
