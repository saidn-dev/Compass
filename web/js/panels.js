// The modules' own panels: Sleep's tonight, energy and year; Study's review, best hours and
// grades; Work's weekly outcomes, clients and projects, and balance. Like render.js, every function
// returns HTML text and all user text goes through escapeHtml. Clicks are in module-extras.js.
// Each panel is a <section data-part="..."> so a refresh can swap it on its own (app.js).

import {
  clockMinutes, dayLabel, durationText, escapeHtml, factRows, fold, formatNumber, hourBars, planHead, titled, yearGrid,
} from "./render.js";

import { addDays } from "./dates.js";
import { renderDial } from "./dial.js";
import { icon } from "./icons.js";
import { showTime, showTimes } from "./times.js";
import { renderSeam } from "./seam.js";
import { pickedTopic, renderSky, sameTopic, topicList } from "./sky.js";

const MAX_COURSES = 8;
const MAX_PARTS = 12;
const MAX_CLIENTS = 20;
const MAX_OUTCOMES = 3;

const count = (n, one, many = `${one}s`) => `${formatNumber(n)} ${n === 1 ? one : many}`;

// One panel. stat: a short figure beside the title (already escaped). lead: the page's one
// highlighted panel.
const TITLE_ICONS = {
  tonight: "moon", energy: "bolt", year: "nights", review: "repeat", hours: "clock", grades: "school",
  outcomes: "target", clients: "people", balance: "scales",
};

function panel(part, title, body, { stat = "", quiet = false, lead = false } = {}) {
  const heading = `<h2 id="module-${part}-title">${titled(TITLE_ICONS[part], title)}</h2>`;
  return `<section class="panel${quiet ? " panel-quiet" : ""}${lead ? " panel-lead" : ""} module-${part}" data-part="${part}" aria-labelledby="module-${part}-title">
    ${stat ? `<div class="panel-head">${heading}<p class="stat">${stat}</p></div>` : heading}
    ${body}
  </section>`;
}

const formError = (id) => `<p class="form-error" id="${id}" role="alert" hidden></p>`;

// The panels of one module's page, by place (see renderModulePage).
// dashboard: GET /api/dashboard; now: minutes since midnight, for the energy marker.
// day, settings: today's log and the settings, for the dial's night and tonight's plan.
// view: what a page's drawing remembers for one visit (sky.js, seam.js).
export function modulePanels(area, dashboard, now, day = {}, settings = {}, view = { wide: true }) {
  if (area.id === "sleep") {
    return { dial: sleepDial(area, now, day, settings.sleep_schedule), top: renderTonight(area) + renderEnergy(area.energy, now),
      main: "", end: renderNightYear(area.year) };
  }
  if (area.id === "study") {
    return {
      top: renderTopicCard(area.topic_map, area.review, view) + renderSky(area.topic_map, view),
      main: renderBestHours(area.best_hours),
      sideEnd: renderGrades(area.courses || []),
    };
  }
  return {
    top: renderOutcomes(area.week_plan) + renderSeam(area.project_weeks, area.clients, view, dashboard.date),
    main: renderClients(area.clients) + renderBalance(area.balance),
  };
}

// --- Sleep: energy ---

// How long until a clock time, going forward (0 when it is now).
const until = (now, time) => (clockMinutes(time) - now + 1440) % 1440;
const inside = (w, now) => until(now, w.end) > 0 && until(clockMinutes(w.start), w.end) >= until(now, w.end);

// "Peak until 12:00" inside a window, or "Dip from 14:00" for the next one today.
function energyNow(windows, now) {
  const current = windows.find((w) => inside(w, now));
  if (current) return `${current.label} until ${showTime(current.end)}`;
  const next = windows.find((w) => clockMinutes(w.start) > now);
  return next ? `${next.label} from ${showTime(next.start)}` : "";
}

// The day on the dial. Without a schedule the log asks for hours, so there is no moon or sun to move.
function sleepDial(area, now, day, schedule) {
  const usual = area.usual_times || {};
  const night = { bedtime: day.bedtime, wake_time: day.wake_time, hours: day.sleep_hours };
  return `<div class="stage-centre">${renderDial({ night, now, windows: area.energy?.windows, movable: Boolean(schedule),
    rest: { bedtime: usual.bedtime?.time ?? schedule?.bedtime, wake_time: usual.wake_time?.time ?? schedule?.wake_time },
    tonight: schedule && area.tonight ? { bedtime: area.tonight.bedtime, wake_time: schedule.wake_time } : null })}</div>`;
}

