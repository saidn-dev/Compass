// Tests that a page's look is said the same in every place that names it, run with: node --test web/tests/
import test from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const names = (list) => [...list.matchAll(/"([a-z-]+)"/g)].map((m) => m[1]).sort();

test("the pages in the marble look are the same in motion.js and in index.html's first script", () => {
  const look = names(read("../js/motion.js").match(/export const LOOK = new Set\(\[([^\]]*)\]\)/)[1]);
  const first = read("../index.html").match(/const page = \{([^}]*)\}/)[1];
  const drawn = [...first.matchAll(/: "([a-z-]+)"/g)].map((m) => m[1]).sort();
  assert.deepStrictEqual(drawn, look);
});

test("every module page is in the marble look and has its colours", () => {
  const look = names(read("../js/motion.js").match(/export const LOOK = new Set\(\[([^\]]*)\]\)/)[1]);
  const css = read("../modules.css");
  for (const page of ["sleep", "study", "work", "insights"]) {
    assert.ok(look.includes(page), page);
    for (const token of ["--hue:", "--hue-deep:", "--hue-lit:"]) {
      assert.ok(css.match(new RegExp(`\\[data-page="${page}"\\] \\{([^}]*)\\}`))[1].includes(token), `${page} ${token}`);
    }
  }
});

test("a module's colour is set once, and Insights has none of its own", () => {
  const marble = read("../marble.css");
  const css = read("../modules.css");
  for (const module of ["sleep", "study", "work"]) {
    assert.strictEqual(marble.match(new RegExp(`--${module}: #`, "g")).length, 1, module);
    assert.ok(css.includes(`[data-page="${module}"] { --hue: var(--${module});`), module);
    assert.ok(css.includes(`.tide-fill.is-${module} { fill: color-mix(in oklab, var(--${module})`), module);
  }
  assert.ok(!css.match(/\[data-page="insights"\] \{([^}]*)\}/)[1].includes("#"));
});
