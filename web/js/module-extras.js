// What the modules' own panels do when used: start a sleep plan, rate a topic, tick an outcome,
// edit a course or a client. The HTML comes from panels.js; app.js passes in what it needs:
//   settings()          the settings now
//   area()              the open module's entry from the dashboard
//   today()             today's date
//   save(changes)       saves the changed settings
//   saveDay(date, changes)   saves some fields of a day
//   rate(answer)        saves a topic's rating
//   refresh()           draws the page's panels again (an open form stays as it is)
//   focusOn(name)       opens the Focus page with that study goal picked
//   editModule()        opens the module's Edit form
//   safely, announce, showFormError   as in app.js

import { renderClientForm, renderCourseForm, renderCourseParts } from "./panels.js";

const ARM_MS = 3000; // how long "Tap again" waits for the second tap

const number = (input) => (input.value.trim() === "" ? null : Number(input.value));
const isPercent = (n) => n >= 0 && n <= 100;

export function bindModuleExtras(view, app) {
  const $ = (id) => view.querySelector(`#${id}`);
  const part = (name) => view.querySelector(`[data-part="${name}"]`);

  // Puts the keyboard on the first of these that is there (a redraw drops the old button).
  const focusOne = (...selectors) => {
    for (const selector of selectors) {
      const target = view.querySelector(selector);
      if (target) return target.focus({ preventScroll: true });
    }
  };

  // Saves, draws the panels again, then puts the keyboard back.
  const change = (save, ...focus) => app.safely(async () => {
    await save();
    await app.refresh();
    focusOne(...focus);
  });

  // A panel's list gives way to its form; Cancel or Save draws the list again.
  const openForm = (name, html, first) => {
    part(name).innerHTML = html;
    $(first).focus();
  };
  const closeForm = (form) => form.removeAttribute("data-panel-form"); // so refresh() may replace it

  // The first tap on a removing button asks, a second one within 3 seconds goes on.
  const confirmed = (button) => {
    if (button.dataset.armed) return true;
    const label = button.textContent;
    button.dataset.armed = "true";
    button.textContent = `Tap again to ${label.toLowerCase()}`;
    setTimeout(() => {
      delete button.dataset.armed;
      button.textContent = label;
    }, ARM_MS);
    return false;
  };

  const clients = () => app.settings().clients;
  const saveOutcomes = (outcomes, ...focus) => (
    change(() => app.saveDay(app.area().week_plan.week, { outcomes }), ...focus));
  const outcomes = () => app.area().week_plan.outcomes;

  const readParts = () => [...view.querySelectorAll("#course-form .grade-rows .grade-row")].map((row) => ({
    name: row.querySelector('[name="part-name"]').value.trim(),
    weight: number(row.querySelector('[name="part-weight"]')),
    mark: number(row.querySelector('[name="part-mark"]')),
  }));

  const clicks = {
    // Sleep
    "[data-plan-start]": () => {
      const { start, bedtime, nights, debt } = app.area().plan_offer;
      change(() => app.save({ sleep_plan: { start, bedtime, nights, debt } }), "[data-plan-stop]");
      app.announce(`Plan started: in bed by ${bedtime} for ${nights} nights.`);
    },
    "[data-plan-stop]": () => change(() => app.save({ sleep_plan: null }), "[data-plan-start]", "#module-edit"),

    // Study
    "[data-focus-goal]": (button) => app.focusOn(button.dataset.focusGoal),
    "[data-add-topics]": () => {
      app.editModule();
      focusOne('textarea[name="study-topics"]');
    },
    "[data-rate]": (button) => {
      const { goal, topic } = button.closest(".review-topic").dataset;
      const again = button.closest(".is-done") !== null; // changing today's answer
      const rating = button.dataset.rate;
      app.safely(async () => {
        await app.rate({ goal, topic, rating, date: app.today() });
        await app.refresh();
        const back = app.area().review?.done.find((r) => r.goal === goal && r.topic === topic)?.back;
        app.announce(`${topic}: ${back ? `back ${back}` : "saved"}.`);
        const same = `.is-done [data-goal="${CSS.escape(goal)}"][data-topic="${CSS.escape(topic)}"] [aria-pressed="true"]`;
        focusOne(again ? same : ".review-list-topics:not(.is-done) [data-rate]", same);
      });
    },
    "[data-course-edit]": (button) => {
      const index = button.dataset.courseEdit;
      openForm("grades", renderCourseForm(app.settings().courses[index] ?? null, index), "course-name");
    },
    "[data-part-add]": () => {
      view.querySelector("[data-grade-rows]").innerHTML = renderCourseParts([...readParts(), { name: "", weight: null, mark: null }]);
      [...view.querySelectorAll('[name="part-name"]')].at(-1).focus();
    },
    "[data-part-remove]": (button) => {
      const kept = readParts().filter((_, i) => i !== Number(button.dataset.partRemove));
      view.querySelector("[data-grade-rows]").innerHTML = renderCourseParts(kept);
      focusOne("[data-part-add]");
    },
    "[data-course-remove]": (button) => {
      if (!confirmed(button)) return;
      const form = $("course-form");
      const index = Number(form.dataset.index);
      change(async () => {
        await app.save({ courses: app.settings().courses.filter((_, i) => i !== index) });
        closeForm(form);
      }, '[data-course-edit="new"]');
    },

    // Work
    "[data-outcome-remove]": (button) => {
      const index = Number(button.dataset.outcomeRemove);
      saveOutcomes(outcomes().filter((_, i) => i !== index), "#outcome-text");
    },
    "[data-outcome-carry]": (button) => (
      saveOutcomes([...outcomes(), { text: button.dataset.outcomeCarry, done: false }], "[data-outcome-carry]", "#outcome-text", "#outcome-0")),
    "[data-client-edit]": (button) => {
      const { clients: rows } = app.area().clients;
      const client = rows.find((c) => c.id === button.dataset.clientEdit) ?? null;
      openForm("clients", renderClientForm(client, rows.at(-1)?.currency), "client-name");
    },
    "[data-client-remove]": (button) => {
      if (!confirmed(button)) return;
      const form = $("client-form");
      const { id } = form.dataset;
      // Saved sessions point at the client, so one with time is archived, not removed.
      const used = app.area().clients.clients.find((c) => c.id === id)?.minutes > 0;
      change(async () => {
        await app.save({ clients: used ? clients().map((c) => (c.id === id ? { ...c, archived: true } : c)) : clients().filter((c) => c.id !== id) });
        closeForm(form);
      }, '[data-client-edit="new"]');
    },
    "[data-client-back]": (button) => {
      const id = button.dataset.clientBack;
      const form = button.closest("form"); // from the client's own form, or the archived list
      change(async () => {
        await app.save({ clients: clients().map((c) => (c.id === id ? { ...c, archived: false } : c)) });
        if (form) closeForm(form);
      }, `[data-client-edit="${CSS.escape(id)}"]`);
    },

    "[data-panel-cancel]": (button) => {
      const form = button.closest("form");
      const again = form.id === "course-form" ? `[data-course-edit="${form.dataset.index}"]` : `[data-client-edit="${CSS.escape(form.dataset.id || "new")}"]`;
      closeForm(form);
      change(async () => {}, again);
    },
  };

  view.addEventListener("click", (event) => {
    for (const [selector, act] of Object.entries(clicks)) {
      const target = event.target.closest(selector);
      if (target) return act(target);
    }
  });

  view.addEventListener("change", (event) => {
    const { target } = event;
    if (target.dataset.outcome !== undefined) {
      const index = Number(target.dataset.outcome);
      saveOutcomes(outcomes().map((o, i) => (i === index ? { ...o, done: target.checked } : o)), `#outcome-${index}`);
    } else if (target.dataset.sheetMonth !== undefined) {
      const link = view.querySelector(`[data-sheet="${CSS.escape(target.dataset.sheetMonth)}"]`);
      const url = new URL(link.href);
      url.searchParams.set("month", target.value);
      link.href = url.pathname + url.search;
    }
  });

  const submits = {
    "outcome-form": () => {
      const text = $("outcome-text").value.trim();
      if (!text) return $("outcome-text").focus();
      saveOutcomes([...outcomes(), { text, done: false }], "#outcome-text", `#outcome-${outcomes().length}`);
    },

    "course-form": (form) => {
      const name = $("course-name").value.trim();
      const target = number($("course-target"));
      // A row left blank is dropped.
      const parts = readParts().filter((p) => p.name || p.weight !== null || p.mark !== null);
      const total = parts.reduce((sum, p) => sum + (p.weight || 0), 0);
      const error = !name ? "Give the course a name."
        : target === null || !isPercent(target) ? "The grade you want is 0 to 100%."
        : parts.length === 0 ? "Add at least one part, like the exam."
        : parts.some((p) => !p.name) ? "Give each part a name, or remove it."
        : parts.some((p) => !(p.weight > 0 && p.weight <= 100)) ? "Each part needs a weight from 0 to 100%."
        : parts.some((p) => p.mark !== null && !isPercent(p.mark)) ? "Marks are 0 to 100%."
        : total > 100.01 ? `The weights add up to ${Math.round(total * 10) / 10}%. They can't pass 100%.` : "";
      if (error) return app.showFormError("course-error", error);
      const { courses } = app.settings();
      const { index } = form.dataset;
      const course = { name, target, parts };
      change(async () => {
        await app.save({ courses: index === "new" ? [...courses, course] : courses.map((c, i) => (i === Number(index) ? course : c)) });
        closeForm(form);
      }, `[data-course-edit="${index === "new" ? courses.length : index}"]`);
    },

    "client-form": (form) => {
      const name = $("client-name").value.trim();
      const rate = number($("client-rate"));
      const currency = $("client-currency").value.trim().toUpperCase();
      const taken = clients().some((c) => c.id !== form.dataset.id && c.name.toLowerCase() === name.toLowerCase());
      const error = !name ? "Give the client a name."
        : taken ? "You already have a client with that name."
        : $("client-rate").validity.badInput || (rate !== null && !(rate >= 0)) ? "The rate is a number, or blank." : "";
      if (error) return app.showFormError("client-error", error);
      // A short id that stays the same if the client is renamed later: sessions point at it.
      const id = form.dataset.id || `c${Date.now().toString(36)}`;
      const old = clients().find((c) => c.id === id);
      const client = { ...(old || { archived: false }), id, name, rate, currency };
      change(async () => {
        await app.save({ clients: old ? clients().map((c) => (c.id === id ? client : c)) : [...clients(), client] });
        closeForm(form);
      }, `[data-client-edit="${CSS.escape(id)}"]`);
    },
  };

  view.addEventListener("submit", (event) => {
    const act = submits[event.target.id];
    if (!act) return;
    event.preventDefault();
    act(event.target);
  });
}
