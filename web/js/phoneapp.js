// The Android app around Compass (tools/android) gives the page window.CompassApp. This hands it the reminders for the
// next two weeks, so they ring while Compass is closed. In a browser there is no CompassApp and nothing here runs.

import { clockText } from "./timer.js";
import { dueWindDown, wentToBedKey } from "./winddown.js";
import { dueStopReminder } from "./workstop.js";

const MINUTE = 60_000;
const DAYS = 14;

export const phoneApp = () => globalThis.CompassApp ?? null;

const pad = (n) => String(n).padStart(2, "0");
const localTime = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const evening = (d) => wentToBedKey(d).split(":")[0];
const dayOf = (d) => localTime(d).slice(0, 10);

// Every reminder after `now` (ms), found by asking the page's own rules minute by minute: [{ at, title, text, tag }].
// tonight: { date, time }, a bedtime moved for that night only, or null. stopFired and bedFired: the keys already shown.
export function planReminders({ settings, tonight = null, timer, stopFired = [], bedFired = [] }, now) {
  const list = [];
  if (timer?.endsAt > now && ["focus", "break"].includes(timer.phase)) {
    list.push({ at: localTime(new Date(timer.endsAt)), tag: "compass-timer",
      ...(timer.phase === "break" ? { title: "Break over", text: `Your break ended at ${clockText(timer.endsAt)}.` }
        : { title: "Session done", text: `Your focus session ended at ${clockText(timer.endsAt)}.` }) });
  }
  const work = settings.modules.includes("work") && settings.work;
  const sleep = settings.modules.includes("sleep") && settings.sleep_schedule;
  const stops = [...stopFired];
  const beds = [...bedFired];
  const bedtime = (at) => (tonight && [evening(at), dayOf(at)].includes(tonight.date) ? tonight.time : sleep.bedtime);
  const first = (Math.floor(now / MINUTE) + 1) * MINUTE;
  for (let ms = first; (work || sleep) && ms < first + DAYS * 24 * 60 * MINUTE; ms += MINUTE) {
    const at = new Date(ms);
    const add = (due, fired, tag) => {
      if (!due) return;
      fired.push(due.key);
      list.push({ at: localTime(at), title: due.title, text: due.text, tag });
    };
    if (work) add(dueStopReminder(work, settings.shields, at, stops), stops, "compass-work-stop");
    if (sleep) add(dueWindDown(sleep, bedtime(at), at, beds), beds, "compass-wind-down");
  }
  return list;
}

let sent = "";

// Called every second; it only works the list out again when something it depends on changed, or on a new day.
export function keepReminders(from, now, words = (text) => text) {
  const app = phoneApp();
  if (!app || !from.settings) return;
  const { modules, work, shields, sleep_schedule: sleep, clock } = from.settings;
  const key = JSON.stringify([modules, work, shields, sleep, clock, from.tonight, from.stopFired, from.bedFired,
    from.timer?.phase, from.timer?.endsAt, new Date(now).toDateString()]);
  if (key === sent) return;
  sent = key;
  app.setReminders(JSON.stringify(planReminders(from, now).map((one) => ({ ...one, text: words(one.text) }))));
}
