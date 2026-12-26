// The Insights page's tide: work and study rise above one horizon, the night before lies below it,
// both in the same hours to the same scale. tidePlan shapes them without a browser; renderTide draws
// them. story: GET /api/insights's story; modules: the ids that are on. view: { wide, pick (a day),
// only (one module), before (the week before) }, what the page remembers for one visit.

import { durationText, escapeHtml, formatNumber, titled } from "./render.js";

import { shortDate } from "./dates.js";
import { icon } from "./icons.js";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// days: story.days (7). x is in a viewBox of 700, 100 a day; the horizon is y 0, up is negative.
// scale: other days to fit at the same scale (the week before, the planned night).
export function tidePlan(days, up, down, scale = []) {
  const effortOf = (d) => (d.work === null && d.study === null ? null : (d.work || 0) + (d.study || 0));
  const effort = days.map(effortOf);
  const most = (list) => Math.max(1, ...list.map((v) => v ?? 0));
  const all = [...days, ...scale];
  const px = Math.min(up / most(all.map(effortOf)), down / most(all.map((d) => d.sleep)), 18); // one scale both ways
  // One shape per run of logged days. Flat at every day, so a peak is always a real day.
  const runsOf = (list) => list.reduce((runs, v, i) => {
    if (v !== null) (i && list[i - 1] !== null ? runs.at(-1) : (runs.push([]), runs.at(-1))).push(i);
    return runs;
  }, []);
  const edge = (run, y, dir) => run.map((i, n) => {
    const x = 50 + i * 100, before = x - 50 * dir;
    return n ? `C${before} ${y[run[n - 1]]} ${before} ${y[i]} ${x} ${y[i]}` : `${before} ${y[i]}L${x} ${y[i]}`;
  }).join("") + `L${50 + run.at(-1) * 100 + 50 * dir} ${y[run.at(-1)]}`;
  const wave = (low, high) => runsOf(high).map((run) => `M${edge(run, high, 1)}L${edge([...run].reverse(), low, -1)}Z`).join("");
  // The open edge alone: drawn again at 1/4, 1/2 and 3/4 of its height it gives the sea chart's contour lines.
  const shore = (y) => runsOf(y).map((run) => `M${edge(run, y, 1)}`).join("");
  const zero = days.map(() => 0);
  const work = days.map((d, i) => (effort[i] === null ? null : -(d.work || 0) * px));
  const crest = effort.map((e) => (e === null ? null : -e * px));
  const trough = days.map((d) => (d.sleep === null ? null : d.sleep * px));
  return { px, crest, trough, work: wave(zero, work), study: wave(work, crest), sleep: wave(zero, trough),
    crestLine: shore(crest), troughLine: shore(trough) };
}

const weekday = (date) => DAYS[new Date(`${date}T00:00`).getDay()];
const dayName = (date) => `${weekday(date).slice(0, 3)} ${shortDate(date).replace(/ \d{4}$/, "")}`;
const hours = (h) => durationText(Math.round(h * 60));
const round = (n) => Math.round(n * 100) / 100;
const total = (days, field) => days.reduce((sum, d) => sum + (d[field] || 0), 0);

// The line under the drawing for a day: what was logged, and nothing for what wasn't.
export function tideWords(day) {
  const parts = [
    day.sleep !== null && `slept ${hours(day.sleep)}`,
    day.work !== null && `worked ${hours(day.work)}`,
    day.study !== null && `studied ${hours(day.study)}`,
    day.mood !== null && `mood ${day.mood} of 5`,
    day.rest && "rest day",
  ].filter(Boolean);
  return `${dayName(day.date)}: ${parts.join(", ") || "not logged"}.`;
}

// What "Week before" adds to the line: the same day a week earlier, or the whole week without a pick.
function beforeWords(story, view, modules) {
  const effortOn = modules.includes("work") || modules.includes("study");
  const days = view.pick === null || view.pick === undefined ? story.before : [story.before[view.pick]];
  const sleep = view.only === "sleep" || !effortOn;
  const fields = sleep ? ["sleep"] : ["work", "study"];
  if (!days.some((d) => fields.some((f) => d[f] !== null))) return "The week before: not logged.";
  const sum = fields.reduce((n, f) => n + total(days, f), 0);
  return `The week before: ${hours(sum)}${sleep ? " of sleep" : ""}.`;
}

const ICONS = { sleep: "sleep", study: "study", work: "work", mood: "mood" };
const NAMES = { sleep: "Sleep", study: "Study", work: "Work", mood: "Mood" };
const BEAT_PLACES = ["night", "day", "mood"];

