// Tests for panels.js, run with: node --test web/tests/
import test from "node:test";
import assert from "node:assert";
import {
  energyLine, modulePanels, money, renderBalance, renderBestHours, renderClientForm, renderClients, renderCourseForm,
  renderEnergy, renderGrades, renderHomePlan, renderNightYear, renderOutcomes, renderTonight, renderTopicCard,
} from "../js/panels.js";
import { planHead } from "../js/render.js";

const IMG = `<img src=x onerror="alert(1)">`;
const SAFE = "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;";
const at = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

const ENERGY = {
  wake: "07:00", source: "today", text: "A rough guide from waking at 07:00 today.",
  windows: [
    { id: "peak", label: "Peak", start: "09:00", end: "12:00" },
    { id: "dip", label: "Dip", start: "14:00", end: "16:00" },
    { id: "second", label: "Second peak", start: "17:00", end: "19:00" },
    { id: "wind-down", label: "Wind down", start: "23:30", end: "00:30" },
  ],
};

test("energy: every window with its times, the one you're in marked, and a window past midnight said once", () => {
  const html = renderEnergy(ENERGY, at("10:00"));
  assert.ok(html.includes("Peak until 12:00") && html.includes("14:00 to 16:00") && html.includes("rough guide"));
  assert.strictEqual((html.match(/data-now/g) || []).length, 1);
  assert.strictEqual((html.match(/<li data-window="wind-down"/g) || []).length, 1);
  assert.ok(html.includes("23:30 to 00:30"));
  assert.ok(renderEnergy(ENERGY, at("12:00")).includes("Dip from 14:00"));
  assert.ok(renderEnergy(ENERGY, at("00:10")).includes("Wind down until 00:30"));
  assert.strictEqual(renderEnergy(null, 0), "");
});

test("the Focus page's energy line suits the hour, and says nothing after the last good window", () => {
  assert.match(energyLine(ENERGY, at("10:00")), /sharpest until 12:00/);
  assert.match(energyLine(ENERGY, at("13:00")), /likely 17:00 to 19:00/);
  assert.match(energyLine(ENERGY, at("15:00")), /dip until 16:00.*17:00/);
  assert.match(energyLine(ENERGY, at("23:45")), /Close to bedtime/);
  assert.strictEqual(energyLine(ENERGY, at("20:00")), "");
  assert.strictEqual(energyLine(null, 0), "");
});

const TONIGHT = { bedtime: "22:15", planned: "23:00", earlier: 45, last_coffee: "14:15" };
const DEBT = { minutes: 139, nights: 14 };
const OFFER = { start: "2026-12-24", bedtime: "22:15", nights: 4, debt: 139, clears: true, paid: 180 };

test("tonight: one bedtime, coffee, debt and the plan, each said once", () => {
  const html = renderTonight({ tonight: TONIGHT, debt: DEBT, plan: null, plan_offer: OFFER });
  for (const s of ["45 min earlier than planned", "14:15", "Start 4-night plan", "data-plan-start", "panel-lead", 'data-part="tonight"'])
    assert.ok(html.includes(s), s);
  assert.strictEqual(html.match(/22:15/g).length, 1);
  assert.strictEqual(html.match(/2 h 19 min/g).length, 1);
});

test("tonight: a bedtime that didn't move says nothing about moving", () => {
  const html = renderTonight({ tonight: { ...TONIGHT, bedtime: "23:00", earlier: 0 }, debt: null, plan: null, plan_offer: null });
  assert.ok(html.includes("23:00") && !html.includes("earlier") && !html.includes("Sleep debt") && !html.includes("data-plan"));
});

test("tonight: a plan with another bedtime, or one that pays back only part, says so", () => {
  const planned = { ...TONIGHT, bedtime: "23:00", earlier: 0 };
  const html = renderTonight({ tonight: planned, debt: DEBT, plan: null, plan_offer: { ...OFFER, bedtime: "22:30", nights: 2, clears: false, paid: 60 } });
  assert.ok(html.includes("30 min earlier, at 22:30, pays back 1 h of the debt."));
  assert.strictEqual(html.match(/In bed by/g).length, 1, "one bedtime to follow");
  const past = renderTonight({ tonight: { ...planned, bedtime: "00:10" }, debt: DEBT, plan: null, plan_offer: { ...OFFER, bedtime: "23:55" } });
  assert.ok(past.includes("15 min earlier, at 23:55, clears the debt."));
});

