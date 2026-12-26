import test from "node:test";
import assert from "node:assert";
import { renderTide, tidePlan, tideWords } from "../js/tide.js";

const day = (more = {}, i = 0) => ({ date: `2026-12-${19 + i}`, sleep: 8, study: 1, work: 6, mood: 3, rest: false, ...more });
const week = (more = () => ({})) => Array.from({ length: 7 }, (_, i) => day(more(i), i));
const blank = { sleep: null, study: null, work: null, mood: null };
const clean = (plan) => assert.ok(!/NaN|undefined|Infinity/.test(plan.work + plan.study + plan.sleep + plan.crestLine + plan.troughLine));
const shapes = (d) => d.split("M").length - 1;

test("a gap in the middle, and at both ends, leaves open spaces and never a zero", () => {
  const holed = tidePlan(week((i) => (i === 3 ? blank : {})), 156, 150);
  clean(holed);
  assert.strictEqual(shapes(holed.sleep), 2);
  assert.strictEqual(holed.trough[3], null);
  const ends = tidePlan(week((i) => (i === 0 || i === 6 ? blank : {})), 156, 150);
  clean(ends);
  assert.ok(ends.sleep.startsWith("M100 ") && shapes(ends.sleep) === 1);
});

test("one lone day is a shape one day wide, and all null draws nothing", () => {
  const lone = tidePlan(week((i) => (i === 2 ? {} : blank)), 156, 150);
  clean(lone);
  assert.ok(lone.sleep.startsWith("M200 ") && lone.sleep.includes("L300 "));
  const none = tidePlan(week(() => blank), 156, 150);
  assert.deepStrictEqual([none.work, none.study, none.sleep, none.crestLine, none.troughLine], ["", "", "", "", ""]);
});

test("one scale both ways: 8 hours is as tall above as below, and a 16 hour day shrinks both", () => {
  const even = tidePlan(week(() => ({ study: 0, work: 8 })), 156, 150);
  assert.strictEqual(even.crest[0], -even.trough[0]);
  const long = tidePlan(week((i) => (i === 1 ? { study: 4, work: 12 } : {})), 156, 150);
  clean(long);
  assert.strictEqual(long.px, 156 / 16);
  assert.strictEqual(tidePlan(week(), 156, 150, [day({ work: 20 })]).px, 156 / 21);
});

test("the words for a day leave out what wasn't logged", () => {
  assert.strictEqual(tideWords(day({ sleep: 6 + 34 / 60, work: 7, study: 0.75 }, 2)), "Mon 21 Dec: slept 6 h 34 min, worked 7 h, studied 45 min, mood 3 of 5.");
  assert.strictEqual(tideWords(day({ ...blank, rest: true })), "Sat 19 Dec: rest day.");
});

const STORY = { days: week(), before: week(() => blank), sleep_target: 8, beats: [{ id: "mood", date: "2026-12-19", label: "Best mood" }] };

test("toggles only for what is on, and a module switched off takes its half with it", () => {
  const all = renderTide(STORY, { wide: true }, ["sleep", "study", "work"]);
  assert.strictEqual(all.match(/data-only="/g).length, 4);
  assert.ok(all.includes("8 h planned") && all.includes("height: 440px"));
  assert.ok(!all.includes(">Mood</span>"), "the word steps aside for the first day's name");
  const noSleep = renderTide({ ...STORY, sleep_target: null, days: week(() => ({ sleep: null })) }, { wide: true }, ["work"]);
  assert.ok(noSleep.includes("height: 290px") && !noSleep.includes("planned") && !noSleep.includes('data-only="sleep"'));
  const noMoods = renderTide({ ...STORY, days: week(() => ({ mood: null })), beats: [] }, { wide: true }, ["sleep", "study", "work"]);
  assert.ok(noMoods.includes("height: 386px") && !noMoods.includes('data-only="mood"'));
});

test("nothing logged says so and links to a module", () => {
  const html = renderTide({ ...STORY, days: week(() => blank), beats: [] }, { wide: false }, ["sleep"]);
  assert.ok(html.includes("Log a few days and the week draws itself.") && html.includes('href="#/sleep"'));
});
