// Only for reminders: phones show a notification from a service worker, never from the page itself.
// It keeps no files and answers no requests, so an update to Compass always shows at once.

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((pages) => (pages[0] ? pages[0].focus() : self.clients.openWindow("/"))));
});
