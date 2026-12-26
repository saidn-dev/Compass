// The page's brain: loads data, draws it, reacts to clicks and typing.
// Data comes from api.js, HTML comes from render.js, and the elements are in index.html.

import * as api from "./api.js";
import "./focusring.js";
import { installShortcuts } from "./shortcuts.js";
import { bindModuleExtras } from "./module-extras.js";
import { openFolds, reopenFolds } from "./folds.js";
import * as motion from "./motion.js";
import * as homesky from "./homesky.js";
import * as onlyClock from "./onlyclock.js";
import { appShown, endLogo } from "./opening.js";
import { askForNotifications, notify } from "./notices.js";
import { keepReminders, phoneApp } from "./phoneapp.js";
import { energyLine, modulePanels, renderHomePlan } from "./panels.js";
import {
  renderBrief, renderScoreChip, renderToday, baselineLine, renderOnboarding, renderHabitGrid, renderGoals, renderTasks,
  renderHabitList, renderGoalList,
  gapText, nudgeTime, renderSleepChoice, renderSleepSuggestion,
  renderStudyGoals, studyDateHint,
  renderWorkQuestion, WORK_QUESTIONS, weekHoursText,
  renderNav, renderNavSheet, renderModulePage, renderModuleEdit,
  renderCheckIn, renderCarryOver, renderInsights,
  renderStartingPoint, renderProjection, renderFirstSession,
  renderFocusCard, renderFocusPage, renderFocusStatsPage, renderStatsPeriod, renderFocusSummary, renderTaskEstimate, renderFocusAreaPicker, renderTaskSearch, durationText,
  timeDigits, renderTaskPopover, recentTasks, escapeHtml, renderOnlyClock,
} from "./render.js";
import { pageFromHash, hashFor } from "./route.js";
import { parseDate } from "./dates.js";
import { bindTide, renderTide } from "./tide.js";
import { bindDial } from "./dial.js";
import { bindFields, setDate } from "./fields.js";
import { icon } from "./icons.js";
import { bindAiPanel } from "./ai-panel.js";
import { sessionCounts } from "./stats.js";
import { dueStopReminder } from "./workstop.js";
import { dueWindDown, windDownLeft, wentToBedKey } from "./winddown.js";
import {
  ADJUST_STEP, adjust,
  IDLE, roundSize, isStrict, startSession, pause, resume, reset, finishEarly, skipBreak, stopCycle, tick,
  keepAway, dropAway, fromSaved, isRunning, isPaused, readoutText, ringShare, startWatch, isLength, MAX_MINUTES,
  sleepStamp, sameTimer, AWAY_GAP,
} from "./timer.js";
import { barModules, navTimer } from "./nav.js";
import { putTime, readTime, setClock, showTime, showTimes, timeIn } from "./times.js";

const MAX_GOALS = 3;
const NOTE_SAVE_DELAY_MS = 500;
const FOCUS_MODULE_IDS = ["study", "work"];
const FOCUS_AREA_KEY = "compass.focus.area";
const STATS_PERIOD_KEY = "compass.focus.statsPeriod";
const BADGES_KEY = "compass.badgesSeen";

// Everything the page knows right now.
let areas = [];        // every module the server offers
let settings = null;   // the user's settings
let today = todayKey();
let day = null;        // today's logged data
let editingGoal = null; // index of the goal being edited in Settings, or null
// The last habit and goal removed in Settings, as { index, item }, so Undo can put them back.
// Kept until the next one is removed or Settings is left.
let removed = { habits: null, goals: null };
let modulePage = null; // the module whose page is showing ("sleep", "study", "work"), or null
let moduleArea = null; // that module's entry from the dashboard, for its panels' buttons
let pageShown = false; // false until the first page has been shown
let carryOver = [];    // yesterday's unfinished tasks offered on Home
let openTasks = [];    // every earlier day's unfinished task, for Home's task search
let focusToday = null; // the dashboard's focus summary, for Home
let focusData = null;  // GET /api/focus, for the Focus page
let statsView = null;  // Focus stats' { period, offset }: see statsOptions
let notePrompt = null; // { date, id } of the session the timer just saved: offer "Add a note"
let pendingFocusTask = null; // a Home task's Focus button: picked on the Focus page's timer
let insights = null;     // GET /api/insights, for the Insights page's drawing
let pendingClient = null; // a project's "Time this": picked in the Work page's timer
let navPage = "home";     // the page the menu marks as current
let navMarks = null;      // GET /api/nav for today: the menu's marks
let picking = null;       // the modules ticked while the More sheet is choosing the bar's
const fresh = () => ({ week: 0, pick: null, goal: null, last: null, dayStop: null, rowStop: null, stop: null, only: null, before: false });
const drawn = { wide: true, ...fresh() }; // what a page's drawing remembers for one visit (sky.js, seam.js)

const $ = (id) => document.getElementById(id);

// --- Small helpers ---

