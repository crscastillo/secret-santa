// Minimal service worker: only here so the page can show system notifications
// (Android Chrome won't show them without one). No caching, no Web Push.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

// Tapping the notification brings the party page back (or opens it if it was closed).
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = e.notification.data && e.notification.data.url;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      const same = wins.find((w) => url && w.url === url) || wins[0];
      if (same) return same.focus();
      if (url) return self.clients.openWindow(url);
    }),
  );
});
