const CACHE_NAME = "trainsheet-v2.7.14-memory-2";
const APP_FILES = ["./","./?v=2.7.14","./index.html","./style.css","./app.js?v=2.7.14","./manifest.json","./template.xlsx"];
self.addEventListener("install",event=>{self.skipWaiting();event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.addAll(APP_FILES)))});
self.addEventListener("activate",event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith("trainsheet-")&&key!==CACHE_NAME).map(key=>caches.delete(key)))).then(()=>self.clients.claim()))});
self.addEventListener("fetch",event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=="GET"||url.origin!==self.location.origin)return;
  const key=req.mode==="navigate"?new URL("./index.html",self.registration.scope).href:req;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE_NAME);
    try{
      const response=await fetch(req);
      if(response.ok&&!response.redirected)await cache.put(key,response.clone()).catch(()=>{});
      return response;
    }catch{
      return await cache.match(key)||await caches.match(key)||new Response("Offline",{status:503});
    }
  })());
});
