// The sleep wind-down: a heads-up 30 minutes before tonight's bedtime and a reminder at it,
// plus the minutes left for the header's countdown. Pure: the time is passed in, nothing is stored here.

export const WIND_DOWN_MIN = 30;
export const LATE_MIN = 10; // the bedtime reminder still comes if Compass opens up to 10 minutes late
const MIN_MS = 60_000;

const pad = (n) => String(n).padStart(2, "0");
const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const minutesOf = (time) => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
};

// The next bedtime after `now` minus the late grace, as { at, night }: a 00:30 bedtime is
// the evening before's night, so "night" is the date the evening started on.
function nextBedtime(bedtime, now) {
  const min = minutesOf(bedtime);
  for (const offset of [0, 1]) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, Math.floor(min / 60), min % 60);
    if ((at.getTime() - now.getTime()) / MIN_MS > -LATE_MIN) {
      const evening = new Date(at.getFullYear(), at.getMonth(), at.getDate() - (min < 12 * 60 ? 1 : 0));
      return { at, night: dateKey(evening) };
    }
  }
  return null;
}

// Minutes until tonight's bedtime while winding down (1 to 30), or null outside that window.
export function windDownLeft(bedtime, now) {
  const next = bedtime && nextBedtime(bedtime, now);
  if (!next) return null;
  const left = Math.ceil((next.at.getTime() - now.getTime()) / MIN_MS);
  return left > 0 && left <= WIND_DOWN_MIN ? left : null;
}

// The reminder due at `now` (a Date, local time), or null.
// schedule: the sleep schedule; bedtime: tonight's bedtime (moved earlier after short nights);
// fired: keys of reminders already shown, so each one comes once. "<night>:bed" in fired
// (tapping Going to bed) stops both.
// Returns { key, title, text }; key is "<night>:soon" or "<night>:bed".
export function dueWindDown(schedule, bedtime, now, fired = []) {
  if (!schedule || schedule.wind_down === false || !bedtime) return null;
  const next = nextBedtime(bedtime, now);
  if (!next || fired.includes(`${next.night}:bed`)) return null;

  const left = (next.at.getTime() - now.getTime()) / MIN_MS;
  if (left <= 0) {
    return { key: `${next.night}:bed`, title: "Time for bed", text: `It's ${bedtime}, your bedtime tonight.` };
  }
  if (left <= WIND_DOWN_MIN && !fired.includes(`${next.night}:soon`)) {
    const mins = Math.ceil(left);
    return {
      key: `${next.night}:soon`,
      title: "Time to wind down",
      text: `Bed at ${bedtime}, in ${mins} minute${mins === 1 ? "" : "s"}. Screens away, lights low.`,
    };
  }
  return null;
}

// The fired key for a Going to bed tap at `now`: it stops tonight's reminders. Tonight is the
// evening the tap belongs to (before noon, the one before).
export function wentToBedKey(now) {
  const evening = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (now.getHours() < 12 ? 1 : 0));
  return `${dateKey(evening)}:bed`;
}