// Today's likely peak, dip, second peak and wind-down in words and times. The dial beside it draws them,
// so each mark here is a piece of the dial's own line.
export function renderEnergy(energy, now) {
  if (!energy) return "";
  const rows = energy.windows.map((w) => `<li data-window="${escapeHtml(w.id)}"${inside(w, now) ? " data-now" : ""}>
        <span class="energy-mark" aria-hidden="true"></span>
        <span>${escapeHtml(w.label)}</span>
        <span class="energy-time">${escapeHtml(showTime(w.start))} to ${escapeHtml(showTime(w.end))}</span>
      </li>`).join("");
  return panel("energy", "Energy today", `<ul class="energy-list">${rows}</ul>
    <p class="hint">${escapeHtml(showTimes(energy.text))}</p>`, { stat: escapeHtml(energyNow(energy.windows, now)) });
}

// The Focus page's line under an idle timer: where you are in today's energy.
export function energyLine(energy, now) {
  if (!energy) return "";
  const peaks = energy.windows.filter((w) => w.id === "peak" || w.id === "second");
  const current = energy.windows.find((w) => inside(w, now));
  if (current && peaks.includes(current)) return `You're likely at your sharpest until ${showTime(current.end)}. A good time for the hard one.`;
  if (current?.id === "wind-down") return "Close to bedtime. Tomorrow's peak is a better time to start.";
  const next = peaks.find((w) => clockMinutes(w.start) > now);
  if (!next) return "";
  if (current?.id === "dip") return `You're likely in a dip until ${showTime(current.end)}. Lighter work suits it; your next good window starts at ${showTime(next.start)}.`;
  return `Your next good window is likely ${showTime(next.start)} to ${showTime(next.end)}.`;
}

// --- Sleep: tonight ---

const NIGHT_WORDS = { kept: "kept", late: "late", gap: "not logged", open: "not logged yet", ahead: "ahead", tonight: "tonight" };
const NIGHT_MARKS = { kept: "&#10003;", late: "&#8722;" };

// The one home for tonight's bedtime, the last coffee, the sleep debt and the plan that pays it
// back. Without a schedule only the debt is left; "" when there is nothing to say.
export function renderTonight({ tonight, debt, plan, plan_offer: offer }) {
  if (!tonight && !debt) return "";
  const owed = debt && (debt.minutes > 0 ? durationText(debt.minutes) : "None");
  const over = debt && `over ${count(debt.nights, "night")}`;
  if (!tonight) {
    return panel("tonight", "Sleep debt", `<p class="tonight-figure">${escapeHtml(owed)}</p>
      <p class="tonight-note">${escapeHtml(over)}</p>`, { lead: true });
  }
  const rows = [{ label: "Last coffee", value: tonight.last_coffee }];
  if (debt) {
    const before = plan?.finished ? `was ${durationText(plan.debt_before)} before the plan` : over;
    rows.push({ label: "Sleep debt", value: owed, note: before });
  }
  return panel("tonight", "Tonight", `<p class="tonight-figure"><span class="tonight-lead">In bed by</span> ${escapeHtml(showTime(tonight.bedtime))}</p>
    ${tonight.earlier > 0 ? `<p class="tonight-note">${escapeHtml(durationText(tonight.earlier))} earlier than planned</p>` : ""}
    ${factRows(rows)}
    ${plan ? debtPlan(plan) : offer ? debtOffer(offer, tonight) : ""}`, { lead: true });
}

// What a plan would pay back. Said as a change to tonight's bedtime, so there is only one bedtime to follow.
function debtOffer(offer, tonight) {
  const how = offer.bedtime === tonight.bedtime ? "Keeping this bedtime"
    : `${durationText((clockMinutes(tonight.bedtime) - clockMinutes(offer.bedtime) + 1440) % 1440)} earlier, at ${showTime(offer.bedtime)},`;
  const gain = offer.clears ? "clears the debt." : `pays back ${durationText(offer.paid)} of the debt.`;
  return `<div class="tonight-plan">
      <p>${escapeHtml(`${how} ${gain}`)}</p>
      <button type="button" class="btn" data-plan-start>Start ${offer.nights}-night plan</button>
    </div>`;
}

