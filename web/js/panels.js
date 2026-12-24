// The modules' own panels: Sleep's tonight, energy and year; Study's exam plan, review, best
// hours and grades; Work's weekly outcomes, clients and balance. Like render.js, every function
// returns HTML text and all user text goes through escapeHtml. Clicks are in module-extras.js.
// Each panel is a <section data-part="..."> so a refresh can swap it on its own (app.js).

import {
  clockMinutes, dayLabel, durationText, escapeHtml, factRows, fold, formatNumber, hourAxis, hourBars, icon, percent, yearGrid,
} from "./render.js";

import { addDays } from "./dates.js";

const MAX_COURSES = 8;
const MAX_PARTS = 12;
const MAX_CLIENTS = 20;
const MAX_OUTCOMES = 3;

const count = (n, one, many = `${one}s`) => `${formatNumber(n)} ${n === 1 ? one : many}`;

// One panel. stat: a short figure beside the title (already escaped). lead: the page's one
// highlighted panel.
function panel(part, title, body, { stat = "", quiet = false, lead = false } = {}) {
  const heading = `<h2 id="module-${part}-title">${escapeHtml(title)}</h2>`;
  return `<section class="panel${quiet ? " panel-quiet" : ""}${lead ? " panel-lead" : ""} module-${part}" data-part="${part}" aria-labelledby="module-${part}-title">
    ${stat ? `<div class="panel-head">${heading}<p class="stat">${stat}</p></div>` : heading}
    ${body}
  </section>`;
}

const formError = (id) => `<p class="form-error" id="${id}" role="alert" hidden></p>`;

// The panels of one module's page, by place (see renderModulePage).
// dashboard: GET /api/dashboard; now: minutes since midnight, for the energy marker.
export function modulePanels(area, dashboard, now) {
  if (area.id === "sleep") {
    return { top: renderTonight(area) + renderEnergy(area.energy, now), main: renderNightYear(area.year) };
  }
  if (area.id === "study") {
    return {
      top: renderStudyPlan(dashboard.study_plan) + renderReview(area.review),
      main: renderBestHours(area.best_hours),
      sideEnd: renderGrades(area.courses || []),
    };
  }
  return { top: renderOutcomes(area.week_plan), main: renderClients(area.clients) + renderBalance(area.balance) };
}

// --- Sleep: energy ---

// How long until a clock time, going forward (0 when it is now).
const until = (now, time) => (clockMinutes(time) - now + 1440) % 1440;
const inside = (w, now) => until(now, w.end) > 0 && until(clockMinutes(w.start), w.end) >= until(now, w.end);

// "Peak until 12:00" inside a window, or "Dip from 14:00" for the next one today.
function energyNow(windows, now) {
  const current = windows.find((w) => inside(w, now));
  if (current) return `${current.label} until ${current.end}`;
  const next = windows.find((w) => clockMinutes(w.start) > now);
  return next ? `${next.label} from ${next.start}` : "";
}

// Today's likely peak, dip, second peak and wind-down on a 24-hour track, with now marked.
export function renderEnergy(energy, now) {
  if (!energy) return "";
  const blocks = energy.windows.flatMap((w) => {
    const start = clockMinutes(w.start);
    const end = clockMinutes(w.end);
    const parts = end > start ? [[start, end]] : [[start, 1440], [0, end]];
    return parts.map(([a, b]) => `<span class="timeline-block" data-window="${escapeHtml(w.id)}"
        style="left:${percent(a / 1440)};width:${percent((b - a) / 1440)}"></span>`);
  }).join("");
  const rows = energy.windows.map((w) => `<li data-window="${escapeHtml(w.id)}"${inside(w, now) ? " data-now" : ""}>
        <span class="energy-mark" aria-hidden="true"></span>
        <span>${escapeHtml(w.label)}</span>
        <span class="energy-time">${escapeHtml(w.start)} to ${escapeHtml(w.end)}</span>
      </li>`).join("");
  return panel("energy", "Energy today", `<div aria-hidden="true">
      <div class="timeline-track energy-track">${blocks}<span class="energy-now" style="left:${percent(now / 1440)}"></span></div>
      ${hourAxis()}
    </div>
    <ul class="energy-list">${rows}</ul>
    <p class="hint">${escapeHtml(energy.text)}</p>`, { stat: escapeHtml(energyNow(energy.windows, now)) });
}

