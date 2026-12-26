import test from "node:test";
import assert from "node:assert";
import { dayWords, renderSeam, seamPlan, veinWords } from "../js/seam.js";

const DATES = ["21", "22", "23", "24", "25", "26", "27"].map((d) => `2026-12-${d}`);
const vein = (id, name, minutes, kind = "project") => ({ id, name, kind, minutes, total: minutes.reduce((a, b) => a + b, 0), names: [] });
const week = (minutes, veins, past = 7) => ({ range: "21 Dec to 27 Dec", minutes: minutes.reduce((a, b) => a + (b || 0), 0),
  days: DATES.map((date, i) => ({ date, minutes: minutes[i] ?? null, rest: false, late: null, ahead: i >= past })), veins });
const NONE = [0, 0, 0, 0, 0, 0, 0];
const clean = (plan) => assert.ok(!/NaN|undefined/.test(plan.veins.map((v) => v.d + v.rim).join()));

test("Monday only: one level part a day wide, and the days ahead have nothing", () => {
  const plan = seamPlan(week([300], [vein("a", "A", [300, 0, 0, 0, 0, 0, 0])], 1), 220);
  clean(plan);
  assert.ok(plan.veins[0].d.startsWith("M26 ") && plan.veins[0].d.includes("L74 "));
  assert.strictEqual(plan.tops.length, 1);
});

test("a day of null closes the seam to the ground, and all zero draws no NaN", () => {
  const holed = seamPlan(week([60, null, 60], [vein("a", "A", [60, 0, 60, 0, 0, 0, 0])]), 220);
  clean(holed);
  assert.strictEqual(holed.tops[1], 220);
  clean(seamPlan(week([0, 0, 0, 0, 0, 0, 0], [vein("a", "A", NONE)]), 180));
});

test("veins stack two pixels apart, and a 14 hour day stretches the scale", () => {
  const plan = seamPlan(week([840], [vein("a", "A", [420, 0, 0, 0, 0, 0, 0]), vein("b", "B", [420, 0, 0, 0, 0, 0, 0])], 1), 220);
  assert.strictEqual(plan.hours, 14);
  assert.strictEqual(seamPlan(week([60], [], 1), 220).hours, 8);
  clean(plan);
  assert.strictEqual(Math.round(plan.tops[0]), 24);
});

const WEEK = week([345, null, 120], [vein("o", "Office move", [90, 0, 120, 0, 0, 0, 0]),
  vein("t", "New staff training", [60, 0, 0, 0, 0, 0, 0]), vein("none", "No project", [195, 0, 0, 0, 0, 0, 0], "none")]);
WEEK.days[0].late = "23:40";
const CLIENTS = { clients: [{ id: "o", archived: false }, { id: "t", archived: true }] };

test("the words for a day, biggest first, and for a project", () => {
  assert.strictEqual(dayWords(WEEK, 0), "Mon 21 Dec: 5 h 45 min. no project 3 h 15 min, Office move 1 h 30 min, New staff training 1 h. Finished late, at 23:40.");
  assert.strictEqual(dayWords(WEEK, 1), "Tue 22 Dec: not logged.");
  assert.strictEqual(veinWords(WEEK, WEEK.veins[0]), "Office move: 3 h 30 min on 2 days, most on Wednesday.");
});

test("a picked project offers Time this unless it is archived, and shows its own hours", () => {
  const view = { wide: true, week: 0, pick: { vein: "o" } };
  const html = renderSeam([WEEK], CLIENTS, view, "2026-12-23");
  assert.ok(html.includes('data-time-project="o"') && html.includes("data-lit") && html.includes("data-dim"));
  assert.ok(!renderSeam([WEEK], CLIENTS, { ...view, pick: { vein: "t" } }, "2026-12-23").includes("data-time-project"));
  assert.ok(!renderSeam([WEEK], CLIENTS, { ...view, pick: { vein: "none" } }, "2026-12-23").includes("data-time-project"));
});

test("without clients: no list, a way to add one, and both arrows off in the first week", () => {
  const html = renderSeam([week([], []), week([60], [vein("none", "Work", [60, 0, 0, 0, 0, 0, 0], "none")])], { clients: [] }, { wide: false }, "2026-12-21");
  assert.ok(html.includes('data-client-edit="new"') && !html.includes("seam-list") && html.includes('data-tone="1"'));
  assert.strictEqual(html.match(/data-week="(back|next)" aria-label="[^"]*" disabled/g).length, 2);
  assert.ok(renderSeam([week([], [])], { clients: [] }, { wide: true }, "2026-12-21").includes("Nothing logged this week yet."));
});
