// Onboarding, Focus: the first screen. Pick up to three areas, which one to improve first, and how the daily brief
// talks, one at a time inside the ring. The ring is shared out between the areas picked, before it becomes a clock.

import { clockOf } from "../dial.js";
import { asksImprove, improveChoice, STEPS } from "../setup.js";
import { asking, askHtml, picks } from "./parts.js";

const MOST = 3;
const LINES = {
  sleep: "Your bedtime, your hours and your energy",
  study: "Exams, topics and study sessions",
  work: "Your hours, your goals and your balance",
};
const TONES = [
  { value: "supportive", label: "Gentle", line: "The next step, and how much is enough", sign: "mood" },
  { value: "direct", label: "Direct", line: "Only the next step", sign: "arrow-right" },
];

const areasOf = (ctx) => (Array.isArray(ctx.areas) ? ctx.areas : []);
const pickedOf = (ctx, state) => areasOf(ctx).filter((area) => state.picked.includes(area.id));

function start(ctx) {
  const modules = Array.isArray(ctx.settings?.modules) ? ctx.settings.modules : [];
  const picked = areasOf(ctx).map((area) => area.id).filter((id) => modules.includes(id)).slice(0, MOST);
  const improve = ctx.settings?.improve_first;
  return { picked, choice: picked.includes(improve) ? improve : null, tone: ctx.settings?.tone ?? "supportive" };
}

const rowOf = (area) => ({ value: area.id, label: area.label, line: LINES[area.id] ?? "", sign: area.id, tone: area.id });

const QUESTIONS = {
  areas: (ctx, state) => ({
    title: "What do you want to work on?",
    why: `Pick up to ${MOST}. This shapes your pages, scores and daily brief.`,
    html: picks("focus-area", areasOf(ctx).map(rowOf), state.picked, "checkbox"),
  }),
  first: (ctx, state) => ({
    title: "Which one do you want to improve first?",
    why: "Your daily brief leads with this.",
    html: picks("focus-improve", pickedOf(ctx, state).map(rowOf), state.choice),
    fit: state.choice ? "" : "Pick none, and it leads with whichever is furthest behind.",
  }),
  tone: (ctx, state) => ({
    title: "How should your daily brief talk to you?",
    why: "You can change this later in Settings.",
    html: picks("focus-tone", TONES, state.tone),
  }),
};

// Equal shares, or a double one for the area to improve first.
function ringOf(ctx, state) {
  const picked = pickedOf(ctx, state);
  const shares = picked.map((area) => (area.id === state.choice && picked.length > 1 ? 2 : 1));
  const all = shares.reduce((sum, share) => sum + share, 0);
  let at = 0;
  const arcs = picked.map((area, i) => {
    const from = at;
    at += (shares[i] / all) * 1440;
    return { id: `area-${area.id}`, tone: area.id, label: area.label, sign: area.id, start: clockOf(from + 6), end: clockOf(at - 6), ends: ["", ""], fixed: true };
  });
  const names = picked.map((area) => area.label);
  const first = picked.length > 1 && picked.find((area) => area.id === state.choice);
  const words = !names.length ? { label: "Compass reads your week and says what to do next.", figure: "", note: "" }
    : { label: "You're working on", figure: first ? `${first.label} first` : names.length > 1 ? `${names.length} areas` : names[0], note: names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : "" };
  return { arcs, words };
}

const screen = asking({
  later: STEPS.slice(1),
  start,
  stops: (ctx, state) => ["areas", ...(asksImprove(state.picked) ? ["first"] : []), "tone"],
  question: (ctx, state) => askHtml({ stop: state.stop, ...QUESTIONS[state.stop](ctx, state) }),
  ring: ringOf,
  tabs(ctx, state) {
    const names = pickedOf(ctx, state).map((area) => area.label);
    return {
      areas: { label: "Areas", sign: "modules", value: names.join(", ") || "None yet", answered: names.length > 0 },
      first: { label: "First", sign: "flag", value: areasOf(ctx).find((area) => area.id === state.choice)?.label ?? "Any" },
      tone: { label: "Daily brief", sign: "message", value: TONES.find((one) => one.value === state.tone)?.label ?? "" },
    };
  },
  flanks: () => ["<p>Compass reads your week and says what to do next.</p>", "<p>A day you don't log never counts against you.</p>"],
  check: (ctx, state) => (state.stop === "areas" && !state.picked.length ? "Pick at least one area." : null),
});

export const focus = {
  title: "Welcome to Compass",
  place: screen.place,
  draw: screen.draw,
  within: screen.within,

  bind(body, ctx) {
    const { sync, now } = screen.open(body, ctx);
    body.addEventListener("change", ({ target: box }) => {
      const state = now();
      if (box.name === "focus-area") {
        state.picked = box.checked ? [...state.picked, box.value] : state.picked.filter((id) => id !== box.value);
        if (!state.picked.includes(state.choice)) state.choice = null;
        const full = state.picked.length >= MOST;
        for (const one of body.querySelectorAll('input[name="focus-area"]')) one.disabled = full && !one.checked;
      } else if (box.name === "focus-improve") {
        state.choice = box.value;
        body.querySelector(".day-fit").textContent = "";
      } else if (box.name === "focus-tone") state.tone = box.value;
      else return;
      sync();
    });
  },

  async save(ctx) {
    const state = screen.stateOf(ctx);
    const ids = pickedOf(ctx, state).map((area) => area.id);
    if (ids.length === 0) return "Pick at least one area.";
    const { choice, tone } = state;
    await ctx.saveAreas(ids);
    await ctx.save({ improve_first: improveChoice(choice, ids), tone });
  },
};
