// The Study page's sky: every topic is a star, its height how long it can be left before it comes
// back. skyPlan places them without a browser; renderSky draws that. data: area.topic_map from the
// dashboard. view: { wide, pick, goal, last }, what the page remembers for one visit.

import { escapeHtml, titled } from "./render.js";

const ONE_SKY = 76; // past this many topics, one goal at a time even with room
const ROWS = ["New", "1 day", "3 days", "7 days", "14 days"]; // review.py's own intervals
const RATING_WORDS = { weak: "weak", ok: "OK", strong: "strong" };

// goals: topic_map.goals to show; wide: the page is 40rem or more. x is a % of the plot, y is px.
export function skyPlan(goals, wide) {
  const total = goals.reduce((n, g) => n + g.topics.length, 0);
  const lanes = Math.max(1, wide ? Math.ceil(total / 38) : Math.ceil(total / 11));
  const band = (wide ? 52 : 46) + (lanes - 1) * 24;
  const top = 24, rise = wide ? 26 : 12, gap = goals.length > 1 ? 3 : 0;
  const bend = (x) => rise * ((x - 50) / 50) ** 2;            // every line bows like a horizon
  const lineAt = (row, x) => top + (5 - row) * band + bend(x); // row 0 is "New", row 4 is "14 days"
  const weights = goals.map((g) => Math.max(g.topics.length, 4));
  const share = (100 - gap * (goals.length - 1)) / weights.reduce((a, b) => a + b, 0);
  let left = 0;
  const sectors = goals.map((goal, i) => {
    const width = weights[i] * share, from = left, cols = Math.ceil(goal.topics.length / lanes);
    left += width + gap;
    const stars = goal.topics.map((t, j) => {
      const x = from + (width * (Math.floor(j / lanes) + 0.5)) / cols;
      const row = t.new ? 0 : t.step + 1;
      return { ...t, x, y: lineAt(row, x) - 14 - (j % lanes) * 24, row };
    });
    // Past 12 topics a full line would be a tangle, so only the lit pieces are drawn.
    const links = stars.slice(1).map((b, j) => ({ a: stars[j], b, lit: b.rating === "strong" && stars[j].rating === "strong" }))
      .filter((l) => l.lit || (lanes === 1 && stars.length <= 12));
    return { goal, from, width, stars, links };
  });
  // The five lines, as paths in a viewBox of 100 by height. A parabola is one quadratic curve.
  const lines = [0, 1, 2, 3, 4].map((row) => `M0 ${lineAt(row, 0)}Q50 ${lineAt(row, 50) - rise} 100 ${lineAt(row, 100)}`);
  return { sectors, lines, height: lineAt(0, 0) + 6, lineAt };
}

export const sameTopic = (a, b) => Boolean(a && b) && a.goal === b.goal && a.topic === b.topic;

// Every topic in the order typed, goal after goal: what the arrow keys walk.
export const topicList = (map) => map.goals.flatMap((g) => g.topics.map((t) => ({ goal: g.goal, topic: t.topic })));

// The topic the card shows: the picked one, else the next one, else the one rated last, else the first.
export function pickedTopic(map, view) {
  const list = topicList(map);
  const find = (wanted) => list.find((row) => sameTopic(row, wanted));
  return find(view.pick) ?? find(map.next) ?? find(view.last) ?? list.find((row) => row.goal === view.goal) ?? list[0];
}

// The goals the sky shows: all of them with room, else the one chosen or holding the pick.
export function skyGoals(map, view) {
  const total = map.goals.reduce((n, g) => n + g.topics.length, 0);
  if (view.wide && total <= ONE_SKY) return map.goals;
  const named = (name) => map.goals.find((g) => g.goal === name);
  return [named(view.goal) ?? named(pickedTopic(map, view).goal)];
}

// Where a name stands over its star, so that it never leaves the plot.
function anchor(x, wide) {
  const edge = wide ? 15 : 33;
  return x < edge ? "start" : x > 100 - edge ? "end" : "middle";
}

function starButton(star, goal, { picked, next, stop, wide }) {
  const isPicked = sameTopic({ goal, topic: star.topic }, picked);
  const isNext = sameTopic({ goal, topic: star.topic }, next);
  const name = !isNext ? star.topic : !next || sameTopic(picked, next) ? `Next: ${star.topic}` : "Next";
  const said = [star.topic, RATING_WORDS[star.rating], star.said.toLowerCase()].filter(Boolean).join(", ");
  return `<button type="button" class="star" data-star data-goal="${escapeHtml(goal)}" data-topic="${escapeHtml(star.topic)}"
      data-mark="${star.new ? "new" : escapeHtml(star.rating)}"${star.due ? " data-due" : ""}${isNext ? " data-next" : ""}
      aria-pressed="${isPicked}" aria-label="${escapeHtml(said)}" tabindex="${sameTopic({ goal, topic: star.topic }, stop) ? 0 : -1}"
      style="left: ${round(star.x)}%; top: ${round(star.y)}px"><span class="star-name" data-anchor="${anchor(star.x, wide)}" aria-hidden="true">${escapeHtml(name)}</span></button>`;
}

