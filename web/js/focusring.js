// The keyboard focus ring: a blue-to-green gradient outline around whatever Tab lands on.
// A CSS outline can't be a gradient, so one ring element follows the focused control instead.
// It shows only for keyboard focus (:focus-visible).

const GAP = 3; // px between the control and the ring
// Text boxes keep their own fill; tabindex="-1" is a heading the app focuses for screen readers, not a Tab stop.
const SKIP = '[tabindex="-1"], input:not([type="radio"], [type="checkbox"], [type="range"], [type="file"], [type="button"], [type="submit"]), textarea, select';

const ring = document.createElement("div");
ring.className = "focus-ring";
ring.hidden = true;
ring.setAttribute("aria-hidden", "true");
document.body.append(ring);

let target = null;

function place() {
  if (!target || !target.isConnected) return hide();
  const box = target.getBoundingClientRect();
  if (!box.width && !box.height) return hide();
  const radius = parseFloat(getComputedStyle(target).borderTopLeftRadius) || 0;
  ring.style.left = `${box.left - GAP}px`;
  ring.style.top = `${box.top - GAP}px`;
  ring.style.width = `${box.width + GAP * 2}px`;
  ring.style.height = `${box.height + GAP * 2}px`;
  ring.style.borderRadius = `${radius ? radius + GAP : 6}px`;
  ring.hidden = false;
}

function hide() {
  target = null;
  ring.hidden = true;
}

document.addEventListener("focusin", (event) => {
  const el = event.target;
  if (!(el instanceof Element) || !el.matches(":focus-visible") || el.matches(SKIP)) return hide();
  target = el;
  place();
});
document.addEventListener("focusout", hide);
// Clicking after tabbing turns keyboard focus into mouse focus, so the ring goes.
document.addEventListener("pointerdown", hide);
window.addEventListener("scroll", place, { capture: true, passive: true });
window.addEventListener("resize", place);
