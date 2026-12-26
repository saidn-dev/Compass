// Tests for what "only the clock" shows, run with: node --test web/tests/*.test.js
import test from "node:test";
import assert from "node:assert";
import { renderFocusCard, renderOnlyClock } from "../js/render.js";
import { pause, startSession, startWatch, tick } from "../js/timer.js";

const NOW = new Date(2026, 11, 25, 9, 0).getTime();
const session = (options) => startSession({ area: "study", minutes: 25, options }, NOW);
const buttons = (timer) => [...renderOnlyClock(timer, NOW).buttons.matchAll(/>([^<]+)</g)].map((m) => m[1]);

test("only the clock offers the way on, the end and the way back", () => {
  assert.deepStrictEqual(buttons(session()), ["Pause", "Finish early", "Show the page"]);
  assert.deepStrictEqual(buttons(pause(session(), NOW)), ["Resume", "Finish early", "Show the page"]);
  assert.deepStrictEqual(buttons(startWatch({ area: "work" }, NOW)), ["Pause", "Stop and save", "Show the page"]);
});

test("strict mode leaves only the way back", () => {
  assert.deepStrictEqual(buttons(session({ strict: true })), ["Show the page"]);
});

test("the clock follows the page's time, and says when it is paused", () => {
  const { clock } = renderOnlyClock(session(), NOW);
  assert.ok(clock.includes("data-timer-digits") && clock.includes("data-timer-ring") && !clock.includes("data-paused"));
  assert.ok(renderOnlyClock(pause(session(), NOW), NOW).clock.includes("data-paused"));
});

test("a running session and the stopwatch have the button, a break and a waiting session don't", () => {
  const card = (timer) => renderFocusCard(timer.area, timer, [], NOW).includes("data-only-clock");
  assert.ok(card(session()) && card(startWatch({ area: "study" }, NOW)));
  const end = NOW + 25 * 60_000;
  const rest = tick({ ...session({ autoFocus: false }), lastTick: end }, end).state;
  assert.strictEqual(rest.phase, "break");
  assert.ok(!card(rest));
  const waits = tick({ ...rest, lastTick: rest.endsAt }, rest.endsAt).state;
  assert.ok(waits.waiting && waits.phase === "focus" && !card(waits));
});