const round = (n) => Math.round(n * 100) / 100;

const LEGEND = [["weak", "Weak"], ["ok", "OK"], ["strong", "Strong"], ["new", "New"], ["due", "Due today"]];

// The "What sticks" panel at the stage's foot. map: null when no goal has topics.
export function renderSky(map, view) {
  const goals = map ? skyGoals(map, view) : [];
  const plan = skyPlan(goals, view.wide);
  const picked = map && pickedTopic(map, view);
  const shown = plan.sectors.flatMap((s) => s.stars.map((star) => ({ goal: s.goal.goal, topic: star.topic, star })));
  // One Tab stop for the whole sky: the picked star, or the first one of the goal shown.
  const stop = shown.find((row) => sameTopic(row, picked)) ?? shown[0];
  const lines = plan.lines.map((d, row) => `<path class="sky-line${row === 0 ? " is-horizon" : ""}" d="${d}"/>`).join("");
  const links = plan.sectors.flatMap((s) => s.links).map(({ a, b, lit }) => (
    `<path class="sky-link${lit ? " is-lit" : ""}" d="M${round(a.x)} ${round(a.y)}L${round(b.x)} ${round(b.y)}"/>`)).join("");
  const at = shown.find((row) => sameTopic(row, picked))?.star;
  const drop = at ? `<path class="sky-drop" d="M${round(at.x)} ${round(at.y)}V${round(plan.lineAt(0, at.x))}"/>` : "";
  const sectors = plan.sectors.map((s) => `<div role="group" aria-label="${escapeHtml(`${s.goal.goal}, ${s.goal.strong} of ${s.goal.total} strong`)}">
        ${s.stars.map((star) => starButton(star, s.goal.goal, { picked, next: map.next, stop, wide: view.wide })).join("")}
      </div>
      <p class="sky-goal" style="left: ${round(s.from)}%; width: ${round(s.width)}%" title="${escapeHtml(s.goal.goal)}">${escapeHtml(s.goal.goal)}</p>`).join("");
  const select = map && map.goals.length > 1 && goals.length === 1
    ? `<select data-sky-goal aria-label="Goal shown"><button><selectedcontent></selectedcontent></button>${map.goals.map((g) => `<option value="${escapeHtml(g.goal)}"${g === goals[0] ? " selected" : ""}>${escapeHtml(g.goal)} · ${g.total} ${g.total === 1 ? "topic" : "topics"}</option>`).join("")}</select>`
    : "";
  const addTopics = `<button type="button" class="btn btn-small" data-add-topics>Add topics</button>`;
  const empty = map ? "" : `<div class="sky-empty"><p>List what you need to know, and watch it rise.</p>${addTopics}</div>`;
  const legend = map ? `<ul class="sky-legend"><li>Height: how long until it comes back</li>${LEGEND.map(([mark, word]) => (
    `<li><span class="sky-mark" data-mark="${mark}" aria-hidden="true"></span>${word}</li>`)).join("")}</ul>` : "";
  const without = map?.without ? `<p class="sky-without">${map.without === 1 ? "1 goal has" : `${map.without} goals have`} no topics yet. ${addTopics}</p>` : "";
  return `<section class="panel stage-drawing module-sticks" data-part="sticks" aria-labelledby="module-sticks-title">
    <div class="panel-head"><h2 id="module-sticks-title">${titled("sparkles", "What sticks")}</h2>${select}</div>
    <div class="sky"${view.wide ? " data-wide" : ""}>
      <div class="sky-words" aria-hidden="true">${ROWS.map((word, row) => `<span style="top: ${round(plan.lineAt(row, 0))}px">${word}</span>`).join("")}</div>
      <div class="sky-plot" style="height: ${round(plan.height)}px">
        <svg aria-hidden="true" viewBox="0 0 100 ${round(plan.height)}" preserveAspectRatio="none">${lines}${links}${drop}</svg>
        ${sectors}
        ${empty}
      </div>
    </div>
    ${legend}
    ${without}
  </section>`;
}