// Today's date as "YYYY-MM-DD" in the user's own time zone (not UTC).
function todayKey() {
  const d = new Date();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const date = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${month}-${date}`;
}

// Names the page on <body> and dresses it: marble for the pages that have moved to it, the older look for the rest.
function wear(page) {
  document.body.dataset.page = page;
  if (page !== "home") homesky.hideHomeSky();
  if (motion.LOOK.has(page)) document.body.dataset.look = "marble";
  else delete document.body.dataset.look;
}

// Shows one view ("onboarding", "dashboard", "module", "focus", "insights" or "settings") and hides the others.
// The nav is hidden during onboarding.
function showView(name) {
  // Focus stats slides in from the right; going back, Focus slides in from the left.
  const stats = $("focus-stats-view");
  const focus = $("focus-view");
  const sliding = name === "focus-stats" && stats.hidden ? stats
    : name === "focus" && !stats.hidden ? focus : null;
  $("loading").hidden = true;
  $("onboarding-view").hidden = name !== "onboarding";
  $("dashboard-view").hidden = name !== "dashboard";
  $("module-view").hidden = name !== "module";
  $("focus-view").hidden = name !== "focus";
  $("focus-stats-view").hidden = name !== "focus-stats";
  $("insights-view").hidden = name !== "insights";
  $("settings-view").hidden = name !== "settings";
  $("side-nav").hidden = name === "onboarding";
  appShown();
  if (name === "onboarding") {
    motion.endOpening();
    wear("onboarding");
  }
  if (sliding && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    sliding.classList.remove("is-entering");
    void sliding.offsetWidth; // restart the animation
    sliding.classList.add("is-entering");
    sliding.addEventListener("animationend", (event) => {
      if (event.target === sliding) sliding.classList.remove("is-entering");
    });
  }
}

// Puts a message in one of the small red boxes under a form. Empty text hides it.
function showFormError(id, message) {
  $(id).textContent = message || "";
  $(id).hidden = !message;
}

function showBanner(message) {
  endLogo(); // an error is never kept waiting
  motion.endOpening();
  $("error-message").textContent = message;
  $("error-banner").hidden = false;
}

// Runs an action and shows any server error in the banner, so one failed
// request never leaves the page silently broken.
async function safely(action) {
  try {
    await action();
  } catch (error) {
    showBanner(error.message || "Something went wrong.");
  }
}

// Saves the settings in changes that differ from the ones this page holds, and only those:
// sending all of them would put back whatever a phone or another tab changed since.
async function saveChanged(changes) {
  const differs = (key) => JSON.stringify(changes[key]) !== JSON.stringify(settings[key]);
  settings = await api.patchSettings(Object.fromEntries(Object.keys(changes).filter(differs).map((key) => [key, changes[key]])));
}

// The value of every ticked "modules" checkbox inside a form.
function tickedModules(form) {
  return [...form.querySelectorAll('input[name="modules"]:checked')].map((box) => box.value);
}

// --- Start up ---

function showTodayLabel() {
  $("today-label").textContent = new Date().toLocaleDateString("en-GB", {
    weekday: "long", day: "numeric", month: "long",
  });
}

async function start() {
  showTodayLabel();
  [areas, settings] = await Promise.all([api.getAreas(), api.getSettings()]);
  if (settings.onboarded) await showPage();
  else showOnboarding();
}

// --- Pages and the nav ---

// What the menu draws besides its links.
function navView() {
  return {
    marks: navMarks?.date === today ? navMarks.marks : [],
    timer,
    now: Date.now(),
    picked: settings.nav_bar,
    open: $("nav-sheet").open,
  };
}

const navModules = () => areas.filter((a) => settings.modules.includes(a.id)).map((a) => a.id);

// Draws the nav's links, with the page showing marked as current. Between the pages that share
// marble.css the links stay and their mark travels.
function drawNav(current = navPage) {
  navPage = current;
  const links = $("nav-links");
  $("side-nav").hidden = false; // the menu doesn't wait for the page's numbers
  const was = motion.navNow(links);
  motion.redraw(links, renderNav(areas, settings.modules, current, navView()));
  motion.navMoves(links, was);
  if (links.dataset.marked === undefined || !motion.LOOK.has(current)) {
    delete links.dataset.marked;
    links.querySelector(":scope > .mark")?.remove();
  } else {
    motion.moveMark(links);
  }
  if ($("nav-sheet").open) drawSheet();
  showCuts();
}

// Where the column's modules scroll, the cut end fades.
function showCuts() {
  const list = $("nav-links").querySelector(".nav-modules");
  if (!list) return;
  list.toggleAttribute("data-cut-top", list.scrollTop > 1);
  list.toggleAttribute("data-cut-bottom", list.scrollTop + list.clientHeight < list.scrollHeight - 1);
}

// Asks for today's marks again. A failure leaves the links without them and says nothing.
let navAsked = 0;
async function loadNav() {
  if (!settings?.onboarded) return;
  const turn = ++navAsked;
  const answer = await api.getNav(today).catch(() => null);
  if (turn !== navAsked) return;
  navMarks = answer;
  drawNav();
}
api.onSaved(loadNav);

// --- The More sheet ---

function drawSheet() {
  motion.redraw($("nav-sheet"), renderNavSheet(areas, settings.modules, navPage, { ...navView(), ticks: picking }));
}

let sheetLinked = false; // a link was picked, so the focus goes to its page and not back to More

$("nav-links").addEventListener("click", (event) => {
  if (!event.target.closest(".nav-more")) return;
  picking = null;
  sheetLinked = false;
  drawSheet();
  $("nav-sheet").showModal();
  drawNav();
});
$("nav-links").addEventListener("scroll", () => {
  showCuts();
  motion.placeMarks();
}, { capture: true, passive: true });
new ResizeObserver(showCuts).observe($("side-nav"));

$("nav-sheet").addEventListener("click", (event) => {
  const sheet = $("nav-sheet");
  if (event.target.closest("a")) {
    sheetLinked = true;
    sheet.close();
  } else if (event.target.closest("[data-nav-close]")) {
    sheet.close();
  } else if (event.target.closest("[data-nav-choose]")) {
    picking = barModules(navModules(), settings.nav_bar);
    drawSheet();
    sheet.querySelector("input")?.focus();
  } else if (event.target.closest("[data-nav-done]")) {
    safely(async () => {
      await saveChanged({ nav_bar: picking });
      sheet.close();
    });
  } else if (event.target === sheet) {
    const box = sheet.getBoundingClientRect();
    const outside = event.clientX < box.left || event.clientX > box.right
      || event.clientY < box.top || event.clientY > box.bottom;
    if (outside) sheet.close();
  }
});
$("nav-sheet").addEventListener("change", () => {
  picking = [...$("nav-sheet").querySelectorAll("input:checked")].map((box) => box.value);
  drawSheet();
});
$("nav-sheet").addEventListener("close", () => {
  picking = null;
  drawNav();
  if (!sheetLinked) $("nav-links").querySelector(".nav-more")?.focus();
});

// Reads the address ("#/sleep") and shows that page. An address that doesn't
// match a page is put right, so the address bar always says what is showing.
let pageTurn = 0;
async function showPage(moveFocus = true) {
  setClock(settings.clock);
  if (!settings.onboarded) return;
  const page = pageFromHash(location.hash, settings.modules);
  const turn = ++pageTurn;
  const before = document.body.dataset.page;
  const tapped = motion.byHand();
  if (page !== "home") motion.endOpening();
  if (before !== page) onlyClock.finish(); // Back, or a shortcut, from only the clock
  if (location.hash !== hashFor(page)) history.replaceState(null, "", hashFor(page));
  if ($("nav-sheet").open) {
    sheetLinked = true;
    $("nav-sheet").close();
  }
  drawNav(page);
  $("nav-links").querySelector(".nav-modules [aria-current]")?.scrollIntoView({ block: "nearest" });
  loadNav();
  if (page !== "focus") pendingFocusTask = null; // a Home task picked for Focus is used once
  if (page !== "settings") removed = { habits: null, goals: null };
  // The page's name on <body> lets the stylesheet give each page its own glow. To or from a page in
  // marble.css the look changes together with the content, so nothing flashes in the wrong clothes.
  const together = pageShown && (motion.LOOK.has(before) || motion.LOOK.has(page));
  if (!together) wear(page);
  modulePage = null;
  if (before !== page) {
    Object.assign(drawn, fresh());
    pendingClient = null;
  }
  let view = "module";
  if (page === "home") {
    await loadDashboard();
    view = "dashboard";
  } else if (page === "settings") {
    drawSettings();
    if (before !== page) aiPanel.draw({ again: true });
    view = "settings";
  } else if (page === "insights") {
    insights = await api.getInsights(today);
    drawInsights();
    view = "insights";
  } else if (page === "focus") {
    $("focus-stats-body").innerHTML = "";
    await loadFocusPage();
    view = "focus";
  } else if (page === "focus-stats") {
    const payload = await api.getFocus(today);
    $("focus-body").innerHTML = "";
    focusData = payload;
    $("focus-stats-body").innerHTML = renderFocusStatsPage(payload, today, statsOptions());
    showChosenTabs();
    view = "focus-stats";
  } else {
    await loadModulePage(page);
  }
  if (turn !== pageTurn) return; // another page was asked for meanwhile
  if (page === "home") {
    await skyReady();
    if (turn !== pageTurn) return;
  }
  if (view === "module") modulePage = page;
  wear(page);
  const slides = [before, page].sort().join() === "focus,focus-stats"; // these two have their own way across
  showView(view);
  if (page === "home") homesky.showHomeSky();
  // The two timers share element ids, so only the one showing keeps its own.
  if (view !== "module") $("focus-timer")?.replaceChildren();
  if (view !== "focus") $("focus-page-timer")?.replaceChildren();
  showLatestWeeks();
  if (motion.LOOK.has(page)) {
    motion.placeMarks();
    if (page !== before && tapped && pageShown && !slides) motion.pageArrives($(`${view}-view`));
  }
  if (page === "home") {
    motion.scoresMove($("dashboard-view"));
    motion.homeReady();
  }
  if (page === "focus") roomFollows();
  if (page === "focus-stats") showNewBadges();
  // Move focus to the new page's heading so screen readers read it,
  // but not on the very first page: that would steal focus on load.
  if (pageShown && moveFocus) $(`${view}-view`).querySelector("h1").focus();
  const first = !pageShown;
  pageShown = true;
  if (page === "focus") motion.land();
  if (first) reopenClock();
}

// Clicking a nav link, Back and Forward all change the address.
window.addEventListener("hashchange", () => safely(() => showPage()));

// Minutes since midnight, for the energy panel and the Focus page's energy line.
function minutesNow() {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

// On a narrow screen a year grid scrolls sideways: open it at the latest weeks.
function showLatestWeeks() {
  for (const year of document.querySelectorAll("#focus-stats-body .year-wrap, #module-body .year-wrap")) {
    year.scrollLeft = year.scrollWidth;
  }
}

// The Sleep page's year starts folded, so it can only scroll to this week once it opens.
$("module-body").addEventListener("toggle", (event) => {
  if (event.target.open && event.target.dataset.fold === "year") showLatestWeeks();
}, true); // toggle doesn't bubble

// What a module's page shows, fetched fresh: { area, html }.
async function fetchModulePage(id) {
  // The focus log feeds the task popover's Recent tab and session counts on Study and Work.
  const [dashboard, todayData, focus] = await Promise.all([getDashboard(), api.getDay(today),
    FOCUS_MODULE_IDS.includes(id) ? api.getFocus(today) : null]);
  day = todayData;
  if (focus) focusData = focus;
  const area = dashboard.areas.find((a) => a.id === id);
  drawn.wide = roomy();
  const html = renderModulePage(area, dashboard.dates, today, day, settings, focusPanel(id),
    id === "sleep" ? stampState(stampSteps()) : "none", modulePanels(area, dashboard, minutesNow(), day, settings, drawn));
  return { area, html };
}

const dial = bindDial($("module-view"));
bindFields(document, () => today);

// Loads one module's page and draws it.
async function loadModulePage(id) {
  const { area, html } = await fetchModulePage(id);
  const body = $("module-body");
  const open = moduleArea?.id === area.id ? openFolds(body) : []; // a save draws the same page again
  moduleArea = area;
  $("module-title").textContent = area.label;
  body.innerHTML = html;
  reopenFolds(body, open);
  dial.reset();
  showChosenTabs();
  showLatestWeeks();
}

// The Focus page uses the same Study/Work modules and the same timer; nothing is stored
// per-page except the small view choices in localStorage.
function enabledFocusAreas() {
  return FOCUS_MODULE_IDS.filter((id) => settings && settings.modules.includes(id));
}

function focusAreaOptions() {
  return enabledFocusAreas().map((id) => ({
    id, label: areas.find((area) => area.id === id)?.label || (id === "study" ? "Study" : "Work"),
  }));
}

function studyGoalNames() {
  return settings ? settings.study_goals.map((goal) => goal.name) : [];
}

function habitNames() {
  return settings && Array.isArray(settings.habits) ? settings.habits.map((habit) => habit.name) : [];
}

// What the Focus page's task popover lists besides today's tasks: recent sessions' tasks
// in that area, and the habits.
function taskSources(area) {
  return { area, recent: recentTasks(focusData?.log, area), habits: habitNames(), preset: pendingFocusTask,
    estimates: settings?.focus?.estimates || {}, tallies: sessionCounts(focusData?.sessions || []),
    clients: settings?.clients || [], lastClient: lastClient(), client: area === "work" ? pendingClient : null };
}

// The client of the latest Work session, offered for the next one (null when it is archived).
function lastClient() {
  for (const entry of focusData?.log || []) {
    const last = [...(entry.sessions || [])].reverse().find((s) => s.client);
    if (last) return (settings?.clients || []).some((c) => c.id === last.client && !c.archived) ? last.client : null;
  }
  return null;
}

// The chosen task's sessions line under the picker, drawn again whenever the task changes.
function drawEstimate(form) {
  const slot = form?.querySelector("[data-task-estimate-slot]");
  if (!slot) return;
  const name = form.querySelector("#focus-task")?.value || "";
  const { estimates, tallies } = taskSources(form.dataset.area);
  slot.innerHTML = renderTaskEstimate(name, tallies[name] || 0, estimates[name] || 0);
}

function chosenFocusArea() {
  const enabled = enabledFocusAreas();
  if (enabled.includes(timer.area)) return timer.area; // a running session picks its own area
  const saved = readStored(FOCUS_AREA_KEY);
  if (enabled.includes(saved)) return saved;
  return enabled.includes("study") ? "study" : enabled[0] || "study";
}

function focusOptions(area) {
  return {
    areas: focusAreaOptions(), area, goals: studyGoalNames(),
    mode: tabChoices()[`focus-${area}`] || "timer", today, habits: habitNames(), preset: pendingFocusTask,
    dailyGoal: settings.focus?.daily_goal || 0, notePrompt, estimates: settings.focus?.estimates || {},
    clients: settings.clients, lastClient: lastClient(), energyLine: energyLine(focusData?.energy, minutesNow()),
  };
}

function focusMarkup(data, area, message) {
  return renderFocusPage(data, timer, (day && day.tasks) || [], Date.now(), message, focusOptions(area));
}

async function loadFocusPage() {
  const [payload, todayData] = await Promise.all([api.getFocus(today), api.getDay(today)]);
  day = todayData;
  focusData = payload;
  $("focus-body").innerHTML = focusMarkup(focusData, chosenFocusArea(), focusMessage);
  showChosenTabs();
}

// --- Onboarding ---

// Every step, in order. Each is a <div id="onboarding-step-NAME"> in index.html.
const ALL_STEPS = ["welcome", "modules", "sleep", "study", "work", "start", "habits", "goals", "session"];
let onboardingStep = "welcome"; // the step showing right now

// Study and Work are the modules with focus time: the starting point and first session are for them.
const focusModules = () => settings.modules.filter((id) => id === "study" || id === "work");

// The steps this user goes through: Sleep, Study and Work only if they picked them; the
// starting point and the first focus session only with Study or Work.
function onboardingSteps() {
  const picked = settings.modules;
  const steps = ["welcome", "modules"];
  if (picked.includes("sleep")) steps.push("sleep");
  if (picked.includes("study")) steps.push("study");
  if (picked.includes("work")) steps.push("work");
  const focus = focusModules().length > 0;
  if (focus) steps.push("start");
  steps.push("habits", "goals");
  if (focus) steps.push("session");
  return steps;
}

// Shows one step, hides the others, writes "Step X of N", and moves focus to its
// heading so screen readers read it.
function showOnboardingStep(step) {
  for (const name of ALL_STEPS) {
    $(`onboarding-step-${name}`).hidden = name !== step;
  }
  const steps = onboardingSteps();
  $(`onboarding-step-${step}`).querySelector(".step-label").textContent =
    `Step ${steps.indexOf(step) + 1} of ${steps.length}`;
  onboardingStep = step;
  $(`onb-heading-${step}`).focus();
}

// Draws steps from what is saved, so going back (or coming back later) shows earlier choices.
function drawOnboardingModules() {
  $("onboarding-options").innerHTML = renderOnboarding(areas, settings.modules, settings.targets);
}

function drawOnboardingSleep() {
  $("onboarding-sleep-choice").innerHTML = renderSleepChoice(settings, "onb", true);
  // The "Let's work it out" answers are never saved, so they start empty every time.
  $("onboarding-sleep-help").hidden = true;
  for (const field of $("onboarding-sleep-help").querySelectorAll("select, input")) {
    if (field.type === "checkbox") field.checked = false;
    else field.value = "";
  }
  $("onboarding-sleep-suggestion").innerHTML = "";
  showFormError("onboarding-sleep-error", "");
}

// The saved study hours a week, or the default.
function studyHours() {
  const saved = settings.targets.find((t) => t.area_id === "study");
  return saved ? saved.target : areas.find((a) => a.id === "study").default_target;
}

// Study: the saved goals (or one empty row) and the saved hours (or the default).
function drawOnboardingStudy() {
  $("onboarding-study").innerHTML = renderStudyGoals(settings.study_goals, studyHours(), "onb", today);
  showFormError("onboarding-study-error", "");
}

// The saved work hours a week, or the default.
function workHours() {
  const saved = settings.targets.find((t) => t.area_id === "work");
  return saved ? saved.target : areas.find((a) => a.id === "work").default_target;
}

// Work: one question at a time (workScreen 0 to 5), filled in from what is saved.
let workScreen = 0;
const LAST_WORK_SCREEN = WORK_QUESTIONS.length - 1;

function drawOnboardingWork() {
  $("onboarding-work").innerHTML = renderWorkQuestion(workScreen, settings.work, workHours(), "onb", { hideLegend: true });
  $("onb-heading-work").textContent = WORK_QUESTIONS[workScreen];
  $("onboarding-work-sub").textContent = `Work \u00b7 ${workScreen + 1} of ${WORK_QUESTIONS.length}`;
  showFormError("onboarding-work-error", "");
}

function drawOnboardingHabits() {
  $("onboarding-habits").innerHTML = renderHabitList(settings.habits);
}

// The starting point: the honest estimates, with the projection hidden until asked for.
function drawOnboardingStart() {
  $("onboarding-start-fields").innerHTML = renderStartingPoint(settings.modules, settings.starting_point);
  $("onboarding-projection").innerHTML = "";
  $("onboarding-start-submit").textContent = "Show my projection";
  showFormError("onboarding-start-error", "");
}

function drawOnboardingSession() {
  $("onboarding-session-fields").innerHTML = renderFirstSession(settings.modules);
  showFormError("onboarding-session-error", "");
}

// Goals end onboarding unless the first focus session comes after them.
function drawOnboardingGoals() {
  $("onboarding-goals-submit").textContent = onboardingSteps().includes("session") ? "Next" : "Start";
}

// Draws a step (if it has anything to draw) and shows it.
// For Work, screen says which of its six questions to show.
function goToStep(step, screen = 0) {
  if (step === "modules") drawOnboardingModules();
  if (step === "sleep") drawOnboardingSleep();
  if (step === "study") drawOnboardingStudy();
  if (step === "work") {
    workScreen = screen;
    drawOnboardingWork();
  }
  if (step === "habits") drawOnboardingHabits();
  if (step === "start") drawOnboardingStart();
  if (step === "goals") drawOnboardingGoals();
  if (step === "session") drawOnboardingSession();
  showOnboardingStep(step);
}

// The step after the one showing. Worked out again each time, because picking
// areas changes which steps there are.
function nextStep() {
  const steps = onboardingSteps();
  return steps[steps.indexOf(onboardingStep) + 1];
}

// A slow picture must not hold Home back.
const skyReady = () => Promise.race([homesky.prepareHomeSky(), new Promise((done) => setTimeout(done, 1200))]);

// The setup screens (onboarding.js). The older steps in this file open only with ?setup=old, until they are removed.
async function showSetup() {
  const { openSetup } = await import("./onboarding.js");
  showView("onboarding");
  document.body.dataset.look = "marble";
  setClock(settings.clock);
  await openSetup({
    host: $("onboarding-view"), areas, settings, today, askForNotifications,
    changed: (saved) => { settings = saved; },
    async finish() {
      await skyReady();
      motion.openAfterSetup();
      try {
        await finishOnboarding();
      } catch (problem) {
        motion.endOpening(); // back to the setup, which says what went wrong
        throw problem;
      }
    },
  });
}

// Starts onboarding at the welcome step. Someone who closed the tab halfway
// starts here again, with what they already saved filled in.
function showOnboarding() {
  if (new URLSearchParams(location.search).get("setup") !== "old") return safely(showSetup);
  drawOnboardingModules();
  $("onboarding-goals-form").reset();
  for (const id of ["onboarding-error", "onboarding-sleep-error", "onboarding-study-error", "onboarding-work-error", "onboarding-habits-error", "onboarding-goals-error"]) {
    showFormError(id, "");
  }
  showView("onboarding");
  showOnboardingStep("welcome");
}

// The last step: marks onboarding as done (the server never does this by itself),
// saving any goals at the same time, then opens the dashboard.
async function finishOnboarding(goals = [], page = "home") {
  await saveChanged({ onboarded: true, ...(goals.length > 0 ? { goals } : {}) });
  history.replaceState(null, "", hashFor(page));
  pageShown = true;
  await showPage();
}

// Welcome.
$("onboarding-start").addEventListener("click", () => showOnboardingStep("modules"));

// Areas: save the modules (new ones get default targets), then go on to the first screen of the chosen areas.
$("onboarding-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    settings = await api.postOnboarding(tickedModules(event.target));
    showFormError("onboarding-error", "");
    goToStep(nextStep());
  } catch (error) {
    showFormError("onboarding-error", error.message);
  }
});

// Sleep, "Let's work it out": send the answers (skipped ones left out) and show the suggestion.
$("onboarding-sleep-suggest").addEventListener("click", async () => {
  const help = $("onboarding-sleep-help");
  const answers = {
    habits: [...help.querySelectorAll('input[name="sleep-habit"]:checked')].map((box) => box.value),
  };
  for (const field of help.querySelectorAll('select, input[data-time]')) {
    if (field.value) answers[field.name] = field.matches("[data-time]") ? timeIn(field) : field.value;
  }
  try {
    const suggestion = await api.getSleepSuggestion(answers);
    $("onboarding-sleep-suggestion").innerHTML = renderSleepSuggestion(suggestion);
    showFormError("onboarding-sleep-error", "");
    $("onboarding-sleep-suggestion").querySelector("input").focus();
  } catch (error) {
    showFormError("onboarding-sleep-error", error.message);
  }
});

// Sleep: save the goal or schedule, then go on.
$("onboarding-sleep-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const choice = readSleepChoice(event.target);
  if (choice.error) return showFormError("onboarding-sleep-error", choice.error);
  try {
    await saveChanged(withSleepChoice(settings, choice));
    showFormError("onboarding-sleep-error", "");
    goToStep(nextStep());
  } catch (error) {
    showFormError("onboarding-sleep-error", error.message);
  }
});

// Study: "+ Add another" and "Remove" redraw the rows, keeping anything typed so far.
// Used by onboarding ("onb") and the Study page ("mod").
function changeStudyRows(event, container, prefix) {
  const add = event.target.closest("[data-add-study]");
  const remove = event.target.closest("[data-remove-study]");
  if (!add && !remove) return;
  const rows = readStudyRows(container);
  if (add) rows.push({ name: "", date: null });
  if (remove) rows.splice(Number(remove.dataset.removeStudy), 1);
  const hours = container.querySelector('input[name="study-hours"]').value;
  container.innerHTML = renderStudyGoals(rows, hours, prefix, today, prefix === "mod");
  if (add) {
    const names = container.querySelectorAll('input[name="study-name"]');
    names[names.length - 1].focus();
  } else {
    container.querySelector("[data-add-study]").focus();
  }
}

$("onboarding-study").addEventListener("click", (event) => changeStudyRows(event, $("onboarding-study"), "onb"));

// Study: check the goals and hours, save them, then go on.
$("onboarding-study-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const container = $("onboarding-study");
  const hoursText = container.querySelector('input[name="study-hours"]').value;
  const { goals, hours, error } = checkStudy(readStudyRows(container), hoursText);
  if (error) return showFormError("onboarding-study-error", error);
  try {
    await saveChanged(withStudy(settings, goals, hours));
    showFormError("onboarding-study-error", "");
    goToStep(nextStep());
  } catch (error) {
    showFormError("onboarding-study-error", error.message);
  }
});

// Work: after a screen, show the next one, or the next step after the last.
function afterWorkScreen() {
  if (workScreen < LAST_WORK_SCREEN) goToStep("work", workScreen + 1);
  else goToStep(nextStep());
}

// Work: check the answer, save it, then go on.
$("onboarding-work-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const { changes, hours, error } = readWorkAnswer(workScreen, $("onboarding-work"));
  if (error) return showFormError("onboarding-work-error", error);
  try {
    await saveChanged(withWork(settings, changes, hours));
    showFormError("onboarding-work-error", "");
    afterWorkScreen();
  } catch (error) {
    showFormError("onboarding-work-error", error.message);
  }
});

// Work: skipping saves nothing from this screen.
$("onboarding-work-skip").addEventListener("click", afterWorkScreen);

// Habits: each Add or Remove saves straight away and redraws the list.
async function saveOnboardingHabits(habits) {
  await saveChanged({ habits });
  drawOnboardingHabits();
  showFormError("onboarding-habits-error", "");
}

$("onboarding-habit-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = $("onb-habit-name").value.trim();
  if (!name) return showFormError("onboarding-habits-error", "Give the habit a name.");
  // A short id that stays the same if the habit is renamed later.
  const id = "h" + Date.now().toString(36);
  try {
    await saveOnboardingHabits([...settings.habits, { id, name }]);
    $("onb-habit-name").value = "";
  } catch (error) {
    showFormError("onboarding-habits-error", error.message);
  }
});

$("onboarding-habits").addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove-habit]");
  if (!button) return;
  const index = Number(button.dataset.removeHabit);
  safely(() => saveOnboardingHabits(settings.habits.filter((_, i) => i !== index)));
});

// Next and Skip both move on; habits already added stay saved either way.
$("onboarding-habits-next").addEventListener("click", () => goToStep("goals"));
$("onboarding-skip-habits").addEventListener("click", () => goToStep("goals"));

// Starting point: the first Submit saves the estimates and shows the projection;
// the second goes on. Changing a number shows the projection button again.
$("onboarding-start-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if ($("onboarding-projection").innerHTML.trim() !== "") return goToStep(nextStep());
  const start = { date: today, study_hours: null, work_hours: null };
  for (const input of event.target.querySelectorAll("input")) {
    const text = input.value.trim();
    if (text === "") continue;
    const hours = Number(text);
    if (!(hours >= 0 && hours <= 168)) return showFormError("onboarding-start-error", "Hours a week must be between 0 and 168.");
    start[input.name] = hours;
  }
  try {
    await saveChanged({ starting_point: start });
    showFormError("onboarding-start-error", "");
    const estimates = { study: start.study_hours, work: start.work_hours };
    const projection = renderProjection(estimates, settings.targets);
    if (!projection) return goToStep(nextStep());  // nothing estimated: nothing to project
    $("onboarding-projection").innerHTML = projection;
    $("onboarding-start-submit").textContent = "Next";
  } catch (error) {
    showFormError("onboarding-start-error", error.message);
  }
});

$("onboarding-start-form").addEventListener("input", () => {
  $("onboarding-projection").innerHTML = "";
  $("onboarding-start-submit").textContent = "Show my projection";
});

// Goals: save any goals that have a name, then finish (or go on to the first session).
// Rows left blank are ignored.
async function afterGoals(goals) {
  if (!onboardingSteps().includes("session")) return finishOnboarding(goals);
  if (goals.length > 0) await saveChanged({ goals });
  goToStep("session");
}

$("onboarding-goals-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const goals = [];
  for (const row of event.target.querySelectorAll(".goal-row")) {
    const name = row.querySelector('input[name="name"]').value.trim();
    const detail = row.querySelector('input[name="detail"]').value.trim();
    if (name) goals.push({ name, percent: 0, detail });
  }
  try {
    await afterGoals(goals);
  } catch (error) {
    showFormError("onboarding-goals-error", error.message);
  }
});

$("onboarding-skip-goals").addEventListener("click", () => safely(() => afterGoals([])));

// First focus session: finish onboarding and open the module's page with the timer running.
$("onboarding-session-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target;
  const area = form.querySelector('input[name="session-area"]:checked, input[type="hidden"][name="session-area"]').value;
  const minutes = Number(form.querySelector('input[name="session-minutes"]:checked').value);
  try {
    askForNotifications();
    focusMessage = "";
    setTimer(startSession({ area, task: null, minutes, options: settings.focus }, Date.now()));
    await finishOnboarding([], area);
    announce(`Your first session started: ${minutes} minutes.`);
  } catch (error) {
    showFormError("onboarding-session-error", error.message);
  }
});

$("onboarding-skip-session").addEventListener("click", () => safely(() => finishOnboarding()));

// Back buttons: go to the step before the one showing, redrawn from what is saved.
$("onboarding-view").addEventListener("click", (event) => {
  if (!event.target.closest("[data-back]")) return;
  if (onboardingStep === "work" && workScreen > 0) return goToStep("work", workScreen - 1);
  const steps = onboardingSteps();
  const previous = steps[steps.indexOf(onboardingStep) - 1];
  // Going back into Work lands on its last question; other steps ignore the screen.
  if (previous) goToStep(previous, LAST_WORK_SCREEN);
});

// --- Sleep answers (onboarding and Settings) ---

// Shows only the panel for the chosen answer (goal, schedule or help) inside one form.
function showSleepPanels(form, mode) {
  for (const panel of form.querySelectorAll(".sleep-panel")) {
    panel.hidden = panel.dataset.mode !== mode;
  }
}

// Reads the Sleep answer from a form: { schedule, hours, error }.
// A schedule is { bedtime, wake_time }; a goal is hours with no schedule.
function readSleepChoice(form) {
  const mode = form.querySelector('input[name="sleep-mode"]:checked').value;
  const value = (name) => {
    const field = form.querySelector(`[name="${name}"]`);
    return field ? (field.matches("[data-time]") ? timeIn(field) : field.value.trim()) : "";
  };
  const failed = (error) => ({ schedule: null, hours: null, error });

  // "Let's work it out" saves what is in the suggestion, so there must be one.
  let prefix = "sleep";
  if (mode === "help") {
    if (!form.querySelector(".sleep-suggestion")) return failed('Press "Show my suggestion" first.');
    prefix = "sugg";
  }

  if (mode === "schedule" || (mode === "help" && form.querySelector('[name="sugg-bed"]'))) {
    const bedtime = value(`${prefix}-bed`);
    const wakeTime = value(`${prefix}-wake`);
    if (!bedtime || !wakeTime || bedtime === wakeTime) return failed("Fill in both times, and make them different.");
    // The wind-down switch is on the Sleep page's Edit form only; elsewhere it stays on.
    const windDown = form.querySelector('input[name="sleep-wind-down"]');
    return { schedule: { bedtime, wake_time: wakeTime, wind_down: windDown ? windDown.checked : true }, hours: null, error: "" };
  }

  const hours = Number(value(`${prefix}-hours`));
  if (!(hours > 0 && hours <= 24)) return failed("Sleep hours must be a number above 0 and up to 24.");
  return { schedule: null, hours, error: "" };
}

// Settings with the Sleep answer in: a schedule (the server sets the sleep target
// from its times), or a goal in hours with no schedule.
function withSleepChoice(current, choice) {
  if (choice.schedule) return { ...current, sleep_schedule: choice.schedule };
  const target = { area_id: "sleep", target: choice.hours, mode: "up" };
  return { ...current, sleep_schedule: null, targets: mergeTargets(current.targets, [target]) };
}

// --- Study answers ---

// The goal rows as typed: [{ name, date, badDate }], names trimmed, a blank date as null.
// badDate: a half-typed date (e.g. no year), which the browser reports as blank.
// The Study form's rows as typed. dateText is what was written; date is what it was read as
// (null when blank), badDate is true when it can't be read. stepsText and topicsText are null
// without their boxes (onboarding).
function readStudyRows(container) {
  return [...container.querySelectorAll(".study-goal-row")].map((row) => {
    const dateText = row.querySelector('input[name="study-date"]').value.trim();
    const read = parseDate(dateText, today);
    const hours = row.querySelector('input[name="study-goal-hours"]').value.trim();
    const steps = row.querySelector('textarea[name="study-steps"]');
    const topics = row.querySelector('textarea[name="study-topics"]');
    return {
      name: row.querySelector('input[name="study-name"]').value.trim(),
      dateText,
      date: read ? read.date : null,
      badDate: read === null,
      hours: hours === "" ? null : Number(hours),
      stepsText: steps ? steps.value : null,
      topicsText: topics ? topics.value : null,
    };
  });
}

const MAX_STEPS = 10;
const MAX_TOPICS = 40;
const MAX_STEP_TEXT = 100;

// A Steps box's lines, blank ones dropped.
function stepLines(text) {
  return text.split("\n").map((line) => line.trim()).filter(Boolean);
}

// Checks the Study page: { goals, hours, error }. Fully blank rows are dropped.
// Each goal's steps are a list of texts, or null when the form had no Steps box.
function checkStudy(rows, hoursText) {
  const kept = rows.filter((g) => g.name || g.dateText || g.stepsText?.trim() || g.topicsText?.trim());
  if (!kept.some((g) => g.name)) return { error: "Tell Compass what you're studying for." };
  if (kept.some((g) => !g.name)) return { error: "Give each goal a name, or remove it." };
  const number = (g) => rows.indexOf(g) + 1;
  const bad = kept.find((g) => g.badDate);
  if (bad) return { error: `Can't read the date for goal ${number(bad)}. Try “in 12 days”, “next Monday” or “5 Dec”, or clear it.` };
  const badHours = kept.find((g) => g.hours !== null && !(g.hours > 0 && g.hours <= 1000));
  if (badHours) return { error: `Hours for goal ${number(badHours)} must be between 0 and 1000, or blank.` };
  for (const g of kept) {
    for (const [text, most, one, many] of [[g.stepsText, MAX_STEPS, "step", "steps"], [g.topicsText, MAX_TOPICS, "topic", "topics"]]) {
      if (text === null) continue;
      const lines = stepLines(text);
      if (lines.length > most) return { error: `Goal ${number(g)} has ${lines.length} ${many}. Keep it to ${most}.` };
      if (lines.some((line) => line.length > MAX_STEP_TEXT)) {
        return { error: `Keep each ${one} for goal ${number(g)} under ${MAX_STEP_TEXT} characters.` };
      }
    }
  }
  const lines = (text) => (text === null ? null : stepLines(text));
  const goals = kept.map(({ name, date, hours, stepsText, topicsText }) => (
    { name, date, hours, steps: lines(stepsText), topics: lines(topicsText) }));
  const hours = Number(hoursText);
  if (hoursText.trim() === "" || !(hours > 0 && hours <= 168)) {
    return { error: "Hours a week must be between 0 and 168." };
  }
  return { goals, hours };
}

