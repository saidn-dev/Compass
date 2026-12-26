// The browser's own notifications: the timer's news and the bedtime and stop-time reminders, while Compass is open.
// Phones only take them from a service worker (sw.js), so that is tried first and the page's own way after it.
// The Android app shows them itself.

import { phoneApp } from "./phoneapp.js";

let worker = null;

// Resolves to the worker once it can show something, or null where there is none.
function ready() {
  const workers = globalThis.navigator?.serviceWorker;
  worker ??= workers ? workers.register("sw.js").then(() => workers.ready).catch(() => null) : Promise.resolve(null);
  return worker;
}

const allowed = () => globalThis.Notification?.permission === "granted";

// Call it during a click: browsers only show the question after one.
export function askForNotifications() {
  if (phoneApp()) {
    phoneApp().askForNotifications();
    return;
  }
  if (globalThis.Notification?.permission !== "default") return;
  Promise.resolve(Notification.requestPermission()).then(() => allowed() && ready()).catch(() => {});
}

export async function notify(title, body, tag = "compass-timer") {
  if (phoneApp()) {
    phoneApp().notify(title, body, tag);
    return;
  }
  if (!allowed()) return;
  const words = { body, tag, renotify: true, icon: "icons/icon-192.png" };
  try {
    const from = await ready();
    if (from) await from.showNotification(title, words);
    else new Notification(title, words);
  } catch {
    // Not allowed here after all; the page shows the words anyway.
  }
}

// So the first reminder doesn't wait for the worker to start.
if (allowed()) ready();