export function renderTide(story, view, modules) {
  const { days, before, beats } = story;
  const sleepOn = modules.includes("sleep");
  const effortOn = modules.includes("work") || modules.includes("study");
  const moodOn = days.some((d) => d.mood !== null);
  const up = effortOn ? (view.wide ? 156 : 124) : 0;
  const down = sleepOn ? (view.wide ? 150 : 120) : 0;
  const horizon = (moodOn ? 78 : 24) + up;
  const height = horizon + down + 30 + 26; // 30 for a night's name, 26 for the days
  const extra = [...(view.before ? before : []), { sleep: story.sleep_target, work: null, study: null }];
  const plan = tidePlan(days, up || 156, down || 150, extra);
  const x = (i) => ((i + 0.5) / 7) * 100; // % of the drawing
  const moodY = (mood) => 30 + (5 - mood) * 6;
  const pick = view.pick ?? null;
  const logged = days.some((d) => d.sleep !== null || d.work !== null || d.study !== null || d.mood !== null);

  const at = `translate(0 ${horizon})`;
  const fill = (kind, d) => (d ? `<path class="tide-fill is-${kind}" data-of="${kind}" transform="${at}" d="${d}"/>` : "");
  const contours = (kind, d) => (d ? [0.25, 0.5, 0.75, 1].map((k) => `<path class="tide-contour" data-of="${kind}" transform="${at} scale(1 ${k})" d="${d}"/>`).join("") : "");
  let earlier = "";
  if (view.before) {
    const old = tidePlan(before, up || 156, down || 150, [...days, extra.at(-1)]);
    earlier = [old.crestLine, old.troughLine].map((d) => (d ? `<path class="tide-before" transform="${at}" d="${d}"/>` : "")).join("");
  }
  const target = sleepOn && story.sleep_target ? round(horizon + story.sleep_target * plan.px) : null;
  const moodLine = days.map((d, i) => (d.mood === null ? "" : `${i && days[i - 1].mood !== null ? "L" : "M"}${50 + i * 100} ${moodY(d.mood)}`)).join("");
  const dots = days.map((d, i) => (d.mood === null ? "" : `<span class="tide-dot" data-of="mood" aria-hidden="true" style="left: ${round(x(i))}%; top: ${moodY(d.mood)}px"></span>`)).join("");

  // Three names at three heights, so they can't meet: a night's under the water, a day's over its
  // crest, a mood's over its dot.
  const top = (beat, i) => {
    if (beat.id === "night") return horizon + Math.max(0, ...[i - 1, i, i + 1].map((j) => plan.trough[j] ?? 0)) + 4;
    if (beat.id === "day") return horizon + plan.crest[i] - 22;
    return moodY(days[i].mood) - 26;
  };
  const named = beats.map((beat) => ({ ...beat, i: days.findIndex((d) => d.date === beat.date) }))
    .filter((beat) => beat.i >= 0 && BEAT_PLACES.includes(beat.id));
  const names = named.map((beat) => `<button type="button" class="tide-beat" data-beat="${beat.i}" data-edge="${beat.i === 0 ? "start" : beat.i === 6 ? "end" : "middle"}"
        aria-hidden="true" tabindex="-1" aria-pressed="${pick === beat.i}" style="left: ${round(x(beat.i))}%; top: ${round(top(beat, beat.i))}px">${escapeHtml(beat.label)}</button>`).join("");

  const todayDate = days.at(-1).date;
  const stop = view.stop ?? pick ?? 6;
  const columns = days.map((d, i) => `<button type="button" class="tide-day" data-tide-day="${i}" aria-pressed="${pick === i}" tabindex="${i === stop ? 0 : -1}"
        aria-label="${escapeHtml(tideWords(d))}"${d.date === todayDate ? " data-today" : ""}>${d.date === todayDate ? "Today" : weekday(d.date).slice(0, 3)}</button>`).join("");

  const effortName = modules.includes("work") && modules.includes("study") ? "Work and study" : modules.includes("work") ? "Work" : "Study";
  const moodWord = moodOn && !named.some((b) => b.id === "mood" && b.i === 0);
  const words = `${moodWord ? `<span class="tide-word" style="top: 8px">Mood</span>` : ""}
        ${effortOn ? `<span class="tide-word" style="top: ${horizon - 6}px" data-over>${effortName}</span>` : ""}
        ${sleepOn ? `<span class="tide-word" style="top: ${horizon + 6}px">Sleep</span>` : ""}
        ${target ? `<span class="tide-planned" style="top: ${target - 4}px">${formatNumber(story.sleep_target)} h planned</span>` : ""}`;

  const toggles = [...["sleep", "study", "work"].filter((id) => modules.includes(id)), ...(moodOn ? ["mood"] : [])]
    .map((id) => `<button type="button" class="tag-toggle" data-only="${id}" aria-pressed="${view.only === id}">${icon(ICONS[id])}<span class="tide-key is-${id}" aria-hidden="true"></span>${NAMES[id]}</button>`).join("");
  const first = ["sleep", "study", "work"].find((id) => modules.includes(id));
  const empty = logged ? "" : `<p class="tide-empty">Log a few days and the week draws itself.${first ? ` <a href="#/${first}">Go to ${NAMES[first]}</a>` : ""}</p>`;
  const said = [pick === null ? "" : tideWords(days[pick]), view.before ? beforeWords(story, view, modules) : ""].filter(Boolean).join(" ");

  return `<section class="panel stage-drawing module-tide" data-part="tide" aria-labelledby="module-tide-title">
    <div class="panel-head"><h2 id="module-tide-title">${titled("wave", "Your week")}</h2>
      <div class="tide-toggles">${toggles}<button type="button" class="tag-toggle tide-week-before" data-before aria-pressed="${Boolean(view.before)}">Week before</button></div></div>
    <div class="tide" style="height: ${height}px"${view.only ? ` data-only="${view.only}"` : ""}>
      <div class="tide-days" role="group" aria-label="Your week, day by day">${columns}</div>
      <svg aria-hidden="true" viewBox="0 0 700 ${height}" preserveAspectRatio="none">
        ${fill("work", plan.work)}${fill("study", plan.study)}${fill("sleep", plan.sleep)}
        ${contours("effort", plan.crestLine)}${contours("sleep", plan.troughLine)}
        <path class="tide-horizon" d="M0 ${horizon}H700"/>
        ${target ? `<path class="tide-target" d="M0 ${target}H700"/>` : ""}
        ${earlier}
        ${moodLine ? `<path class="tide-mood" data-of="mood" d="${moodLine}"/>` : ""}
      </svg>
      ${dots}${words}${names}${empty}
    </div>
    <p class="drawing-said" role="status">${escapeHtml(said)}</p>
  </section>`;
}

