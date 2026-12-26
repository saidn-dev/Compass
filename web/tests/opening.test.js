// Tests for which version of the logo's opening plays, run with: node --test web/tests/
import test from "node:test";
import assert from "node:assert";
import { whichOpening } from "../js/opening.js";

test("the first setup gets the full version on marble, every later open the short one on black", () => {
  assert.deepStrictEqual(whichOpening({ first: true }), { version: "full", marble: true });
  assert.deepStrictEqual(whichOpening({ first: false }), { version: "short", marble: false });
});

test("reduced motion shows the still picture, on marble only the first time", () => {
  assert.deepStrictEqual(whichOpening({ reduced: true, first: true }), { version: "still", marble: true });
  assert.deepStrictEqual(whichOpening({ reduced: true }), { version: "still", marble: false });
});

test("the address can ask for a version, and nonsense is ignored", () => {
  for (const asked of ["full", "short", "still", "off"]) {
    assert.strictEqual(whichOpening({ asked, reduced: true }).version, asked);
  }
  assert.strictEqual(whichOpening({ asked: "short", first: true }).marble, false);
  assert.strictEqual(whichOpening({ asked: "loud" }).version, "short");
});