// The goals to save, with steps and review topics. A goal keeps its saved ones when the form
// had none to show (onboarding); a step keeps its tick, and a topic its ratings, when its text
// is unchanged. The saved goal is found by name, else by position, so renaming a goal keeps them.
function withSteps(oldGoals, goals) {
  return goals.map((g, i) => {
    const old = oldGoals.find((o) => o.name === g.name) || oldGoals[i];
    const oldSteps = old?.steps || [];
    const oldTopics = old?.topics || [];
    return {
      ...g,
      steps: g.steps === null ? oldSteps : keepTicks(oldSteps, g.steps),
      topics: g.topics === null ? oldTopics
        : [...new Set(g.topics)].map((text) => oldTopics.find((t) => t.text === text) || { text }),
    };
  });
}

// Step texts as saved steps: a step keeps its tick when its text is unchanged.
function keepTicks(oldSteps, texts) {
  return texts.map((text) => ({ text, done: (oldSteps || []).some((s) => s.text === text && s.done) }));
}

// Settings with new study goals and hours. Keeps a saved "Stay under" rule,
// since the Study page has no choice for it.
function withStudy(oldSettings, goals, hours) {
  const saved = oldSettings.targets.find((t) => t.area_id === "study");
  const target = { area_id: "study", target: hours, mode: saved ? saved.mode : "up" };
  return {
    ...oldSettings,
    study_goals: withSteps(oldSettings.study_goals, goals),
    targets: mergeTargets(oldSettings.targets, [target]),
  };
}

// --- Work answers ---

// Reads the Work question showing in container: { changes, hours, error }.
// changes is part of the work profile; nothing answered gives {} (the same as Skip).
function readWorkAnswer(index, container) {
  const ticked = (name) => [...container.querySelectorAll(`input[name="${name}"]:checked`)].map((i) => i.value);
  const text = (name) => container.querySelector(`input[name="${name}"]`).value.trim() || null;
  if (index === 0) return { changes: ticked("work-kind").length ? { kind: ticked("work-kind")[0] } : {} };
  if (index === 1) return { changes: { role: text("work-role") } };
  if (index === 3) return { changes: ticked("work-focus").length ? { focus: ticked("work-focus")[0] } : {} };
  if (index === 4) {
    // steps: the Steps box's lines, or undefined when the form has no Steps box (onboarding).
    const goal = text("work-goal");
    const box = container.querySelector('textarea[name="work-steps"]');
    if (!box) return { changes: { goal } };
    const steps = stepLines(box.value);
    if (steps.length > 0 && !goal) return { error: "Add a work goal for these steps, or clear them." };
    if (steps.length > MAX_STEPS) return { error: `The work goal has ${steps.length} steps. Keep it to ${MAX_STEPS}.` };
    if (steps.some((line) => line.length > MAX_STEP_TEXT)) return { error: `Keep each step under ${MAX_STEP_TEXT} characters.` };
    return { changes: { goal }, steps };
  }
  if (index === 5) return { changes: { derailers: ticked("work-derailer") } };

  if (container.querySelector('input[name="work-varies"]').checked) {
    const hoursText = container.querySelector('input[name="work-hours"]').value;
    const hours = Number(hoursText);
    if (hoursText.trim() === "" || !(hours > 0 && hours <= 168)) {
      return { error: "Hours a week must be between 0 and 168." };
    }
    return { changes: { hours_vary: true, schedule: null }, hours };
  }
  const days = [...container.querySelectorAll('.day-toggle[aria-pressed="true"]')].map((b) => Number(b.dataset.day));
  const start = timeIn(container.querySelector('input[name="work-start"]'));
  const end = timeIn(container.querySelector('input[name="work-end"]'));
  if (days.length === 0 && !start && !end) return { changes: {} };
  if (days.length === 0) return { error: "Pick at least one day." };
  if (!start || !end) return { error: "Enter a start and end time." };
  if (start === end) return { error: "Start and end can't be the same." };
  // The stop reminder switch is on the Work page's Edit form only; onboarding leaves it as it is.
  const reminder = container.querySelector('input[name="work-reminder"]');
  const switched = reminder ? { stop_reminder: reminder.checked } : {};
  return { changes: { hours_vary: false, schedule: { days, start, end }, ...switched } };
}

// Settings with the answer merged into the work profile. With hours (It varies),
// the Work target is set too, keeping a saved "Stay under" rule.
function withWork(current, changes, hours) {
  const next = { ...current, work: { ...current.work, ...changes } };
  if (hours === undefined) return next;
  const saved = current.targets.find((t) => t.area_id === "work");
  const target = { area_id: "work", target: hours, mode: saved ? saved.mode : "up" };
  return { ...next, targets: mergeTargets(current.targets, [target]) };
}

// The new targets, plus the old ones for areas the new list doesn't cover
// (so saving the other areas never drops the sleep target).
function mergeTargets(oldTargets, newTargets) {
  const covered = newTargets.map((t) => t.area_id);
  return [...oldTargets.filter((t) => !covered.includes(t.area_id)), ...newTargets];
}

// Picking goal / schedule / "Let's work it out" shows that answer's panel.
document.addEventListener("change", (event) => {
  if (event.target.name === "sleep-mode") showSleepPanels(event.target.form, event.target.value);
});

// Typing a bed or wake time updates the "= 8 h a night" next to it.
document.addEventListener("input", (event) => {
  const times = event.target.closest(".sleep-times");
  if (!times || !("time" in event.target.dataset)) return;
  const [bed, wake] = times.querySelectorAll("input[data-time]");
  times.querySelector(".sleep-gap").textContent = gapText(timeIn(bed), timeIn(wake));
  // The usual-time chip hides while its box already shows that time.
  const chip = event.target.closest(".time-block")?.querySelector("[data-set-time]");
  if (chip) chip.hidden = timeIn(event.target) === chip.dataset.setTime;
});

// The Sleep log's chips show once their time box is tapped, and stay until the page redraws.
document.addEventListener("focusin", (event) => {
  if (event.target.matches?.(".time-block input[data-time]")) event.target.closest(".time-block").dataset.open = "";
});

// A contributor pill under the hero opens its line; a second tap closes it, and opening
// one closes the others.
document.addEventListener("click", (event) => {
  const pill = event.target.closest(".ring-pill-button");
  if (!pill) return;
  const open = pill.getAttribute("aria-expanded") !== "true";
  const hero = pill.closest(".hero") || document;
  for (const other of hero.querySelectorAll(".ring-pill-button")) {
    other.setAttribute("aria-expanded", "false");
    document.getElementById(other.getAttribute("aria-controls")).hidden = true;
  }
  pill.setAttribute("aria-expanded", String(open));
  document.getElementById(pill.getAttribute("aria-controls")).hidden = !open;
});

// The Sleep log's chips: the usual time fills its box, -15 / +15 move it (from the usual
// time when the box is blank). Nothing is saved until Save.
document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-set-time], [data-nudge]");
  if (!button) return;
  const box = document.getElementById(button.getAttribute("aria-controls"));
  if (!box) return;
  const time = button.dataset.setTime
    || nudgeTime(timeIn(box), Number(button.dataset.nudge), button.closest(".time-nudge").dataset.fallback);
  if (!time) return;
  putTime(box, time);
  box.removeAttribute("aria-invalid");
  box.dispatchEvent(new Event("input", { bubbles: true }));
  // The chip hid itself; keep focus in the row rather than losing it to the page.
  if (button.hidden) button.parentElement.querySelector("[data-nudge]").focus();
});

// The Sleep log's morning answers: 5 / 15 / 30 / 60 fill the minutes box, and Clear takes a
// picked answer away. Nothing is saved until Save.
document.addEventListener("click", (event) => {
  const fill = event.target.closest("[data-fill-minutes]");
  if (fill) {
    const box = document.getElementById(fill.getAttribute("aria-controls"));
    box.value = fill.dataset.fillMinutes;
    box.removeAttribute("aria-invalid");
    return;
  }
  const clear = event.target.closest("[data-clear-choice]");
  if (clear) {
    const fieldset = clear.closest("fieldset");
    for (const radio of fieldset.querySelectorAll(`input[name="${clear.dataset.clearChoice}"]`)) radio.checked = false;
    fieldset.querySelector("input").focus();
    clear.remove();
  }
});

// Day buttons toggle on click.
document.addEventListener("click", (event) => {
  const toggle = event.target.closest(".day-toggle");
  if (!toggle) return;
  toggle.setAttribute("aria-pressed", String(toggle.getAttribute("aria-pressed") !== "true"));
  updateWorkWeek(toggle.closest(".work-question"));
});

// Changing days or times updates "= 40 h a week".
function updateWorkWeek(question) {
  const schedule = question.querySelector(".work-schedule");
  if (!schedule) return;
  const days = schedule.querySelectorAll('.day-toggle[aria-pressed="true"]').length;
  const [start, end] = schedule.querySelectorAll("input[data-time]");
  schedule.querySelector(".work-week").textContent = weekHoursText(days, timeIn(start), timeIn(end));
}

document.addEventListener("input", (event) => {
  const question = event.target.closest(".work-question");
  if (question && "time" in event.target.dataset) updateWorkWeek(question);
});

// "It varies" swaps the schedule for the hours a week.
document.addEventListener("change", (event) => {
  const question = event.target.closest(".work-question");
  if (!question || event.target.name !== "work-varies") return;
  question.querySelector(".work-schedule").hidden = event.target.checked;
  question.querySelector(".work-varies-panel").hidden = !event.target.checked;
});

// --- Dashboard ---

// Today's dashboard; tonight's bedtime in it is kept for the wind-down reminder.
async function getDashboard() {
  const dashboard = await api.getDashboard(today);
  const sleep = dashboard.areas.find((a) => a.id === "sleep");
  if (sleep && sleep.tonight_bedtime) store(TONIGHT_KEY, { date: today, time: sleep.tonight_bedtime });
  return dashboard;
}

async function loadDashboard() {
  // The focus log feeds the task search's Recent rows; Home still draws if it fails.
  const [dashboard, todayData, focus] = await Promise.all([getDashboard(), api.getDay(today),
    api.getFocus(today).catch(() => null)]);
  day = todayData;
  if (focus) focusData = focus;
  drawDashboard(dashboard);
}

// Before the first brief: a link to the first module with nothing logged yet.
function briefAction(dashboard) {
  if (dashboard.brief.facts.length > 0) return "";
  const area = dashboard.areas.find((a) => a.value === null);
  if (!area) return "";
  return `<a class="btn btn-small brief-action" href="#/${area.id}">Log ${escapeHtml(area.label.toLowerCase())}${icon("arrow-right", "icon-arrow")}</a>`;
}

// What stays the same keeps its place, so a save never blinks and the scores can move to their new values.
function drawDashboard(dashboard) {
  motion.drawScores($("dashboard-view"), () => fillDashboard(dashboard));
}

function fillDashboard(dashboard) {
  const openBrief = openFolds($("brief"));
  motion.redraw($("brief"), renderBrief(dashboard.brief) + briefAction(dashboard));
  reopenFolds($("brief"), openBrief);
  motion.redraw($("score-chips"), dashboard.areas.map(renderScoreChip).join(""));
  motion.redraw($("today-hero"), renderToday(dashboard.score, baselineLine(dashboard.learning && dashboard.learning.text, null)));
  motion.redraw($("check-in"), renderCheckIn(day, dashboard.tags));
  motion.placeMarks();
  carryOver = dashboard.carry_over;
  openTasks = dashboard.open_tasks || [];
  motion.redraw($("carry-over"), renderCarryOver(carryOver));

  const completion = dashboard.habits.completion;
  $("habit-completion").textContent = completion === null ? "" : `${Math.round(completion)}% in the last 7 days`;
  motion.redraw($("habit-grid"), renderHabitGrid(dashboard.habits.grid, settings.habits));
  motion.redraw($("goals"), renderGoals(settings.goals));
  // With neither set up, one line in the Goals panel stands for both.
  const noneSet = settings.goals.length === 0 && settings.habits.length === 0;
  document.querySelector(".panel-habits").hidden = noneSet;
  $("goals-title").lastElementChild.textContent = noneSet ? "Goals and habits" : "Goals";
  if (noneSet) {
    $("goals").innerHTML = `<p class="empty">None yet. <a href="#/settings">Add goals and habits in Settings${icon("arrow-right", "icon-arrow")}</a></p>`;
  }
  motion.redraw($("today-plan"), renderHomePlan(dashboard.study_plan, dashboard.reviews_due, dashboard.next_deadline));
  const had = $("tasks").querySelectorAll(".task").length;
  motion.redraw($("tasks"), renderTasks(day.tasks, enabledFocusAreas().length > 0, enabledFocusAreas().length > 1));
  motion.openNew($("tasks"), ".task", had);
  drawTaskSearch();
  focusToday = dashboard.focus;
  $("focus-summary").innerHTML = renderFocusSummary(focusToday);

  // Don't overwrite the note while the user is typing in it.
  if (document.activeElement !== $("note")) {
    $("note").value = day.note;
    fitNote();
  }
}

// Saves changes to today, then redraws everything from the server's answer.
// Only the changed fields are sent, so this page can't undo what a phone or another tab saved.
async function saveToday(changes) {
  const habits = { ...day.habits, ...changes.habits };
  day = { ...day, ...changes, habits };
  day = await api.patchDay(today, changes);
  drawDashboard(await getDashboard());
}

// --- Module pages ---

// What is typed in some log inputs, as changes to a day: { sleep_hours: 7, ... }.
// Blank means "I don't know": null, never 0.
function readLogInputs(inputs) {
  const changes = {};
  for (const input of inputs) {
    const blank = input.value.trim() === "";
    if ("time" in input.dataset) changes[input.name] = blank ? null : timeIn(input);
    else changes[input.name] = blank ? null : Number(input.value);
  }
  return changes;
}

// Only one sleep version counts: with times, the server works out the hours;
// with hours, any old times are cleared so they can't override them.
function sleepLogRule() {
  return settings.sleep_schedule ? { sleep_hours: null } : { bedtime: null, wake_time: null };
}

// "Going to bed" / "I'm up": saves this moment's time as last night's (or tonight's) sleep.
// A bedtime from noon on is saved on tomorrow, the day you'll wake up (sleepStamp), so it
// doesn't show in today's boxes; the status line says where it went.
// Each tap is a step kept in localStorage, so Undo can take the steps back one at a time,
// even after a refresh or overnight. Steps belong to one night: they last until noon of
// the day they were saved on (or 30 minutes, for a wake-up after noon).
const STAMPS_KEY = "compass.sleepStamps";
const ARM_MS = 3000; // how long "Tap again to undo" waits for the second tap
let stampBusy = false;
let disarmTimer = null;

function stampSteps(now = Date.now()) {
  const night = sleepStamp("bedtime", now).date;
  return (readStored(STAMPS_KEY) || []).filter((s) => s.date === night || now - s.at < 30 * 60_000);
}

// The row's look for some steps: "none", "bed" (Going to bed is Undo) or "up" (one Undo).
function stampState(steps) {
  const last = steps.at(-1);
  return !last ? "none" : last.field === "wake_time" ? "up" : "bed";
}

async function putSleepTime(date, field, time) {
  const stored = await api.getDay(date);
  const saved = await api.patchDay(date, { [field]: time, ...sleepLogRule() });
  if (date === today) day = saved;
  return stored[field];
}

// Morph the live row first, save, and redraw once the morph has played, so the redraw
// (which draws the same state) never cuts it short.
async function morphStamps(row, state, save) {
  row.dataset.state = state;
  row.querySelector('[data-stamp="bedtime"]').inert = state === "up";
  const played = new Promise((done) => setTimeout(done, calm() ? 0 : 450));
  const [said] = await Promise.all([save(), played]);
  await loadModulePage(modulePage);
  $("module-log-status").textContent = said;
}