test("tonight: debt still shows without a schedule, none reads None, nothing at all is empty", () => {
  const alone = renderTonight({ tonight: null, debt: DEBT });
  assert.ok(alone.includes(">Sleep debt</h2>") && !alone.includes("In bed by"));
  assert.strictEqual(alone.match(/2 h 19 min/g).length, 1);
  assert.ok(renderTonight({ tonight: TONIGHT, debt: { minutes: 0, nights: 14 } }).includes("None"));
  assert.ok(renderTonight({ tonight: TONIGHT, debt: { minutes: 60, nights: 1 } }).includes("over 1 night<"));
  assert.strictEqual(renderTonight({ tonight: null, debt: null }), "");
});

test("tonight: a running plan names its nights by their evening, a finished one says what changed", () => {
  const plan = { bedtime: "22:15", night: 2, kept: 1, finished: false, debt_before: 180, debt_now: 139, nights: [
    { date: "2026-12-23", state: "kept" }, { date: "2026-12-24", state: "ahead" }, { date: "2026-12-25", state: "ahead" }] };
  const html = renderTonight({ tonight: TONIGHT, debt: DEBT, plan, plan_offer: null });
  assert.ok(html.includes("Tue 22: kept") && html.includes("Wed 23: tonight") && html.includes("Thu 24: ahead"));
  assert.ok(html.includes("Night 2 of 3") && html.includes("1 of 3 kept") && html.includes("data-plan-stop") && html.includes("Stop the plan"));
  assert.strictEqual(html.match(/22:15/g).length, 1);
  const done = renderTonight({ tonight: TONIGHT, debt: DEBT, plan: { ...plan, night: null, finished: true }, plan_offer: null });
  assert.ok(done.includes("Plan finished") && done.includes("was 3 h") && done.includes(">Done<"));
  assert.strictEqual(done.match(/2 h 19 min/g).length, 1);
});

