// How a time of day is written: 24-hour ("21:30") or 12-hour ("9:30 PM"), as picked in Settings.
// Times are kept, sent and compared as "HH:MM" everywhere; only what is shown, or typed in a box, comes through here.

let twelve = false;

export const setClock = (clock) => { twelve = clock === "12h"; };
export const isTwelve = () => twelve;

const two = (n) => String(n).padStart(2, "0");
const half = (hour) => (hour % 24 < 12 ? "AM" : "PM");

// "21:30" -> "9:30 PM". Anything that isn't a time comes back as it was.
export function showTime(time) {
  const m = twelve && /^(\d{1,2}):(\d\d)$/.exec(time ?? "");
  return m ? `${m[1] % 12 || 12}:${m[2]} ${half(Number(m[1]))}` : time;
}

// Every time in a sentence.
export const showTimes = (text) => (twelve && text ? text.replace(/\b(?:[01]?\d|2[0-3]):[0-5]\d\b(?! [AP]M)/g, showTime) : text);

// The hour of an axis or a dial: 21 -> "21" or "9 PM".
export const showHour = (hour) => (twelve ? `${hour % 12 || 12} ${half(hour)}` : two(hour));

// "HH:MM" from what was typed ("9", "9:05", "905", "21.30", "9 pm", "9:05 PM"), or null.
export function readTime(text) {
  const m = /^(\d{1,2})(?:[:.]?(\d{2}))?\s*(?:([ap])\.?m?\.?)?$/i.exec(String(text ?? "").trim());
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = Number(m[2] || 0);
  if (m[3]) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (m[3].toLowerCase() === "p" ? 12 : 0);
  }
  return hour > 23 || minute > 59 ? null : `${two(hour)}:${two(minute)}`;
}

// A time box's time as "HH:MM"; what can't be read comes back as it was typed.
export const timeIn = (box) => readTime(box.value) ?? box.value.trim();
export const putTime = (box, time) => { box.value = showTime(time); };

// A time box as HTML, made ready for a 12-hour time: longer, with letters on a phone's keyboard.
export function timeBox(html) {
  if (!twelve) return html;
  return html.replace(/ value="(\d\d:\d\d)"/, (_, time) => ` value="${showTime(time)}"`)
    .replace(/ placeholder="([^"]*)"/, (_, words) => ` placeholder="${words === "--:--" ? "--:-- --" : showTime(words)}"`)
    .replace(/ inputmode="numeric"/, "").replace(/ maxlength="5"/, ' maxlength="8"').replace(/ pattern="[^"]*"/, "");
}
