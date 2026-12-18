const { test }=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
function worker(file) {
  const handlers={}, opened=[], matches=[];
  const cache={match:async req=>{matches.push(req);return {version:'current'};}};
  const context=vm.createContext({
    URL,Response,setTimeout(fn){fn();return 0;},
    self:{registration:{scope:'https://example.org/metro-tools/train-query/'},location:{origin:'https://example.org'},addEventListener(type,fn){handlers[type]=fn;}},
    caches:{open:async name=>{opened.push(name);return cache;},match(){throw Error('cross-cache lookup must never be used');}},
    fetch:async()=>{throw Error('offline');}
  });
  vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),context);
  return {context,handlers,opened,matches};
}
test('train offline fallback only reads its current cache, ignoring older toolbox copies', async()=>{
  const {context,opened}=worker('train-query/sw.js');
  context.request={url:'https://example.org/metro-tools/train-query/?v=2.8.36'};
  context.event={waitUntil(){}};
  const response=await vm.runInContext('networkFirst(request,event)',context);
  assert.equal(response.version,'current');assert(opened.every(name=>name.startsWith('pr2607-')));
});
test('toolbox offline fallback only reads its own current cache',async()=>{
  const {handlers,opened}=worker('sw.js');
  let result;
  handlers.fetch({request:{url:'https://example.org/metro-tools/train-query/?v=2.8.36',method:'GET',mode:'navigate'},waitUntil(){},respondWith(p){result=p;}});
  assert.equal((await result).version,'current');assert(opened.every(name=>name.startsWith('metro-tools-')));
});
test('toolbox entry, offline precache, and displayed train version agree',()=>{
  const entry=fs.readFileSync(path.join(root,'index.html'),'utf8');
  const sw=fs.readFileSync(path.join(root,'sw.js'),'utf8');
  const train=fs.readFileSync(path.join(root,'train-query/index.html'),'utf8');
  const version=train.match(/<b>V(\d+\.\d+\.\d+)<\/b>/)[1];
  assert(entry.includes('train-query/?v='+version));assert(sw.includes('train-query/?v='+version));assert(sw.includes('metro-tools-v'+version));
});

test('one failed download does not block offline startup, reconnect fetches only missing files', async()=>{
  const {context,handlers}=worker('sw.js');
  context.self.registration.scope='https://example.org/metro-tools/';
  const entries=new Map(), downloads=[];
  const cache={
    keys:async()=>Array.from(entries.keys(),url=>({url})),
    match:async url=>entries.get(url),
    put:async(url,response)=>entries.set(url,response)
  };
  let failed=true;
  Object.assign(context,{AbortController,clearTimeout,setTimeout,fetch:async url=>{
    if(typeof url!=='string') throw Error('offline');
    downloads.push(url);
    if(failed && url.endsWith('template.xlsx')) return new Response('',{status:503});
    return new Response(url,{headers:{'Content-Type':'text/html'}});
  }});
  Object.assign(context.caches,{open:async()=>cache,keys:async()=>[]});
  Object.assign(context.self,{clients:{claim:async()=>{}},skipWaiting:async()=>{}});
  let complete;
  const event={waitUntil(p){complete=p}};
  handlers.install(event);await complete;
  handlers.activate(event);await complete;
  assert.equal((await context.repair()).ready,3);
  for(const [path,file] of [['?v=old','index.html'],['vehicle-query-lab-v016/?v=0.2.1','vehicle-query-lab-v016/index.html']]){
    let result;
    handlers.fetch({request:{url:context.self.registration.scope+path,mode:'navigate',method:'GET'},respondWith(p){result=p}});
    assert.equal(await (await result).text(),context.self.registration.scope+file);
  }
  failed=false;
  downloads.length=0;
  assert.equal((await context.repair()).ready,4);
  assert.deepEqual(downloads,['https://example.org/metro-tools/trainsheet-ai/template.xlsx']);
  entries.clear();
  assert.equal((await context.repair()).home,true);
  assert(entries.has('https://example.org/metro-tools/trainsheet-ai/app.js?v=2.7.13'));
});
test('新版日检脚本未下载完成时离线回退至旧车组查询，不读取无关缓存',async()=>{
 const {context:c}=worker('sw.js');
 c.self.registration.scope='https://example.org/metro-tools/';
 c.caches.keys=async()=>['metro-tools-old','other'];
 c.caches.open=async name=>({match:async url=>name==='metro-tools-old'?new Response('old'):String(url).includes('daily.js')?undefined:new Response('new')});
 const url=new URL(c.self.registration.scope+'group-query/?v=2.8.2');
 assert.equal(await (await c.navigate({url:url.href},url)).text(),'old');
});
test('车组查询单独更新时使用版本化入口，断网从同版缓存读取',async()=>{
 const {context:c,handlers}=worker('group-query/sw.js');
 c.self.registration.scope='https://example.org/metro-tools/group-query/';
 c.Request=Request;
 const entries=new Map();
 c.caches.open=async()=>({
  addAll:async requests=>{for(const r of requests){assert.equal(r.cache,'reload');entries.set(r.url,'cached')}},
  match:async key=>entries.get(new URL(key,c.self.registration.scope).href)
 });
 c.self.skipWaiting=async()=>{};
 let result;
 handlers.install({waitUntil(p){result=p}});await result;
 assert(entries.has(c.self.registration.scope+'index.html?v=2.8.2'));
 handlers.fetch({request:{method:'GET',url:c.self.registration.scope,mode:'navigate'},respondWith(p){result=p}});
 assert.equal(await result,'cached');
});
