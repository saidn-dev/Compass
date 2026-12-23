// Tests for panels.js, run with: node --test web/tests/
import test from "node:test";
import assert from "node:assert";
import {
  energyLine, modulePanels, money, renderBalance, renderBestHours, renderClientForm, renderClients, renderCourseForm,
  renderDebtPlan, renderEnergy, renderGrades, renderHomePlan, renderNightYear, renderOutcomes, renderReview, renderStudyPlan,
} from "../js/panels.js";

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

test("energy: every window with its times, the one you're in marked, and a night window split at midnight", () => {
  const html = renderEnergy(ENERGY, at("10:00"));
  assert.ok(html.includes("Peak until 12:00") && html.includes("14:00 to 16:00") && html.includes("rough guide"));
  assert.strictEqual((html.match(/data-now/g) || []).length, 1);
  assert.strictEqual((html.match(/timeline-block" data-window="wind-down"/g) || []).length, 2);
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

test("debt plan: an offer to start, then nights named by their evening with tonight marked", () => {
  const offer = renderDebtPlan({ plan: null, debt: { minutes: 144 }, plan_offer: { debt: 144, text: "Bed by 22:00 for 3 nights clears it." } });
  assert.ok(offer.includes("2 h 24 min behind") && offer.includes("data-plan-start"));
  const plan = { night: 2, kept: 1, finished: false, text: "Night 2 of 3", nights: [
    { date: "2026-12-23", state: "kept" }, { date: "2026-12-24", state: "ahead" }, { date: "2026-12-25", state: "ahead" }] };
  const html = renderDebtPlan({ plan, plan_offer: null, debt: null });
  assert.ok(html.includes("Tue 22: kept") && html.includes("Wed 23: tonight") && html.includes("Thu 24: ahead"));
  assert.ok(html.includes("1 of 3 kept") && html.includes("Stop the plan"));
  assert.ok(renderDebtPlan({ plan: { ...plan, night: null, finished: true }, plan_offer: null }).includes(">Done<"));
  assert.strictEqual(renderDebtPlan({ plan: null, plan_offer: null, debt: null }), "");
});

test("a year of nights: brighter nearer the target, and an unlogged night is said, not 0", () => {
  const nights = [8, 7, 6, 4, null].map((hours, i) => ({ date: `2026-12-${String(14 + i)}`, hours }));
  const html = renderNightYear({ nights, total: 4, target: 8, best: { label: "December 2026", hit: 1, nights: 4 } });
  assert.deepStrictEqual([...html.matchAll(/year-cell" data-level="(\d)" title/g)].map((m) => m[1]).slice(0, 5), ["4", "3", "2", "1", "0"]);
  assert.ok(html.includes("not logged") && html.includes("4 nights logged") && html.includes("1 of 4 nights at 8 h or more"));
  assert.ok(renderNightYear({ nights: [], total: 0, target: 8, best: null }).includes("Each night you log"));
});

const PLAN = (more = {}) => ({ name: "Exam", days_left: 4, done: 10, share: 40, left: 30, finished: false, resting: false, text: "Today: 40 min.", note: null, ...more });

test("study plan: today's share, a Focus button until it is done, and rest days off", () => {
  const html = renderStudyPlan({ items: [PLAN({ name: IMG })], share: 40, left: 30 });
  assert.ok(html.includes("10 min of 40 min") && html.includes("30 min left today") && html.includes("--share: 25%"));
  assert.ok(html.includes(`data-focus-goal="${SAFE}"`) && !html.includes("<img"));
  assert.ok(!renderStudyPlan({ items: [PLAN({ done: 40, left: 0 })], share: 40, left: 0 }).includes("data-focus-goal"));
  assert.ok(renderStudyPlan({ items: [PLAN({ resting: true, share: 0, left: 0 })], share: 0, left: 0 }).includes("Rest day"));
});

test("Home shows the plan and reviews only when there is something to do", () => {
  assert.strictEqual(renderHomePlan(null, 0), "");
  assert.strictEqual(renderHomePlan({ items: [PLAN({ share: 0, left: 0 })] }, 0), "");
  const html = renderHomePlan({ items: [PLAN()] }, 1);
  assert.ok(html.includes("1 topic to review today") && html.includes('href="#/study"') && !html.includes("Today: 40 min."));
});

test("review: due topics to rate, and today's ratings that can still change", () => {
  const review = { due: [{ goal: "Exam", topic: IMG, rating: "weak", new: false, since: "2026-12-22" }],
    done: [{ goal: "Exam", topic: "Heaps", rating: "ok", new: false, back: "in 3 days" }], waiting: 2, total: 4, next: null };
  const html = renderReview(review);
  assert.ok(html.includes("rated weak last time") && html.includes("back in 3 days") && html.includes("2 more new topics"));
  assert.strictEqual((html.match(/aria-pressed="true"/g) || []).length, 1);
  assert.ok(html.includes(`data-topic="${SAFE}"`) && !html.includes("<img"));
  assert.ok(renderReview({ due: [], done: [], waiting: 0, total: 2, next: "tomorrow" }).includes("The next one is tomorrow."));
  assert.ok(renderReview(null).includes("data-add-topics"));
});

test("best hours: locked with too few sessions, else the two strongest hours lit", () => {
  assert.ok(renderBestHours({ locked: true, text: "3 of 10 study sessions so far." }).includes("3 of 10"));
  const hours = Array.from({ length: 24 }, (_, h) => (h === 22 || h === 23 ? 60 : 5));
  const html = renderBestHours({ locked: false, hours, best: { start: "22:00", end: "00:00" }, sessions: 12, lines: ["Best at night."] });
  assert.ok(html.includes("Best at night.") && html.includes("12 sessions"));
  assert.strictEqual((html.match(/data-peak|is-peak/g) || []).length, 2);
});

test("grades: standing, what is needed, unlisted weight, and a form that keeps the marks", () => {
  const course = { name: IMG, target: 70, state: "open", text: "You need 75% on Exam to finish on 70%.", standing: 65, missing: 10,
    parts: [{ name: "Coursework", weight: 40, mark: 0 }, { name: "Exam", weight: 50, mark: null }] };
  const html = renderGrades([course]);
  assert.ok(html.includes("65% so far") && html.includes("10% of the grade isn't listed") && html.includes("Not marked") && !html.includes("<img"));
  assert.ok(renderGrades([]).includes("Add a course"));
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
  assert.ok(html.includes("client=a&amp;month=2026-12") && html.includes('data-client-back="c"') && html.includes("45 min of this month"));
  assert.ok(!html.includes("<img") && !html.includes('data-client-edit="c"'));
  assert.strictEqual(money(40000, "UGX"), "UGX 40,000");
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
  const study = modulePanels({ id: "study", review: null, best_hours: null }, { study_plan: null }, 0);
  assert.ok(study.top.includes('data-part="review"') && study.sideEnd.includes('data-part="grades"'));
  const work = modulePanels({ id: "work", week_plan: { outcomes: [], carry: [], range: "" }, clients: null, balance: null }, {}, 0);
  assert.ok(work.top.includes('data-part="outcomes"'));
});