// The Focus page's line under an idle timer: where you are in today's energy.
export function energyLine(energy, now) {
  if (!energy) return "";
  const peaks = energy.windows.filter((w) => w.id === "peak" || w.id === "second");
  const current = energy.windows.find((w) => inside(w, now));
  if (current && peaks.includes(current)) return `You're likely at your sharpest until ${current.end}. A good time for the hard one.`;
  if (current?.id === "wind-down") return "Close to bedtime. Tomorrow's peak is a better time to start.";
  const next = peaks.find((w) => clockMinutes(w.start) > now);
  if (!next) return "";
  if (current?.id === "dip") return `You're likely in a dip until ${current.end}. Lighter work suits it; your next good window starts at ${next.start}.`;
  return `Your next good window is likely ${next.start} to ${next.end}.`;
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
  return panel("tonight", "Tonight", `<p class="tonight-figure"><span class="tonight-lead">In bed by</span> ${escapeHtml(tonight.bedtime)}</p>
    ${tonight.earlier > 0 ? `<p class="tonight-note">${escapeHtml(durationText(tonight.earlier))} earlier than planned</p>` : ""}
    ${factRows(rows)}
    ${plan ? debtPlan(plan) : offer ? debtOffer(offer, tonight) : ""}`, { lead: true });
}

// What a plan would pay back. Its bedtime is named only when it isn't tonight's.
function debtOffer(offer, tonight) {
  const how = offer.bedtime === tonight.bedtime ? "Keeping this bedtime" : `In bed by ${offer.bedtime}`;
  const gain = offer.clears ? "clears the debt." : `pays back ${durationText(offer.paid)} of it.`;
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
  return panel("year", "Your year of nights", fold("year", "Show the year", `<div class="focus-year">
      ${yearGrid(cells, "The last 53 weeks, a square per night.", ["Not logged", `${target} or more`])}
    </div>
    ${best}`), { stat: `${count(year.total, "night")} logged` });
}

// --- Study: the exam plan ---

