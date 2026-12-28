const root=self.registration.scope,home=root+'index.html',manifest=root+'manifest.webmanifest',name='metro-plus-305-stops'
async function install(){
 const response=await fetch(home+'?v=305-stops',{cache:'reload'})
 if(response.status!==200||response.redirected)throw Error('下载失败')
 const text=await response.clone().text()
 if(!text.includes("metro-plus-305-stops")||text.length<1873300||!text.includes('增强版 V3.0.5')||!text.trim().endsWith('</html>'))throw Error('版本不完整')
 const cache=await caches.open(name)
 await cache.put(manifest,new Response("{\"name\":\"地铁工具箱 · 一号线增强版\",\"short_name\":\"列车查询\",\"start_url\":\"./?v=302\",\"scope\":\"./\",\"display\":\"standalone\",\"theme_color\":\"#c92332\",\"background_color\":\"#f5f6f8\",\"icons\":[{\"src\":\"data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20180%20180%22%3E%3Crect%20width%3D%22180%22%20height%3D%22180%22%20fill%3D%22%23c92332%22%2F%3E%3Cpath%20d%3D%22M90%2036v108M62%2061l28-25M58%20144h64%22%20fill%3D%22none%22%20stroke%3D%22white%22%20stroke-width%3D%2217%22%2F%3E%3C%2Fsvg%3E\",\"sizes\":\"any\",\"type\":\"image/svg+xml\"}]}",{headers:{'Content-Type':'application/manifest+json'}}))
 await cache.put(home,response)
 await self.skipWaiting()
}
self.addEventListener('install',e=>e.waitUntil(install()))
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
self.addEventListener('fetch',e=>{
 const r=e.request,u=new URL(r.url)
 u.search='';u.hash=''
 const key=u.href===root?home:u.href
 if(r.method!=='GET'||(key!==home&&key!==manifest))return
 e.respondWith(caches.match(key,{cacheName:name}).then(hit=>hit||fetch(r)))
})