// The tide's taps and keys. page() gives { story, modules, view }, or null while another page shows.
export function bindTide(root, page) {
  const find = (selector) => root.querySelector(selector);
  const redraw = (focus) => {
    const { story, modules, view } = page();
    find('[data-part="tide"]').outerHTML = renderTide(story, view, modules);
    for (const beat of root.querySelectorAll(".story-beat")) beat.setAttribute("aria-pressed", String(Number(beat.dataset.beat) === view.pick));
    if (focus) find(focus)?.focus({ preventScroll: true });
  };
  root.addEventListener("click", (event) => {
    const target = event.target.closest("[data-tide-day], [data-beat], [data-only].tag-toggle, [data-before]");
    if (!target || !page()) return;
    const { view } = page();
    const { tideDay, beat, only } = target.dataset;
    if (tideDay !== undefined) {
      view.stop = Number(tideDay);
      view.pick = view.pick === view.stop ? null : view.stop;
      return redraw(`[data-tide-day="${tideDay}"]`);
    }
    if (beat !== undefined) {
      view.pick = view.stop = Number(beat);
      return redraw(target.matches(".story-beat") ? null : `[data-tide-day="${beat}"]`);
    }
    if (only !== undefined) {
      view.only = view.only === only ? null : only;
      return redraw(`.tag-toggle[data-only="${only}"]`);
    }
    view.before = !view.before;
    redraw("[data-before]");
  });
  // The days are one Tab stop: Left and Right walk them, Home and End jump, Escape lets the pick go.
  root.addEventListener("keydown", (event) => {
    const day = event.target.closest?.("[data-tide-day]");
    if (!day || !page()) return;
    const at = Number(day.dataset.tideDay);
    if (event.key === "Escape") {
      page().view.pick = null;
      return redraw(`[data-tide-day="${at}"]`);
    }
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: 6 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const next = find(`[data-tide-day="${Math.max(0, Math.min(6, to))}"]`);
    for (const one of root.querySelectorAll("[data-tide-day]")) one.tabIndex = one === next ? 0 : -1;
    page().view.stop = Number(next.dataset.tideDay);
    next.focus();
  });
  return { redraw };
}
