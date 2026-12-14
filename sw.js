const CACHE_NAME = "metro-tools-v2.8.39-isolated-train-cache-vehicle-lab-v0.2.1";
const APP_ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon.svg",
  "./train-query/",
  "./train-query/?v=2.8.39",
  "./train-query/index.html",
  "./train-query/manifest.json",
  "./train-query/sw.js",
  "./vehicle-query-lab-v016/",
  "./vehicle-query-lab-v016/?v=0.2.1",
  "./vehicle-query-lab-v016/index.html",
  "./vehicle-query-lab-v016/vehicle-lab-v018.css?v=0.2.1",
  "./vehicle-query-lab-v016/vehicle-lab-v018.js?v=0.2.1",
  "./vehicle-query-lab-v016/manifest.json",
  "./vehicle-query-lab-v016/sw.js",
  "./trainsheet-ai/",
  "./trainsheet-ai/?v=2.7.12",
  "./trainsheet-ai/index.html",
  "./trainsheet-ai/style.css",
  "./trainsheet-ai/app.js",
  "./trainsheet-ai/manifest.json",
  "./trainsheet-ai/sw.js",
  "./trainsheet-ai/template.xlsx",
  "./group-query/",
  "./group-query/?v=2.7.9",
  "./group-query/index.html",
  "./group-query/manifest.webmanifest",
  "./group-query/icon.svg",
  "./group-query/sw.js"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith("metro-tools-") && key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || url.pathname.endsWith("/sw.js")) return;

  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request, { cache: "no-cache" })
        .then(response => {
          if (response.ok && response.type === "basic") {
            const copy = response.clone();
            event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy)));
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          const page = await cache.match(event.request, { ignoreSearch: true });
          if (page) return page;
          const fallback = new URL(url.pathname.endsWith("/") ? url.pathname + "index.html" : url.pathname, url.origin);
          return await cache.match(fallback.href, { ignoreSearch: true }) || Response.error();
        })
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then(cache => cache.match(event.request)).then(cached => {
      const networkUpdate = fetch(event.request)
        .then(response => {
          if (response.ok && response.type === "basic") {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => cached);
      if (cached) {
        event.waitUntil(networkUpdate);
        return cached;
      }
      return networkUpdate;
    })
  );
});