// The running or finished plan, a mark per night. Nights are saved on the day you wake; here
// each is named by its evening, as a plan is.
function debtPlan(plan) {
  const nights = plan.nights.map((n, i) => {
    const state = i + 1 === plan.night ? "tonight" : n.state;
    const evening = dayLabel(addDays(n.date, -1), "");
    return `<li data-state="${escapeHtml(state)}">
        <span class="plan-night" aria-hidden="true">${NIGHT_MARKS[state] ?? ""}</span>
        <span class="plan-night-day" aria-hidden="true">${state === "tonight" ? "Tonight" : escapeHtml(evening.split(" ")[0])}</span>
        <span class="visually-hidden">${escapeHtml(`${evening}: ${NIGHT_WORDS[state] ?? state}`)}</span>
      </li>`;
  }).join("");
  return `<div class="panel-head tonight-progress">
      <h3>${plan.finished ? "Plan finished" : `Night ${plan.night} of ${plan.nights.length}`}</h3>
      <p class="stat">${plan.kept} of ${plan.nights.length} kept</p>
    </div>
    <ol class="plan-nights">${nights}</ol>
    <button type="button" class="btn${plan.finished ? "" : " btn-ghost"} btn-small" data-plan-stop>${plan.finished ? "Done" : "Stop the plan"}</button>`;
}

// --- Sleep: a year of nights ---

// Every logged night of the last 53 weeks, brighter the closer it came to the target.
export function renderNightYear(year) {
  if (!year) return "";
  if (year.total === 0) {
    return panel("year", "Your year of nights", `<p class="empty">Each night you log fills a square here.</p>`);
  }
  const level = (hours) => {
    if (hours === null) return 0;
    const share = hours / year.target;
    return share >= 0.995 ? 4 : share >= 0.85 ? 3 : share >= 0.7 ? 2 : 1;
  };
  const cells = year.nights.map((n) => ({ date: n.date, level: level(n.hours),
    text: n.hours === null ? "not logged" : durationText(n.hours * 60) }));
  const target = `${formatNumber(year.target)} h`;
  const best = year.best
    ? `<p class="hint">Best month: ${escapeHtml(year.best.label)}, with ${year.best.hit} of ${count(year.best.nights, "night")} at ${target} or more.</p>`
    : "";
  return panel("year", "Your year of nights", fold("year", "The last 53 weeks", `<div class="focus-year">
      ${yearGrid(cells, "The last 53 weeks, a square per night.", ["Not logged", `${target} or more`])}
    </div>
    ${best}`, true), { stat: `${count(year.total, "night")} logged` });
}

// --- Study: the exam plan ---

