// The keyboard focus ring: a blue-to-green gradient outline around whatever Tab lands on.
// A CSS outline can't be a gradient, so one ring element follows the focused control instead.
// It shows only for keyboard focus (:focus-visible).

// The window with the phone's bar: BAR in nav.js. Not imported, because the sign-in page loads this file alone.
const BAR = "(max-width: 799px), (max-height: 479px)";

const GAP = 3; // px between the control and the ring
// Text boxes keep their own fill; tabindex="-1" is a heading the app focuses for screen readers, not a Tab stop.
const SKIP = '[tabindex="-1"], input:not([type="radio"], [type="checkbox"], [type="range"], [type="file"], [type="button"], [type="submit"]), textarea, select';

const ring = document.createElement("div");
ring.className = "focus-ring";
ring.hidden = true;
ring.setAttribute("aria-hidden", "true");
document.body.append(ring);

let target = null;

// A choice drawn as a circle or a chip keeps its real radio invisible, so the ring goes round what is seen.
const seen = (el) => (el.matches("input") && getComputedStyle(el).opacity === "0" && el.nextElementSibling) || el;

function place() {
  if (!target || !target.isConnected) return hide();
  const face = seen(target);
  const box = face.getBoundingClientRect();
  if (!box.width && !box.height) return hide();
  const style = getComputedStyle(face);
  // In the phone's bar the ring stays inside the link, or the window's edge would cut it.
  const gap = face.closest(".side-nav") && matchMedia(BAR).matches ? -2 : GAP;
  // Each corner follows the control's own: a button at the end of a row is round on one side only.
  const corner = (name) => {
    const radius = parseFloat(style[`border${name}Radius`]) || 0;
    return `${radius ? radius + gap : 6}px`;
  };
  ring.style.left = `${box.left - gap}px`;
  ring.style.top = `${box.top - gap}px`;
  ring.style.width = `${box.width + gap * 2}px`;
  ring.style.height = `${box.height + gap * 2}px`;
  ring.style.borderRadius = ["TopLeft", "TopRight", "BottomRight", "BottomLeft"].map(corner).join(" ");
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
