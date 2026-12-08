// Tests for winddown.js, run with: node --test web/tests/*.test.js
import test from "node:test";
import assert from "node:assert";
import { dueWindDown, windDownLeft, wentToBedKey } from "../js/winddown.js";

const SCHEDULE = { bedtime: "22:30", wake_time: "06:30", wind_down: true };
// Months are 0-based in Date.
const at = (day, h, m) => new Date(2026, 11, day, h, m);

test("nothing outside the 30 minutes before bedtime and the 10 after", () => {
  assert.strictEqual(dueWindDown(SCHEDULE, "22:30", at(7, 21, 59)), null);
  assert.strictEqual(dueWindDown(SCHEDULE, "22:30", at(7, 22, 40)), null);
  assert.strictEqual(dueWindDown(SCHEDULE, "22:30", at(7, 12, 0)), null);
});

test("a heads-up 30 minutes before, counting the minutes left", () => {
  assert.deepStrictEqual(dueWindDown(SCHEDULE, "22:30", at(7, 22, 0)), {
    key: "2026-12-07:soon", title: "Time to wind down", text: "Bed at 22:30, in 30 minutes. Screens away, lights low.",
  });
  assert.match(dueWindDown(SCHEDULE, "22:30", at(7, 22, 29)).text, /in 1 minute\./);
});

test("the bedtime reminder at bedtime and up to 10 minutes late", () => {
  assert.strictEqual(dueWindDown(SCHEDULE, "22:30", at(7, 22, 30)).key, "2026-12-07:bed");
  assert.strictEqual(dueWindDown(SCHEDULE, "22:30", at(7, 22, 39)).title, "Time for bed");
});

test("each reminder comes once, and Going to bed stops both", () => {
  assert.strictEqual(dueWindDown(SCHEDULE, "22:30", at(7, 22, 10), ["2026-12-07:soon"]), null);
  assert.strictEqual(dueWindDown(SCHEDULE, "22:30", at(7, 22, 31), ["2026-12-07:bed"]), null);
  assert.strictEqual(dueWindDown(SCHEDULE, "22:30", at(7, 22, 10), [wentToBedKey(at(7, 22, 5))]), null);
});

test("tonight's moved bedtime is the one counted to", () => {
  assert.strictEqual(dueWindDown(SCHEDULE, "21:45", at(7, 21, 15)).text, "Bed at 21:45, in 30 minutes. Screens away, lights low.");
});

test("a bedtime after midnight belongs to the evening before", () => {
  const late = { ...SCHEDULE, bedtime: "00:30" };
  assert.strictEqual(dueWindDown(late, "00:30", at(7, 0, 0)).key, "2026-12-06:soon");
  assert.strictEqual(dueWindDown(late, "00:30", at(6, 23, 0)), null);
  assert.strictEqual(dueWindDown(late, "00:30", at(7, 0, 5), [wentToBedKey(at(6, 23, 50))]), null);
  assert.strictEqual(wentToBedKey(at(7, 1, 0)), "2026-12-06:bed");
});

test("a bedtime just before midnight counts across it", () => {
  assert.strictEqual(windDownLeft("00:10", at(6, 23, 50)), 20);
  assert.strictEqual(dueWindDown({ ...SCHEDULE, bedtime: "00:10" }, "00:10", at(6, 23, 50)).key, "2026-12-06:soon");
});

test("off when switched off or with no schedule", () => {
  assert.strictEqual(dueWindDown({ ...SCHEDULE, wind_down: false }, "22:30", at(7, 22, 0)), null);
  assert.strictEqual(dueWindDown(null, "22:30", at(7, 22, 0)), null);
  assert.strictEqual(dueWindDown(SCHEDULE, null, at(7, 22, 0)), null);
});

test("the countdown runs only in the 30 minutes before bedtime", () => {
  assert.strictEqual(windDownLeft("22:30", at(7, 21, 59)), null);
  assert.strictEqual(windDownLeft("22:30", at(7, 22, 0)), 30);
  assert.strictEqual(windDownLeft("22:30", at(7, 22, 29)), 1);
  assert.strictEqual(windDownLeft("22:30", at(7, 22, 30)), null);
});
