// Settings' AI panel: what it says in each state, and that a company's terms come with its yes.
import test from "node:test";
import assert from "node:assert/strict";
import { closed, panelHtml } from "../js/ai-panel.js";
import { existsSync } from "node:fs";
import { BRANDS, brandOf, fullName, markOf, pickBrand, PROVIDERS, spentText } from "../js/ai-providers.js";

const at = (hostname, protocol = "http:") => { globalThis.location = { hostname, protocol }; };
const none = { connected: false, provider: null, model: null, monthly_cap: 2, spent: 0 };
const using = (provider, spent = 0) => ({ connected: true, provider, model: "a-model", monthly_cap: 2, spent });

test("without an AI it offers one, except on a phone over home Wi-Fi", () => {
  at("127.0.0.1");
  assert.match(panelHtml(none, closed()), /Connect an AI/);
  at("192.168.1.5");
  assert.doesNotMatch(panelHtml(none, closed()), /data-ai-do/);
  assert.doesNotMatch(panelHtml(using("openai"), closed()), /data-ai-do|<form/);
  at("compass.example.com", "https:");
  assert.match(panelHtml(none, closed()), /Connect an AI/);
  assert.match(panelHtml(null, closed()), /can't be reached/);
});

test("every company shows its terms, its yes and where to get a key, and nothing before one is picked", () => {
  at("127.0.0.1");
  const first = panelHtml(none, { ...closed(), choosing: true });
  assert.ok(BRANDS.every((one) => first.includes(`value="${one.name}"`)) && !first.includes("ai-key") && !first.includes("ai-plan"));
  for (const one of PROVIDERS) {
    const html = panelHtml(none, { ...closed(), choosing: true, brand: one.brand, company: one.id });
    for (const words of [one.agree, one.cost, one.keysPage, ...(one.warning ?? [one.keeps])]) assert.ok(html.includes(words), one.id);
    assert.ok(one.agree.includes(`sent to ${one.company}`));
    assert.ok(!html.includes('id="ai-agree" checked'));
  }
});

test("a connected AI shows its model and spending, a free one no limit", () => {
  at("127.0.0.1");
  const paid = panelHtml(using("openrouter", 0.0004), closed());
  assert.ok(paid.includes("a-model") && paid.includes("ai-cap") && paid.includes("under $0.01") && paid.includes("Change AI"));
  assert.ok(!panelHtml(using("openrouter_free"), closed()).includes("ai-cap"));
  assert.ok(panelHtml(using("claude"), { ...closed(), choosing: true }).includes("Your current AI stays connected until the new key works."));
  assert.deepEqual([0, 0.0004, 0.014, 1.5].map(spentText), ["$0.00", "under $0.01", "$0.01", "$1.50"]);
});

test("every company has a logo, from Compass's own files", () => {
  for (const one of PROVIDERS) {
    assert.ok(existsSync(new URL(`../icons/ai/${one.logo}`, import.meta.url)), one.id);
    assert.ok(markOf(one).includes(one.logo));
  }
});

test("Gemini and OpenRouter are one choice each, which opens into free and paid", () => {
  at("127.0.0.1");
  assert.deepEqual(BRANDS.map((one) => one.name), ["Gemini", "OpenRouter", "OpenAI", "Claude", "Mistral", "DeepSeek", "Grok"]);
  for (const [name, free, paid] of [["Gemini", "gemini", "gemini_paid"], ["OpenRouter", "openrouter_free", "openrouter"]]) {
    const picked = pickBrand(name);
    assert.deepEqual(picked, { brand: name, company: null, agreed: false });
    const html = panelHtml(none, { ...closed(), choosing: true, ...picked });
    assert.ok(html.includes(`value="${free}"`) && html.includes(`value="${paid}"`) && !html.includes("ai-key"));
    assert.deepEqual([brandOf(free), brandOf(paid)], [name, name]);
  }
  assert.equal(pickBrand("Claude").company, "claude");
  assert.deepEqual(["gemini", "gemini_paid", "claude"].map((id) => fullName(PROVIDERS.find((one) => one.id === id))), ["Gemini (free)", "Gemini (paid)", "Claude"]);
});
