// The Work page's seam: each project is one vein that runs through the week, swelling on the days it
// got. seamPlan places the veins without a browser; renderSeam draws them. weeks: area.project_weeks
// and clients: area.clients from the dashboard. view: { wide, week (weeks back), pick, dayStop,
// rowStop }, what the page remembers for one visit.

import { durationText, escapeHtml, formatNumber, titled } from "./render.js";

import { shortDate } from "./dates.js";
import { icon } from "./icons.js";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// weeks[n]: one week of project_weeks. veins: bottom first. x is in a viewBox of 700 by height, 100 a day.
export function seamPlan(week, height) {
  const top = 26, half = 24, gap = 2;                          // half: half a day's level part
  const hours = Math.max(8, 2 * Math.ceil(Math.max(0, ...week.days.map((d) => d.minutes ?? 0)) / 120));
  const px = (minutes) => (minutes / 60 / hours) * (height - top);
  const past = week.days.filter((d) => !d.ahead).length;
  const base = Array(past).fill(height);                       // where the next vein starts, day by day
  const veins = week.veins.map((vein) => {
    const pts = base.map((from, i) => {
      const thick = px(vein.minutes[i] || 0), low = from - (thick && from < height ? gap : 0);
      base[i] = low - thick;
      return { x: 50 + i * 100, low, high: low - thick };
    });
    // Level across each day, then a soft S to the next.
    const edge = (list, key, dir) => list.map((p, i) => {
      const a = p.x - half * dir, b = p.x + half * dir, prev = list[i - 1];
      const from = prev && prev.x + half * dir, mid = prev && (from + a) / 2;
      return `${prev ? `C${mid} ${prev[key]} ${mid} ${p[key]} ` : i || key === "low" ? "L" : "M"}${a} ${p[key]}L${b} ${p[key]}`;
    }).join("");
    return { ...vein, rim: pts.length ? edge(pts, "high", 1) : "", d: pts.length ? `${edge(pts, "high", 1)}${edge([...pts].reverse(), "low", -1)}Z` : "" };
  });
  return { veins, tops: base, hours, lineAt: (h) => height - px(h * 60) };
}

const weekday = (date) => DAYS[new Date(`${date}T00:00`).getDay()];
export const dayName = (date) => `${weekday(date).slice(0, 3)} ${shortDate(date).replace(/ \d{4}$/, "")}`;
const hoursShort = (minutes) => `${formatNumber(Math.round(minutes / 6) / 10)} h`;
const round = (n) => Math.round(n * 100) / 100;

// The line under the drawing for a day: everything that day held, biggest first.
export function dayWords(week, i) {
  const day = week.days[i];
  if (day.ahead) return `${dayName(day.date)}: still ahead.`;
  const rest = day.rest ? " Rest day." : "";
  if (day.minutes === null) return `${dayName(day.date)}: not logged.${rest}`;
  // With no projects at all, the one vein "Work" would only say the day's hours again.
  const parts = week.veins.filter((v) => v.minutes[i] > 0 && v.name !== "Work")
    .sort((a, b) => b.minutes[i] - a.minutes[i])
    .map((v) => `${v.kind === "none" ? "no project" : v.name} ${durationText(v.minutes[i])}`);
  const late = day.late ? ` Finished late, at ${day.late}.` : "";
  return `${dayName(day.date)}: ${durationText(day.minutes)}.${parts.length ? ` ${parts.join(", ")}.` : ""}${late}${rest}`;
}

export function veinWords(week, vein) {
  const worked = vein.minutes.filter((m) => m > 0).length;
  const most = vein.minutes.indexOf(Math.max(...vein.minutes));
  return `${vein.name}: ${durationText(vein.total)} on ${worked} ${worked === 1 ? "day" : "days"}, most on ${weekday(week.days[most].date)}.`;
}

// The week in view, and its place in the four the server sends.
export function weekShown(weeks, view) {
  const at = Math.max(0, weeks.length - 1 - (view.week || 0));
  return { week: weeks[at], at };
}

const logged = (week) => week.days.some((d) => d.minutes !== null);