function disarm(button) {
  clearTimeout(disarmTimer);
  if (button) delete button.dataset.armed;
}

async function tapStamp(button) {
  const row = button.closest(".sleep-stamps");
  const steps = stampSteps();
  const field = button.dataset.stamp;
  const isUndo = (row.dataset.state === "bed" && field === "bedtime") || (row.dataset.state === "up" && field === "wake_time");

  if (isUndo && !button.dataset.armed) {
    // First tap on Undo only asks; a second within 3 seconds takes the step back.
    button.dataset.armed = "true";
    disarmTimer = setTimeout(() => disarm(button), ARM_MS);
    return;
  }
  disarm(button);
  stampBusy = true;
  try {
    if (isUndo) {
      const step = steps.at(-1);
      await morphStamps(row, stampState(steps.slice(0, -1)), async () => {
        await putSleepTime(step.date, step.field, step.before);
        store(STAMPS_KEY, steps.slice(0, -1));
        // Not in bed after all: tonight's wind-down reminders can come again.
        if (step.field === "bedtime") store(WIND_DOWN_KEY, windDownFired().filter((k) => k !== wentToBedKey(new Date(step.at))));
        return step.before ? `Put back ${showTime(step.before)}.` : `Took back ${showTime(step.time)}.`;
      });
      return;
    }
    const now = Date.now();
    const stamp = sleepStamp(field, now);
    await morphStamps(row, field === "wake_time" ? "up" : "bed", async () => {
      const before = await putSleepTime(stamp.date, stamp.field, stamp.time);
      store(STAMPS_KEY, [...steps, { date: stamp.date, field, time: stamp.time, before, at: now }]);
      if (field === "wake_time") return `Up at ${showTime(stamp.time)}. Saved.`;
      // In bed: no wind-down reminders tonight.
      store(WIND_DOWN_KEY, [...windDownFired(), wentToBedKey(new Date(now))].slice(-6));
      return stamp.tomorrow
        ? `In bed at ${showTime(stamp.time)}. Saved for tomorrow's log. Sleep well.`
        : `In bed at ${showTime(stamp.time)}. Saved. Sleep well.`;
    });
  } finally {
    stampBusy = false;
  }
}

// The page's log form: saves only this module's fields on today, then redraws the page.
$("module-view").addEventListener("submit", (event) => {
  if (event.target.id !== "module-log-form") return;
  event.preventDefault();
  // The server turns hours outside 0-24 (and a value the box can't read, like "1,5") into
  // a blank, which would wipe the day's hours while saying "Saved". Stop and say so instead.
  for (const input of event.target.querySelectorAll('input[type="number"]')) {
    input.removeAttribute("aria-invalid");
    const value = Number(input.value);
    const minutes = "minutes" in input.dataset;
    const ok = minutes ? Number.isInteger(value) && value >= 0 && value <= 180 : value >= 0 && value <= 24;
    if (input.validity.badInput || (input.value !== "" && !ok)) {
      input.setAttribute("aria-invalid", "true");
      $("module-log-status").textContent = minutes
        ? "Enter whole minutes from 0 to 180, like 20."
        : "Enter hours from 0 to 24, like 1.5.";
      input.focus();
      return;
    }
  }
  safely(async () => {
    // Only the boxes that were changed: a blank one that was filled in on the phone since
    // this page was drawn must not be blanked again.
    const boxes = [...event.target.querySelectorAll('input:not([type="radio"]):not([type="checkbox"])')];
    const changes = readLogInputs(boxes.filter((box) => box.value !== box.defaultValue));
    const retimed = "bedtime" in changes || "wake_time" in changes || "sleep_hours" in changes;
    // The morning answers: a picked radio, or a gap when none is picked.
    for (const name of ["sleep_quality", "wake_feeling"]) {
      const group = [...event.target.querySelectorAll(`input[name="${name}"]`)];
      if (!group.some((radio) => radio.checked !== radio.defaultChecked)) continue;
      const picked = group.find((radio) => radio.checked);
      changes[name] = picked ? Number(picked.value) : null;
    }
    if (retimed) {
      Object.assign(changes, sleepLogRule());
      store(STAMPS_KEY, []); // typed times replace the stamps
    }
    day = await api.patchDay(today, changes);
    const held = document.activeElement?.id; // Save, or the dial's handle
    await loadModulePage(modulePage);
    // After the redraw, because the redraw replaces the status line and what had the keyboard.
    const saved = `Saved ${showTime(new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }))}`;
    $("module-log-status").textContent = saved;
    if (held) $(held)?.focus({ preventScroll: true });
    if (held?.startsWith("dial-")) $("module-view").querySelector(".dial-hint").textContent = saved;
  });
});

let detailsBeforeEdit = ""; // the details panel's HTML, kept while the Edit form is open

// Edit swaps the details panel for the module's form; Cancel puts the details back
// as they were, without touching the rest of the page.
// Inside the Study form, "+ Add another" and "Remove" redraw its rows.
function openModuleEdit() {
  if ($("module-edit-form")) return;
  const hours = { study: studyHours, work: workHours }[modulePage];
  detailsBeforeEdit = $("module-details").innerHTML;
  const title = $("module-details-title");
  const mark = title.querySelector(".title-icon");
  $("module-details").innerHTML = renderModuleEdit(modulePage, settings, hours ? hours() : null, title.textContent, today);
  if (mark) $("module-details-title").prepend(mark);
  $("module-edit-form").querySelector("input, select, button").focus();
}

$("module-view").addEventListener("click", (event) => {
  if (event.target.closest("#module-edit")) {
    openModuleEdit();
  } else if (event.target.closest("[data-set-schedule]")) {
    openModuleEdit();
    $("module-edit-form").querySelector('input[value="schedule"]')?.click();
    $("module-details").scrollIntoView({ block: "center" });
  } else if (event.target.closest("#module-edit-cancel")) {
    $("module-details").innerHTML = detailsBeforeEdit;
    $("module-edit").focus();
  } else if (event.target.closest("#module-study")) {
    changeStudyRows(event, $("module-study"), "mod");
  } else if (event.target.closest("[data-stamp]") && !stampBusy) {
    const button = event.target.closest("[data-stamp]");
    safely(() => tapStamp(button)); // stampBusy: one tap, one save
  }
});

// Tab lists: the module chart's "7 days / 12 weeks", the focus timer's "Timer / Stopwatch"
// and the task popover's Recent / Task / Habit.
// Focus choices are remembered across refreshes. Each list's pill slides to the chosen tab
// through --tab-index (CSS does the motion).
const TABS_KEY = "compass.tabs";
let tabChoice = null;
const tabChoices = () => (tabChoice ||= { chart: "days", ...(readStored(TABS_KEY) || {}) });

function showTab(list, value, focus = false) {
  const tabs = [...list.querySelectorAll("[role='tab'][data-tab]")];
  // A module page's timer stays in its hidden view after you leave it and uses the same
  // panel ids as the Focus page's, so find each panel inside this list's own view.
  const scope = list.closest("#module-view, #focus-view") || document;
  const panel = (tab) => scope.querySelector(`#${CSS.escape(tab.getAttribute("aria-controls"))}`);
  if (!tabs.some((tab) => tab.dataset.tab === value)) value = tabs[0].dataset.tab;
  tabChoices()[list.dataset.tabs] = value;
  if (list.dataset.tabs.startsWith("focus-")) {
    store(TABS_KEY, tabChoices());
  }
  tabs.forEach((tab) => {
    const on = tab.dataset.tab === value;
    tab.setAttribute("aria-selected", String(on));
    tab.tabIndex = on ? 0 : -1;
    panel(tab).hidden = !on;
    if (on && focus) tab.focus();
  });
  list.style.setProperty("--tab-count", tabs.length);
  list.style.setProperty("--tab-index", tabs.findIndex((tab) => tab.dataset.tab === value));
}

// A click or arrow key on a tab. Timer / Stopwatch and the chart's
// 7 days / 12 weeks change the whole panel, so they morph (the "tabs" and "chart" flavours
// in styles.css): the panel crossfades and the part both sides share glides into place.
// The task popover's tabs just switch; their pill slides.
function switchTab(list, value, focus = false) {
  const changes = list.querySelector("[role='tab'][aria-selected='true']")?.dataset.tab !== value;
  const kind = list.matches(".focus-card-mode") ? "tabs" : list.dataset.tabs.endsWith("chart") ? "chart" : "";
  if (changes && kind) morph(() => showTab(list, value, focus), kind);
  else showTab(list, value, focus);
}

// A tab list drawn afresh (Focus stats' Day / Week / Month) has a new pill, which a CSS
// transition can't move, so play the slide here: from the old tab's place and label colours
// to the new ones, on the list's own --pill-time and --pill-ease.
function slidePill(list, from, colors) {
  if (!list || calm()) return;
  const style = getComputedStyle(list);
  const timing = { duration: parseFloat(style.getPropertyValue("--pill-time")) || 400, easing: style.getPropertyValue("--pill-ease").trim() || "ease-out" };
  list.querySelector(".segment-pill")?.animate([{ transform: `translateX(${from * 100}%)` }, {}], timing);
  list.querySelectorAll(".segment").forEach((tab, i) => colors[i] && tab.animate([{ color: colors[i] }, {}], timing));
}

// After a page or part of it is drawn: show each tab list's remembered choice.
function showChosenTabs() {
  for (const list of document.querySelectorAll("#module-body [data-tabs], #focus-body [data-tabs]")) {
    const key = list.dataset.tabs;
    const choice = tabChoices()[key] || list.querySelector("[aria-selected='true']")?.dataset.tab || "";
    showTab(list, choice);
  }
  centerFocusWheel();
}

// The minute wheel opens with the chosen length centred, like a scroll wheel.
// smooth: glide there (after a click on a row) instead of jumping (on open).
function centerFocusWheel(smooth = false) {
  const wheel = document.querySelector("#focus-view:not([hidden]) .focus-wheel, #module-view:not([hidden]) .focus-wheel");
  const picked = wheel?.querySelector("input:checked")?.closest(".wheel-option");
  if (!picked || !wheel.clientHeight) return; // the picker may still be the collapsed pill
  // Wait for the panel to be laid out; offsetTop ignores the card's entrance transform.
  requestAnimationFrame(() => {
    if (!wheel.isConnected || !wheel.clientHeight) return;
    const top = (picked.offsetTop - wheel.offsetTop) - (wheel.clientHeight - picked.offsetHeight) / 2;
    wheel.scrollTo({ top, behavior: smooth && !calm() ? "smooth" : "auto" });
    paintWheel(wheel);
  });
}

const calm = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// Each row of the wheel softens with its distance from the middle (--d: 0 in the middle,
// up to 3 at the edges), like the reference. Only rows whose distance changed are touched.
function paintWheel(wheel) {
  const mid = wheel.scrollTop + wheel.clientHeight / 2;
  for (const row of wheel.querySelectorAll(".wheel-option")) {
    const centre = row.offsetTop - wheel.offsetTop + row.offsetHeight / 2;
    const d = Math.min(3, Math.abs(centre - mid) / row.offsetHeight);
    const rounded = Math.round(d * 20) / 20;
    if (row.dataset.d !== String(rounded)) {
      row.dataset.d = String(rounded);
      row.style.setProperty("--d", rounded);
    }
  }
}

// Scrolling the wheel picks the row that reaches the middle, as it passes, like the
// reference: the reading and the exact box follow it.
function pickFromWheel(wheel) {
  const mid = wheel.scrollTop + wheel.clientHeight / 2;
  let nearest = null;
  let best = Infinity;
  for (const row of wheel.querySelectorAll(".wheel-option")) {
    const gap = Math.abs(row.offsetTop - wheel.offsetTop + row.offsetHeight / 2 - mid);
    if (gap < best) {
      best = gap;
      nearest = row;
    }
  }
  const input = nearest?.querySelector("input");
  if (!input || input.checked) return;
  input.checked = true;
  const form = input.form;
  const own = form?.querySelector("#focus-own");
  if (own) {
    own.value = "";
    own.removeAttribute("aria-invalid");
  }
  const reading = form?.querySelector("[data-focus-length]");
  if (reading) reading.textContent = `${String(input.value).padStart(2, "0")}:00`;
}

// A state change of the timer (Start, Pause, Stop, a mode switch) morphs from the old card
// to the new one: the time and buttons blur across, the ring stays put. Without View
// Transitions, or with reduced motion, it simply changes.
// kind: a flavour for CSS (html[data-morph]), such as "tabs" for a Focus mode switch.
let morphRun = null;
function morph(change, kind = "") {
  if (!document.startViewTransition || calm() || document.hidden || onlyClock.isOpen()) {
    change();
    return;
  }
  const root = document.documentElement;
  const run = {};
  morphRun = run;
  if (kind) root.dataset.morph = kind;
  else delete root.dataset.morph;
  try {
    document.startViewTransition(change).finished.finally(() => {
      if (morphRun === run) delete root.dataset.morph;
    });
  } catch {
    delete root.dataset.morph;
    change();
  }
}

// Rolls only the characters of the time that changed: the old digit slides out blurred,
// the new one slides in (down for a countdown, up for the stopwatch, via CSS).
function rollDigits(box, text) {
  const slots = box.children;
  if (slots.length !== text.length) {
    box.innerHTML = timeDigits(text);
    return;
  }
  [...text].forEach((ch, i) => {
    const slot = slots[i];
    const current = slot.querySelector("span:not(.out)");
    if (!current || current.textContent === ch) return;
    for (const old of slot.querySelectorAll(".out")) old.remove();
    current.className = "out";
    const next = document.createElement("span");
    next.className = "in";
    next.textContent = ch;
    slot.append(next);
    setTimeout(() => current.remove(), 450);
  });
}

// The Focus card's popovers. Opening one focuses its first field (or the chosen row);
// closing returns focus to its opener when asked (Escape, Set, a pick).
function openPop(opener, pop) {
  pop.hidden = false;
  opener.setAttribute("aria-expanded", "true");
  const field = pop.querySelector("[data-task-search], #focus-own");
  // The exact box starts from the wheel's length, selected, so typing replaces it.
  if (field?.id === "focus-own" && !field.value) {
    field.value = field.form?.querySelector('input[name="focus-minutes"]:checked')?.value || "";
  }
  requestAnimationFrame(() => {
    field?.focus({ preventScroll: true });
    if (field?.id === "focus-own") field.select();
    // On a phone the popover can open below the fold or under the bottom nav. Scroll only
    // when it is really cut off, so the page doesn't nudge on every open.
    const room = innerHeight - parseFloat(getComputedStyle(pop).scrollMarginBottom || "0");
    if (pop.getBoundingClientRect().bottom > room + 8) pop.scrollIntoView({ block: "nearest", behavior: "smooth" });
  });
}

function closePops(returnFocus = false) {
  for (const pop of document.querySelectorAll(".pop:not([hidden])")) {
    pop.hidden = true;
    const opener = (pop.opener?.isConnected && pop.opener) || document.querySelector(`[aria-controls="${pop.id}"]`);
    opener?.setAttribute("aria-expanded", "false");
    if (returnFocus) opener?.focus({ preventScroll: true });
  }
}

// "Add “…”" in the task popover: adds the typed name to today's tasks (when there is room)
// and picks it. With today's list full it is still used for this session, and says so.
function createTask(button) {
  const wrap = button.closest("[data-task-pop]");
  const pop = button.closest(".pop");
  const text = pop.querySelector("[data-task-search]").value.trim().slice(0, 200);
  if (!text) return;
  const taskForm = button.closest("form");
  const taskArea = taskForm.querySelector('input[name$="-area"]:checked')?.value || taskForm.dataset.area;
  const choose = () => {
    wrap.querySelector("input[type='hidden']").value = text;
    wrap.querySelector("[data-task-pop-label]").textContent = text;
    for (const row of wrap.querySelectorAll("[data-task-pick]")) {
      row.setAttribute("aria-pressed", String(row.dataset.taskPick === text));
    }
    drawEstimate(wrap.closest("form"));
  };
  if (!day) {
    choose();
    button.hidden = true;
    // role="status": shown and read out; the popover stays open so it can be read.
    pop.querySelector("[data-task-pop-note]").textContent =
      `Using “${text}” for this session. Today's list hasn't loaded, so it isn't added to it.`;
    return;
  }
  safely(async () => {
    await saveToday({ tasks: [...day.tasks, newTask(text, taskArea)] });
    // Draw every picker of this area again (Timer and Stopwatch), so the new task is listed
    // in both, and chosen in this one. Each keeps its own choice otherwise.
    const holder = wrap.closest(".focus-task-picker");
    const form = holder.closest("form");
    const area = taskArea;
    for (const other of document.querySelectorAll(".focus-task-picker")) {
      const otherForm = other.closest("form");
      const otherArea = otherForm.querySelector('input[name$="-area"]:checked')?.value || otherForm.dataset.area;
      if (otherArea !== area) continue;
      const hidden = other.querySelector("input[type='hidden']");
      const chosen = other === holder ? text : hidden.value || null;
      other.innerHTML = renderTaskPopover(hidden.id, day.tasks, area === "study" ? studyGoalNames() : [], chosen, taskSources(area));
      drawEstimate(otherForm);
    }
    holder.querySelector("[data-pop-open]")?.focus({ preventScroll: true });
    announce(`Added “${text}” to today's tasks and picked it.`);
  });
}

// The record dialog: "+ Add" (a session that wasn't timed) or a row's Edit (its start,
// end and task). opener: the button that opened it, where focus goes back.
function openRecordPop(opener) {
  const pop = $("focus-record-pop");
  if (!pop) return;
  closePops();
  closeFocusMenu();
  const form = $("record-form");
  const edit = opener?.matches("[data-record-edit]") ? opener.dataset : null;
  form.dataset.date = edit ? edit.sessionDate : "";
  form.dataset.id = edit ? edit.sessionId : "";
  form.dataset.area = edit ? edit.sessionArea : "";
  $("record-pop-title").textContent = edit ? "Edit focus record" : "Add a focus record";
  for (const part of form.querySelectorAll("[data-record-new-only]")) part.hidden = Boolean(edit);
  setDate($("record-date"), today);
  putTime($("record-start"), edit ? edit.start : "");
  putTime($("record-end"), edit ? edit.end : "");
  $("record-task").value = edit ? edit.task : "";
  $("record-note").value = edit ? edit.note || "" : "";
  if (edit) fillClient(edit.client);
  else if ($("record-client")) $("record-client").value = lastClient() || "";
  showRecordClient(form);
  $("record-error").textContent = "";
  pop.opener = opener || null;
  pop.hidden = false;
  opener?.setAttribute("aria-expanded", "true");
  // "Add a note" goes straight to the note; everything else starts at the times.
  const first = opener?.hasAttribute("data-focus-note") ? $("record-note") : $("record-start");
  requestAnimationFrame(() => first.focus({ preventScroll: true }));
}

const recordArea = (form) => form.dataset.area
  || form.querySelector('input[name="record-area"]:checked, input[name="record-area"][type="hidden"]')?.value || chosenFocusArea();

