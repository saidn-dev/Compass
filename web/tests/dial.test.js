// Tests for dial.js, run with: node --test web/tests/
import test from "node:test";
import assert from "node:assert";
import { arcPath, clockOf, dialWords, minutesAt, minutesOf, pointAt, renderDial, spanOf } from "../js/dial.js";

const near = (a, b) => Math.abs(a - b) < 0.01;

test("times: read, written and measured past midnight", () => {
  assert.strictEqual(minutesOf("22:40"), 1360);
  for (const bad of ["", null, undefined, "24:00", "7:00", "ab:cd"]) assert.strictEqual(minutesOf(bad), null);
  assert.strictEqual(clockOf(1360), "22:40");
  assert.strictEqual(clockOf(-5), "23:55");
  assert.strictEqual(clockOf(1440), "00:00");
  assert.strictEqual(spanOf(minutesOf("22:40"), minutesOf("07:07")), 507);
  assert.strictEqual(spanOf(60, 60), 0);
});

test("the ring: midnight at the top, 6 on the right, noon below", () => {
  const [x0, y0] = pointAt(0, 100);
  const [x6, y6] = pointAt(360, 100);
  const [x12, y12] = pointAt(720, 100);
  assert.ok(near(x0, 200) && near(y0, 100) && near(x6, 300) && near(y6, 200) && near(x12, 200) && near(y12, 300));
});

test("dragging: a point reads as its time, on the nearest five minutes, all the way round", () => {
  assert.strictEqual(minutesAt(0, -50), 0);
  assert.strictEqual(minutesAt(50, 0), 360);
  assert.strictEqual(minutesAt(0, 50), 720);
  assert.strictEqual(minutesAt(-50, 0), 1080);
  for (const m of [0, 5, 355, 715, 1360, 1435]) {
    const [x, y] = pointAt(m, 142);
    assert.strictEqual(minutesAt(x - 200, y - 200), m);
  }
  assert.strictEqual(minutesAt(-0.1, -100), 0); // a hair before midnight is midnight, not 24:00
});

test("arcs: a night past midnight is one short arc, over 12 hours takes the long way, no length is nothing", () => {
  assert.match(arcPath(1360, 427, 142), /A142 142 0 0 1/);
  assert.match(arcPath(1200, 720, 142), /A142 142 0 1 1/); // 16 hours
  assert.match(arcPath(400, 410, 142), /A142 142 0 0 1/); // 10 minutes
  assert.strictEqual(arcPath(60, 60, 142), "");
});

test("the middle: a whole night, half a night, hours alone, and nothing logged is never 0", () => {
  assert.deepStrictEqual(dialWords({ bedtime: "22:40", wake_time: "07:07" }), { label: "Last night", figure: "8 h 27 min", note: "22:40 to 07:07" });
  assert.strictEqual(dialWords({ bedtime: "06:50", wake_time: "07:00" }).figure, "10 min");
  assert.strictEqual(dialWords({ bedtime: "22:40", wake_time: null }).figure, "22:40");
  assert.strictEqual(dialWords({ bedtime: null, wake_time: "07:07" }).figure, "07:07");
  assert.strictEqual(dialWords({ bedtime: null, wake_time: null, hours: 7.5 }).figure, "7 h 30 min");
  const none = dialWords({});
  assert.ok(none.figure === "\u2013" && none.note === "not logged");
});

const NIGHT = { bedtime: "22:40", wake_time: "07:07", hours: 8.5 };
const REST = { bedtime: "23:05", wake_time: "07:15" };

test("the dial: two sliders with their times, and Save for the log's own form", () => {
  const html = renderDial({ night: NIGHT, rest: REST, tonight: { bedtime: "23:00", wake_time: "07:00" }, now: 620,
    windows: [{ id: "peak", start: "09:07", end: "12:07" }, { id: "wind-down", start: "23:30", end: "00:30" }] });
  assert.strictEqual(html.match(/role="slider" tabindex="0"/g).length, 2);
  assert.match(html, /data-handle="bedtime"[^>]*aria-label="In bed"\s+[^>]*aria-valuenow="1360" aria-valuetext="22:40"/);
  assert.match(html, /form="module-log-form" data-dial-save hidden/);
  assert.ok(html.includes('id="dial-bedtime"') && html.includes('id="dial-wake_time"')); // focus finds them again after a save
  assert.ok(html.includes("Tonight 23:00") && html.includes(">Now</text>"));
  assert.strictEqual(html.match(/data-window="wind-down"/g).length, 1); // past midnight, still one line
  assert.match(html, /class="dial-night" d="M/);
});

test("the dial with nothing logged: the moon and the sun wait at the usual times and say so", () => {
  const html = renderDial({ night: { bedtime: null, wake_time: null, hours: null }, rest: REST });
  assert.strictEqual(html.match(/ data-unset/g).length, 2);
  assert.strictEqual(html.match(/aria-valuetext="not logged"/g).length, 2);
  assert.match(html, /class="dial-night" d=""/);
  assert.ok(!html.includes("Tonight") && !html.includes("dial-now") && !html.includes("data-set-schedule"));
  assert.ok(html.includes("the sun to log it") && renderDial({ night: { bedtime: "22:40" }, rest: REST }).includes("the sun to correct it"));
});

test("the dial without a schedule has nothing to drag, and near bedtime the hand drops its word", () => {
  const plain = renderDial({ night: { hours: 7 }, now: 600, movable: false });
  assert.ok(!plain.includes("slider") && !plain.includes("data-dial-save") && plain.includes("7 h") && plain.includes("data-set-schedule"));
  const late = renderDial({ night: NIGHT, rest: REST, tonight: { bedtime: "23:00", wake_time: "07:00" }, now: 1370 });
  assert.ok(late.includes('class="dial-now"') && !late.includes(">Now</text>"));
});

test("no word on the dial runs off a phone's screen, at any time of day", () => {
  for (let m = 0; m < 1440; m += 15) {
    const time = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    const html = renderDial({ night: { bedtime: null, wake_time: null, hours: null }, tonight: { bedtime: time, wake_time: "07:00" }, now: (m + 720) % 1440 });
    for (const [, x, anchor, word] of html.matchAll(/<text class="dial-word[^"]*" x="([^"]+)" y="[^"]+" text-anchor="(\w+)">([^<]+)</g)) {
      const wide = word.length * 5.6 + 9;
      const left = Number(x) - { start: 0, middle: wide / 2, end: wide }[anchor];
      assert.ok(left >= -6.1 && left + wide <= 406.1, `${word} at ${m}`);
    }
  }
});
