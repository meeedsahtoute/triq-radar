const CACHE_NAME = "triq-radar-v2";
const APP_SHELL = [
  "/",
  "/manifest.webmanifest",
  "/icon.svg",
  "/logo.svg",
  "/maplibre-gl-worker.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .catch(() => undefined),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      ),
    ),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Stale-while-revalidate for static assets & fixed radars cache
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname === "/api/radars/fixed" ||
    url.pathname === "/icon.svg" ||
    url.pathname === "/logo.svg" ||
    url.pathname === "/maplibre-gl-worker.js" ||
    url.pathname === "/manifest.webmanifest"
  ) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((res) => {
            if (res.ok) {
              void cache.put(request, res.clone());
            }
            return res;
          })
          .catch(() => cached);
        return cached ?? (await networkPromise) ?? Response.error();
      }),
    );
    return;
  }

  // Network-first navigation fallback to cached app shell when offline
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match("/")) ?? Response.error();
      }),
    );
  }
});
