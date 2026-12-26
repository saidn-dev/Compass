// Tests for fields.js and the dates it reads, run with: node --test web/tests/
import test from "node:test";
import assert from "node:assert";
import { parseDate, parsePastDate, shortDate } from "../js/dates.js";
import { addMonths, dateField, timeField, weeksOf } from "../js/fields.js";

const TODAY = "2026-12-25"; // a Friday

test("a month's weeks start on Monday and hold every day once", () => {
  const weeks = weeksOf("2026-12-25");
  assert.deepStrictEqual(weeks[0], ["", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
  assert.ok(weeks.every((week) => week.length === 7));
  assert.strictEqual(weeks.flat().filter(Boolean).length, 31);
  assert.strictEqual(weeksOf("2027-02-10").length, 4); // starts on a Monday and has 28 days
});

test("a month on keeps the day, or takes the month's last one", () => {
  assert.strictEqual(addMonths("2026-12-25", 1), "2027-01-25");
  assert.strictEqual(addMonths("2027-01-31", 1), "2027-02-28");
  assert.strictEqual(addMonths("2027-01-15", -1), "2026-12-15");
});

test("a day that has been: the last one that fits, not the next", () => {
  const day = (text) => parsePastDate(text, TODAY)?.date;
  assert.strictEqual(day("yesterday"), "2026-12-24");
  assert.strictEqual(day("today"), TODAY);
  assert.strictEqual(day("20 Dec"), "2026-12-20");
  assert.strictEqual(day("monday"), "2026-12-21");
  assert.strictEqual(day("5 Dec 2027"), "2027-12-05"); // said with its year, so it stands and the form can refuse it
  assert.strictEqual(parsePastDate("soon", TODAY), null);
});

test("a short date reads back as itself", () => {
  for (const date of ["2026-12-05", "2028-02-29", "2027-01-01"]) assert.strictEqual(parseDate(shortDate(date), TODAY).date, date);
});

test("fields: the form's value stays YYYY-MM-DD, the box shows words, and names are escaped", () => {
  const html = dateField({ id: "record-date", name: "record-date", label: "<b>", value: TODAY, max: TODAY });
  assert.match(html, /id="record-date" name="record-date" type="hidden" value="2026-12-25"/);
  assert.match(html, /id="record-date-text"[^>]*value="25 Dec 2026"/);
  assert.ok(!html.includes("<b>") && html.includes('data-pick="date"'));
  assert.match(timeField("<input>", "In bed"), /<input><button type="button"[^>]*data-pick="time"[^>]*aria-label="Pick a time, In bed"/);
});
