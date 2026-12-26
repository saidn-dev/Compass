import test from "node:test";
import assert from "node:assert";
import { SKY, clockMinutes, parseSkyQuery, skyAt, skyPreload } from "../js/homesky.js";

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("every change holds before its blend, blends for 30 minutes centred on it, and settles at the end", () => {
  for (let i = 0; i < SKY.length; i++) {
    const [from, name] = SKY[i];
    const [, before] = SKY[(i + SKY.length - 1) % SKY.length];
    assert.deepStrictEqual(skyAt(from - 16), { now: before, next: null, mix: 0 });
    assert.deepStrictEqual(skyAt(from - 15), { now: before, next: name, mix: 0 });
    const middle = skyAt(from);
    assert.strictEqual(middle.now, before);
    assert.strictEqual(middle.next, name);
    close(middle.mix, 0.5);
    assert.deepStrictEqual(skyAt(from + 15), { now: name, next: null, mix: 0 });
    const last = skyAt(from + 14);
    assert.strictEqual(last.now, before);
    assert.strictEqual(last.next, name);
    close(last.mix, 29 / 30);
  }
});

test("dusk blends from 17:15 to 17:45, never outside", () => {
  assert.deepStrictEqual(skyAt(17 * 60 + 15), { now: "afternoon", next: "dusk", mix: 0 });
  close(skyAt(17 * 60 + 30).mix, 0.5);
  assert.strictEqual(skyAt(17 * 60 + 30).next, "dusk");
  assert.deepStrictEqual(skyAt(17 * 60 + 45), { now: "dusk", next: null, mix: 0 });
  assert.deepStrictEqual(skyAt(17 * 60 + 14), { now: "afternoon", next: null, mix: 0 });
  assert.deepStrictEqual(skyAt(17 * 60 + 45.5), { now: "dusk", next: null, mix: 0 });
});

test("midnight is the middle of the night-to-midnight blend, and the day wraps", () => {
  assert.deepStrictEqual(skyAt(23 * 60 + 45), { now: "night", next: "midnight", mix: 0 });
  const late = skyAt(23 * 60 + 50);
  assert.strictEqual(late.now, "night");
  assert.strictEqual(late.next, "midnight");
  close(late.mix, 1 / 6);
  const zero = skyAt(0);
  assert.equal(zero.now, "night");
  assert.equal(zero.next, "midnight");
  close(zero.mix, 0.5);
  const after = skyAt(14);
  assert.equal(after.now, "night");
  close(after.mix, 29 / 30);
  const almost = skyAt(23 * 60 + 59);
  assert.strictEqual(almost.now, "night");
  assert.strictEqual(almost.next, "midnight");
  close(almost.mix, 14 / 30);
  assert.deepStrictEqual(skyAt(15), { now: "midnight", next: null, mix: 0 });
  assert.deepStrictEqual(skyAt(1440), skyAt(0));
  assert.deepStrictEqual(skyAt(-60), skyAt(23 * 60));
});

test("the next picture is ready five minutes before its blend starts", () => {
  assert.strictEqual(skyPreload(17 * 60 + 9), null);
  assert.strictEqual(skyPreload(17 * 60 + 10), "dusk");
  assert.strictEqual(skyPreload(17 * 60 + 14), "dusk");
  assert.strictEqual(skyPreload(17 * 60 + 15), null);
  assert.strictEqual(skyPreload(23 * 60 + 40), "midnight");
  assert.strictEqual(skyPreload(23 * 60 + 45), null);
  assert.strictEqual(skyPreload(12 * 60), null);
});

test("?sky=HH:MM parses valid times and ignores nonsense", () => {
  assert.strictEqual(parseSkyQuery("?sky=17:30"), 17 * 60 + 30);
  assert.strictEqual(parseSkyQuery("?opening=off&sky=00:05"), 5);
  assert.strictEqual(parseSkyQuery("?sky=24:00"), null);
  assert.strictEqual(parseSkyQuery("?sky=12:60"), null);
  assert.strictEqual(parseSkyQuery("?sky=noon"), null);
  assert.strictEqual(parseSkyQuery(""), null);
});

test("the clock reads local hours, minutes and seconds as minutes of the day", () => {
  close(clockMinutes(new Date(2026, 11, 26, 17, 30, 15)), 17 * 60 + 30.25);
});