test("a year of nights: brighter nearer the target, and an unlogged night is said, not 0", () => {
  const nights = [8, 7, 6, 4, null].map((hours, i) => ({ date: `2026-12-${String(14 + i)}`, hours }));
  const html = renderNightYear({ nights, total: 4, target: 8, best: { label: "December 2026", hit: 1, nights: 4 } });
  assert.deepStrictEqual([...html.matchAll(/year-cell" data-level="(\d)" title/g)].map((m) => m[1]).slice(0, 5), ["4", "3", "2", "1", "0"]);
  assert.ok(html.includes("not logged") && html.includes("4 nights logged") && html.includes("1 of 4 nights at 8 h or more"));
  assert.ok(html.indexOf("4 nights logged") < html.indexOf("<details") && html.includes('data-fold="year"'));
  const empty = renderNightYear({ nights: [], total: 0, target: 8, best: null });
  assert.ok(empty.includes("Each night you log") && !empty.includes("<details"));
});

const PLAN = (more = {}) => ({ name: "Exam", days_left: 4, done: 10, share: 40, left: 30, finished: false, resting: false, text: "Today: 40 min.", note: null, ...more });

test("planHead: today's share, a Focus button until it is done, and rest days off", () => {
  const html = planHead(PLAN({ name: IMG }), "in 4 days");
  assert.ok(html.includes("10 min of 40 min") && html.includes("in 4 days") && html.includes("--share: 25%"));
  assert.ok(html.includes(`data-focus-goal="${SAFE}"`) && !html.includes("<img"));
  assert.ok(!planHead(PLAN({ done: 40, left: 0 }), "in 4 days").includes("data-focus-goal"));
  assert.ok(planHead(PLAN({ resting: true, share: 0, left: 0 }), "in 4 days").includes("Rest day"));
});

test("Home shows the plan and reviews only when there is something to do", () => {
  assert.strictEqual(renderHomePlan(null, 0), "");
  assert.strictEqual(renderHomePlan({ items: [PLAN({ share: 0, left: 0 })] }, 0), "");
  const html = renderHomePlan({ items: [PLAN()] }, 1);
  assert.ok(html.includes("1 topic to review today") && html.includes('href="#/study"') && !html.includes("Today: 40 min."));
});

test("Home shows the next deadline as a plan row without a bar", () => {
  const html = renderHomePlan(null, 0, { name: "Exam", days_left: 4 });
  assert.ok(html.includes('class="plan-row"') && html.includes("Exam") && html.includes("in 4 days"));
  assert.ok(!html.includes("plan-bar") && !html.includes("data-focus-goal"));
  assert.ok(renderHomePlan(null, 0, { name: "Exam", days_left: 0 }).includes("today"));
  assert.ok(renderHomePlan(null, 0, { name: "Exam", days_left: 1 }).includes("tomorrow"));
  assert.ok(!renderHomePlan(null, 0, null).includes("plan-row"));
  const both = renderHomePlan({ items: [PLAN()] }, 0, { name: "Other", days_left: 2 });
  assert.ok(both.includes("Other") && both.includes("Exam") && both.includes("10 min of 40 min"));
  const evil = renderHomePlan(null, 0, { name: IMG, days_left: 4 });
  assert.ok(!evil.includes("<img") && evil.includes(SAFE));
});

const topic = (name, said, more = {}) => ({ topic: name, rating: null, step: 0, new: true, due: true, said, ...more });
const MAP = { goals: [{ goal: "Exam", strong: 0, total: 3, topics: [topic(IMG, "Due today", { rating: "weak", new: false }),
  topic("Trees", "New"), topic("Heaps", "Back in 3 days", { rating: "ok", new: false, due: false })] }], next: { goal: "Exam", topic: IMG }, without: 0 };
const REVIEW = { due: [{ goal: "Exam", topic: IMG }, { goal: "Exam", topic: "Trees" }],
  done: [{ goal: "Exam", topic: "Heaps", rating: "ok", back: "in 3 days" }], next: null };

test("topic card: the next topic, how many are due, and only today's rating pressed", () => {
  const html = renderTopicCard(MAP, REVIEW, { wide: true });
  assert.ok(html.includes("Next topic") && html.includes("2 due today") && html.includes("Exam · Due today"));
  assert.ok(html.includes(`class="review-topic" data-goal="Exam" data-topic="${SAFE}"`) && !html.includes("<img"));
  assert.ok(!html.includes('aria-pressed="true"'));
  assert.ok(html.includes("data-next-due") && html.includes('data-time-goal="Exam"'));
  const rated = renderTopicCard(MAP, REVIEW, { wide: true, pick: { goal: "Exam", topic: "Heaps" } });
  assert.ok(rated.includes(">Topic</h2>") && !rated.includes("Next topic"));
  assert.match(rated, /data-rate="ok"\s+aria-pressed="true"/);
});

test("topic card: nothing due says when the next one is, and no topics draws no card", () => {
  const map = { ...MAP, next: null };
  const html = renderTopicCard(map, { due: [], done: [], next: "tomorrow" }, { wide: true });
  assert.ok(html.includes("Nothing due") && html.includes("Next one tomorrow"));
  assert.ok(!html.includes("data-next-due") && !html.includes("due today<"));
  assert.strictEqual(renderTopicCard(null, null, { wide: true }), "");
});

test("best hours: locked with too few sessions, else rows and the two strongest hours lit", () => {
  assert.ok(renderBestHours({ locked: true, text: "3 of 10 study sessions so far." }).includes("3 of 10"));
  const hours = Array.from({ length: 24 }, (_, h) => (h === 22 || h === 23 ? 60 : 5));
  const html = renderBestHours({ locked: false, hours, best: { start: "22:00", end: "00:00" }, sessions: 134,
    rows: [{ label: "Strongest hours", value: "22:00 to 00:00", note: "83% of study time" },
      { label: "Usual session", value: "26 to 50 min", note: "83% of study time" }] });
  assert.ok(html.includes("Best from 22:00 to 00:00") && html.includes("134 sessions in 12 weeks"));
  const foldAt = html.indexOf("<details");
  assert.ok(html.indexOf("Best from") < foldAt && html.indexOf("Usual session") > foldAt && !html.includes("Strongest hours"));
  assert.ok(html.includes('class="fact-list"'));
  assert.strictEqual((html.match(/data-peak|is-peak/g) || []).length, 2);
});

test("grades: standing, what is needed and unlisted weight outside the marks fold, and a form that keeps the marks", () => {
  const course = { name: IMG, target: 70, state: "open", text: "You need 75% on Exam to finish on 70%.", standing: 65, missing: 10,
    parts: [{ name: "Coursework", weight: 40, mark: 0 }, { name: "Exam", weight: 50, mark: null }] };
  const html = renderGrades([course]);
  assert.ok(html.includes('<p class="grade-average">65<span class="unit">%</span></p>') && !html.includes("65% so far"));
  assert.ok(html.includes("10% of the grade isn't listed") && !html.includes("<img"));
  const two = renderGrades([course, { ...course, name: "B", standing: 80 }]);
  assert.ok(two.includes('class="grade-average">73<') && two.includes("average of 2 courses") && two.includes("65% so far"));
  const foldAt = html.indexOf("<details");
  assert.ok(foldAt > 0 && html.indexOf("grade-average") < foldAt && html.indexOf("You need 75% on Exam to finish on 70%.") < foldAt);
  assert.ok(html.indexOf("10% of the grade isn't listed") < foldAt);
  assert.ok(html.indexOf("Not marked") > foldAt && html.indexOf("Coursework") > foldAt);
  const empty = renderGrades([]);
  assert.ok(empty.includes('data-fold="grades"') && empty.includes("Add a course") && !html.includes('data-fold="grades"'));
  const form = renderCourseForm(course, 0);
  assert.ok(/name="part-mark"[^>]*value="0"/.test(form) && /name="part-mark"[^>]*value=""/.test(form) && form.includes("data-course-remove"));
  assert.ok(!renderCourseForm(null, "new").includes("data-course-remove"));
});

test("outcomes: up to 3, ticked ones counted, last week's offered while there is room", () => {
  const plan = { week: "2026-12-21", range: "21 Dec to 27 Dec", outcomes: [{ text: IMG, done: true }, { text: "B", done: false }], carry: ["C"] };
  const html = renderOutcomes(plan);
  assert.ok(html.includes("1 of 2 done") && html.includes('data-outcome-carry="C"') && html.includes("outcome-form") && !html.includes("<img"));
  const full = renderOutcomes({ ...plan, outcomes: [...plan.outcomes, { text: "D", done: false }] });
  assert.ok(!full.includes("outcome-form") && !full.includes("data-outcome-carry"));
});

test("clients: hours and money, archived ones apart, and no rate means no money", () => {
  const none = { minutes: 0, amount: 0 };
  const base = { currency: "USD", archived: false, minutes: 90, months: ["2026-12"], week: none, month: { minutes: 90, amount: 1500.5 }, rate: 1000 };
  const html = renderClients({ loose: 45, totals: [{ currency: "USD", amount: 1500.5 }], last: null, clients: [
    { ...base, id: "a", name: IMG }, { ...base, id: "b", name: "Free", rate: null, month: { minutes: 30, amount: null } },
    { ...base, id: "c", name: "Old", archived: true, month: none }] });
  assert.ok(html.includes("USD 1,500.50 this month") && html.includes("No rate set") && html.includes("December 2026"));
  assert.ok(html.includes("client=a&amp;month=2026-12") && html.includes('data-client-back="c"'));
  assert.ok(html.includes("Not linked to a client or project") && html.includes("<dd>45 min") && html.includes("Pick one when you start the timer."));
  assert.ok(html.includes('class="fact-list"') && !html.includes("of this month"));
  assert.ok(!html.includes("<img") && !html.includes('data-client-edit="c"'));
  const empty = renderClients({ loose: 45, totals: [], last: null, clients: [] });
  assert.ok(empty.includes('data-fold="clients"') && empty.includes("Add a client or project") && !html.includes("data-fold"));
  assert.strictEqual(money(40000, "EUR"), "EUR 40,000");
  assert.ok(renderClientForm({ ...base, id: "a", name: "A" }).includes(">Archive<"));
  assert.ok(renderClientForm({ ...base, id: "a", name: "A", minutes: 0 }).includes(">Remove<"));
  assert.ok(renderClientForm({ ...base, id: "a", name: "A", archived: true }).includes("Bring back"));
});

test("balance: overtime against the plan, and the warning only when there is one", () => {
  const html = renderBalance({ locked: false, over: 90, off: 60, worked: 600, planned: 510, late: 1, warning: "You worked until 23:10." });
  assert.ok(html.includes("1 h 30 min") && html.includes("1 h on days off") && html.includes("of 8 h 30 min planned"));
  assert.ok(html.includes("1 evening of work") && html.includes("You worked until 23:10."));
  assert.ok(renderBalance({ locked: true, text: "Set your work days." }).includes("Set your work days."));
});

test("each module gets its own panels", () => {
  const sleep = modulePanels({ id: "sleep", energy: ENERGY, plan: null, plan_offer: null, year: null }, {}, 0);
  assert.ok(sleep.top.includes('data-part="energy"') && sleep.main === "");
  const study = modulePanels({ id: "study", review: null, best_hours: { locked: true, text: "Too few sessions." } }, { study_plan: { items: [PLAN()], share: 40, left: 30 } }, 0);
  assert.ok(study.top.includes('data-part="sticks"') && !study.top.includes('data-part="review"') && study.sideEnd.includes('data-part="grades"'));
  assert.ok(study.main.includes('data-part="hours"'));
  assert.ok(!study.top.includes('data-part="plan"') && !(study.top + study.main + study.sideEnd).includes("Today's study plan"));
  const work = modulePanels({ id: "work", week_plan: { outcomes: [], carry: [], range: "" }, clients: null, balance: null }, {}, 0);
  assert.ok(work.top.includes('data-part="outcomes"'));
});
