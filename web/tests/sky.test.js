import test from "node:test";
import assert from "node:assert";
import { pickedTopic, renderSky, skyGoals, skyPlan } from "../js/sky.js";

const topic = (name, more = {}) => ({ topic: name, rating: "ok", step: 1, new: false, due: false, said: "Back in 3 days", ...more });
const goal = (name, count, more = {}) => ({ goal: name, strong: 0, total: count,
  topics: Array.from({ length: count }, (_, i) => topic(`${name} ${i + 1}`, more)) });
const view = (more = {}) => ({ wide: true, pick: null, goal: null, last: null, ...more });

test("every star is inside the plot, with no NaN, at 1, 14, 30 and 76 topics", () => {
  for (const wide of [true, false]) {
    for (const count of [1, 14, 30, 76]) {
      const goals = count === 76 ? [goal("A", 38), goal("B", 38)] : [goal("A", count)];
      const plan = skyPlan(goals, wide);
      const stars = plan.sectors.flatMap((s) => s.stars);
      assert.strictEqual(stars.length, count);
      for (const s of stars) assert.ok(s.x > 0 && s.x < 100 && s.y > 0 && s.y < plan.height, `${wide} ${count}: ${s.x}, ${s.y}`);
      assert.ok(!JSON.stringify(plan).includes("null") && !plan.lines.join().includes("NaN"));
    }
  }
});

test("one topic stands in the middle of the plot with no line to another", () => {
  const [sector] = skyPlan([goal("A", 1)], true).sectors;
  assert.strictEqual(sector.stars[0].x, 50);
  assert.strictEqual(sector.links.length, 0);
});

test("a star that changes step keeps its place along the line and only moves up", () => {
  const before = skyPlan([goal("A", 14), goal("B", 3)], true).sectors[0].stars[4];
  const moved = goal("A", 14);
  moved.topics[4] = topic("A 5", { step: 3, rating: "strong" });
  const after = skyPlan([moved, goal("B", 3)], true).sectors[0].stars[4];
  assert.strictEqual(after.x, before.x);
  assert.ok(after.y < before.y);
});

test("30 topics: one lane wide, three on a phone, and only the lit lines past 12", () => {
  assert.strictEqual(skyPlan([goal("A", 30)], true).height, 24 + 5 * 52 + 26 + 6);
  assert.strictEqual(skyPlan([goal("A", 30)], false).height, 24 + 5 * 94 + 12 + 6);
  assert.strictEqual(skyPlan([goal("A", 30)], true).sectors[0].links.length, 0);
  assert.strictEqual(skyPlan([goal("A", 30, { rating: "strong" })], true).sectors[0].links.length, 29);
});

test("all goals with room, one at a time on a phone or past 76 topics", () => {
  const map = { goals: [goal("A", 3), goal("B", 3)], next: { goal: "B", topic: "B 2" }, without: 0 };
  assert.strictEqual(skyGoals(map, view()).length, 2);
  assert.deepStrictEqual(skyGoals(map, view({ wide: false })).map((g) => g.goal), ["B"]);
  assert.deepStrictEqual(skyGoals(map, view({ wide: false, goal: "A" })).map((g) => g.goal), ["A"]);
  const crowded = { goals: [goal("A", 40), goal("B", 40)], next: null, without: 0 };
  assert.deepStrictEqual(skyGoals(crowded, view()).map((g) => g.goal), ["A"]);
});

test("the card's topic: picked, else next, else the one rated last, else the first", () => {
  const map = { goals: [goal("A", 3)], next: { goal: "A", topic: "A 2" } };
  assert.strictEqual(pickedTopic(map, view({ pick: { goal: "A", topic: "A 3" } })).topic, "A 3");
  assert.strictEqual(pickedTopic(map, view({ pick: { goal: "A", topic: "gone" } })).topic, "A 2");
  const done = { ...map, next: null };
  assert.strictEqual(pickedTopic(done, view({ last: { goal: "A", topic: "A 3" } })).topic, "A 3");
  assert.strictEqual(pickedTopic(done, view()).topic, "A 1");
});

test("one gold ring at most, on the next topic, and one Tab stop", () => {
  const map = { goals: [goal("A", 3, { due: true, said: "Due today" })], next: { goal: "A", topic: "A 1" }, without: 0 };
  const html = renderSky(map, view({ pick: { goal: "A", topic: "A 2" } }));
  assert.strictEqual(html.match(/data-next/g).length, 1);
  assert.strictEqual(html.match(/tabindex="0"/g).length, 1);
  assert.ok(html.includes('aria-label="A 1, OK, due today"'));
  assert.ok(html.includes(">Next</span>"));
  assert.ok(renderSky(map, view()).includes(">Next: A 1</span>"));
  assert.ok(!renderSky({ ...map, next: null }, view()).includes("data-next"));
});

test("no topics: the lines and their words, and a way to add some", () => {
  const html = renderSky(null, view());
  assert.ok(html.includes("data-add-topics") && html.includes("14 days"));
  assert.ok(!html.includes("data-star") && !html.includes("sky-legend") && !html.includes("NaN"));
});

test("goals without topics are counted after the legend, and names are escaped", () => {
  const map = { goals: [goal("<b>", 2)], next: null, without: 2 };
  const html = renderSky(map, view());
  assert.ok(html.includes("2 goals have no topics yet."));
  assert.ok(!html.includes("<b>"));
});