// The record dialog's client: only for Work. An archived client is listed for its own sessions.
function showRecordClient(form) {
  const pick = form.querySelector("[data-client-pick]");
  if (pick) pick.hidden = recordArea(form) !== "work";
}

function fillClient(id) {
  const select = $("record-client");
  if (!select) return;
  if (id && ![...select.options].some((o) => o.value === id)) {
    const client = settings.clients.find((c) => c.id === id);
    if (client) select.add(new Option(client.name, id));
  }
  select.value = id || "";
}

// − / + under the chosen task: plan one session fewer or more (0 removes the plan).
function changeEstimate(button) {
  const line = button.closest("[data-task-estimate]");
  const name = line.dataset.task;
  const estimates = { ...(settings.focus?.estimates || {}) };
  const planned = Math.min(20, Math.max(0, (estimates[name] || 0) + Number(button.dataset.estimateStep)));
  if (planned) estimates[name] = planned;
  else delete estimates[name];
  const form = button.closest("form");
  const step = button.dataset.estimateStep;
  safely(async () => {
    await saveChanged({ focus: { ...settings.focus, estimates } });
    drawEstimate(form);
    const again = form.querySelector(`[data-estimate-step="${step}"]`);
    (again && !again.disabled ? again : form.querySelector("[data-estimate-step]:not([disabled])"))?.focus();
    announce(planned ? `${planned} ${planned === 1 ? "session" : "sessions"} planned for “${name}”.` : `No sessions planned for “${name}”.`);
  });
}

function pickTask(row) {
  const wrap = row.closest("[data-task-pop]");
  const form = row.closest("form");
  const name = row.dataset.taskPick;
  wrap.querySelector("input[type='hidden']").value = name;
  wrap.querySelector("[data-task-pop-label]").textContent = name || "No task";
  for (const other of wrap.querySelectorAll("[data-task-pick]")) {
    other.setAttribute("aria-pressed", String(other.dataset.taskPick === name));
  }
  drawEstimate(form);
  closePops(true);
}

// TickTick's Focus page keeps the time stats on screen while its "..." menu opens options.
function closeFocusMenu() {
  const menu = $("focus-more-menu");
  if (!menu || menu.hidden) return;
  menu.hidden = true;
  $("focus-more-button")?.setAttribute("aria-expanded", "false");
}

