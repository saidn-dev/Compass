// Tests for which version of the logo's opening plays, run with: node --test web/tests/
import test from "node:test";
import assert from "node:assert";
import { whichOpening } from "../js/opening.js";

const today = "2026-12-25";

test("the first open of the day is the full version, later ones the short one", () => {
  assert.strictEqual(whichOpening({ today, last: null }), "full");
  assert.strictEqual(whichOpening({ today, last: "2026-12-24" }), "full");
  assert.strictEqual(whichOpening({ today, last: today }), "short");
});

test("blocked storage plays the short version", () => {
  assert.strictEqual(whichOpening({ today, last: undefined }), "short");
});

test("reduced motion shows the still picture", () => {
  assert.strictEqual(whichOpening({ today, last: null, reduced: true }), "still");
});

test("the address can ask for a version, and nonsense is ignored", () => {
  for (const asked of ["full", "short", "still", "off"]) {
    assert.strictEqual(whichOpening({ asked, today, last: today, reduced: true }), asked);
  }
  assert.strictEqual(whichOpening({ asked: "loud", today, last: today }), "short");
});
