// The Work stop-time reminder: a heads-up 15 minutes before the work schedule's end time,
// and one at it, on work days only. Pure: the time is passed in, nothing is stored here.

export const HEADS_UP_MIN = 15;
export const LATE_MIN = 10; // the end reminder still comes if Compass opens up to 10 minutes late
const MIN_MS = 60_000;

const pad = (n) => String(n).padStart(2, "0");
const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const weekday = (d) => (d.getDay() + 6) % 7; // 0 = Monday, like the server
const minutesOf = (time) => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};

function shielded(key, shields) {
  return (shields || []).some((s) => s.start <= key && key <= s.end);
}

// The reminder due at `now` (a Date, local time), or null.
// work: the work profile; shields: holiday or exam pauses (no reminder on those days);
// fired: keys of reminders already shown, so each one comes once.
// Returns { key, title, text }; key is "<work day>:soon" or "<work day>:end".
export function dueStopReminder(work, shields, now, fired = []) {
  const schedule = work && work.schedule;
  if (!schedule || work.hours_vary || work.stop_reminder === false) return null;
  const endMin = minutesOf(schedule.end);
  const overnight = endMin < minutesOf(schedule.start); // e.g. 22:00 to 06:00 ends the next day

  // The end time today and tomorrow: the heads-up for a 00:10 end comes the evening before.
  for (const offset of [0, 1]) {
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, Math.floor(endMin / 60), endMin % 60);
    const workDay = new Date(end.getFullYear(), end.getMonth(), end.getDate() - (overnight ? 1 : 0));
    if (!schedule.days.includes(weekday(workDay))) continue;
    const day = dateKey(workDay);
    if (shielded(day, shields)) continue;

    const left = (end.getTime() - now.getTime()) / MIN_MS;
    if (left <= 0 && left > -LATE_MIN && !fired.includes(`${day}:end`)) {
      return { key: `${day}:end`, title: "Time to stop work", text: `Your work day ended at ${schedule.end}. Time to stop.` };
    }
    if (left > 0 && left <= HEADS_UP_MIN && !fired.includes(`${day}:soon`) && !fired.includes(`${day}:end`)) {
      const mins = Math.ceil(left);
      return {
        key: `${day}:soon`,
        title: "Work ends soon",
        text: `Work ends at ${schedule.end}, in ${mins} minute${mins === 1 ? "" : "s"}. Time to wrap up.`,
      };
    }
  }
  return null;
}