function focusMenuAction(action) {
  const menu = $("focus-more-menu");
  if (!menu) return;
  if (action === "toggle") {
    menu.hidden = !menu.hidden;
    $("focus-more-button")?.setAttribute("aria-expanded", String(!menu.hidden));
    if (!menu.hidden) menu.querySelector("button")?.focus();
    return;
  }
  closeFocusMenu();
  if (action === "add") {
    openRecordPop($("focus-page-timer")?.closest(".focus-page")?.querySelector('[data-focus-menu="add"]'));
  } else if (action === "record") {
    $("focus-page-log")?.scrollIntoView({ behavior: "smooth", block: "start" });
  } else if (action === "prefs") {
    location.hash = "#/settings";
    // After the Settings page is drawn: bring its Focus section into view.
    setTimeout(() => $("settings-focus")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  } else if (action === "settings") {
    // "Timer length" must open the pill before it can scroll to the wheel.
    const card = document.querySelector("#focus-view .focus-card[data-state='idle']");
    if (card && card.dataset.open !== "true") {
      card.dataset.open = "true";
      card.querySelector("[data-focus-card-open]")?.setAttribute("aria-expanded", "true");
    }
    const wheel = document.querySelector("#focus-view .focus-wheel");
    requestAnimationFrame(() => {
      centerFocusWheel();
      wheel?.querySelector("input:checked")?.focus({ preventScroll: true });
    });
  }
}

// Tidy what was typed in a time box: "2300" or "23.00" -> "23:00", "7" -> "07:00"; with a 12-hour clock, "9pm" -> "9:00 PM".
document.addEventListener("change", (event) => {
  const box = event.target;
  if (!box.matches("input[data-time]")) return;
  const time = readTime(box.value);
  if (time) putTime(box, time);
  if (time || box.value.trim() === "") box.removeAttribute("aria-invalid");
  else box.setAttribute("aria-invalid", "true");
  box.dispatchEvent(new Event("input", { bubbles: true }));
});

// The timer's own length: typing one clears the preset; picking a preset clears it.
document.addEventListener("input", (event) => {
  if (event.target.id !== "focus-own") return;
  event.target.removeAttribute("aria-invalid");
  if (!event.target.value) return;
  for (const radio of event.target.form.querySelectorAll('input[name="focus-minutes"]')) radio.checked = false;
});
document.addEventListener("change", (event) => {
  if (event.target.name === "focus-minutes" && event.target.form.querySelector("#focus-own")) {
    event.target.form.querySelector("#focus-own").value = "";
  }
});

// A goal's date box: say what the date was read as while it is typed.
document.addEventListener("input", (event) => {
  const input = event.target;
  if (input.name !== "study-date") return;
  const hint = document.getElementById(input.getAttribute("aria-describedby"));
  if (hint) hint.textContent = studyDateHint(input.value, today);
});

// A step's checkbox on the Study page: save the tick, then redraw with focus kept on it.
$("module-view").addEventListener("change", (event) => {
  const box = event.target.closest("[data-step]");
  if (!box) return;
  const goalIndex = Number(box.dataset.goal);
  const stepIndex = Number(box.dataset.step);
  const boxId = box.id;
  safely(async () => {
    const goals = settings.study_goals.map((g, i) => (i !== goalIndex ? g : {
      ...g,
      steps: g.steps.map((step, j) => (j === stepIndex ? { ...step, done: box.checked } : step)),
    }));
    await saveChanged({ study_goals: goals });
    await loadModulePage(modulePage);
    const again = $(boxId);
    if (again) again.focus();
  });
});

// A step's checkbox under the Work goal: save the tick, then redraw with focus kept on it.
$("module-view").addEventListener("change", (event) => {
  const box = event.target.closest("[data-work-step]");
  if (!box) return;
  const stepIndex = Number(box.dataset.workStep);
  const boxId = box.id;
  safely(async () => {
    const goalSteps = settings.work.goal_steps.map((step, j) => (j === stepIndex ? { ...step, done: box.checked } : step));
    await saveChanged({ work: { ...settings.work, goal_steps: goalSteps } });
    await loadModulePage(modulePage);
    const again = $(boxId);
    if (again) again.focus();
  });
});

// The settings with the Edit form's answers in, or { error } with the message to show.
function readModuleEdit(form) {
  if (modulePage === "sleep") {
    const choice = readSleepChoice(form);
    return choice.error ? { error: choice.error } : { next: withSleepChoice(settings, choice) };
  }
  if (modulePage === "study") {
    const hoursText = form.querySelector('input[name="study-hours"]').value;
    const { goals, hours, error } = checkStudy(readStudyRows($("module-study")), hoursText);
    // Question 3 is the focus time: one answer, kept with Work's and shown on both pages.
    return error ? { error } : { next: withWork(withStudy(settings, goals, hours), readWorkAnswer(3, form).changes) };
  }
  let next = settings;
  for (const [i, fieldset] of [...form.querySelectorAll(".work-question")].entries()) {
    const { changes, hours, steps, error } = readWorkAnswer(i, fieldset);
    if (error) return { error };
    const withTicks = steps ? { ...changes, goal_steps: keepTicks(settings.work.goal_steps, steps) } : changes;
    next = withWork(next, withTicks, hours);
  }
  return { next };
}

// The Edit form: check it, save the settings, then redraw the page.
$("module-view").addEventListener("submit", async (event) => {
  if (event.target.id !== "module-edit-form") return;
  event.preventDefault();
  const { next, error } = readModuleEdit(event.target);
  if (error) return showFormError("module-edit-error", error);
  // Asked here, during the click on Save, since browsers only show the question after one.
  if (modulePage === "work" && next.work.schedule && next.work.stop_reminder !== false) askForNotifications();
  if (modulePage === "sleep" && next.sleep_schedule && next.sleep_schedule.wind_down) askForNotifications();
  try {
    await saveChanged(next);
    await loadModulePage(modulePage);
    $("module-edit").focus();
  } catch (error) {
    showFormError("module-edit-error", error.message);
  }
});

// --- Focus timer ---
// The rules live in timer.js; this part keeps the state, ticks it, saves finished
// sessions and draws the timer on the Study and Work pages and on Home.

const TIMER_KEY = "compass.timer";
const UNSAVED_KEY = "compass.unsaved-sessions";
const BASE_TITLE = document.title;
const RETRY_MS = 60_000;

// Storage can be missing or blocked (private windows): then the timer still works until a reload.
function readStored(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

function store(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Nothing to do: the state still lives in this page.
  }
}

let timer = fromSaved(readStored(TIMER_KEY));
// Finished sessions not yet saved on the server, oldest first: { date, area, task, minutes, ended_at }.
let unsaved = Array.isArray(readStored(UNSAVED_KEY)) ? readStored(UNSAVED_KEY) : [];
let focusMessage = ""; // what just happened, shown under the timer
let lastRetry = 0;

// The timer's HTML for a module page ("" for Sleep), or for the Focus page with its
// Study/Work switch added when both modules are on.
function focusPanel(areaId, onFocusPage = false) {
  if (areaId !== "study" && areaId !== "work") return "";
  const goals = studyGoalNames();
  const mode = tabChoices()[`focus-${areaId}`] || "timer";
  const options = onFocusPage && focusAreaOptions().length > 1 ? focusAreaOptions() : null;
  const args = [areaId, timer, (day && day.tasks) || [], Date.now(), focusMessage, goals, mode, options, taskSources(areaId)];
  return renderFocusCard(...args);
}

// Reads text out to screen readers, on whatever page is showing.
function announce(text) {
  $("focus-announce").textContent = text;
  if (onlyClock.isOpen()) onlyClock.say(text); // the page can't be heard behind it
}

// The time left, the ring and the tab title, without redrawing anything else.
function updateClock(now) {
  const left = readoutText(timer, now);
  for (const text of document.querySelectorAll("[data-timer-text]")) {
    text.textContent = left;
    if (text.classList.contains("nav-time")) text.toggleAttribute("data-long", left.length > 5);
  }
  // The menu's link says its time in whole minutes, so it changes once a minute.
  const said = navTimer(timer, now)?.said;
  for (const link of document.querySelectorAll("[data-nav-timer]")) {
    if (said && link.getAttribute("aria-label") !== said) link.setAttribute("aria-label", said);
  }
  for (const box of document.querySelectorAll("[data-timer-digits]")) rollDigits(box, left);
  const share = Math.round(ringShare(timer, now) * 1000) / 10;
  for (const ring of document.querySelectorAll("[data-timer-ring]")) {
    ring.setAttribute("stroke-dasharray", `${share} 100`);
    ring.closest(".focus-card-dial")?.style.setProperty("--at", share); // the gold point rides the end of the arc
  }
  if (isRunning(timer)) document.title = `${left} · ${BASE_TITLE}`;
  else if (timer.waiting) document.title = `Ready · ${BASE_TITLE}`;
  else if (isPaused(timer)) document.title = `Paused · ${BASE_TITLE}`;
  else if (timer.phase === "away") document.title = `Save your session? · ${BASE_TITLE}`;
  else document.title = BASE_TITLE;
}

// Draws the timer again wherever it shows. Keyboard focus that was on a timer
// button goes to the new timer's first button, so it is never dropped.
function redrawFocus(moveFocus = false) {
  const now = Date.now();
  const onFocusPage = !$("focus-view").hidden;
  const holder = modulePage ? $("focus-timer") : onFocusPage ? $("focus-page-timer") : null;
  if (holder) {
    const hadFocus = holder.contains(document.activeElement);
    holder.innerHTML = modulePage ? focusPanel(modulePage) : focusPanel(chosenFocusArea(), true);
    if (hadFocus || moveFocus) {
      const target = holder.querySelector("[data-focus], button[type='submit'], a");
      if (target) target.focus();
    }
  }
  if (!$("dashboard-view").hidden && focusToday) {
    $("focus-summary").innerHTML = renderFocusSummary(focusToday);
  }
  if (entering && holder) holder.querySelector(".focus-card")?.setAttribute("data-enter", entering);
  entering = null;
  if (settings?.onboarded) drawNav();
  followClock(now);
  updateClock(now);
  centerFocusWheel();
  if (onFocusPage) {
    motion.placeMarks();
    roomFollows();
  }
}

// The room around the Focus dial is dim while a session or the stopwatch runs.
function roomFollows() {
  motion.dimRoom(isRunning(timer) && (timer.phase === "focus" || timer.phase === "watch"));
}

// "start" while a just-started card is drawn, so its ring sweeps in once (not on every redraw).
let entering = null;

function setTimer(next, moveFocus = false, how = null) {
  timer = next;
  store(TIMER_KEY, timer);
  if (how === "start") {
    entering = how;
    redrawFocus(moveFocus);
    enterClock({ start: true });
    return;
  }
  morph(() => {
    entering = how;
    redrawFocus(moveFocus);
  });
}

// --- Only the clock (onlyclock.js): a running session fills the window ---

const CLOCK_KEY = "compass.focus.clock"; // in this tab only, so a reload comes back to it
let clockEnds = null;   // how a session just ended: "0:00" or "" (saved: light the veins), null (just go)
let clockNext = false;  // the last session ended in it, so the next one of the round goes back in

const clockRuns = () => (timer.phase === "focus" && !timer.waiting) || timer.phase === "watch";
const pageDial = () => document.querySelector(".view:not([hidden]) .focus-card[data-state='running'] .focus-card-dial");

function keepClock(on) {
  try {
    if (on) sessionStorage.setItem(CLOCK_KEY, "1");
    else sessionStorage.removeItem(CLOCK_KEY);
  } catch {
    // Without storage a reload just shows the page.
  }
}

// start: the ring sweeps in, as on the page; still: there at once, without movement.
function enterClock({ start = false, still = false } = {}) {
  const from = pageDial();
  if (!from || !clockRuns()) return;
  clockNext = false;
  const parts = renderOnlyClock(timer, Date.now());
  if (start) parts.clock = parts.clock.replace('class="focus-card"', 'class="focus-card" data-enter="start"');
  onlyClock.enter(parts, { from, still });
  keepClock(true);
}

// The next session of the round started by itself: go back in, unless someone is busy with the page.
function reenterClock() {
  const busy = document.querySelector("dialog[open], .pop:not([hidden])")
    || document.activeElement?.matches("input, textarea, select, [contenteditable]");
  clockNext = false;
  if (!busy) enterClock({ start: true });
}

function reopenClock() {
  let was = false;
  try {
    was = sessionStorage.getItem(CLOCK_KEY) === "1";
  } catch {
    // As above.
  }
  if (was && clockRuns() && (isPaused(timer) || Date.now() - timer.lastTick < AWAY_GAP)) {
    endLogo(); // a reload in the middle of a session comes straight back to its clock
    enterClock({ still: true });
  } else keepClock(false);
}

// Called with every new drawing of the timer: the clock follows it, and goes when the session is over.
function followClock(now) {
  if (!onlyClock.isOpen()) {
    clockEnds = null;
    return;
  }
  if (clockRuns()) onlyClock.draw(renderOnlyClock(timer, now));
  else if (clockEnds !== null) onlyClock.leave("done", { text: clockEnds });
  else onlyClock.leave("drop");
  clockEnds = null;
}

onlyClock.bind({
  press: (action) => focusAction(action),
  out: () => onlyClock.leave("page", { to: pageDial() }),
  onLeft: (words) => {
    keepClock(false);
    const card = document.querySelector(".view:not([hidden]) .focus-card");
    (card?.querySelector("[data-only-clock]") ?? card?.querySelector("[data-focus], button[type='submit'], button"))?.focus({ preventScroll: true });
    if (words) announce(words); // said again where it can be heard
  },
});

// Has anything in this form been changed since it was drawn?
const touched = (form) => [...form.elements].some((field) => {
  if (field.type === "checkbox" || field.type === "radio") return field.checked !== field.defaultChecked;
  if (field.tagName === "SELECT") return field.selectedIndex !== Math.max(0, [...field.options].findIndex((o) => o.defaultSelected));
  return field.matches("input, textarea") && field.value !== field.defaultValue;
});

// Is someone setting up a session: a task picked, a length typed, a popover open?
const settingUp = (panel) => Boolean(panel.querySelector("#focus-form")) && (
  [...panel.querySelectorAll('input[name="task"]')].some((input) => input.value !== "")
  || [...panel.querySelectorAll('#focus-own')].some((input) => input.value !== input.defaultValue)
  || [...panel.querySelectorAll('[name="focus-minutes"]')].some((input) => input.checked !== input.defaultChecked)
  || [...panel.querySelectorAll('select[name="client"]')].some((s) => s.value !== ([...s.options].find((o) => o.defaultSelected) ?? s.options[0]).value)
  || Boolean(panel.querySelector('.pop:not([hidden]), .focus-card[data-open="true"]')));

// The start forms keep what was set up; only their list of clients follows a change.
function swapClientPicks(old, next) {
  for (const id of ["focus-form", "watch-form"]) {
    const form = old.querySelector(`#${id}`);
    const pick = form?.querySelector("[data-client-pick]");
    const fresh = next.querySelector(`#${id} [data-client-pick]`);
    if (pick && fresh) {
      const chosen = pick.querySelector("select").value;
      pick.replaceWith(fresh);
      const select = fresh.querySelector("select");
      if ([...select.options].some((o) => o.value === chosen)) select.value = chosen;
    } else if (pick) pick.remove();
    else if (fresh && form) form.querySelector(".focus-task-picker").after(fresh);
  }
}

// Puts a fresh drawing of the module page's panels in place of the old ones, matched by
// data-part. A panel in use stays: an open form, a log being filled in, a session being set up.
function swapPanels(fresh) {
  const body = $("module-body");
  const inUse = (panel) => panel.querySelector("#module-edit-form, [data-panel-form]")
    || (panel.dataset.part === "log" && (panel.contains(document.activeElement) || touched(panel.querySelector("form"))));
  const swap = (old, next) => {
    if (!inUse(old)) {
      reopenFolds(next, openFolds(old));
      old.replaceWith(next);
    } else if (old.dataset.part === "log") {
      for (const id of ["focus-breakdown", "focus-sessions"]) {
        const [was, is] = [old.querySelector(`#${id}`), next.querySelector(`#${id}`)];
        if (was && is) was.replaceWith(is);
      }
    }
  };
  // The stage is drawn afresh, but a session being set up in its centre stays as it is.
  const hero = fresh.querySelector(":scope > .hero");
  const timer = body.querySelector(".stage-centre #focus-timer");
  const held = timer?.contains(document.activeElement) ? document.activeElement : null;
  if (timer && settingUp(timer)) {
    swapClientPicks(timer, hero.querySelector("#focus-timer"));
    hero.querySelector("#focus-timer").replaceWith(timer);
  }
  body.querySelector(":scope > .hero").replaceWith(hero);
  if (held?.isConnected) held.focus({ preventScroll: true });
  for (const column of [".module-side", ".module-main", ".module-end"]) {
    const box = body.querySelector(column);
    if (!box || !fresh.querySelector(column)) continue;
    const panels = [...fresh.querySelector(column).children];
    for (const old of [...box.children]) {
      if (!panels.some((next) => next.dataset.part === old.dataset.part) && !inUse(old)) old.remove();
    }
    panels.forEach((next, i) => {
      const old = [...box.children].find((panel) => panel.dataset.part === next.dataset.part);
      if (old) swap(old, next);
      else box.insertBefore(next, box.children[i] ?? null);
    });
  }
}

// The open module page's numbers and panels again.
async function refreshModule() {
  const id = modulePage;
  const { area, html } = await fetchModulePage(id);
  if (modulePage !== id) return;
  moduleArea = area;
  const fresh = document.createElement("div");
  fresh.innerHTML = html;
  const active = document.activeElement;
  const activeId = active && active.id;
  const inTimer = Boolean(active && active.closest("#focus-timer"));
  swapPanels(fresh);
  dial.reset();
  showChosenTabs();
  showLatestWeeks();
  if (document.activeElement === document.body || !document.activeElement) {
    const target = (activeId && $(activeId)) || (inTimer && $("focus-timer").querySelector("[data-focus], button, input"));
    if (target) target.focus();
  }
}

// After sessions change: the page's numbers again, without touching what is being typed.
async function refreshAfterSessions() {
  if (modulePage) {
    await refreshModule();
  } else if (!$("focus-stats-view").hidden) {
    focusData = await api.getFocus(today);
    $("focus-stats-body").innerHTML = renderFocusStatsPage(focusData, today, statsOptions());
    showLatestWeeks();
    showNewBadges();
  } else if (!$("insights-view").hidden) {
    const form = $("shield-form");
    if (!form || !touched(form)) await redrawInsights();
  } else if (!$("focus-view").hidden && focusData) {
    // Refetch the Focus payload but leave the timer holder alone: someone may be typing.
    const payload = await api.getFocus(today);
    if ($("focus-view").hidden) return;
    focusData = payload;
    const area = chosenFocusArea();
    const fresh = document.createElement("div");
    fresh.innerHTML = renderFocusPage(payload, timer, (day && day.tasks) || [], Date.now(), focusMessage, focusOptions(area));
    const active = document.activeElement;
    const activeId = active && active.id;
    const inTimer = Boolean(active && active.closest("#focus-page-timer"));
    const swaps = { "focus-page-totals": motion.redrawFigures, "focus-page-log": motion.swapRecord,
      "focus-page-energy": (old, next) => old.replaceWith(next) };
    for (const [id, swap] of Object.entries(swaps)) {
      const old = $(id);
      const next = fresh.querySelector(`#${id}`);
      if (old && next) swap(old, next);
    }
    showChosenTabs();
    if (inTimer && (!document.activeElement || document.activeElement === document.body)) {
      const target = (activeId && $(activeId)) || $("focus-page-timer").querySelector("[data-focus], button, input");
      if (target) target.focus();
    }
  } else if (!$("dashboard-view").hidden) {
    await loadDashboard();
  }
  updateClock(Date.now());
}

// Back on this page after a while: show what a phone or another tab changed since. Nothing is
// redrawn under someone who is typing or has a form open.
async function catchUp() {
  if (!settings || !settings.onboarded || !$("onboarding-view").hidden) return;
  const typing = document.activeElement?.matches("textarea, select, input:not([type='checkbox']):not([type='radio'])");
  if (typing || document.querySelector("#module-edit-form, [data-panel-form], dialog[open], .view:not([hidden]) .pop:not([hidden])")) return;
  const before = settings;
  settings = await api.getSettings();
  if (JSON.stringify(settings.modules) !== JSON.stringify(before.modules)) return showPage(false);
  if ($("settings-view").hidden) await refreshAfterSessions();
  else if (![...$("settings-view").querySelectorAll("form")].some(touched)) drawSettings();
}

// Saves finished sessions, oldest first. One the server can't take now (it isn't running)
// stays in the list and is tried again later; one it refuses as wrong is let go.
let flushing = false;
async function flushSessions() {
  if (flushing || unsaved.length === 0) return;
  flushing = true;
  let saved = false;
  try {
    while (unsaved.length > 0) {
      const { date, ...session } = unsaved[0];
      try {
        const answer = await api.postSession(date, session);
        if (date === today) day = answer;
        saved = true;
        // The newest session on that day is this one: offer a note for it in the Focus record.
        const added = answer.sessions[answer.sessions.length - 1];
        if (added) notePrompt = { date, id: added.id };
      } catch (error) {
        if (error.code !== "invalid" && error.code !== "bad_request") {
          showBanner(`Your ${durationText(session.minutes)} session isn't saved yet (${error.message}). Compass will try again.`);
          return;
        }
        showBanner(`A focus session couldn't be saved: ${error.message}`);
      }
      unsaved = unsaved.slice(1);
      store(UNSAVED_KEY, unsaved);
    }
  } finally {
    flushing = false;
  }
  if (saved) await refreshAfterSessions();
}

function saveSession(session) {
  unsaved = [...unsaved, session];
  store(UNSAVED_KEY, unsaved);
  safely(flushSessions);
}

// What each timer event means for the person: the words to show, read out and notify.
function eventWords(events) {
  const types = events.map((e) => e.type);
  // The timer is already the new state here, so its options give the lengths.
  const opts = timer.opts || {};
  if (types.includes("break")) {
    const { long, waiting } = events.find((e) => e.type === "break");
    const length = long ? opts.longBreak ?? 15 : opts.shortBreak ?? 5;
    const take = waiting ? `Start your ${length}-minute break when you're ready.` : `Take a ${length}-minute break.`;
    return { title: "Session done", text: long ? `${roundSize(timer)} sessions done. ${take}` : `Session done. ${take}` };
  }
  if (types.includes("focus")) {
    const { round, waiting } = events.find((e) => e.type === "focus");
    return { title: "Break over", text: waiting
      ? `Break over. Start session ${round} of ${roundSize(timer)} when you're ready.`
      : `Session ${round} of ${roundSize(timer)} started.` };
  }
  if (types.includes("roundDone")) {
    // The start form already says "Round done" on the page, so this is only read out and notified.
    return { title: "Round done", text: `Round done: ${roundSize(timer)} sessions. Start another when you're ready.`, quiet: true };
  }
  if (types.includes("away")) {
    return { text: "A session ended while Compass wasn't open. Save it or discard it." };
  }
  if (types.includes("watchFull")) {
    return { title: "Stopwatch stopped", text: `The stopwatch reached ${MAX_MINUTES / 60} hours, so it stopped and saved them.` };
  }
  if (types.includes("watchAway")) {
    return { text: "The stopwatch stopped while Compass wasn't open. Under a minute was counted, so nothing was saved." };
  }
  if (types.includes("breakAway")) {
    return { text: "The break ended while Compass wasn't open, so the cycle stopped." };
  }
  return null;
}

// The Work stop-time reminder (rules in workstop.js). Shown reminders are kept by key, so a
// reload or a second tab doesn't show one again.
const STOP_REMINDER_KEY = "compass.work.stop-reminders";

function checkStopReminder(now) {
  if (!settings || !settings.modules.includes("work")) return;
  const fired = Array.isArray(readStored(STOP_REMINDER_KEY)) ? readStored(STOP_REMINDER_KEY) : [];
  const due = dueStopReminder(settings.work, settings.shields, new Date(now), fired);
  if (!due) return;
  store(STOP_REMINDER_KEY, [...fired, due.key].slice(-6));
  notify(due.title, showTimes(due.text), "compass-work-stop");
  announce(showTimes(due.text));
}

// The sleep wind-down (rules in winddown.js): the header countdown and two reminders.
// Tonight's bedtime is the dashboard's (moved earlier after short nights), kept from the
// evening it was loaded on, or the schedule's when no dashboard has loaded today.
const TONIGHT_KEY = "compass.sleep.tonight";
const WIND_DOWN_KEY = "compass.sleep.wind-down";

function tonightBedtime(now) {
  const schedule = settings && settings.modules.includes("sleep") && settings.sleep_schedule;
  if (!schedule) return null;
  const kept = readStored(TONIGHT_KEY);
  const evening = wentToBedKey(new Date(now)).split(":")[0];
  return kept && (kept.date === evening || kept.date === today) ? kept.time : schedule.bedtime;
}

function windDownFired() {
  const fired = readStored(WIND_DOWN_KEY);
  return Array.isArray(fired) ? fired : [];
}

function checkWindDown(now) {
  const bedtime = tonightBedtime(now);
  const schedule = settings && settings.sleep_schedule;
  const fired = windDownFired();
  const on = bedtime && schedule.wind_down !== false;
  const left = on && !fired.includes(wentToBedKey(new Date(now))) ? windDownLeft(bedtime, new Date(now)) : null;
  const pill = $("wind-down");
  pill.hidden = left === null;
  if (left !== null) pill.textContent = `Wind down · bed in ${left} min`;

  const due = on && dueWindDown(schedule, bedtime, new Date(now), fired);
  if (!due) return;
  store(WIND_DOWN_KEY, [...fired, due.key].slice(-6));
  notify(due.title, showTimes(due.text), "compass-wind-down");
  announce(showTimes(due.text));
}

// Another tab may have paused, stopped or finished this timer: follow what is stored, so two
// tabs never run (and save) the same session apart.
function followStoredTimer() {
  const raw = readStored(TIMER_KEY);
  if (!raw) return;
  const stored = fromSaved(raw);
  if (sameTimer(stored, timer)) return;
  timer = stored;
  focusMessage = "";
  morph(() => redrawFocus());
}

function onTick() {
  const now = Date.now();
  followStoredTimer();
  checkStopReminder(now);
  checkWindDown(now);
  const { state, events } = tick(timer, now);
  if (state !== timer) {
    timer = state;
    store(TIMER_KEY, timer);
  }
  if (phoneApp()) {
    keepReminders({ settings, timer, tonight: readStored(TONIGHT_KEY), bedFired: windDownFired(),
      stopFired: readStored(STOP_REMINDER_KEY) || [] }, now, showTimes);
  }
  if (events.length > 0) {
    for (const event of events) {
      if (event.type === "session") saveSession(event.session);
    }
    const words = eventWords(events);
    if (words) {
      focusMessage = words.quiet ? "" : words.text;
      announce(words.text);
      if (words.title) notify(words.title, words.text);
    }
    // A session that ran its full length: the light runs out through the marble.
    const finished = events.some((e) => e.type === "session") && events.some((e) => e.type === "break");
    const inClock = onlyClock.isOpen();
    if (inClock) {
      clockEnds = finished ? "0:00" : events.some((e) => e.type === "session") ? "" : null;
      clockNext = finished;
    }
    const goesOn = clockNext && events.at(-1).type === "focus" && !timer.waiting;
    const change = () => {
      redrawFocus();
      // Only the clock lights its own veins, unless nobody is looking: then the room keeps the light for later.
      if (finished && !$("focus-view").hidden && (!inClock || document.hidden)) motion.lightRoom();
      if (goesOn) reenterClock();
    };
    if (goesOn) change();
    else morph(change);
  } else {
    updateClock(now);
  }
  if (unsaved.length > 0 && !flushing && now - lastRetry > RETRY_MS) {
    lastRetry = now;
    safely(flushSessions);
  }
}

// One tick a second from a worker (it keeps time in a background tab); a plain
// interval if workers aren't available.
function startTicking() {
  try {
    const worker = new Worker("js/ticker.js");
    worker.addEventListener("message", onTick);
    worker.addEventListener("error", () => {
      worker.terminate();
      setInterval(onTick, 1000);
    });
  } catch {
    setInterval(onTick, 1000);
  }
}

// The timer's buttons: Pause, Resume, Finish early, Reset, Skip break, Stop, Save, Discard.
function focusAction(action) {
  const now = Date.now();
  // Strict mode: a running session can't be paused, cut short or thrown away.
  if (isStrict(timer) && ["pause", "finish", "reset"].includes(action)) return;
  focusMessage = "";
  if (action === "more" || action === "less") {
    // + / −: no morph, and keyboard focus stays on the button that was pressed.
    const next = adjust(timer, action === "more" ? ADJUST_STEP : -ADJUST_STEP, now);
    if (next === timer) {
      announce(action === "more" ? "That's the longest a session can be." : "The session can't be shorter than the time it has run.");
      return;
    }
    timer = next;
    store(TIMER_KEY, timer);
    redrawFocus();
    document.querySelector(`#focus-view:not([hidden]) [data-focus="${action}"], #module-view:not([hidden]) [data-focus="${action}"]`)?.focus();
    announce(`${timer.minutes}-minute session.`);
    return;
  }
  if (action === "pause") setTimer(pause(timer, now), true);
  else if (action === "resume") setTimer(resume(timer, now), true, timer.waiting && timer.phase === "focus" ? "start" : null);
  else if (action === "reset") {
    focusMessage = timer.phase === "watch" ? "Stopwatch reset. Nothing was saved." : "Session reset. Nothing was saved.";
    setTimer(reset(), true);
  } else if (action === "stop") {
    focusMessage = "Stopped.";
    setTimer(stopCycle(), true);
  } else if (action === "skip") {
    const next = skipBreak(timer, now);
    focusMessage = next.phase === "done" ? `Round done: ${roundSize(next)} sessions.` : `Session ${next.round} of ${roundSize(next)} started.`;
    setTimer(next, true, next.phase === "focus" && clockNext ? "start" : null);
  } else if (action === "finish") {
    const { state, session } = finishEarly(timer, now);
    clockEnds = session ? "" : null;
    focusMessage = session ? `Saved ${durationText(session.minutes)}.`
      : state.phase === "away" ? "Compass wasn't watching for a while. Save the time it counted?"
      : "Under a minute, so nothing was saved.";
    if (timer.phase === "watch" && session && session.minutes === MAX_MINUTES) focusMessage += " The stopwatch stops at 3 hours.";
    setTimer(state, true);
    if (session) saveSession(session);
  } else if (action === "keep") {
    const { state, session } = keepAway(timer);
    focusMessage = `Saved ${durationText(session.minutes)}.`;
    setTimer(state, true);
    saveSession(session);
  } else if (action === "drop") {
    focusMessage = "Discarded.";
    setTimer(dropAway(), true);
  }
  if (focusMessage) announce(focusMessage);
}

// One set of timer listeners serves the timer on a module page and on the Focus page.
// The tab keys here work for every tab list on either page.
function bindTimerEvents(view) {
  const onFocus = view === $("focus-view");

  view.addEventListener("click", (event) => {
    if (event.target.closest("[data-only-clock]")) {
      closePops();
      enterClock();
      return;
    }
    if (onFocus) {
      const menuItem = event.target.closest("[data-focus-menu]");
      if (menuItem) {
        closePops(); // one popup at a time
        focusMenuAction(menuItem.dataset.focusMenu);
        return;
      }
      if (!event.target.closest(".focus-more")) closeFocusMenu();
    }
    // The popovers (task, exact time): one open at a time; a click elsewhere closes them.
    if (!event.target.closest(".pop, [data-pop-open], [data-record-add], [data-record-edit], [data-focus-menu]")) closePops();
    if (event.target.closest("[data-note-dismiss]")) {
      notePrompt = null;
      const prompt = event.target.closest(".focus-note-prompt");
      $("focus-page-log")?.querySelector("[data-record-add]")?.focus({ preventScroll: true });
      if (prompt) motion.closeRow(prompt);
      return;
    }
    const estimateStep = event.target.closest("[data-estimate-step]");
    if (estimateStep) {
      changeEstimate(estimateStep);
      return;
    }
    const recordOpener = event.target.closest("[data-record-add], [data-record-edit]");
    if (recordOpener) {
      openRecordPop(recordOpener);
      return;
    }
    if (event.target.closest("[data-record-cancel]")) {
      closePops(true);
      return;
    }
    const popOpener = event.target.closest("[data-pop-open]");
    if (popOpener) {
      closeFocusMenu();
      const pop = $(popOpener.getAttribute("aria-controls"));
      const opening = pop.hidden;
      closePops();
      if (opening) openPop(popOpener, pop);
      return;
    }
    const pick = event.target.closest("[data-task-pick]");
    if (pick) {
      pickTask(pick);
      return;
    }
    const create = event.target.closest("[data-task-create]");
    if (create) {
      createTask(create);
      return;
    }
    if (event.target.closest("[data-own-done]")) {
      closePops(true);
      return;
    }
    const opener = event.target.closest("[data-focus-card-open]");
    if (opener) {
      const card = opener.closest(".focus-card");
      const open = card.dataset.open !== "true";
      card.dataset.toggled = "";
      card.dataset.open = String(open);
      opener.setAttribute("aria-expanded", String(open));
      if (open) {
        // The picker was display:none, so measure the wheel only after it is laid out.
        requestAnimationFrame(() => {
          centerFocusWheel();
          // preventScroll: focusing a row must scroll the wheel, never the page.
          card.querySelector('.focus-wheel input:checked')?.focus({ preventScroll: true });
        });
      }
      return;
    }
    const tab = event.target.closest("[role='tab'][data-tab]");
    if (tab) {
      switchTab(tab.closest("[data-tabs]"), tab.dataset.tab);
      return;
    }
    const button = event.target.closest("[data-focus]");
    if (button) {
      focusAction(button.dataset.focus);
      return;
    }
    const remove = event.target.closest("[data-session-remove]");
    if (remove) {
      safely(async () => {
        const date = remove.dataset.sessionDate || today;
        const answer = await api.deleteSession(date, remove.dataset.sessionRemove);
        if (date === today) day = answer;
        focusMessage = "Session removed.";
        announce(focusMessage);
        await refreshAfterSessions();
        const list = onFocus ? $("focus-page-log") : $("focus-sessions");
        const timerHolder = onFocus ? $("focus-page-timer") : $("focus-timer");
        const next = list.querySelector("[data-session-remove]") || (timerHolder && timerHolder.querySelector("button"));
        if (next) next.focus();
      });
    }
  });

  // Arrow keys, Home and End move between the tabs, as in any tab list.
  view.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && document.querySelector(".pop:not([hidden])")) {
      closePops(true);
      return;
    }
    // Enter in a popover doesn't start the timer by itself: in the search it picks the first
    // match, in the exact box it sets the length and closes.
    if (event.key === "Enter" && event.target.matches("[data-task-search]")) {
      event.preventDefault();
      const pop = event.target.closest(".pop");
      const first = [...pop.querySelectorAll(".task-pop-panel:not([hidden]) [data-task-pick]")]
        .find((row) => !row.closest("li")?.hidden);
      const create = pop.querySelector("[data-task-create]");
      if (first) pickTask(first);
      else if (!create.hidden) createTask(create);
      return;
    }
    if (event.key === "Enter" && event.target.id === "focus-own") {
      event.preventDefault();
      closePops(true);
      return;
    }
    if (event.key === "Escape") {
      closeFocusMenu();
      const card = event.target.closest(".focus-card[data-state='idle'][data-open='true']");
      if (card) {
        card.dataset.toggled = "";
        card.dataset.open = "false";
        card.querySelector("[data-focus-card-open]")?.setAttribute("aria-expanded", "false");
        card.querySelector("[data-focus-card-open]")?.focus();
      }
      return;
    }
    const tab = event.target.closest("[role='tab'][data-tab]");
    if (!tab) return;
    const tabs = [...tab.parentElement.querySelectorAll("[role='tab']")];
    const at = tabs.indexOf(tab);
    const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    switchTab(tab.closest("[data-tabs]"), tabs[(next + tabs.length) % tabs.length].dataset.tab, true);
  });

  // Changing the Focus page's area redraws only the task picker: Study goals belong to
  // Study, and the chosen area is remembered for the next visit.
  view.addEventListener("change", (event) => {
    if (!event.target.matches('input[name="focus-area"], input[name="watch-area"]')) return;
    const form = event.target.form;
    const watch = event.target.name === "watch-area";
    const area = event.target.value;
    form.dataset.area = area;
    store(FOCUS_AREA_KEY, area);
    const clientPick = form.querySelector("[data-client-pick]");
    if (clientPick) clientPick.hidden = area !== "work";
    const holder = form.querySelector(".focus-task-picker");
    if (!holder) return;
    const id = watch ? "watch-task" : "focus-task";
    const goals = area === "study" ? studyGoalNames() : [];
    const current = holder.querySelector("input[type='hidden']")?.value || null;
    holder.innerHTML = renderTaskPopover(id, (day && day.tasks) || [], goals, current, taskSources(area));
    drawEstimate(holder.closest("form"));
  });

  view.addEventListener("change", (event) => {
    if (event.target.matches('input[name="record-area"]')) showRecordClient(event.target.form);
  });

  // Tabbing out of a small popover closes it; the record dialog stays, so nothing typed is lost.
  view.addEventListener("focusout", (event) => {
    const pop = event.target.closest(".task-pop, .own-pop");
    if (pop && event.relatedTarget && !pop.contains(event.relatedTarget) && !event.relatedTarget.closest("[data-pop-open]")) closePops();
  });

  // The wheel is the preview: keep it centred on the chosen value, and the ring's reading
  // ("25:00") in step with it.
  const showLength = (form, minutes) => {
    const reading = form.querySelector("[data-focus-length]");
    if (reading) reading.textContent = `${String(minutes).padStart(2, "0")}:00`;
  };
  view.addEventListener("change", (event) => {
    if (event.target.matches('input[name="focus-minutes"]') && event.target.form?.id === "focus-form") {
      showLength(event.target.form, Number(event.target.value));
      centerFocusWheel(true);
    }
  });
  // Scroll events don't bubble, so listen in the capture phase; one paint per frame.
  let wheelFrame = 0;
  view.addEventListener("scroll", (event) => {
    const wheel = event.target;
    if (!(wheel instanceof Element) || !wheel.matches("[data-focus-wheel]") || wheelFrame) return;
    wheelFrame = requestAnimationFrame(() => {
      wheelFrame = 0;
      paintWheel(wheel);
      pickFromWheel(wheel);
    });
  }, true);
  // The task popover's search narrows the rows in every tab as you type.
  view.addEventListener("input", (event) => {
    if (!event.target.matches("[data-task-search]")) return;
    const query = event.target.value.trim().toLowerCase();
    const pop = event.target.closest(".pop");
    for (const row of pop.querySelectorAll(".task-pop-list > li")) {
      row.hidden = query !== "" && !row.textContent.toLowerCase().includes(query);
    }
    for (const group of pop.querySelectorAll(".task-pop-group")) {
      group.hidden = !group.querySelector("li:not([hidden])");
    }
    // No row with exactly this name: offer to add it as a task.
    const typed = event.target.value.trim();
    const exists = [...pop.querySelectorAll("[data-task-pick]")]
      .some((row) => row.dataset.taskPick.toLowerCase() === typed.toLowerCase());
    const create = pop.querySelector("[data-task-create]");
    pop.toggleAttribute("data-searching", query !== "");
    create.hidden = typed === "" || exists;
    create.querySelector("[data-task-create-name]").textContent = typed;
    pop.querySelector("[data-task-pop-note]").textContent = "";
  });
  view.addEventListener("input", (event) => {
    if (event.target.id !== "focus-own") return;
    const form = event.target.form;
    // Keep the wheel showing the same value when a length is typed directly.
    const n = Number(event.target.value);
    if (Number.isInteger(n) && n >= 1 && n <= MAX_MINUTES) {
      const radio = form.querySelector(`input[name="focus-minutes"][value="${n}"]`);
      if (radio && !radio.checked) {
        radio.checked = true;
        centerFocusWheel();
      }
      showLength(form, n);
    }
  });

  // Start session 1 of a round, with the length and task picked in the form.
  view.addEventListener("submit", (event) => {
    if (event.target.id !== "focus-form") return;
    event.preventDefault();
    const form = event.target;
    const picked = form.querySelector('input[name="focus-minutes"]:checked');
    const own = form.querySelector("#focus-own");
    const minutes = own.value ? Number(own.value) : picked ? Number(picked.value) : 25;
    if (!isLength(minutes)) {
      own.setAttribute("aria-invalid", "true");
      announce(`Pick a length from 1 to ${MAX_MINUTES} minutes.`);
      own.focus();
      return;
    }
    const task = form.querySelector("#focus-task").value || null;
    const area = form.querySelector('input[name="focus-area"]:checked')?.value || form.dataset.area;
    const client = form.querySelector('select[name="client"]')?.value || null;
    askForNotifications();
    focusMessage = "";
    pendingFocusTask = null;
    pendingClient = null;
    setTimer(startSession({ area, task, client, minutes, options: settings.focus }, Date.now()), true, "start");
    announce(`Session 1 of ${roundSize(timer)} started: ${minutes} minutes.`);
  });

  // Start the stopwatch, with the task picked in its form.
  view.addEventListener("submit", (event) => {
    if (event.target.id !== "watch-form") return;
    event.preventDefault();
    const form = event.target;
    const task = form.querySelector("#watch-task").value || null;
    const area = form.querySelector('input[name="watch-area"]:checked')?.value || form.dataset.area;
    const client = form.querySelector('select[name="client"]')?.value || null;
    focusMessage = "";
    pendingFocusTask = null;
    pendingClient = null;
    setTimer(startWatch({ area, task, client }, Date.now()), true, "start");
    announce("Stopwatch started.");
  });

  // Save the record dialog: a new session on the chosen day, or the edited one.
  view.addEventListener("submit", (event) => {
    if (event.target.id !== "record-form") return;
    event.preventDefault();
    const form = event.target;
    const error = (text, field) => {
      $("record-error").textContent = text;
      field?.focus();
    };
    const start = readTime($("record-start").value);
    const end = readTime($("record-end").value);
    if (!start) return error(`Type the start time, like ${showTime("09:00")}.`, $("record-start"));
    if (!end) return error(`Type the end time, like ${showTime("09:25")}.`, $("record-end"));
    const [sh, sm] = start.split(":").map(Number);
    const [eh, em] = end.split(":").map(Number);
    // Past midnight counts as the same session: 23:40 to 00:20 is 40 minutes.
    const minutes = ((eh * 60 + em) - (sh * 60 + sm) + 1440) % 1440;
    if (minutes < 1 || minutes > MAX_MINUTES) {
      return error(`A session is 1 minute to ${MAX_MINUTES / 60} hours long.`, $("record-end"));
    }
    const task = $("record-task").value.trim() || null;
    const note = $("record-note").value.trim();
    const editing = Boolean(form.dataset.id);
    const date = editing ? form.dataset.date : $("record-date").value || today;
    const dayBox = $("record-date-text");
    if (!editing && (dayBox.getAttribute("aria-invalid") || !dayBox.value.trim())) return error("Pick a day up to today, like 5 Dec or yesterday.", dayBox);
    const area = recordArea(form);
    const client = (area === "work" && $("record-client")?.value) || "";
    safely(async () => {
      try {
        const answer = editing
          ? await api.changeSession(date, form.dataset.id, { minutes, ended_at: end, task: task || "", note, client })
          : await api.postSession(date, { area, task, minutes, ended_at: end, note: note || null, client: client || null });
        if (editing && notePrompt?.id === form.dataset.id) notePrompt = null;
        if (date === today) day = answer;
      } catch (e) {
        return error(e.message);
      }
      closePops();
      focusMessage = editing ? "Record changed." : `Added ${durationText(minutes)}.`;
      announce(focusMessage);
      await refreshAfterSessions();
      $("focus-page-log")?.querySelector("[data-record-add]")?.focus({ preventScroll: true });
    });
  });
}

