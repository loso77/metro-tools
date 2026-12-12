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