const daysAway = (n) => (n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`);

// Today's share for each dated goal, soonest first, with a Focus button.
function planRows(items, withText) {
  return `<ul class="plan-list">${items.map((p) => {
    const done = p.left === 0;
    const side = p.resting ? "Rest day" : done ? "Done for today &#10003;" : `${escapeHtml(durationText(p.done))} of ${escapeHtml(durationText(p.share))}`;
    const focus = p.resting || done ? ""
      : `<button type="button" class="btn btn-ghost btn-small task-focus" data-focus-goal="${escapeHtml(p.name)}"
          aria-label="Focus on ${escapeHtml(p.name)}" title="Focus">${icon("focus", "task-focus-icon")}</button>`;
    return `<li class="plan-row">
        <div class="plan-head">
          <span class="plan-name">${escapeHtml(p.name)} <span class="plan-when">${daysAway(p.days_left)}</span></span>
          <span class="plan-side">${side}</span>
          ${focus}
        </div>
        ${p.share > 0 ? `<div class="level-bar plan-bar" aria-hidden="true"><span style="--share: ${Math.min(100, Math.round((p.done / p.share) * 100))}%"></span></div>` : ""}
        ${withText ? `<p class="hint">${escapeHtml([p.text, p.note].filter(Boolean).join(" "))}</p>` : ""}
      </li>`;
  }).join("")}</ul>`;
}

export function renderStudyPlan(plan) {
  if (!plan) return "";
  const stat = plan.left > 0 ? `${durationText(plan.left)} left today` : plan.share > 0 ? "Done for today" : "";
  return panel("plan", "Today's study plan", planRows(plan.items, true), { stat: escapeHtml(stat) });
}

// Home's version, in Today's focus: only the goals with something to do today, and how many
// topics are due. "" when there is nothing.
export function renderHomePlan(plan, reviewsDue) {
  const items = (plan?.items || []).filter((p) => p.share > 0);
  const reviews = reviewsDue > 0
    ? `<a class="plan-link" href="#/study">${count(reviewsDue, "topic")} to review today →</a>` : "";
  if (items.length === 0 && !reviews) return "";
  return `<div class="home-plan">
      <h3>Study plan</h3>
      ${items.length > 0 ? planRows(items, false) : ""}
      ${reviews}
    </div>`;
}

// --- Study: spaced review ---

const RATINGS = [["weak", "Weak"], ["ok", "OK"], ["strong", "Strong"]];

function reviewRow(row, said) {
  const buttons = RATINGS.map(([id, label]) => `<button type="button" class="tag-toggle" data-rate="${id}"
          aria-pressed="${row.back !== undefined && row.rating === id}">${label}</button>`).join("");
  return `<li class="review-topic" data-goal="${escapeHtml(row.goal)}" data-topic="${escapeHtml(row.topic)}">
      <div class="review-topic-text">
        <span class="task-text">${escapeHtml(row.topic)}</span>
        <span class="hint">${escapeHtml(`${row.goal} · ${said}`)}</span>
      </div>
      <div class="review-rates" role="group" aria-label="${escapeHtml(`How well do you know ${row.topic}?`)}">${buttons}</div>
    </li>`;
}

// Topics to go over today, each rated after studying; then the ones rated today.
export function renderReview(review) {
  if (!review) {
    return panel("review", "Topics to review", `<p class="hint">List a goal's topics, rate each one after studying it, and it comes back after 1, 3, 7 or 14 days. Weak ones come back sooner.</p>
      <div class="form-actions"><button type="button" class="btn btn-small" data-add-topics>Add topics</button></div>`);
  }
  const due = review.due.map((r) => reviewRow(r, r.new ? "new" : `rated ${r.rating === "ok" ? "OK" : r.rating} last time`)).join("");
  const done = review.done.map((r) => reviewRow(r, `back ${r.back}`)).join("");
  const waiting = review.waiting > 0 ? `<p class="hint">${count(review.waiting, "more new topic")} on the way, a few a day.</p>` : "";
  const nothing = `<p class="empty">Nothing due today.${review.next ? ` The next one is ${escapeHtml(review.next)}.` : ""}</p>`;
  return panel("review", "Topics to review", `${due ? `<p class="hint">Go over it, then say how well you know it.</p><ul class="review-list-topics">${due}</ul>` : nothing}
    ${waiting}
    ${done ? `<h3 class="focus-list-title">Rated today</h3><ul class="review-list-topics is-done">${done}</ul>` : ""}`,
  { stat: review.due.length > 0 ? `${review.due.length} due` : "" });
}

// --- Study: best hours ---

export function renderBestHours(best) {
  if (!best) return "";
  if (best.locked) return panel("hours", "Best study hours", `<p class="empty">${escapeHtml(best.text)}</p>`);
  const from = Math.floor(clockMinutes(best.best.start) / 60);
  const to = Math.floor(clockMinutes(best.best.end) / 60) || 24;
  return panel("hours", "Best study hours", `<div class="focus-hours">${hourBars(best.hours, (h) => h >= from && h < to)}</div>
    ${best.lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("")}
    <p class="hint">From ${count(best.sessions, "session")} in the last 12 weeks.</p>`);
}

// --- Study: grades ---

export function renderGrades(courses) {
  const items = courses.map((c, i) => {
    const parts = c.parts.map((p) => `<li><span>${escapeHtml(p.name)} <span class="plan-when">${formatNumber(p.weight)}%</span></span>
          <span>${p.mark === null ? "Not marked" : `${formatNumber(p.mark)}%`}</span></li>`).join("");
    return `<li class="study-goal" data-state="${escapeHtml(c.state)}">
        <div class="plan-head">
          <h3 class="study-goal-name">${escapeHtml(c.name)}</h3>
          <span class="plan-side">${c.standing === null ? "No marks yet" : `${formatNumber(c.standing)}% so far`}</span>
          <button type="button" class="btn btn-ghost btn-small" data-course-edit="${i}">Edit<span class="visually-hidden"> ${escapeHtml(c.name)}</span></button>
        </div>
        <p>${escapeHtml(c.text)}</p>
        <ul class="grade-parts">${parts}</ul>
        ${c.missing > 0 && c.state !== "final" ? `<p class="hint">${formatNumber(c.missing)}% of the grade isn't listed yet.</p>` : ""}
      </li>`;
  }).join("");
  const body = items ? `<ul class="study-goal-list">${items}</ul>`
    : `<p class="hint">Add a course with its coursework and exam weights to see where you stand and what the exam needs.</p>`;
  const add = courses.length < MAX_COURSES
    ? `<div class="form-actions"><button type="button" class="btn btn-small" data-course-edit="new">Add a course</button></div>` : "";
  return panel("grades", "Grades", body + add);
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
  { stat: `${outcomes.length > 0 ? `${done} of ${outcomes.length} done · ` : ""}${escapeHtml(plan.range)}` });
}

// --- Work: clients and what they pay ---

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
        <dl class="client-times">${spell("This week", c.week, c.currency)}${spell("This month", c.month, c.currency)}</dl>
        ${sheet}
      </li>`;
  }).join("");
  const loose = live.length > 0 && data.loose > 0
    ? `<p class="hint">${escapeHtml(durationText(data.loose))} of this month's work isn't linked to a client. Pick one when you start the timer, or edit a session in the Focus record.</p>` : "";
  const back = gone.length > 0 ? `<p class="hint">Archived:</p><div class="button-row">${gone.map((c) => `<button type="button" class="btn btn-small" data-client-back="${escapeHtml(c.id)}">${escapeHtml(c.name)} · bring back</button>`).join("")}</div>` : "";
  const add = data.clients.length < MAX_CLIENTS
    ? `<div class="form-actions"><button type="button" class="btn btn-small" data-client-edit="new">Add a client</button></div>` : "";
  const total = data.totals.map((t) => escapeHtml(money(t.amount, t.currency))).join(" + ");
  return panel("clients", "Clients", `${rows ? `<ul class="study-goal-list">${rows}</ul>`
    : `<p class="hint">Add a client or project with an hourly rate, and timed work sessions add up to hours and money here.</p>`}
    ${loose}
    ${back}
    ${add}`, { stat: total ? `${total} this month` : "" });
}

// The form that replaces the Clients panel's list. client: a row from the dashboard, or null.
export function renderClientForm(client, currency = "") {
  return `<h2 id="module-clients-title">${client ? "Edit client" : "Add a client"}</h2>
    <form class="stack-form" id="client-form" data-panel-form data-id="${escapeHtml(client?.id)}" novalidate>
      <div class="field">
        <label for="client-name">Client or project</label>
        <input id="client-name" type="text" maxlength="100" autocomplete="off" value="${escapeHtml(client?.name)}">
      </div>
      <div class="client-rate">
        <div class="field">
          <label for="client-rate">Rate an hour</label>
          <input id="client-rate" type="number" inputmode="decimal" min="0" step="any" value="${escapeHtml(client?.rate ?? "")}">
        </div>
        <div class="field">
          <label for="client-currency">Currency</label>
          <input id="client-currency" type="text" maxlength="4" autocomplete="off" placeholder="UGX" value="${escapeHtml(client ? client.currency : currency)}">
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
    ${balance.warning ? `<p class="balance-warning">${escapeHtml(balance.warning)}</p>` : ""}`, { stat: "Last 7 days" });
}
