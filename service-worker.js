const CACHE_PREFIX = "wild-workspace-pwa-";
const CACHE_NAME = CACHE_PREFIX + "v5.2.99";
const scopeUrl = self.registration.scope;
const asset = (path) => new URL(path, scopeUrl).href;
const CORE_ASSETS = [
  asset("./"),
  asset("./index.html"),
  asset("./date-time-pickers.js"),
  asset("./ics-import.js"),
  asset("./additive-json-import.js?rev=2"),
  asset("./calendar-mobile-polish.js?rev=4.0.34"),
  asset("./calendar-week-number.js?rev=4"),
  asset("./manifest.webmanifest"),
  asset("./icons/icon.svg"),
  asset("./icons/icon-192.png"),
  asset("./icons/icon-512.png"),
  asset("./icons/icon-512-maskable.png")
];
const MATERIAL_VERSION = "3.18.7";
const MATERIAL_CDN = "https://esm.sh/material@" + MATERIAL_VERSION;
const OPTIONAL_VENDOR_ASSETS = [
  MATERIAL_CDN + "/styles/base-lite?bundle",
  MATERIAL_CDN + "/styles/typography?bundle",
  MATERIAL_CDN + "/styles/datepicker?bundle",
  MATERIAL_CDN + "/styles/timepicker?bundle",
  MATERIAL_CDN + "/components/datepicker?bundle",
  MATERIAL_CDN + "/components/timepicker?bundle"
];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(CORE_ASSETS);
    // Material 3 is optional during install: a CDN outage must never block
    // installation of the local PWA shell. Successful assets are ready offline.
    await Promise.all(OPTIONAL_VENDOR_ASSETS.map(async (url) => {
      try {
        const request = new Request(url, { mode: "cors" });
        const response = await fetch(request);
        if (response && response.ok) await cache.put(request, response.clone());
      } catch (_) {}
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  // Cache Google Fonts at runtime when available; the system font fallback remains usable offline.
  if (url.origin !== self.location.origin) {
    if (!["fonts.googleapis.com", "fonts.gstatic.com", "esm.sh"].includes(url.hostname)) return;
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      try {
        const response = await fetch(request);
        if (response && (response.ok || response.type === "opaque")) cache.put(request, response.clone()).catch(() => {});
        return response;
      } catch (_) {
        return cached || Response.error();
      }
    })());
    return;
  }

  if (url.pathname.endsWith("/service-worker.js")) return;

  if (request.mode === "navigate") {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          cache.put(request, response.clone()).catch(() => {});
          // Keep a canonical index.html copy for offline fallback from the installed app's scope.
          if (url.href === asset("./") || url.pathname.endsWith("/index.html")) {
            cache.put(asset("./index.html"), response.clone()).catch(() => {});
          }
        }
        return response;
      } catch (_) {
        return await cache.match(request) || await cache.match(asset("./index.html")) || Response.error();
      }
    })());
    return;
  }

  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response && response.ok) cache.put(request, response.clone()).catch(() => {});
        return response;
      } catch (_) {
        return Response.error();
      }
    })());
  }
});
