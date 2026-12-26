// Onboarding, Last night: the sleep arc alone on the ring, with its bed and wake-up times inside it.

import { getDay, patchDay } from "../api.js";
import { clockOf, minutesOf, spanOf } from "../dial.js";
import { timeField } from "../fields.js";
import { icon } from "../icons.js";
import { durationText, escapeHtml } from "../render.js";
import { lastNight as checkLastNight } from "../setup.js";
import { asking, askHtml } from "./parts.js";
import { bindRing } from "./ring.js";

let logged = null; // this night, when it is in the log already

const isNight = (night) => minutesOf(night?.bedtime) !== null && minutesOf(night?.wake_time) !== null;
const lengthOf = (night) => (isNight(night) ? spanOf(minutesOf(night.bedtime), minutesOf(night.wake_time)) : null);
const planned = (ctx) => (isNight(ctx.settings?.sleep_schedule) ? ctx.settings.sleep_schedule : null);

function start(ctx) {
  const { bedtime = "23:00", wake_time = "07:00" } = (isNight(logged) && logged) || planned(ctx) || {};
  return { bedtime, wake_time };
}

function ringOf(ctx, state) {
  const minutes = lengthOf(state);
  const times = minutes === null ? null : [state.bedtime, state.wake_time].map((time) => clockOf(minutesOf(time)));
  return {
    arcs: [{ id: "sleep", label: "Sleep", sign: "sleep", start: times?.[0] ?? "", end: times?.[1] ?? "", ends: ["In bed", "Up"], icons: ["moon", "sun"] }],
    words: { label: "Last night", figure: durationText(minutes ?? 0), note: times ? `${times[0]} to ${times[1]}` : "Enter both times", minutes: minutes ?? 0 },
  };
}

// Until they move it, the ring only shows the plan. After that: how the night compares with it.
function fitText(ctx, state) {
  const plan = planned(ctx);
  const minutes = lengthOf(state);
  if (minutes === null) return "Enter both times.";
  if (plan && !isNight(logged) && plan.bedtime === state.bedtime && plan.wake_time === state.wake_time) return "This is your plan. Move it to what really happened.";
  const more = plan && minutes - lengthOf(plan);
  if (!plan) return "";
  return more ? `${durationText(Math.abs(more))} ${more > 0 ? "more" : "less"} than you plan for.` : "As long as you plan for.";
}

const timeBox = (key, label, value, sign) => `<div class="field"><label for="setup-night-${key}">${icon(sign)}${label}</label>
  ${timeField(`<input id="setup-night-${key}" data-night="${key}" type="text" inputmode="numeric" autocomplete="off" maxlength="5" placeholder="--:--" data-time value="${escapeHtml(value ?? "")}">`, label.toLowerCase())}</div>`;

const screen = asking({
  later: ["plan"],
  start,
  stops: () => ["sleep"],
  question: (ctx, state) => askHtml({
    stop: "sleep",
    title: "How did you sleep last night?",
    why: "Shows on Home, so Sleep has something to go on today.",
    html: `<div class="setup-times">${timeBox("bedtime", "In bed", state.bedtime, "moon")}${timeBox("wake_time", "Up", state.wake_time, "sun")}</div>`,
    fit: fitText(ctx, state),
  }),
  ring: ringOf,
  flanks(ctx, state) {
    const plan = planned(ctx);
    return [`<p>Last night</p><p class="day-free-figure" data-ring-figure>${durationText(lengthOf(state) ?? 0)}</p><p>in bed</p>`,
      plan ? `<p>Your plan</p><p class="day-free-figure">${durationText(lengthOf(plan))}</p><p>${plan.bedtime} to ${plan.wake_time}</p>` : ""];
  },
});

export const lastNight = {
  title: "Last night",
  next: "Save this night", // not "Next": the times shown are only the plan until they say so
  skip: "Skip",
  place: screen.place,
  draw: screen.draw,

  async load(ctx) {
    logged = await getDay(ctx.today).catch(() => null);
  },

  bind(body, ctx) {
    const { sync, now } = screen.open(body, ctx);
    const follow = (glide) => {
      sync(glide);
      body.querySelector(".day-fit").textContent = fitText(ctx, now());
    };
    bindRing(body, {
      read: () => ({ start: now().bedtime, end: now().wake_time }),
      write(_id, times) {
        Object.assign(now(), { bedtime: times.start, wake_time: times.end });
        for (const box of body.querySelectorAll("input[data-night]")) {
          box.value = now()[box.dataset.night];
          box.removeAttribute("aria-invalid");
        }
        ctx.error("");
        follow(false);
      },
    });
    body.addEventListener("input", ({ target: box }) => {
      if (!box.dataset?.night) return;
      now()[box.dataset.night] = box.value;
      follow(true);
    });
  },

  async save(ctx) {
    const { bedtime, wake_time } = screen.stateOf(ctx);
    const result = checkLastNight({ bedtime, wake_time });
    if (result.error) return result.error;
    if (result.changes) await patchDay(ctx.today, result.changes);
  },
};
