// Tests for workstop.js, run with: node --test web/tests/*.test.js
import test from "node:test";
import assert from "node:assert";
import { dueStopReminder } from "../js/workstop.js";

const WEEK = { days: [0, 1, 2, 3, 4], start: "09:00", end: "17:00" };
const work = (schedule = WEEK, more = {}) => ({ schedule, hours_vary: false, stop_reminder: true, ...more });
// 2026-12-07 is a Monday; months are 0-based in Date.
const at = (day, h, m) => new Date(2026, 11, day, h, m);

test("nothing outside the 15 minutes before the end and the 10 after", () => {
  assert.strictEqual(dueStopReminder(work(), [], at(7, 16, 44)), null);
  assert.strictEqual(dueStopReminder(work(), [], at(7, 17, 10)), null);
  assert.strictEqual(dueStopReminder(work(), [], at(7, 12, 0)), null);
});

test("a heads-up 15 minutes before, counting the minutes left", () => {
  assert.deepStrictEqual(dueStopReminder(work(), [], at(7, 16, 45)), {
    key: "2026-12-07:soon", title: "Work ends soon", text: "Work ends at 17:00, in 15 minutes. Time to wrap up.",
  });
  assert.match(dueStopReminder(work(), [], at(7, 16, 59)).text, /in 1 minute\./);
});

test("the end reminder at the end time and up to 10 minutes late", () => {
  assert.strictEqual(dueStopReminder(work(), [], at(7, 17, 0)).key, "2026-12-07:end");
  assert.strictEqual(dueStopReminder(work(), [], at(7, 17, 9)).title, "Time to stop work");
});

test("each reminder comes once, and no heads-up after the end one", () => {
  assert.strictEqual(dueStopReminder(work(), [], at(7, 16, 50), ["2026-12-07:soon"]), null);
  assert.strictEqual(dueStopReminder(work(), [], at(7, 17, 2), ["2026-12-07:end"]), null);
  assert.strictEqual(dueStopReminder(work(), [], at(7, 17, 0), ["2026-12-07:soon"]).key, "2026-12-07:end");
});

test("only on work days, and not on a paused day", () => {
  assert.strictEqual(dueStopReminder(work(), [], at(6, 17, 0)), null); // Sunday
  assert.strictEqual(dueStopReminder(work(), [{ start: "2026-12-07", end: "2026-12-11" }], at(7, 17, 0)), null);
});

test("off when switched off, with varying hours, or with no schedule", () => {
  assert.strictEqual(dueStopReminder(work(WEEK, { stop_reminder: false }), [], at(7, 17, 0)), null);
  assert.strictEqual(dueStopReminder(work(null, { hours_vary: true }), [], at(7, 17, 0)), null);
  assert.strictEqual(dueStopReminder(work(null), [], at(7, 17, 0)), null);
  assert.strictEqual(dueStopReminder(null, [], at(7, 17, 0)), null);
});

test("an old profile without the switch gets the reminder", () => {
  assert.strictEqual(dueStopReminder({ schedule: WEEK }, [], at(7, 17, 0)).key, "2026-12-07:end");
});

test("a night shift ends the next morning and belongs to the day it started", () => {
  const night = work({ days: [4], start: "22:00", end: "06:00" }); // Friday nights
  assert.strictEqual(dueStopReminder(night, [], at(12, 6, 0)).key, "2026-12-11:end"); // Saturday morning
  assert.strictEqual(dueStopReminder(night, [], at(11, 6, 0)), null); // Friday morning: Thursday wasn't worked
});

test("a heads-up for an end just after midnight comes the evening before", () => {
  const late = work({ days: [0], start: "16:00", end: "00:10" });
  assert.strictEqual(dueStopReminder(late, [], at(7, 23, 55)).key, "2026-12-07:soon");
  assert.strictEqual(dueStopReminder(late, [], at(8, 0, 10)).key, "2026-12-07:end");
});
