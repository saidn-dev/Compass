import test from "node:test";
import assert from "node:assert";

import { barLinks, barModules, navOrder, navTimer } from "../js/nav.js";
import { renderNav, renderNavSheet } from "../js/render.js";
import { pause, startSession, startWatch } from "../js/timer.js";

const SIX = ["sleep", "study", "work", "gym", "money", "reading"];
const AREAS = SIX.map((id) => ({ id, label: id === "reading" ? "Reading and writing" : id[0].toUpperCase() + id.slice(1) }));
const NOW = Date.parse("2026-12-25T10:00:00");

test("no modules: every link shows and there is no More", () => {
  assert.deepStrictEqual(barLinks([]), { links: ["home", "insights", "settings"], more: false });
});

test("one module: every link shows, with Focus when it is Study or Work", () => {
  assert.deepStrictEqual(barLinks(["sleep"]), { links: ["home", "sleep", "insights", "settings"], more: false });
  assert.deepStrictEqual(barLinks(["study"]), { links: ["home", "focus", "study", "insights", "settings"], more: false });
});

test("two modules: the slot left over goes to Focus", () => {
  assert.deepStrictEqual(barLinks(["sleep", "study"]), { links: ["home", "focus", "sleep", "study"], more: true });
});

test("two modules without Focus all fit", () => {
  assert.deepStrictEqual(barLinks(["sleep", "gym"]), { links: ["home", "sleep", "gym", "insights", "settings"], more: false });
});

test("three modules take the three slots", () => {
  assert.deepStrictEqual(barLinks(["sleep", "study", "work"]), { links: ["home", "sleep", "study", "work"], more: true });
});

test("four and six modules show the first three until some are picked", () => {
  assert.deepStrictEqual(barLinks(SIX.slice(0, 4)).links, ["home", "sleep", "study", "work"]);
  assert.deepStrictEqual(barLinks(SIX).links, ["home", "sleep", "study", "work"]);
  assert.deepStrictEqual(barLinks(SIX, ["reading", "gym", "sleep"]).links, ["home", "sleep", "gym", "reading"]);
});

test("a picked module that is switched off drops out and the next in order takes its place", () => {
  const on = SIX.filter((id) => id !== "gym");
  assert.deepStrictEqual(barModules(on, ["gym", "money", "reading"]), ["sleep", "money", "reading"]);
});

test("the order is Home, Focus, the modules, Insights, Settings", () => {
  assert.deepStrictEqual(navOrder(SIX), ["home", "focus", ...SIX, "insights", "settings"]);
});

test("the menu keeps every link and says which the bar leaves out, for six modules", () => {
  const html = renderNav(AREAS, SIX, "reading");
  assert.strictEqual(html.match(/<a class="nav-link/g).length, 10);
  assert.strictEqual(html.match(/data-bar="no"/g).length, 6);
  assert.ok(/class="nav-link nav-more"[^>]*aria-current="page"/.test(html));
  assert.ok(html.includes('title="Reading and writing"'));
});

test("marks say their words, and unknown ones say nothing", () => {
  const marks = [{ id: "study", state: "logged" }, { id: "work", state: "rest" }, { id: "sleep", state: "open" }];
  const html = renderNav(AREAS, ["sleep", "study", "work"], "home", { marks });
  assert.ok(html.includes(", logged today</span>"));
  assert.ok(html.includes(", rest day</span>"));
  assert.ok(html.includes(", not logged yet</span>"));
  assert.ok(!renderNav(AREAS, ["sleep"], "home").includes("logged"));
});

test("the sheet lists what the bar leaves out, and offers the choice past three modules", () => {
  const html = renderNavSheet(AREAS, SIX.slice(0, 4), "home");
  const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
  assert.deepStrictEqual(hrefs, ["#/focus", "#/insights", "#/settings", "#/gym"]);
  assert.ok(html.indexOf("Modules</p>") > html.indexOf("#/settings"));
  assert.ok(html.includes("data-nav-choose"));
  assert.ok(!renderNavSheet(AREAS, ["sleep", "study", "work"], "home").includes("data-nav-choose"));
});

test("choosing: with three ticked the others are disabled", () => {
  const html = renderNavSheet(AREAS, SIX, "home", { ticks: ["sleep", "study", "work"] });
  assert.strictEqual(html.match(/ disabled>/g).length, 3);
  assert.ok(html.includes("Untick one first."));
  assert.ok(!renderNavSheet(AREAS, SIX, "home", { ticks: ["sleep"] }).includes("Untick one first."));
});

test("the timer says its state in whole minutes", () => {
  const running = startSession({ area: "study", task: null, minutes: 25 }, NOW);
  assert.strictEqual(navTimer(running, NOW + 7 * 60000 + 1000).said, "Focus, Study session, 18 minutes left");
  assert.strictEqual(navTimer(pause(running, NOW + 60000), NOW + 60000).said, "Focus, Paused, 24 minutes left");
  const watch = startWatch({ area: "work", task: null }, NOW);
  assert.strictEqual(navTimer(watch, NOW + 60000).said, "Focus, Work stopwatch, 1 minute counted");
  assert.strictEqual(navTimer({ phase: "idle" }, NOW), null);
});

test("a running timer shows its time on Focus's link and a strip, except on Focus", () => {
  const timer = startSession({ area: "work", task: null, minutes: 50 }, NOW);
  const html = renderNav(AREAS, ["work"], "home", { timer, now: NOW });
  assert.ok(html.includes('<a class="nav-strip"'));
  assert.ok(html.includes("data-timer-ring"));
  assert.ok(html.includes('class="nav-end"'));
  const onFocus = renderNav(AREAS, ["work"], "focus", { timer, now: NOW });
  assert.ok(onFocus.includes('<span class="nav-strip" hidden>'));
  assert.ok(!onFocus.includes("data-timer"));
});