bindTimerEvents($("module-view"));
bindTimerEvents($("focus-view"));

// Opens the Focus page with a task or study goal picked.
function focusOn(name, area = null) {
  pendingFocusTask = name || null;
  if (area) store(FOCUS_AREA_KEY, area); // the Focus page opens on the task's module
  location.hash = "#/focus";
}

// Is there room for a drawing's wide form? 40rem, as the stage's own columns. While the view is
// still hidden, its parent's room stands in.
function roomy(id = "module-view") {
  const view = $(id);
  let width = view.clientWidth;
  if (!width) {
    const style = getComputedStyle(view.parentElement);
    width = view.parentElement.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  }
  return width >= 640;
}

const extras = bindModuleExtras($("module-view"), {
  settings: () => settings,
  area: () => moduleArea,
  today: () => today,
  save: saveChanged,
  saveDay: api.patchDay,
  rate: async (answer) => {
    settings = await api.rateTopic(answer);
  },
  refresh: refreshModule,
  focusOn: (name) => focusOn(name, "study"),
  view: () => drawn,
  timeProject: (id) => {
    if (["focus", "break", "away", "watch"].includes(timer.phase)) return announce("A session is already running.");
    pendingClient = id;
    // Only the project changes: a task or a length already set up stays.
    for (const select of $("focus-timer").querySelectorAll('select[name="client"]')) select.value = id;
    $("focus-timer").querySelector(".focus-pane:not([hidden]) .focus-start")?.focus();
  },
  timeThis: (goal) => {
    if (["focus", "break", "away", "watch"].includes(timer.phase)) return announce("A session is already running.");
    pendingFocusTask = goal;
    redrawFocus();
    $("focus-timer")?.querySelector(".focus-pane:not([hidden]) .focus-start")?.focus();
  },
  editModule: openModuleEdit,
  safely, announce, showFormError,
});

// Only when the answer changes, never on every resize.
new ResizeObserver(() => {
  if (!modulePage || modulePage === "sleep" || !$("module-view").clientWidth || roomy() === drawn.wide) return;
  drawn.wide = !drawn.wide;
  extras.redraw();
}).observe($("module-view"));

// Focus stats: Day / Week / Month and the ‹ › arrows redraw the period card on its own.
// The period is remembered (statsView, at the top); the arrows start again from the current one.
function statsOptions() {
  if (!statsView) {
    const saved = readStored(STATS_PERIOD_KEY);
    statsView = { period: ["day", "week", "month"].includes(saved) ? saved : "week", offset: 0 };
  }
  return { view: statsView, goal: settings.focus?.daily_goal || 0, goalNames: settings.study_goals.map((g) => g.name) };
}

// Badges earned since they were last looked at turn over, once. The first visit only remembers what is there.
function showNewBadges() {
  const earned = (focusData.achievements?.badges || []).map((badge, i) => ({ ...badge, i })).filter((badge) => badge.earned);
  const seen = readStored(BADGES_KEY);
  const known = Array.isArray(seen) ? earned.filter((badge) => seen.includes(badge.id)) : earned;
  store(BADGES_KEY, known.map((badge) => badge.id));
  const marks = $("focus-stats-body").querySelectorAll(".badge");
  motion.turnBadges(earned.filter((badge) => !known.includes(badge)).map(({ id, i }) => ({ id, badge: marks[i] })),
    (id) => store(BADGES_KEY, [...new Set([...(readStored(BADGES_KEY) || []), id])]));
}

$("focus-stats-body").addEventListener("click", (event) => {
  const periodButton = event.target.closest("[data-stats-period]");
  const stepButton = event.target.closest("[data-stats-step]");
  if (!focusData || (!periodButton && !stepButton)) return;
  const before = statsView.period;
  if (periodButton) {
    statsView = { period: periodButton.dataset.statsPeriod, offset: 0 };
    store(STATS_PERIOD_KEY, statsView.period);
  } else {
    if (stepButton.disabled) return;
    statsView = { ...statsView, offset: statsView.offset + Number(stepButton.dataset.statsStep) };
  }
  const redraw = () => {
    const colors = [...$("stats-period").querySelectorAll(".stats-period-tabs .segment")].map((tab) => getComputedStyle(tab).color);
    const html = renderStatsPeriod(focusData, today, statsView, statsOptions());
    if (stepButton && motion.byHand()) motion.stepPeriod($("stats-period"), html, Number(stepButton.dataset.statsStep));
    else $("stats-period").outerHTML = html;
    if (periodButton && statsView.period !== before) {
      slidePill($("stats-period").querySelector(".stats-period-tabs"), ["day", "week", "month"].indexOf(before), colors);
    }
    // Keep the keyboard where it was; an arrow that just went disabled hands over to the title.
    const again = periodButton
      ? $("stats-period").querySelector(`[data-stats-period="${statsView.period}"]`)
      : $("stats-period").querySelector(`[data-stats-step="${stepButton.dataset.statsStep}"]`);
    if (again && !again.disabled) again.focus();
    else $("stats-period").querySelector("[data-stats-step]:not([disabled])")?.focus();
  };
  // A new period morphs like a tab switch: the pill slides, the tiles, bars and split
  // crossfade while their boxes glide to the new size ("stats" in styles.css).
  if (periodButton && statsView.period !== before) {
    morph(redraw, "stats");
  } else redraw();
});

// --- Error banner ---

$("error-dismiss").addEventListener("click", () => {
  $("error-banner").hidden = true;
});

// --- Focus tasks ---

// A new task goes to the area it came from (a recent session's task, a study goal), or else
// to the Focus page's current area. Its tag on the row switches it.
function newTaskArea(from) {
  const enabled = enabledFocusAreas();
  if (enabled.includes(from)) return from;
  return enabled.length ? chosenFocusArea() : null;
}

// A task as stored: { text, done } plus its module when it has one.
const newTask = (text, area) => ({ text, done: false, ...(area ? { area } : {}) });

// What Home's task search lists, minus today's tasks: every earlier unfinished task, recent
// focus-session tasks per area, study goals, then habits.
function drawTaskSearch() {
  const taken = new Set(day.tasks.map((t) => t.text.toLowerCase()));
  const rows = [];
  const add = (text, area, group) => {
    if (taken.has(text.toLowerCase())) return;
    taken.add(text.toLowerCase());
    rows.push({ text, area, group });
  };
  for (const t of openTasks) add(t.text, t.area, "Unfinished");
  for (const area of enabledFocusAreas()) {
    for (const text of recentTasks(focusData?.log, area)) add(text, area, "Recent");
  }
  if (enabledFocusAreas().includes("study")) for (const text of studyGoalNames()) add(text, "study", "Study goals");
  for (const text of habitNames()) add(text, null, "Habits");
  const open = !$("task-search-pop")?.hidden && $("task-search-pop");
  const typed = $("task-text")?.value || "";
  $("task-search").innerHTML = renderTaskSearch(rows);
  if (open) {
    $("task-text").value = typed;
    showTaskSearch(true);
    $("task-text").focus();
  }
}

function showTaskSearch(show) {
  const pop = $("task-search-pop");
  if (!pop) return;
  pop.hidden = !show;
  $("task-text").setAttribute("aria-expanded", String(show));
  if (show) filterTaskSearch();
}

// Narrows the rows as you type and offers "Add “…”" for a name not listed.
function filterTaskSearch() {
  const pop = $("task-search-pop");
  const typed = $("task-text").value.trim();
  const query = typed.toLowerCase();
  const listed = day.tasks.find((t) => t.text.toLowerCase() === query);
  for (const row of pop.querySelectorAll(".task-pop-list > li")) {
    row.hidden = query !== "" && !row.textContent.toLowerCase().includes(query);
  }
  for (const group of pop.querySelectorAll(".task-pop-group")) {
    group.hidden = !group.querySelector("li:not([hidden])");
  }
  const exists = listed || [...pop.querySelectorAll("[data-task-add]")].some((r) => r.dataset.taskAdd.toLowerCase() === query);
  const create = pop.querySelector("[data-task-add-typed]");
  pop.toggleAttribute("data-searching", query !== "");
  create.hidden = typed === "" || Boolean(exists);
  create.querySelector("[data-task-create-name]").textContent = typed;
  pop.querySelector("[data-task-search-note]").textContent = listed ? `“${listed.text}” is already on today's list.` : "";
}

// Back in the box after adding, ready for the next task, without its list opening again. Not
// on a touch screen, where that would bring the keyboard back up.
let quietFocus = false;
function focusTaskBox() {
  if (matchMedia("(pointer: coarse)").matches) return;
  quietFocus = true;
  $("task-text").focus({ preventScroll: true });
  quietFocus = false;
}

function addTask(text, from) {
  text = text.trim().slice(0, 200);
  if (!text) return;
  if (day.tasks.some((t) => t.text.toLowerCase() === text.toLowerCase())) return showTaskSearch(true); // it says so
  showTaskSearch(false);
  $("task-text").value = "";
  safely(async () => {
    await saveToday({ tasks: [...day.tasks, newTask(text, newTaskArea(from))] });
    announce(`Added “${text}”.`);
    focusTaskBox();
  });
}

$("task-search").addEventListener("focusin", (event) => {
  if (event.target.matches("[data-home-task-search]") && !quietFocus) showTaskSearch(true);
});
$("task-search").addEventListener("input", (event) => {
  if (event.target.matches("[data-home-task-search]")) showTaskSearch(true);
});
// Tabbing out of the box and its list closes the list.
$("task-search").addEventListener("focusout", (event) => {
  if (event.relatedTarget && !event.relatedTarget.closest(".task-search")) showTaskSearch(false);
});
$("task-search").addEventListener("click", (event) => {
  const row = event.target.closest("[data-task-add]");
  if (row) return addTask(row.dataset.taskAdd, row.dataset.area);
  if (event.target.closest("[data-task-add-typed]")) addTask($("task-text").value);
  if (event.target.closest("[data-task-add-button]")) {
    if ($("task-text").value.trim()) addTask($("task-text").value);
    else $("task-text").focus();
  }
});
$("task-search").addEventListener("keydown", (event) => {
  if (!event.target.matches("[data-home-task-search]")) return;
  if (event.key === "Escape") {
    showTaskSearch(false);
    return;
  }
  if (event.key !== "Enter") return;
  event.preventDefault();
  const pop = $("task-search-pop");
  const create = pop.querySelector("[data-task-add-typed]");
  const first = [...pop.querySelectorAll("[data-task-add]")].find((r) => !r.closest("li").hidden);
  if (!create.hidden) addTask($("task-text").value);
  else if (first && $("task-text").value.trim()) addTask(first.dataset.taskAdd, first.dataset.area);
});
document.addEventListener("pointerdown", (event) => {
  if (!event.target.closest(".task-search")) showTaskSearch(false);
});

