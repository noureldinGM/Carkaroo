// Carkaroo PWA Service Worker: enables standalone WebAPK installability and instant shell load
// while keeping all /api/* telemetry requests live from the local broker.
"use strict";

const CACHE = "carkaroo-shell-v14";
const SHELL = [
  "/",
  "/?pwa=1",
  "/manifest.json",
  "/static/style.css",
  "/static/vendor/mqtt.min.js",
  "/static/vendor/supabase.min.js",
  "/static/eval.js",
  "/static/app.js",
  "/static/editor.js",
  "/static/factory.js",
  "/static/icon-192.png",
  "/static/icon-512.png",
  "/design/tokens.css",
  "/design/components.css",
  "/design/roo.css",
  "/design/roo.js",
  "/design/connect-video.js",
  "/design/logo/carkaroo-mark.svg",
];

self.addEventListener("install", (ev) => {
  self.skipWaiting();
  ev.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}));
});

self.addEventListener("activate", (ev) => {
  ev.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (ev) => {
  const url = new URL(ev.request.url);
  if (ev.request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  ev.respondWith(
    fetch(ev.request)
      .then((res) => {
        if (res && res.status === 200 && url.origin === self.location.origin) {
          const clone = res.clone();
          caches.open(CACHE).then((c) => c.put(ev.request, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(ev.request).then((m) => m || caches.match("/")))
  );
});
