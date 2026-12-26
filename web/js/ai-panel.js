// Settings, AI: connect a company's AI, change it, set the most to spend, or remove the key.
// The key is sent once to Compass's own server and never kept on the page. What each company does with the text is in
// ai-providers.js, the same words as in the setup.

import { BRANDS, canAddKey, fullName, GETS, hasPlans, keyPlace, markOf, PICK_PLAN, pickBrand, providerOf, spentText, stepsOf, termsOf, termsTitle } from "./ai-providers.js";
import { deleteAiKey, getAi, putAiCap, putAiKey } from "./api.js";
import { icon } from "./icons.js";
import { escapeHtml } from "./render.js";

export const closed = () => ({ choosing: false, brand: null, company: null, agreed: false, busy: false, error: "", said: "" });

const gets = `${GETS[0].toLowerCase()}${GETS.slice(1)}`;
const list = (rows) => `<ul class="ai-lines">${rows.map(([sign, words]) => `<li>${icon(sign)}<span>${words}</span></li>`).join("")}</ul>`;
const foot = ({ error, said }) => `<p class="form-error" role="alert"${error ? "" : " hidden"}>${escapeHtml(error)}</p>
  <p class="save-status" role="status" aria-live="polite">${escapeHtml(said)}</p>`;

function connectedHtml(ai, state) {
  const one = providerOf(ai.provider);
  return `<p class="ai-now">${markOf(one)}<span>Connected: <b>${fullName(one)}</b></span></p>
    <p class="hint">Model: ${escapeHtml(ai.model)}</p>
    <p class="hint">What ${one.company} gets: ${gets} ${one.keeps}</p>
    ${one.reminder ? `<p class="hint">${one.reminder}</p>` : ""}
    ${!canAddKey() ? `<p class="hint">You can change or remove it on the computer Compass runs on.</p>` : one.free ? `<p class="hint">${one.cost}</p>` : `<form class="stack-form" data-ai-form="cap" novalidate>
      <div class="field"><label for="ai-cap">Most to spend a month</label>
        <div class="input-unit"><input id="ai-cap" type="number" inputmode="decimal" min="0.5" max="100" step="0.5" value="${ai.monthly_cap}"><span class="unit">US dollars</span></div></div>
      <p class="hint">Used this month, by Compass's own count: ${spentText(ai.spent)}. The bill is on ${one.company}'s own site.</p>
      <div class="form-actions"><button type="submit" class="btn">Save limit</button></div></form>`}
    ${foot(state)}
    ${canAddKey() ? `<div class="button-row"><button type="button" class="btn" data-ai-do="choose">Change AI</button>
      <button type="button" class="btn" data-ai-do="remove">Remove key</button></div>` : ""}`;
}

export function chosenHtml(state) {
  const one = providerOf(state.company);
  if (!one) return "";
  return `<h3>${termsTitle(one)}</h3>${list(termsOf(one))}
    <p class="hint">What ${one.company} gets: ${gets}</p>
    <label class="check-option"><input type="checkbox" id="ai-agree"${state.agreed ? " checked" : ""}> ${one.agree}</label>
    <h3>Get your key</h3><ol class="ai-steps">${stepsOf(one).map((step) => `<li>${step}</li>`).join("")}</ol>
    <div class="field"><label for="ai-key">${one.brand} API key</label>
      <input id="ai-key" type="password" autocomplete="off" spellcheck="false" maxlength="300" placeholder="${one.looksLike}">
      <p class="hint">Compass keeps it on ${keyPlace()} and sends it only to ${one.company}.</p></div>`;
}

const plansHtml = ({ plans, name }, state) => `<div class="ai-plans" role="radiogroup" aria-label="${name}: free or paid">
    ${plans.map((one) => `<label class="check-option"><input type="radio" name="ai-plan" value="${one.id}"${state.company === one.id ? " checked" : ""}> <span>${one.plan}: ${one.line[0].toLowerCase()}${one.line.slice(1)}</span></label>`).join("")}</div>`;

const brandsHtml = (state) => BRANDS.map((brand) => `<label class="check-option"><input type="radio" name="ai-company" value="${brand.name}"${state.brand === brand.name ? " checked" : ""}> ${markOf(brand)}<span>${brand.name}: ${brand.line[0].toLowerCase()}${brand.line.slice(1)}</span></label>
      ${state.brand === brand.name && hasPlans(brand.name) ? plansHtml(brand, state) : ""}`).join("");

