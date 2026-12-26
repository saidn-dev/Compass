import test from "node:test";
import assert from "node:assert";
import { readTime, setClock, showHour, showTime, showTimes, timeBox } from "../js/times.js";
import { timeField } from "../js/fields.js";

const twelve = (run) => {
  setClock("12h");
  try {
    run();
  } finally {
    setClock("24h");
  }
};

test("a 24-hour clock leaves every time as it is", () => {
  for (const one of ["00:00", "21:30", "", null, undefined]) assert.strictEqual(showTime(one), one);
  assert.strictEqual(showTimes("In bed by 23:00."), "In bed by 23:00.");
  assert.strictEqual(showHour(6), "06");
  assert.strictEqual(timeBox('<input value="23:00">'), '<input value="23:00">');
});

test("a 12-hour clock writes AM and PM, with 12 at midnight and noon", () => twelve(() => {
  for (const [from, to] of [["00:00", "12:00 AM"], ["00:05", "12:05 AM"], ["09:00", "9:00 AM"], ["11:59", "11:59 AM"], ["12:00", "12:00 PM"], ["23:10", "11:10 PM"]]) {
    assert.strictEqual(showTime(from), to);
    assert.strictEqual(readTime(to), from);
  }
  assert.deepStrictEqual([0, 6, 12, 21, 24].map(showHour), ["12 AM", "6 AM", "12 PM", "9 PM", "12 AM"]);
  assert.strictEqual(showTimes("You worked until 22:15, with bed planned for 23:00."), "You worked until 10:15 PM, with bed planned for 11:00 PM.");
  assert.strictEqual(showTimes("Start a session before 7:00"), "Start a session before 7:00 AM");
  assert.strictEqual(showTimes(showTimes("At 23:00")), "At 11:00 PM");
  assert.strictEqual(showTime("soon"), "soon");
}));

test("typed times are read either way, and nonsense is not", () => {
  for (const [typed, time] of [["9", "09:00"], ["905", "09:05"], ["2300", "23:00"], ["21.30", "21:30"], ["9pm", "21:00"], ["9:05 p.m.", "21:05"], ["12 am", "00:00"], ["12:30PM", "12:30"]]) {
    assert.strictEqual(readTime(typed), time, typed);
  }
  for (const typed of ["", "24:00", "13 pm", "0 am", "9:75", "noon"]) assert.strictEqual(readTime(typed), null, typed);
});

test("a time box holds a 12-hour time and takes letters", () => twelve(() => {
  const html = timeField('<input type="text" inputmode="numeric" maxlength="5" placeholder="--:--" pattern="x" data-time value="23:00">', "bed");
  assert.match(html, /value="11:00 PM"/);
  assert.match(html, /maxlength="8"/);
  assert.doesNotMatch(html, /inputmode|pattern/);
}));