export function renderSeam(weeks, clients, view, today) {
  if (!weeks) return "";
  const { week, at } = weekShown(weeks, view);
  const height = view.wide ? 220 : 180;
  const plan = seamPlan(week, height);
  const hasClients = Boolean(clients?.clients.length);
  const veinPick = view.pick?.vein !== undefined ? plan.veins.find((v) => v.id === view.pick.vein) : undefined;
  const dayPick = view.pick?.day;
  const todayAt = week.days.findIndex((d) => d.date === today);
  const dayStop = view.dayStop ?? dayPick ?? Math.max(0, todayAt);
  // Bottom up: five steps of blue; time on no project is bare parchment. A lone vein takes the second step.
  const tone = (vein, i) => (plan.veins.length === 1 ? "1" : vein.kind === "none" ? "none" : String(i));
  const state = (vein) => (!veinPick ? "" : vein === veinPick ? " data-lit" : " data-dim");

  const lines = [plan.hours, plan.hours / 2].map((h) => `<path class="seam-line" d="M0 ${round(plan.lineAt(h))}H700"/>`).join("");
  const paths = plan.veins.map((v, i) => (v.d ? `<path class="seam-vein" data-vein="${escapeHtml(v.id)}" data-at="${i}" data-tone="${tone(v, i)}"${state(v)} d="${v.d}"/>
          <path class="seam-rim" data-at="${i}"${state(v)} d="${v.rim}"/>` : "")).join("");
  const scale = [plan.hours, plan.hours / 2].map((h) => `<span class="seam-scale" aria-hidden="true" style="top: ${round(plan.lineAt(h))}px">${formatNumber(h)} h</span>`).join("");

  const days = week.days.map((d, i) => {
    const own = veinPick ? veinPick.minutes[i] : d.minutes;
    const said = d.ahead ? "" : d.rest && !own ? "Rest" : d.minutes === null ? "–" : hoursShort(own || 0);
    return `<button type="button" class="seam-day" data-day="${i}" aria-pressed="${dayPick === i}" tabindex="${i === dayStop ? 0 : -1}"
          aria-label="${escapeHtml(dayWords(week, i))}"${d.date === today ? " data-today" : ""}>
          <span class="seam-name">${weekday(d.date).slice(0, 3)}</span><span class="seam-hours">${said}</span>
        </button>`;
  }).join("");
  const moons = week.days.map((d, i) => (d.late
    ? `<span class="seam-moon" style="left: ${round(((i + 0.5) / 7) * 100)}%; top: ${round(plan.tops[i] - 24)}px">${icon("moon")}</span>` : "")).join("");

  const rows = [...plan.veins].reverse();
  const rowStop = rows.some((v) => v.id === view.rowStop) ? view.rowStop : veinPick?.id ?? rows[0]?.id;
  const list = !hasClients || rows.length === 0 ? "" : `<ul class="seam-list" aria-label="Work by project">${rows.map((v) => {
    const i = plan.veins.indexOf(v);
    const open = v === veinPick;
    const more = v.kind === "more";
    const names = more && open
      ? `<ul class="seam-more">${v.names.map((n) => `<li><span title="${escapeHtml(n.name)}">${escapeHtml(n.name)}</span><span>${durationText(n.total)}</span></li>`).join("")}</ul>` : "";
    return `<li><button type="button" class="seam-row" data-vein="${escapeHtml(v.id)}" data-at="${i}" data-tone="${tone(v, i)}" ${more ? "aria-expanded" : "aria-pressed"}="${open}" tabindex="${v.id === rowStop ? 0 : -1}">
          <span class="seam-bar" aria-hidden="true"></span><span class="seam-project" title="${escapeHtml(v.name)}">${escapeHtml(v.name)}</span><span>${durationText(v.total)}</span>
        </button>${names}</li>`;
  }).join("")}</ul>`;

  let line = "";
  const active = clients?.clients.some((c) => c.id === veinPick?.id && !c.archived);
  if (veinPick) {
    line = `<span>${escapeHtml(veinWords(week, veinPick))}</span>${veinPick.kind === "project" && active
      ? `<button type="button" class="btn btn-small" data-time-project="${escapeHtml(veinPick.id)}">${icon("focus")}Time this</button>` : ""}`;
  } else if (dayPick !== undefined && dayPick !== null) {
    line = `<span>${escapeHtml(dayWords(week, dayPick))}</span>`;
  } else if (!hasClients) {
    line = `<span>See it split by project.</span><button type="button" class="btn btn-small" data-client-edit="new">Add a project</button>`;
  } else if (week.minutes > 0 && week.veins.every((v) => v.kind === "none")) {
    line = `<span>Pick a project when you start the timer and it gets its own vein.</span>`;
  }

  const name = view.week === 1 ? "Last week" : view.week > 1 ? week.range : "This week";
  const earlier = weeks.slice(0, at).some(logged);
  const turn = (to, label, off) => `<button type="button" class="focus-icon-btn week-turn" data-week="${to}" aria-label="${label}"${off ? " disabled" : ""}>${icon(to)}</button>`;
  return `<section class="panel stage-drawing module-week" data-part="week" aria-labelledby="module-week-title">
    <div class="panel-head"><h2 id="module-week-title">${titled("modules", "Your week")}</h2>
      <div class="week-turns">${turn("back", "Earlier week", !earlier)}<span class="week-range">${escapeHtml(name)}</span>${turn("next", "Later week", at === weeks.length - 1)}</div></div>
    <div class="seam-layout"${view.wide ? " data-wide" : ""}${list ? "" : " data-alone"}>
      <div class="seam" style="height: ${height + 44}px">
        <div class="seam-days" role="group" aria-label="Work by day">${days}</div>
        <svg aria-hidden="true" viewBox="0 0 700 ${height}" preserveAspectRatio="none" style="height: ${height}px">
          <defs><linearGradient id="seam-lit" x1="0" y1="0" x2="0" y2="1"><stop class="seam-from" offset="0"/><stop class="seam-to" offset="1"/></linearGradient></defs>
          ${lines}<path class="seam-ground" d="M0 ${height - 0.5}H700"/>${paths}
        </svg>
        ${scale}${moons}
        ${logged(week) ? "" : `<p class="seam-empty">Nothing logged this week yet.</p>`}
      </div>
      ${list}
    </div>
    <p class="drawing-said" role="status">${line}</p>
  </section>`;
}
