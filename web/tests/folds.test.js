// Tests for folds.js, run with: node --test web/tests/
import test from "node:test";
import assert from "node:assert";
import { openFolds, reopenFolds } from "../js/folds.js";

const page = (...folds) => ({
  folds,
  querySelectorAll(selector) {
    assert.strictEqual(selector, "details[data-fold]");
    return folds;
  },
});
const foldStub = (name, open) => ({ dataset: { fold: name }, open });

test("openFolds names only the folds that are open", () => {
  assert.deepStrictEqual(openFolds(page(foldStub("year", true), foldStub("brief", false), foldStub("goal-1", true))), ["year", "goal-1"]);
  assert.deepStrictEqual(openFolds(page()), []);
});

test("reopenFolds opens the named folds, leaves the rest and ignores names that are gone", () => {
  const fresh = page(foldStub("year", false), foldStub("brief", false));
  reopenFolds(fresh, ["year", "gone"]);
  assert.deepStrictEqual(fresh.folds.map((f) => f.open), [true, false]);
});
