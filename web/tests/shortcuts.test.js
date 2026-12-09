// Tests for shortcuts.js, run with: node --test web/tests/*.test.js
import test from "node:test";
import assert from "node:assert";
import { PAGE_KEYS, TIMER_KEYS, ignored } from "../js/shortcuts.js";

const inBox = (tag) => ({ closest: (sel) => (sel.includes(tag) ? {} : null) });
const onPage = { closest: () => null };

test("G letters cover every page in the side menu", () => {
  const hrefs = Object.values(PAGE_KEYS).map((p) => p.href);
  assert.deepStrictEqual(hrefs, ["#/", "#/sleep", "#/study", "#/work", "#/focus", "#/insights", "#/settings"]);
});

test("Space tries Pause, then Resume, then Start", () => {
  assert.deepStrictEqual(TIMER_KEYS[" "], ['[data-focus="pause"]', '[data-focus="resume"]', ".focus-start"]);
});

test("keys typed in a box are left alone", () => {
  assert.strictEqual(ignored({ key: "s", target: inBox("input") }), true);
  assert.strictEqual(ignored({ key: "s", target: inBox("textarea") }), true);
});

test("keys with Ctrl, Cmd or Alt are left to the browser", () => {
  assert.strictEqual(ignored({ key: "s", ctrlKey: true, target: onPage }), true);
  assert.strictEqual(ignored({ key: "g", metaKey: true, target: onPage }), true);
  assert.strictEqual(ignored({ key: "g", altKey: true, target: onPage }), true);
});

test("a plain key on the page is a shortcut", () => {
  assert.strictEqual(ignored({ key: "g", target: onPage }), false);
});
