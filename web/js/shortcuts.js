// Keyboard shortcuts: G then a letter jumps to a page, Space starts or pauses the focus timer,
// S stops it, ? lists them all. Each key presses the same link or button a click would,
// so the app's own rules still apply (a switched-off page has no link, strict mode no Pause).

export const PAGE_KEYS = {
  h: { href: "#/", name: "Home" },
  s: { href: "#/sleep", name: "Sleep" },
  t: { href: "#/study", name: "Study" },
  w: { href: "#/work", name: "Work" },
  f: { href: "#/focus", name: "Focus" },
  i: { href: "#/insights", name: "Insights" },
  ",": { href: "#/settings", name: "Settings" },
};

export const G_WAIT_MS = 1500; // how long G waits for its letter

// Which part of the timer a key presses, first visible match wins.
export const TIMER_KEYS = {
  " ": ['[data-focus="pause"]', '[data-focus="resume"]', ".focus-start"],
  s: ['[data-focus="stop"]', '[data-focus="finish"]'],
};

// A key typed into a box, or pressed on a button or link, keeps its usual job.
const TYPING = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';
const CONTROL = 'button, a[href], summary, [role="button"], [role="tab"], [role="checkbox"], [role="switch"]';

export function ignored(event) {
  if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return true;
  const el = event.target;
  return Boolean(el?.closest?.(TYPING));
}

const shown = (el) => el.getClientRects().length > 0 && !el.disabled;

function rowsHtml() {
  const row = (keys, what) => `<li><span class="shortcut-keys">${keys.map((k) => `<kbd>${k}</kbd>`).join(" ")}</span>${what}</li>`;
  const pages = Object.entries(PAGE_KEYS).map(([key, page]) => row(["G", key.toUpperCase()], page.name));
  return `<h3>Pages</h3><ul>${pages.join("")}</ul>
    <h3>Focus timer</h3><ul>${row(["Space"], "Start or pause")}${row(["S"], "Stop")}</ul>
    <h3>Help</h3><ul>${row(["?"], "This list")}${row(["Esc"], "Close")}</ul>`;
}

export function installShortcuts() {
  const dialog = document.createElement("dialog");
  dialog.className = "dialog shortcuts";
  dialog.setAttribute("aria-labelledby", "shortcuts-title");
  dialog.innerHTML = `<div class="shortcuts-head"><h2 id="shortcuts-title">Keyboard shortcuts</h2>
    <button type="button" class="btn btn-ghost" data-shortcuts-close>Close</button></div>${rowsHtml()}`;
  document.body.append(dialog);
  dialog.querySelector("[data-shortcuts-close]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close(); // a click on the dim backdrop
  });

  let gAt = 0;
  // True once you Tab to a control yourself; the app also moves focus onto buttons
  // (after Start, for example), and Space shouldn't press those.
  let tabbed = false;
  document.addEventListener("pointerdown", () => { tabbed = false; });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Tab") tabbed = true;
    if (ignored(event)) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;

    if (key === "?") {
      event.preventDefault();
      if (dialog.open) dialog.close();
      else dialog.showModal();
      return;
    }
    if (dialog.open) return;

    if (gAt && Date.now() - gAt < G_WAIT_MS) {
      gAt = 0;
      const page = PAGE_KEYS[key];
      const link = page && document.querySelector(`.nav-link[href="${page.href}"]`);
      if (link) {
        event.preventDefault();
        link.click();
      }
      return;
    }
    gAt = 0;
    if (key === "g") {
      gAt = Date.now();
      return;
    }

    const targets = TIMER_KEYS[key];
    if (!targets) return;
    // Space on a button you tabbed to presses that button, as usual.
    if (key === " " && tabbed && event.target?.closest?.(CONTROL)) return;
    for (const selector of targets) {
      const button = [...document.querySelectorAll(selector)].find(shown);
      if (button) {
        event.preventDefault();
        tabbed = false;
        button.click();
        return;
      }
    }
  });
}
