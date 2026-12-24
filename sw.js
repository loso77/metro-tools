const CACHE_NAME = "metro-tools-v2.8.48-vehicle-lab-v0.2.3-offline-12-sheet";
const HOME = "./index.html";
const TOOLS = {
  "./train-query/?v=2.8.48": ["./train-query/index.html"],
  "./vehicle-query-lab-v016/?v=0.2.3": [
    "./vehicle-query-lab-v016/index.html",
    "./vehicle-query-lab-v016/vehicle-lab-v018.css?v=0.2.3",
    "./vehicle-query-lab-v016/vehicle-lab-v018.js?v=0.2.3a"
  ],
  "./trainsheet-ai/?v=2.7.16": [
    "./trainsheet-ai/index.html", "./trainsheet-ai/style.css",
    "./trainsheet-ai/app.js?v=2.7.16", "./trainsheet-ai/template.xlsx"
  ],
  "./group-query/?v=2.8.5": ["./group-query/index.html","./group-query/daily-core.js?v=5","./group-query/daily.js?v=7"]
};
const ASSETS = [HOME, ...Object.values(TOOLS).flat(), "./manifest.webmanifest", "./icon.svg"];
const absolute = path => new URL(path, self.registration.scope).href;

async function download(cache, path) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(absolute(path), {cache:'no-cache', signal:controller.signal});
    if (!response.ok || response.redirected || response.status !== 200) throw Error(path);
    if (path.endsWith('.html') && !response.headers.get('content-type')?.includes('text/html')) throw Error(path);
    await cache.put(absolute(path), response);
  } finally { clearTimeout(timer); }
}

// The launcher can be installed even when one of the tools is unavailable.
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => download(cache, HOME)).then(()=>self.skipWaiting()));
});

let pending;
async function prepare() {
  const cache = await caches.open(CACHE_NAME);
  const keys = async () => new Set((await cache.keys()).map(request => request.url));
  const saved = await keys();
  const missing = ASSETS.filter(path => !saved.has(absolute(path)));
  await Promise.allSettled(missing.map(path => download(cache, path)));
  const present = await keys();
  const complete = paths => paths.every(path => present.has(absolute(path)));
  const ready = Object.values(TOOLS).filter(complete).length;
  if (complete(ASSETS)) {
    const names = await caches.keys();
    await Promise.all(names.filter(k=>k.startsWith('metro-tools-') && k!==CACHE_NAME).map(k=>caches.delete(k)));
  }
  return {home:complete([HOME]),ready};
}
function repair() {
  if (!pending) pending = prepare().finally(()=>{pending=null;});
  return pending;
}
self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim().then(repair).catch(()=>{}));
});
self.addEventListener('message',event=>{
  if (event.data !== 'check-offline' || !event.ports[0]) return;
  event.waitUntil(repair().then(report=>event.ports[0].postMessage(report),
    ()=>event.ports[0].postMessage({home:false,ready:0})));
});

async function previousCopy(url, options) {
  const names=(await caches.keys()).reverse();
  for(const name of names){
    if(!name.startsWith('metro-tools-')||name===CACHE_NAME)continue;
    const hit=await (await caches.open(name)).match(url,options);
    if(hit)return hit;
  }
}

async function navigate(request,url) {
  const key = new URL(url.href);
  key.search = '';
  if (key.pathname.endsWith('/')) key.pathname += 'index.html';
  const known = ASSETS.find(path=>absolute(path)===key.href);
  const cached = caches.open(CACHE_NAME).then(cache=>cache.match(key.href,{ignoreSearch:true})).catch(()=>null);
  const network = fetch(request,{cache:'no-cache'}).catch(()=>null);
  const response = await Promise.race([network,new Promise(resolve=>setTimeout(()=>resolve(null),1800))]);
  if (response?.ok) return response;
  const page = await cached;
  if (known && known.endsWith('/group-query/index.html')) {
    const cache=await caches.open(CACHE_NAME);
    const files=Object.values(TOOLS).find(files=>files.includes(known));
    const ready=await Promise.all(files.map(path=>cache.match(absolute(path))));
    if(!ready.every(Boolean)){
      const old=await previousCopy(key.href,{ignoreSearch:true});
      if(old)return old;
    }
  }
  if (page) return page;
  if (known) {
    const old=await previousCopy(key.href,{ignoreSearch:true});
    if(old)return old;
  }
  const late = response || await network;
  if (late) return late;
  if (known && known!==HOME) return new Response('此工具尚未下载完成，请联网后重新打开工具箱。',{
    headers:{'Content-Type':'text/plain;charset=utf-8'}
  });
  return Response.error();
}
self.addEventListener('fetch',event=>{
  const request=event.request;
  const url=new URL(request.url);
  if (request.method!=='GET' || url.origin!==self.location.origin || url.pathname.endsWith('/sw.js')) return;
  if (request.mode==='navigate') {
    event.respondWith(navigate(request,url));
  } else if (ASSETS.some(path=>absolute(path)===url.href)) {
    event.respondWith(caches.open(CACHE_NAME).then(cache=>cache.match(request)).catch(()=>null)
      .then(async hit=>hit || await previousCopy(url.href) || fetch(request)));
  }
});
