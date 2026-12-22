const CACHE_NAME = "train-group-query-v10-daily-284";
const APP_ASSETS = [
  "./index.html?v=2.8.4",
  "./daily-core.js?v=5",
  "./daily.js?v=6",
  "./manifest.webmanifest",
  "./icon.svg"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_ASSETS.map(path=>new Request(new URL(path,self.registration.scope),{cache:'reload'}))))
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

  const key=event.request.mode==='navigate'?APP_ASSETS[0]:event.request;
  event.respondWith(caches.open(CACHE_NAME).then(async cache=>{
    const entry=await cache.match(key);
    return entry || fetch(event.request);
  }));
});