const daysAway = (n) => (n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`);

// One plan goal's row: its name, countdown, today's share, Focus button and bar.
function planRow(p) {
  return `<li class="plan-row">
        ${planHead(p, daysAway(p.days_left))}
      </li>`;
}

// The nearest deadline with no share today gets the plan row without a bar.
function deadlineRow(deadline) {
  return `<li class="plan-row">
        <div class="plan-head">
          <span class="plan-name">${escapeHtml(deadline.name)} <span class="plan-when">${escapeHtml(daysAway(deadline.days_left))}</span></span>
        </div>
      </li>`;
}

// Home's version, in Today's focus: only the goals with something to do today, the nearest
// deadline without a share today, and how many topics are due. "" when there is nothing.
export function renderHomePlan(plan, reviewsDue, deadline = null) {
  const items = (plan?.items || []).filter((p) => p.share > 0);
  const rows = (deadline ? deadlineRow(deadline) : "") + items.map(planRow).join("");
  const reviews = reviewsDue > 0
    ? `<a class="plan-link" href="#/study">${count(reviewsDue, "topic")} to review today${icon("arrow-right", "icon-arrow")}</a>` : "";
  if (!rows && !reviews) return "";
  return `<div class="home-plan">
      <h3>Study plan</h3>
      ${rows ? `<ul class="plan-list">${rows}</ul>` : ""}
      ${reviews}
    </div>`;
}

// --- Study: the topic in hand ---

const RATINGS = [["weak", "Weak"], ["ok", "OK"], ["strong", "Strong"]];

// The topic picked in the sky, with how well you know it: rated here after going over it. The
// pressed rating is the one given today. map: area.topic_map; review: area.review.
export function renderTopicCard(map, review, view) {
  if (!map) return "";
  const picked = pickedTopic(map, view);
  const goal = map.goals.find((g) => g.goal === picked.goal);
  const topic = goal.topics.find((t) => t.topic === picked.topic);
  const today = review?.done.find((r) => sameTopic(r, picked))?.rating;
  const buttons = RATINGS.map(([id, label]) => `<button type="button" class="tag-toggle" data-rate="${id}"
        aria-pressed="${today === id}">${label}</button>`).join("");
  const title = sameTopic(picked, map.next) ? "Next topic" : map.next ? "Topic" : "Nothing due";
  const due = map.next ? `${review.due.length} due today` : review?.next ? `Next one ${review.next}` : "";
  const more = review?.due.length > 1
    ? `<button type="button" class="btn btn-small" data-next-due>${icon("next")}Next due</button>` : "";
  return panel("review", title, `<div class="review-topic" data-goal="${escapeHtml(picked.goal)}" data-topic="${escapeHtml(picked.topic)}">
      <p class="topic-name" title="${escapeHtml(picked.topic)}">${escapeHtml(picked.topic)}</p>
      <p class="topic-where">${escapeHtml(`${picked.goal} · ${topic.said}`)}</p>
      <div class="review-rates" role="group" aria-label="${escapeHtml(`How well do you know ${picked.topic}?`)}">${buttons}</div>
      <div class="topic-actions">${more}<button type="button" class="btn btn-small" data-time-goal="${escapeHtml(picked.goal)}">${icon("focus")}Time this</button></div>
    </div>`, { stat: escapeHtml(due) });
}

// The due topic after the one shown, going round: what "Next due" picks.
export function nextDue(map, review, view) {
  const due = review.due.map(({ goal, topic }) => ({ goal, topic }));
  const list = topicList(map);
  const at = due.findIndex((row) => sameTopic(row, pickedTopic(map, view)));
  return list.find((row) => sameTopic(row, due[(at + 1) % due.length]));
}

// --- Study: best hours ---

export function renderBestHours(best) {
  if (!best) return "";
  if (best.locked) return panel("hours", "Best study hours", `<p class="empty">${escapeHtml(best.text)}</p>`);
  const from = Math.floor(clockMinutes(best.best.start) / 60);
  const to = Math.floor(clockMinutes(best.best.end) / 60) || 24;
  return panel("hours", "Best study hours", `<div class="focus-hours">${hourBars(best.hours, (h) => h >= from && h < to)}</div>
    <p class="best-line">${escapeHtml(`Best from ${showTime(best.best.start)} to ${showTime(best.best.end)}`)}</p>
    ${fold("best-hours", "More", `${factRows(best.rows.slice(1))}<p class="hint">From ${count(best.sessions, "session")} in 12 weeks.</p>`)}`);
}

// --- Study: grades ---

export function renderGrades(courses) {
  const marked = courses.filter((c) => c.standing !== null);
  const average = marked.length > 0
    ? `<p class="grade-average">${formatNumber(Math.round(marked.reduce((sum, c) => sum + c.standing, 0) / marked.length))}<span class="unit">%</span></p>
      <p class="hint">${marked.length === 1 ? "so far" : `average of ${marked.length} courses so far`}</p>` : "";
  const items = courses.map((c, i) => {
    const parts = c.parts.map((p) => `<li><span>${escapeHtml(p.name)} <span class="plan-when">${formatNumber(p.weight)}%</span></span>
          <span>${p.mark === null ? "Not marked" : `${formatNumber(p.mark)}%`}</span></li>`).join("");
    // With one marked course the big figure is its standing, so the row doesn't say it again.
    const side = c.standing === null ? "No marks yet" : marked.length === 1 ? "" : `${formatNumber(c.standing)}% so far`;
    return `<li class="study-goal" data-state="${escapeHtml(c.state)}">
        <div class="plan-head">
          <h3 class="study-goal-name">${escapeHtml(c.name)}</h3>
          <span class="plan-side">${side}</span>
          <button type="button" class="btn btn-ghost btn-small" data-course-edit="${i}">Edit<span class="visually-hidden"> ${escapeHtml(c.name)}</span></button>
        </div>
        <p>${escapeHtml(c.text)}</p>
        ${c.missing > 0 && c.state !== "final" ? `<p class="hint">${formatNumber(c.missing)}% of the grade isn't listed yet.</p>` : ""}
        ${fold(`grades-${i}`, "Marks", `<ul class="grade-parts">${parts}</ul>`)}
      </li>`;
  }).join("");
  const add = courses.length < MAX_COURSES
    ? `<div class="form-actions"><button type="button" class="btn btn-small" data-course-edit="new">Add a course</button></div>` : "";
  // Not everyone who studies gets marks, so without a course the panel stays folded.
  if (!items) {
    return panel("grades", "Grades", fold("grades", "Taking a course with marks?",
      `<p class="hint">Add it with the weight of each part to see where you stand and what the rest needs.</p>${add}`));
  }
  return panel("grades", "Grades", `${average}<ul class="study-goal-list">${items}</ul>${add}`);
}

const numberBox = (id, name, label, value, unit, attrs = "") => `<div class="field">
      <label for="${id}">${label}</label>
      <div class="input-unit">
        <input id="${id}" name="${name}" type="number" inputmode="decimal" min="0" max="100" step="any" value="${escapeHtml(value ?? "")}"${attrs}>
        <span class="unit">${unit}</span>
      </div>
    </div>`;

// A course's parts as rows of name, weight and mark. parts: saved ones or rows read back.
export function renderCourseParts(parts) {
  const rows = parts.map((p, i) => `<div class="grade-row">
      <div class="field">
        <label for="grade-part-${i}">Part ${i + 1}</label>
        <input id="grade-part-${i}" name="part-name" type="text" maxlength="100" autocomplete="off" placeholder="Exam" value="${escapeHtml(p.name)}">
      </div>
      ${numberBox(`grade-weight-${i}`, "part-weight", "Weight", p.weight, "%")}
      ${numberBox(`grade-mark-${i}`, "part-mark", "Mark", p.mark, "%", ' placeholder="–"')}
      ${parts.length > 1 ? `<button type="button" class="btn btn-small" data-part-remove="${i}">Remove<span class="visually-hidden"> part ${i + 1}</span></button>` : ""}
    </div>`).join("");
  return rows + (parts.length < MAX_PARTS ? `<button type="button" class="btn btn-small" data-part-add>+ Add a part</button>` : "");
}

// The form that replaces the Grades panel's list. course: the saved one, or null for a new one.
export function renderCourseForm(course, index) {
  const parts = course ? course.parts : [{ name: "Coursework", weight: 40, mark: null }, { name: "Exam", weight: 60, mark: null }];
  return `<h2 id="module-grades-title">${course ? "Edit course" : "Add a course"}</h2>
    <form class="stack-form" id="course-form" data-panel-form data-index="${index}" novalidate>
      <div class="grade-row grade-course">
        <div class="field">
          <label for="course-name">Course</label>
          <input id="course-name" type="text" maxlength="100" autocomplete="off" value="${escapeHtml(course?.name)}">
        </div>
        ${numberBox("course-target", "course-target", "Grade you want", course ? course.target : 70, "%")}
      </div>
      <div class="grade-rows" data-grade-rows>${renderCourseParts(parts)}</div>
      <p class="hint">Leave a mark blank until you have it.</p>
      ${formError("course-error")}
      <div class="form-actions">
        <button type="submit" class="btn btn-primary">Save</button>
        <button type="button" class="btn btn-ghost" data-panel-cancel>Cancel</button>
        ${course ? `<button type="button" class="btn btn-danger btn-small" data-course-remove>Remove course</button>` : ""}
      </div>
    </form>`;
}

// --- Work: up to 3 outcomes a week ---

export function renderOutcomes(plan) {
  if (!plan) return "";
  const { outcomes, carry } = plan;
  const done = outcomes.filter((o) => o.done).length;
  const rows = outcomes.map((o, i) => `<li class="task${o.done ? " is-done" : ""}">
        <label>
          <input type="checkbox" id="outcome-${i}" data-outcome="${i}"${o.done ? " checked" : ""}>
          <span class="task-text">${escapeHtml(o.text)}</span>
        </label>
        <button type="button" class="btn btn-ghost btn-small" data-outcome-remove="${i}">Remove<span class="visually-hidden"> ${escapeHtml(o.text)}</span></button>
      </li>`).join("");
  const room = outcomes.length < MAX_OUTCOMES;
  const add = room ? `<form class="inline-form" id="outcome-form" novalidate>
        <label for="outcome-text" class="visually-hidden">An outcome for this week</label>
        <input id="outcome-text" type="text" maxlength="100" autocomplete="off" placeholder="${outcomes.length === 0 ? "What would make this week a good one?" : "Add another outcome"}">
        <button type="submit" class="btn">Add</button>
      </form>` : "";
  const again = room && carry.length > 0 ? `<div class="carry-over"><p class="hint">Not finished last week:</p>
        <div class="button-row">${carry.map((text) => `<button type="button" class="btn btn-small" data-outcome-carry="${escapeHtml(text)}">+ ${escapeHtml(text)}</button>`).join("")}</div></div>` : "";
  return panel("outcomes", "This week's outcomes", `${rows ? `<ul class="task-list">${rows}</ul>` : ""}
    ${add}
    ${again}
    ${outcomes.length === 0 ? `<p class="hint">Pick up to ${MAX_OUTCOMES}. Insights shows how many you finish.</p>` : ""}`,
  { stat: outcomes.length > 0 ? `${done} of ${outcomes.length} done` : "" });
}

// --- Work: clients and projects, and what they pay ---

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthLabel = (key) => `${MONTH_NAMES[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;

// 1250.5 USD -> "USD 1,250.50"; whole amounts have no decimals.
export function money(amount, currency) {
  const digits = Number.isInteger(amount) ? 0 : 2;
  const number = amount.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return currency ? `${currency} ${number}` : number;
}

const timesheetUrl = (id, month) => `/api/timesheet?client=${encodeURIComponent(id)}&month=${encodeURIComponent(month)}`;

export function renderClients(data) {
  if (!data) return "";
  const live = data.clients.filter((c) => !c.archived || c.month.minutes > 0);
  const gone = data.clients.filter((c) => c.archived && c.month.minutes === 0);
  const spell = (label, { minutes, amount }, currency) => `<div><dt>${label}</dt>
          <dd>${escapeHtml(durationText(minutes))}${amount === null || minutes === 0 ? "" : ` <span class="plan-when">${escapeHtml(money(amount, currency))}</span>`}</dd></div>`;
  const rows = live.map((c) => {
    const id = escapeHtml(c.id);
    const rate = c.rate === null ? "No rate set" : `${money(c.rate, c.currency)} an hour`;
    const sheet = c.months.length > 0 ? `<div class="client-sheet">
          <label class="visually-hidden" for="sheet-${id}">Month for ${escapeHtml(c.name)}'s timesheet</label>
          <select id="sheet-${id}" data-sheet-month="${id}">${c.months.map((m) => `<option value="${escapeHtml(m)}">${escapeHtml(monthLabel(m))}</option>`).join("")}</select>
          <a class="btn btn-small" href="${escapeHtml(timesheetUrl(c.id, c.months[0]))}" download data-sheet="${id}">Download timesheet</a>
        </div>` : "";
    return `<li class="study-goal client">
        <div class="plan-head">
          <h3 class="study-goal-name">${escapeHtml(c.name)}${c.archived ? ` <span class="plan-when">archived</span>` : ""}</h3>
          <span class="plan-side">${escapeHtml(rate)}</span>
          <button type="button" class="btn btn-ghost btn-small" data-client-edit="${id}">Edit<span class="visually-hidden"> ${escapeHtml(c.name)}</span></button>
        </div>
        <dl class="client-times">${spell("This month", c.month, c.currency)}</dl>
        ${sheet}
      </li>`;
  }).join("");
  const loose = live.length > 0 && data.loose > 0
    ? factRows([{ label: "Not linked to a client or project", value: durationText(data.loose),
      note: "Pick one when you start the timer." }]) : "";
  const back = gone.length > 0 ? `<p class="hint">Archived:</p><div class="button-row">${gone.map((c) => `<button type="button" class="btn btn-small" data-client-back="${escapeHtml(c.id)}">${escapeHtml(c.name)} · bring back</button>`).join("")}</div>` : "";
  const add = data.clients.length < MAX_CLIENTS
    ? `<div class="form-actions"><button type="button" class="btn btn-small" data-client-edit="new">Add a client or project</button></div>` : "";
  const total = data.totals.map((t) => escapeHtml(money(t.amount, t.currency))).join(" + ");
  // Most people have no clients, so with none the panel stays folded.
  if (data.clients.length === 0) {
    return panel("clients", "Clients and projects", fold("clients", "Track hours by client or project",
      `<p class="hint">Add one and its timed work sessions add up here, in hours, and in money if you set an hourly rate.</p>${add}`));
  }
  return panel("clients", "Clients and projects", `${rows ? `<ul class="study-goal-list">${rows}</ul>` : ""}
    ${loose}
    ${back}
    ${add}`, { stat: total ? `${total} this month` : "" });
}

// The form that replaces the Clients panel's list. client: a row from the dashboard, or null.
export function renderClientForm(client, currency = "") {
  return `<h2 id="module-clients-title">${client ? "Edit client or project" : "Add a client or project"}</h2>
    <form class="stack-form" id="client-form" data-panel-form data-id="${escapeHtml(client?.id)}" novalidate>
      <div class="field">
        <label for="client-name">Name</label>
        <input id="client-name" type="text" maxlength="100" autocomplete="off" value="${escapeHtml(client?.name)}">
      </div>
      <div class="client-rate">
        <div class="field">
          <label for="client-rate">Rate an hour</label>
          <input id="client-rate" type="number" inputmode="decimal" min="0" step="any" value="${escapeHtml(client?.rate ?? "")}">
        </div>
        <div class="field">
          <label for="client-currency">Currency</label>
          <input id="client-currency" type="text" maxlength="4" autocomplete="off" placeholder="USD" value="${escapeHtml(client ? client.currency : currency)}">
        </div>
      </div>
      <p class="hint">Leave the rate blank to count hours only.</p>
      ${formError("client-error")}
      <div class="form-actions">
        <button type="submit" class="btn btn-primary">Save</button>
        <button type="button" class="btn btn-ghost" data-panel-cancel>Cancel</button>
        ${!client ? "" : client.archived ? `<button type="button" class="btn btn-small" data-client-back="${escapeHtml(client.id)}">Bring back</button>`
    : `<button type="button" class="btn btn-danger btn-small" data-client-remove>${client.minutes > 0 ? "Archive" : "Remove"}</button>`}
      </div>
    </form>`;
}

// --- Work: overtime and balance ---

export function renderBalance(balance) {
  if (!balance) return "";
  if (balance.locked) return panel("balance", "Work balance", `<p class="hint">${escapeHtml(balance.text)}</p>`);
  const tile = (title, value, detail) => `<div class="focus-stat">
      <h3>${title}</h3>
      <p class="focus-stat-value">${escapeHtml(value)}</p>
      <p class="focus-stat-detail">${escapeHtml(detail)}</p>
    </div>`;
  const off = balance.off > 0 ? `${durationText(balance.off)} on days off` : "none on days off";
  return panel("balance", "Work balance", `<div class="focus-stat-grid">
      ${tile("Overtime", durationText(balance.over), off)}
      ${tile("Worked", durationText(balance.worked), `of ${durationText(balance.planned)} planned`)}
    </div>
    ${balance.late ? `<p>${count(balance.late, "evening")} of work ran close to bedtime.</p>` : ""}
    ${balance.warning ? `<p class="balance-warning">${escapeHtml(showTimes(balance.warning))}</p>` : ""}`, { stat: "Last 7 days" });
}
