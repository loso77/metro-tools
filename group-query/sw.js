const CACHE_NAME = "train-group-query-v5-daily";
const APP_ASSETS = [
  "./",
  "./index.html",
  "./daily-core.js?v=2",
  "./daily.js?v=2",
  "./manifest.webmanifest",
  "./icon.svg"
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
      .then(keys => Promise.all(keys.filter(key => key.startsWith("train-group-query-") && key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const requestUrl = new URL(event.request.url);
  if (requestUrl.origin !== self.location.origin) return;

  const key=event.request.mode==='navigate'?'./index.html':event.request;
  event.respondWith(caches.open(CACHE_NAME).then(async cache=>{
    const entry=await cache.match(key);
    return entry || fetch(event.request);
  }));
});