const choosingHtml = (ai, state) => `<form class="stack-form" data-ai-form="key" novalidate>
    <fieldset class="tone-choice"><legend>Which AI do you want to use?</legend>
      <div class="ai-brands">${brandsHtml(state)}</div>
    </fieldset>
    ${ai.connected ? `<p class="hint">Your current AI stays connected until the new key works.</p>` : ""}
    <div class="ai-chosen">${chosenHtml(state)}</div>
    ${foot(state)}
    <div class="form-actions"><button type="submit" class="btn btn-primary">Connect</button>
      <button type="button" class="btn" data-ai-do="cancel">Cancel</button></div></form>`;

export function panelHtml(ai, state) {
  if (!ai) return `<p class="hint">AI can't be reached right now. Everything else works without it.</p>`;
  if (state.choosing) return choosingHtml(ai, state);
  if (ai.connected) return connectedHtml(ai, state);
  const words = "Optional. It fills in your setup from a few sentences and turns a course outline into topics. Nothing is sent without your key and your yes.";
  return canAddKey()
    ? `<p class="hint">${words}</p>${foot(state)}<div class="button-row"><button type="button" class="btn btn-primary" data-ai-do="choose">Connect an AI</button></div>`
    : `<p class="hint">${words} For safety, a key can only be added on the computer Compass runs on.</p>${foot(state)}`;
}

// Answers draw(): reads what is connected and draws it. It leaves a half-filled form alone unless told to start again.
export function bindAiPanel(box) {
  let ai = null;
  let state = closed();
  const find = (selector) => box.querySelector(selector);
  const show = (focusOn) => {
    box.innerHTML = panelHtml(ai, state);
    if (focusOn) find(focusOn)?.focus();
  };
  const fail = (words) => {
    state.error = words;
    const line = find(".form-error");
    line.textContent = words;
    line.hidden = !words;
  };

  // One request at a time. after(): the state once it worked.
  async function during(button, words, action, after, focusOn) {
    if (state.busy) return;
    const mine = state;
    const label = button.textContent;
    mine.busy = true;
    button.textContent = words;
    fail("");
    try {
      ai = await action();
      if (state === mine) state = { ...closed(), ...after() };
      show(state.said ? focusOn : null);
    } catch (problem) {
      if (state === mine) fail(problem.message);
    } finally {
      mine.busy = false;
      if (button.isConnected) button.textContent = label;
    }
  }

  box.addEventListener("click", ({ target }) => {
    const button = target.closest("[data-ai-do]");
    if (!button || state.busy) return;
    const act = button.dataset.aiDo;
    if (act === "remove") {
      const { brand } = providerOf(ai.provider);
      during(button, "Removing...", deleteAiKey, () => ({ said: `Removed the ${brand} key from Compass.` }), "[data-ai-do]");
      return;
    }
    state = { ...closed(), choosing: act === "choose" };
    show(act === "choose" ? "[name='ai-company']" : "[data-ai-do='choose']");
  });

  box.addEventListener("change", ({ target }) => {
    if (target.id === "ai-agree") state.agreed = target.checked;
    if (target.name === "ai-plan") Object.assign(state, { company: target.value, agreed: false }); // another plan, another yes
    else if (target.name === "ai-company") {
      Object.assign(state, pickBrand(target.value));
      find(".ai-brands").innerHTML = brandsHtml(state);
      find("[name='ai-company']:checked").focus();
    } else return;
    fail("");
    find(".ai-chosen").innerHTML = chosenHtml(state);
  });

  box.addEventListener("submit", (event) => {
    event.preventDefault();
    const button = event.target.querySelector("[type='submit']");
    if (event.target.dataset.aiForm === "cap") {
      const cap = Number(find("#ai-cap").value);
      if (!(cap > 0 && cap <= 100)) return fail("Enter an amount up to 100 dollars.");
      return during(button, "Saving...", () => putAiCap(cap), () => ({ said: `Saved. Compass stops at $${cap} a month.` }), "#ai-cap");
    }
    if (!state.company) return fail(state.brand ? PICK_PLAN : "Pick an AI first.");
    if (!state.agreed) return fail("Tick the box to agree first.");
    const key = find("#ai-key").value.trim();
    if (!key) return fail("Paste your key first.");
    const { company } = state;
    return during(button, "Checking...", () => putAiKey(company, key, true), () => ({ said: "Connected." }), "[data-ai-do]");
  });

  return {
    async draw({ again = false } = {}) {
      if (again) state = closed();
      if (state.choosing || state.busy) return;
      const mine = state;
      const read = await getAi().catch(() => null);
      if (state !== mine || state.choosing || state.busy) return;
      ai = read;
      show();
    },
  };
}
