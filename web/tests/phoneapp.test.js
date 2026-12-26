import test from "node:test";
import assert from "node:assert";
import { keepReminders, planReminders } from "../js/phoneapp.js";

const at = (day, h, m, s = 0) => new Date(2026, 11, day, h, m, s).getTime(); // 7 December 2026 is a Monday
const settings = {
  modules: ["sleep", "work"], shields: [], clock: "24h",
  work: { schedule: { days: [0, 1, 2, 3, 4], start: "09:00", end: "17:00" } },
  sleep_schedule: { bedtime: "22:30", wake_time: "06:30", wind_down: true },
};
const times = (list, tag) => list.filter((one) => one.tag === tag).map((one) => one.at);

test("two weeks of reminders, each at its own minute", () => {
  const list = planReminders({ settings }, at(7, 10, 0, 20));
  const beds = times(list, "compass-wind-down");
  const stops = times(list, "compass-work-stop");
  assert.deepStrictEqual(beds.slice(0, 3), ["2026-12-07T22:00:00", "2026-12-07T22:30:00", "2026-12-08T22:00:00"]);
  assert.deepStrictEqual(stops.slice(0, 2), ["2026-12-07T16:45:00", "2026-12-07T17:00:00"]);
  assert.strictEqual(beds.length, 28);
  assert.strictEqual(stops.length, 20); // ten work days, no weekends
  assert.match(list.find((one) => one.tag === "compass-wind-down").text, /in 30 minutes/);
});

test("a bedtime moved for tonight counts only tonight, also when planned in the morning", () => {
  const beds = times(planReminders({ settings, tonight: { date: "2026-12-07", time: "21:50" } }, at(7, 9, 0)), "compass-wind-down");
  assert.deepStrictEqual(beds.slice(0, 4), ["2026-12-07T21:20:00", "2026-12-07T21:50:00", "2026-12-08T22:00:00", "2026-12-08T22:30:00"]);
});

test("a bedtime after midnight belongs to the evening before", () => {
  const late = { ...settings, sleep_schedule: { ...settings.sleep_schedule, bedtime: "00:30" } };
  const beds = times(planReminders({ settings: late, tonight: { date: "2026-12-07", time: "00:10" } }, at(7, 20, 0)), "compass-wind-down");
  assert.deepStrictEqual(beds.slice(0, 3), ["2026-12-07T23:40:00", "2026-12-08T00:10:00", "2026-12-09T00:00:00"]);
});

test("Going to bed, a reminder already shown, and areas or reminders turned off", () => {
  const beds = times(planReminders({ settings, bedFired: ["2026-12-07:bed"] }, at(7, 21, 0)), "compass-wind-down");
  assert.strictEqual(beds[0], "2026-12-08T22:00:00");
  const stops = times(planReminders({ settings, stopFired: ["2026-12-07:soon"] }, at(7, 16, 50)), "compass-work-stop");
  assert.strictEqual(stops[0], "2026-12-07T17:00:00");
  assert.deepStrictEqual(planReminders({ settings: { ...settings, modules: ["study"] } }, at(7, 9, 0)), []);
  const off = { ...settings, work: { ...settings.work, stop_reminder: false }, sleep_schedule: { ...settings.sleep_schedule, wind_down: false } };
  assert.deepStrictEqual(planReminders({ settings: off }, at(7, 9, 0)), []);
});

test("the running timer's end, to the second; a paused one has none", () => {
  const study = { ...settings, modules: ["study"] };
  const [one] = planReminders({ settings: study, timer: { phase: "focus", endsAt: at(7, 9, 25, 7) } }, at(7, 9, 0));
  assert.deepStrictEqual([one.at, one.title], ["2026-12-07T09:25:07", "Session done"]);
  assert.deepStrictEqual(planReminders({ settings: study, timer: { phase: "focus", endsAt: null } }, at(7, 9, 0)), []);
});

test("the app gets a new list only when something changed", (t) => {
  const got = [];
  globalThis.CompassApp = { setReminders: (json) => got.push(JSON.parse(json)) };
  t.after(() => { delete globalThis.CompassApp; });
  keepReminders({ settings }, at(7, 9, 0), (text) => text.replace("22:30", "10:30 PM"));
  keepReminders({ settings }, at(7, 9, 1));
  assert.strictEqual(got.length, 1);
  assert.ok(got[0].some((one) => one.text.includes("10:30 PM")));
  keepReminders({ settings, bedFired: ["2026-12-07:bed"] }, at(7, 9, 2));
  assert.strictEqual(got.length, 2);
  assert.ok(got[0].length < 200);
});