// Saves today's tasks, then puts focus back on the control that was used (the redraw replaces it).
function saveTasks(tasks, selector) {
  safely(async () => {
    await saveToday({ tasks });
    $("tasks").querySelector(selector)?.focus({ preventScroll: true });
  });
}

// A task's area tag switches it to the other area.
$("tasks").addEventListener("click", (event) => {
  const tag = event.target.closest("[data-task-area]");
  if (!tag) return;
  const enabled = enabledFocusAreas();
  const index = Number(tag.dataset.taskArea);
  const tasks = day.tasks.map((t, i) => {
    if (i !== index) return t;
    const next = enabled[(enabled.indexOf(t.area) + 1) % enabled.length];
    return { ...t, area: next };
  });
  saveTasks(tasks, `[data-task-area="${index}"]`);
});

// A task's Focus button: open the Focus page with that task picked.
$("tasks").addEventListener("click", (event) => {
  const button = event.target.closest("[data-focus-task]");
  if (!button) return;
  const task = day.tasks[Number(button.dataset.focusTask)];
  motion.takeOff(button.closest(".task").querySelector(".task-text"));
  focusOn(task?.text, task?.area);
});

// The study plan's Focus button does the same with the goal.
$("today-plan").addEventListener("click", (event) => {
  const button = event.target.closest("[data-focus-goal]");
  if (!button) return;
  motion.takeOff(button.closest(".plan-row").querySelector(".plan-name"));
  focusOn(button.dataset.focusGoal, "study");
});

// One listener for all task checkboxes (they are redrawn often).
$("tasks").addEventListener("change", (event) => {
  const index = Number(event.target.dataset.index);
  const tasks = day.tasks.map((t, i) => (i === index ? { ...t, done: !t.done } : t));
  saveTasks(tasks, `[data-index="${index}"]`);
});

// Yesterday's unfinished tasks: a click adds one to today.
$("carry-over").addEventListener("click", (event) => {
  const button = event.target.closest("[data-carry]");
  if (!button) return;
  const item = carryOver[Number(button.dataset.carry)];
  // A task from before tasks had a module joins the one picked above.
  safely(async () => {
    await saveToday({ tasks: [...day.tasks, newTask(item.text, item.area || newTaskArea())] });
    const next = $("carry-over").querySelector("[data-carry]");
    if (next) next.focus({ preventScroll: true });
    else focusTaskBox();
  });
});

// --- Check-in ---

// Saves one check-in change, then puts focus back on the control that was used
// (the redraw replaces it, which would otherwise drop keyboard users at the top).
function saveCheckIn(changes, selector) {
  safely(async () => {
    await saveToday(changes);
    const control = $("check-in").querySelector(selector);
    if (control) control.focus();
  });
}

// Mood and the rest-day box.
$("check-in").addEventListener("change", (event) => {
  if (event.target.name === "mood") {
    saveCheckIn({ mood: Number(event.target.value) }, `input[name="mood"][value="${event.target.value}"]`);
  } else if (event.target.id === "rest-day") {
    saveCheckIn({ rest: event.target.checked }, "#rest-day");
  }
});

// Tags toggle on click; Clear takes the mood away again.
$("check-in").addEventListener("click", (event) => {
  const toggle = event.target.closest(".tag-toggle");
  if (toggle) {
    const tag = toggle.dataset.tag;
    const tags = day.tags.includes(tag) ? day.tags.filter((t) => t !== tag) : [...day.tags, tag];
    saveCheckIn({ tags }, `.tag-toggle[data-tag="${tag}"]`);
  } else if (event.target.closest("[data-clear-mood]")) {
    saveCheckIn({ mood: null }, 'input[name="mood"]');
  }
});

// --- Habits ---

$("habit-grid").addEventListener("click", (event) => {
  const cell = event.target.closest(".habit-cell");
  if (!cell) return;
  const { habit, date } = cell.dataset;
  safely(async () => {
    if (date === today) {
      await saveToday({ habits: { [habit]: !day.habits[habit] } });
    } else {
      // An earlier day in the grid: load it, flip the habit, save it back.
      const other = await api.getDay(date);
      await api.patchDay(date, { habits: { [habit]: !other.habits[habit] } });
      drawDashboard(await getDashboard());
    }
    $("habit-grid").querySelector(`[data-habit="${CSS.escape(habit)}"][data-date="${date}"]`)?.focus({ preventScroll: true });
  });
});

// --- Quick capture ---

let noteTimer = null;

async function saveNote() {
  clearTimeout(noteTimer);
  const note = $("note").value;
  if (note === day.note) return;
  $("note-status").textContent = "Saving...";
  try {
    day = await api.patchDay(today, { note });
    $("note-status").textContent = "Saved";
  } catch (error) {
    $("note-status").textContent = "Not saved";
    showBanner(error.message);
  }
}

// The box grows with what's written, up to its max-height.
function fitNote() {
  const note = $("note");
  note.style.height = "auto";
  note.style.height = `${note.scrollHeight + 2}px`;
}

// Save 500 ms after the user stops typing, and when they leave the box.
$("note").addEventListener("input", fitNote);
$("note").addEventListener("input", () => {
  clearTimeout(noteTimer);
  noteTimer = setTimeout(saveNote, NOTE_SAVE_DELAY_MS);
});
$("note").addEventListener("blur", saveNote);

// --- Insights: pausing streaks ---

// "2026-11-19" -> "2026-11-18".
function dayBefore(dateKey) {
  const d = new Date(dateKey + "T00:00");
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

async function redrawInsights() {
  const body = $("insights-body");
  const open = openFolds(body);
  insights = await api.getInsights(today);
  drawInsights();
  reopenFolds(body, open);
}

const tideModules = () => insights.review.modules.map((m) => m.id);

function drawInsights() {
  drawn.wide = roomy("insights-view");
  $("insights-body").innerHTML = renderInsights(insights, renderTide(insights.story, drawn, tideModules()));
}

const tide = bindTide($("insights-view"), () => insights && { story: insights.story, modules: tideModules(), view: drawn });
new ResizeObserver(() => {
  if ($("insights-view").hidden || !insights || roomy("insights-view") === drawn.wide) return;
  drawn.wide = !drawn.wide;
  tide.redraw();
}).observe($("insights-view"));

// Pause streaks from today until the chosen date.
$("insights-view").addEventListener("submit", (event) => {
  if (event.target.id !== "shield-form") return;
  event.preventDefault();
  const end = event.target.elements.end.value;
  if (!end || end < today) {
    $("shield-end-text").focus();
    return showFormError("shield-error", "Pick an end date from today on.");
  }
  const shield = { start: today, end, reason: event.target.elements.reason.value };
  safely(async () => {
    await saveChanged({ shields: [...settings.shields, shield].slice(-20) });
    await redrawInsights();
    $("insights-view").querySelector("[data-shield-end]").focus();
  });
});

// End the pause now: a pause that started today goes; an older one ends yesterday, so today counts.
$("insights-view").addEventListener("click", (event) => {
  if (!event.target.closest("[data-shield-end]")) return;
  const shields = settings.shields
    .map((s) => (s.start <= today && today <= s.end ? (s.start === today ? null : { ...s, end: dayBefore(today) }) : s))
    .filter(Boolean);
  safely(async () => {
    await saveChanged({ shields });
    await redrawInsights();
    const pause = $("insights-view").querySelector('details[data-fold="pause-streaks"]');
    if (pause) pause.open = true;
    $("shield-reason").focus();
  });
});

// --- Settings ---

const aiPanel = bindAiPanel($("settings-ai"));

function drawSettings() {
  $("settings-modules").innerHTML = renderOnboarding(areas, settings.modules, settings.targets);
  motion.drawRows($("settings-habits"), renderHabitList(settings.habits, removed.habits));
  motion.drawRows($("settings-goals"), renderGoalList(settings.goals, removed.goals));
  for (const radio of $("tone-choice").querySelectorAll("input")) radio.checked = radio.value === settings.tone;
  for (const radio of $("clock-choice").querySelectorAll("input")) radio.checked = radio.value === settings.clock;
  $("rome-choice").querySelector("input").checked = motion.romeAlways();
  drawFocusPrefs();
  aiPanel.draw();
  for (const id of ["modules-error", "habit-error", "goal-error", "import-error", "focus-prefs-error"]) {
    showFormError(id, "");
  }
}

// Saves some settings and redraws the Settings screen.
async function saveSettings(changes) {
  await saveChanged(changes);
  drawSettings();
}

// Focus: the daily goal and the timer's options. Shown when Study or Work is on.
function drawFocusPrefs() {
  const form = $("focus-prefs-form");
  const prefs = settings.focus || {};
  $("settings-focus").hidden = !settings.modules.some((id) => FOCUS_MODULE_IDS.includes(id));
  // The defaults too, so touched() can tell what someone has changed.
  const fill = (name, value) => {
    form.elements[name].defaultValue = value;
    form.elements[name].value = value;
  };
  const check = (name, on) => {
    form.elements[name].defaultChecked = on;
    form.elements[name].checked = on;
  };
  fill("daily_goal", prefs.daily_goal ?? 0);
  fill("short_break", prefs.short_break ?? 5);
  fill("long_break", prefs.long_break ?? 15);
  fill("long_break_every", prefs.long_break_every ?? 4);
  for (const name of ["auto_break", "auto_focus"]) check(name, prefs[name] !== false);
  check("strict", prefs.strict === true);
}

$("focus-prefs-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = event.target;
  const whole = (name, low, high) => {
    const n = Number(form.elements[name].value);
    return Number.isInteger(n) && n >= low && n <= high ? n : null;
  };
  const prefs = {
    daily_goal: whole("daily_goal", 0, 720), short_break: whole("short_break", 1, 30),
    long_break: whole("long_break", 1, 60), long_break_every: whole("long_break_every", 2, 8),
  };
  const bad = { daily_goal: "The daily goal is 0 to 720 minutes.", short_break: "A short break is 1 to 30 minutes.",
    long_break: "A long break is 1 to 60 minutes.", long_break_every: "The long break comes after 2 to 8 sessions." };
  const wrong = Object.keys(prefs).find((key) => prefs[key] === null);
  if (wrong) {
    showFormError("focus-prefs-error", bad[wrong]);
    form.elements[wrong].focus();
    return;
  }
  showFormError("focus-prefs-error", "");
  safely(async () => {
    await saveSettings({ focus: { ...settings.focus, ...prefs,
      auto_break: form.elements.auto_break.checked, auto_focus: form.elements.auto_focus.checked,
      strict: form.elements.strict.checked } });
    $("focus-prefs-status").textContent = "Saved. The next round you start uses them.";
    motion.saySaved(form.querySelector("[type='submit']"));
  });
});

// Tone: saved as soon as one is picked.
$("tone-choice").addEventListener("change", (event) => {
  safely(async () => {
    await saveSettings({ tone: event.target.value });
    $("tone-status").textContent = "Saved. The brief uses it from now on.";
  });
});

// How times are written. The other pages are drawn again when they open.
$("clock-choice").addEventListener("change", (event) => {
  safely(async () => {
    await saveSettings({ clock: event.target.value });
    setClock(settings.clock);
    $("clock-status").textContent = `Saved. Half past nine at night is now ${showTime("21:30")}.`;
  });
});

// Rome's opening: kept on this device, because it has to be known before the page is drawn.
$("rome-choice").addEventListener("change", (event) => motion.keepRome(event.target.checked));

// Modules: the same rules as onboarding (1 to 5, new ones get default targets).
$("modules-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    settings = await api.postOnboarding(tickedModules(event.target));
    drawSettings();
    drawNav("settings");
    $("data-status").textContent = "";
    motion.saySaved(event.target.querySelector("[type='submit']"));
    announce("Modules saved.");
  } catch (error) {
    showFormError("modules-error", error.message);
  }
});

// Takes a habit or goal out of its list and leaves an Undo row in its place.
// list: "habits" or "goals". The days keep a removed habit's ticks, so Undo brings those back too.
async function removeItem(list, index, button) {
  button.disabled = true; // a second tap would take out the next one
  const item = settings[list][index];
  try {
    await saveChanged({ [list]: settings[list].filter((_, i) => i !== index) });
  } catch (error) {
    button.disabled = false;
    throw error;
  }
  removed[list] = { index, item };
  drawSettings();
  $(`settings-${list}`).querySelector("[data-undo-remove]").focus({ preventScroll: true });
}

async function undoRemove(list) {
  const { index, item } = removed[list];
  if (list === "goals" && settings.goals.length >= MAX_GOALS) {
    showFormError("goal-error", `You already have ${MAX_GOALS} active goals, so there is no room to bring this one back.`);
    return;
  }
  const items = settings[list].toSpliced(index, 0, item);
  const at = items.indexOf(item);
  await saveChanged({ [list]: items });
  removed[list] = null;
  if (list === "goals" && editingGoal !== null && at <= editingGoal) editingGoal += 1;
  drawSettings();
  $(`settings-${list}`).querySelectorAll("li:not([data-leaving])")[at].querySelector("button:last-child").focus({ preventScroll: true });
}

$("habit-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = $("habit-name").value.trim();
  if (!name) return showFormError("habit-error", "Give the habit a name.");
  // A short id that stays the same if the habit is renamed later.
  const id = "h" + Date.now().toString(36);
  try {
    await saveSettings({ habits: [...settings.habits, { id, name }] });
    $("habit-name").value = "";
  } catch (error) {
    showFormError("habit-error", error.message);
  }
});

$("settings-habits").addEventListener("click", (event) => {
  if (event.target.closest("[data-undo-remove]")) return safely(() => undoRemove("habits"));
  const button = event.target.closest("[data-remove-habit]");
  if (button) safely(() => removeItem("habits", Number(button.dataset.removeHabit), button));
});

$("goal-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const goal = {
    name: $("goal-name").value.trim(),
    percent: Number($("goal-percent").value) || 0,
    detail: $("goal-detail").value.trim(),
  };
  if (!goal.name) return showFormError("goal-error", "Give the goal a name.");

  let goals;
  if (editingGoal === null) {
    if (settings.goals.length >= MAX_GOALS) {
      return showFormError("goal-error", `You can have up to ${MAX_GOALS} active goals.`);
    }
    goals = [...settings.goals, goal];
  } else {
    goals = settings.goals.map((g, i) => (i === editingGoal ? goal : g));
  }

  try {
    await saveSettings({ goals });
    editingGoal = null;
    event.target.reset();
    motion.saySaved(event.target.querySelector("[type='submit']"));
  } catch (error) {
    showFormError("goal-error", error.message);
  }
});

$("settings-goals").addEventListener("click", (event) => {
  if (event.target.closest("[data-undo-remove]")) return safely(() => undoRemove("goals"));
  const edit = event.target.closest("[data-edit-goal]");
  const remove = event.target.closest("[data-remove-goal]");
  if (edit) {
    // Put the goal into the form; saving the form replaces it.
    editingGoal = Number(edit.dataset.editGoal);
    const goal = settings.goals[editingGoal];
    $("goal-name").value = goal.name;
    $("goal-percent").value = goal.percent;
    $("goal-detail").value = goal.detail;
    $("goal-name").focus();
  } else if (remove) {
    editingGoal = null;
    safely(() => removeItem("goals", Number(remove.dataset.removeGoal), remove));
  }
});

// --- Export, import, delete ---

$("export-button").addEventListener("click", () => {
  safely(async () => {
    const backup = await api.exportData();
    if (phoneApp()) {
      const saved = phoneApp().saveFile(`compass-${today}.json`, JSON.stringify(backup, null, 2));
      $("data-status").textContent = saved ? "Exported to Downloads." : "The export couldn't be saved.";
      return;
    }
    const file = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = `compass-${today}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
    $("data-status").textContent = "Exported.";
  });
});

$("import-file").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  event.target.value = ""; // so choosing the same file again still triggers this
  if (!file) return;
  showFormError("import-error", "");

  let backup;
  try {
    backup = JSON.parse(await file.text());
  } catch {
    return showFormError("import-error", "That file is not valid JSON. Nothing was changed.");
  }
  try {
    await api.importData(backup);
  } catch (error) {
    // The server changes nothing when an import fails.
    return showFormError("import-error", `${error.message} Nothing was changed.`);
  }
  settings = await api.getSettings();
  removed = { habits: null, goals: null };
  drawSettings();
  drawNav("settings");
  $("data-status").textContent = "Imported.";
});

$("delete-button").addEventListener("click", () => {
  // Clear the last answer, so closing with Esc never counts as "Delete".
  $("delete-dialog").returnValue = "";
  $("delete-dialog").showModal();
});

// The dialog's buttons close it; returnValue says which one was pressed.
$("delete-dialog").addEventListener("close", () => {
  if ($("delete-dialog").returnValue !== "confirm") return;
  safely(async () => {
    await api.deleteAll();
    // A timer still running would save a session into the emptied data.
    setTimer(IDLE);
    unsaved = [];
    store(UNSAVED_KEY, unsaved);
    settings = await api.getSettings();
    removed = { habits: null, goals: null };
    showOnboarding();
  });
});

// --- Midnight ---

// Left open: another device's changes show within five minutes.
setInterval(() => {
  if (!document.hidden && todayKey() === today) safely(catchUp);
}, 5 * 60_000);

// Coming back to the page: catch up with other devices, or, past midnight, switch to the new day.
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  if (todayKey() === today) {
    loadNav();
    safely(catchUp);
    return;
  }
  safely(async () => {
    const onboarded = settings && settings.onboarded;
    // Save yesterday's note to yesterday first, and leave the box, so its
    // text can't be carried into the new day.
    if (onboarded && day) {
      await saveNote();
      $("note").blur();
    }
    today = todayKey();
    showTodayLabel();
    // No focus move: the user didn't ask to go anywhere.
    if (onboarded) await showPage(false);
  });
});

// --- Skip link ---

// Moves focus to the content without changing the address (which would mean "go Home").
document.querySelector(".skip-link").addEventListener("click", (event) => {
  event.preventDefault();
  $("app").focus();
});

// Icons for the panel titles and picker buttons that are written in index.html.
for (const title of document.querySelectorAll("[data-title-icon]")) {
  title.insertAdjacentHTML("afterbegin", icon(title.dataset.titleIcon, title.matches("h2") ? "title-icon" : "icon"));
}

installShortcuts();
startTicking();
safely(start);
safely(flushSessions);
