(()=>{
'use strict';
const key='sihui-night-v1', esc=escapeHtml;
const states={库:'已在库',回:'计划回库',加:'加开 · 时间待定',出:'不回库',转:'过轨转入 · 时间未注明',修:'修程中',疑:'待核实'};
let team=localStorage.getItem(key+'-team')||'乙班', smart=true, file, photo, record, busy=false, draft=false;
const msg=t=>$('dailyMsg').textContent=t;
const click=(id,f)=>$(id).onclick=f;
const memoryKey='vehicle_handwriting_examples_v1',usageKey='metro_usage_refresh';
function samples(){
  try{
    return JSON.parse(localStorage.getItem(memoryKey)||'[]').filter(x=>
      /^\d{3}$/.test(x?.confirmed_value)&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(x.image)).slice(0,12);
  }catch{return []}
}
function memoryStatus(){
  const n=samples().length;
  $('dailyMemory').textContent=n?'本机已保存 '+n+' 条人工确认的局部笔迹样本。识别时最多发送最近 4 条给所选模型。':'本机暂无人工确认的笔迹样本。与车号实验、车表识别共用。';
  $('clearMemory').hidden=!n;
}
click('clearMemory',()=>{
  if(!confirm('清除日检、车号实验和车表识别共用的全部笔迹样本？已保存的清单和车号数据不受影响。'))return;
  localStorage.removeItem(memoryKey);memoryStatus();
});
let quotaSeq=0;
function showQuota(u){
  if(!u||!['device_used','device_limit','global_used','global_limit'].every(k=>Number.isFinite(u[k])))return;
  $('dailyQuota').textContent='今日本设备 '+u.device_used+'/'+u.device_limit+' 次，服务总计 '+u.global_used+'/'+u.global_limit+' 次。'+
    (u.expires_at>0?'令牌有效至 '+new Date(u.expires_at*1000).toLocaleDateString('zh-CN')+'。':'');
}
async function quota(){
  const seq=++quotaSeq,base=(localStorage.getItem('ts_worker')||'').trim().replace(/\/+$/,''),token=localStorage.getItem('ts_token');
  const line=$('dailyQuota');
  if(!navigator.onLine){line.textContent='离线中，联网后更新识别额度。';return}
  if(!token||!/^https:\/\//i.test(base)){line.textContent='请先在车表识别中完成设备授权。';return}
  try{
    const res=await fetch(base+'/me',{redirect:'error',cache:'no-store',headers:{Authorization:'Bearer '+token}});
    const u=await res.json();
    if(seq!==quotaSeq)return;
    if(!res.ok){line.textContent=res.status===401?'授权已失效，请重新授权。':'暂时无法更新识别额度。';return}
    showQuota(u);
  }catch{if(seq===quotaSeq)line.textContent='暂时无法更新识别额度。'}
}
window.addEventListener('storage',e=>{
  if(!e.key||e.key===memoryKey)memoryStatus();
  if(!e.key||[usageKey,'ts_worker','ts_token'].includes(e.key))quota();
});
for(const event of ['online','offline','pageshow'])window.addEventListener(event,()=>{if($('dailyView').classList.contains('active'))quota()});
document.querySelector('[data-view="dailyView"]').addEventListener('click',()=>{memoryStatus();quota()});
memoryStatus();
const date=new Date();
if(date.getHours()<12)date.setDate(date.getDate()-1);
$('night').value=new Date(date-date.getTimezoneOffset()*60000).toISOString().slice(0,10);
function latest(){
  try{return JSON.parse(localStorage.getItem(key)||'null')}catch{return null}
}
function roster(){
  const raw=localStorage.getItem(STORAGE_KEY);
  if(raw===null)return INITIAL_DATA;
  try{
    const db=JSON.parse(raw);
    if(db&&typeof db==='object'&&!Array.isArray(db)&&Object.values(db).every(x=>typeof x==='string'))return db;
  }catch{}
  msg('班组名单无法读取，请先在车组管理中检查。');
  return {};
}
function refresh(){
  const db=roster(), teams=new Set(['甲班','乙班','丙班','丁班']);
  for(const v of Object.values(db)){
    const a=parseAssignment(v);
    if(a.team)teams.add(a.team);
  }
  if(!teams.has(team))team='乙班';
  document.querySelectorAll('#dailyView .teams').forEach(el=>{
    el.replaceChildren();
    for(const value of teams){
      const b=document.createElement('button');
      b.textContent=value;b.className=team===value?'picked':'';
      b.onclick=()=>{team=value;refresh();try{localStorage.setItem(key+'-team',team)}catch{msg('设备未能保存班组偏好')}};
      el.append(b);
    }
  });
  const old=latest();
  $('lastDaily').hidden=!old;
  $('lastDaily').textContent='上次清单 '+(old?.date||'');
  if(record&&!$('dailyResult').hidden)render(db);
}
function mode(value){
  smart=value;
  $('smartDaily').classList.toggle('picked',smart);
  $('fastDaily').classList.toggle('picked',!smart);
  $('modeHint').textContent=smart?'智能识别：豆包和千问分别识别回库表、股道表、表头和备注，自动交叉核对。仅一个模型成功时采用该模型结果。':'快速识别：仅用豆包 AI 识别，需自行核对修改痕迹。';
}
click('smartDaily',()=>mode(true));click('fastDaily',()=>mode(false));
function choose(f){
  if(photo)URL.revokeObjectURL(photo);
  file=f;photo=f?URL.createObjectURL(f):null;
  $('dailyImage').hidden=!f;
  if(f)$('dailyImage').src=photo;else $('dailyImage').removeAttribute('src');
  msg('');
}
for(const [btn,id] of [['shoot','cameraDaily'],['choose','albumDaily']]){
  click(btn,()=>$(id).click());
  $(id).onchange=()=>{if($(id).files[0])choose($(id).files[0]);$(id).value=''};
}
click('clearDaily',()=>choose(null));
// Coordinates use a 640px-wide analysis copy. Vote for continuous dark
// rules at several inclinations, then match the column widths of both tables.
function detectDailyGrid(data,w,h){
 const mid=Math.round(h*.36), lines=[];
 for(let x=18;x<w-18;x++){
 let best=0,d=0;
 for(let k=-12;k<=12;k++){
 let score=0;
 for(let y=mid-150;y<mid+150;y+=2){
 const i=y*w+x+Math.round((y-mid)*k/150);
 if(data[i]<135&&data[i]+25<(data[i-5]+data[i+5])/2)score++;
 }
 if(score>best){best=score;d=k}
 }
 if(best>41)lines.push({x,d,best});
 }
 const peaks=[];
 for(const p of lines.sort((a,b)=>b.best-a.best))if(peaks.every(z=>Math.abs(z.x-p.x)>7))peaks.push(p);
 let grid,score=0;
 for(const p of peaks.filter(p=>p.x>180&&p.x<500&&p.best>=65)){
  for(let step=34;step<=85;step++){
   const points=[-3,-2.5,-2,-1,0,1,1.45,2.45].map(offset=>peaks.find(q=>q.best>=60&&Math.abs(q.x-p.x-offset*step)<step*.12&&Math.abs(q.d-p.d)<=6));
   if(!points[2]||!points[3]||!points[5]||!points[6])continue;
   const value=points.reduce((s,q)=>s+(q?q.best:0),0);
   if(value>score){score=value;grid={x:p.x,d:p.d,step:points[5].x-p.x,right:points[7]?.x||w}}
  }
 }
 if(score<540)return null;
 const {x,d,step,right}=grid;
 const rows=[];
 for(let y=4;y<h-4;y++){
  let best=0;
  const start=Math.round(x+d*(y-mid)/150)
  for(let k=-5;k<=5;k++){
   let hits=0;
   for(let j=0;j<2.3*step;j+=2){
    const i=(y+Math.round(j*k/100))*w+start+j;
    if(data[i]<140&&data[i]+20<(data[i-3*w]+data[i+3*w])/2)hits++;
   }
   best=Math.max(best,hits/step)
  }
  if(best>.68)rows.push({y,best});
 }
 const bars=[];
 for(let r of rows.sort((a,b)=>b.best-a.best))if(bars.every(q=>Math.abs(q.y-r.y)>step*.19))bars.push(r);
 const ys=bars.map(r=>r.y).sort((a,b)=>a-b);
 // Twenty track rows, excluding the shorter title and column headings.
 for(let end=ys.length-1;end>=20;end--){
   const first=ys[end-20],last=ys[end];
   const gaps=ys.slice(end-19,end+1).map((v,i)=>v-ys[end-20+i]);
   const min=Math.min(...gaps),max=Math.max(...gaps);
   if(min<step*.30||max>step*.51||max>min*1.45)continue;
   const top=Math.max(0,first-step*.6);
   return {mid,x,step,height:h,lines:ys.slice(end-20,end+1),slope:d/150,boxes:{
     returns:[0,top,x+2,Math.min(h,last+4.5*step)],
     tracks:[x-2,top,Math.min(w,right+.1*step),Math.min(h,last+.25*step)],
     header:[0,Math.max(0,first-2.8*step),w,first],
     notes:[0,last-.2*step,w,h]
   }};
 }
 return null;
}
function dailyRegions(source,budget){
  const canvas=document.createElement('canvas');
  try{
    const w=640,h=Math.round(source.height*w/source.width);
    if(h<600||h>1600)return;
    canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(source,0,0,w,h);
    const pixels=ctx.getImageData(0,0,w,h).data;
    const gray=new Uint8Array(w*h);
    for(let i=0;i<gray.length;i++)gray[i]=(pixels[i*4]+2*pixels[i*4+1]+pixels[i*4+2])/4;
    const grid=detectDailyGrid(gray,w,h);
    if(!grid)return;
    const regions={};
    for(const [key,[left,top,right,bottom]] of Object.entries(grid.boxes)){
      const scale=Math.min(3.8,1850/Math.max(right-left,bottom-top));
      canvas.width=Math.ceil((right-left)*scale);
      canvas.height=Math.ceil((bottom-top)*scale);
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
      const tilt=key==='returns'||key==='tracks'?grid.slope:0;
      ctx.setTransform(scale,0,-tilt*scale,scale,(tilt*grid.mid-left)*scale,-top*scale);
      ctx.drawImage(source,0,0,w,h);
      regions[key]=canvas.toDataURL('image/jpeg',.89);
      if(!regions[key].startsWith('data:image/jpeg;')||(budget-=regions[key].length)<0)return;
    }
    return {regions,grid};
  }finally{canvas.width=canvas.height=1}
}
async function jpeg(){
  const img=$('dailyImage');await img.decode();
  const scale=Math.min(1,2300/Math.max(img.naturalWidth,img.naturalHeight));
  const canvas=document.createElement('canvas');
  canvas.width=Math.round(img.naturalWidth*scale);canvas.height=Math.round(img.naturalHeight*scale);
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
  const url=canvas.toDataURL('image/jpeg',.86);
  let crops;
  try{crops=dailyRegions(canvas,8800000-url.length)}catch{/* Fall back to the full photo on low-memory devices. */}
  canvas.width=canvas.height=1;
  if(url.length>8800000)throw Error('照片过大，请裁去无关背景后重试');
  return {image:url,...crops};
}
click('scanDaily',async()=>{
  if(busy)return;
  if(!file)return msg('请先选择每日车辆表照片');
  if(!$('night').value)return msg('请选择夜班日期');
  if(!navigator.onLine)return msg('当前离线，可以手动录入或查看上次清单');
  const base=(localStorage.getItem('ts_worker')||'').trim().replace(/\/+$/,''),token=localStorage.getItem('ts_token');
  if(!/^https:\/\//i.test(base)||!token)return msg('请先在车表识别中设置 HTTPS 服务地址并完成设备授权');
  busy=true;
  const controls=$('dailyInput').querySelectorAll('button,input');
  controls.forEach(b=>b.disabled=true);
  const controller=new AbortController();
  let stage='photo',timer;
  msg(smart?'正在识别并交叉复核…':'正在识别…');
  try{
    const {image,regions,grid}=await jpeg();
    if(regions)msg(smart?'正在分区识别并交叉复核…':'正在分区识别…');
    const handwriting_examples=[];
    let remaining=8800000-image.length-Object.values(regions||{}).reduce((n,url)=>n+url.length,0);
    for(const {image:sample,confirmed_value} of samples().slice(0,4)){
      if(sample.length>300000||sample.length>remaining)continue;
      handwriting_examples.push({image:sample,confirmed_value});remaining-=sample.length;
    }
    stage='request';
    timer=setTimeout(()=>controller.abort(),95000);
    const res=await fetch(base+'/recognize-daily',{method:'POST',redirect:'error',signal:controller.signal,
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({image,regions,handwriting_examples,mode:smart?'smart':'fast'})});
    const result=await res.json().catch(e=>{if(e.name==='AbortError'||e instanceof TypeError)throw e;return null});
    stage='result';
    if(!result){quota();throw Error('日检服务响应异常（HTTP '+res.status+'），请稍后再试')}
    if(!res.ok||!result?.sheet)throw Error(result?.error||'日检接口不可用，请检查后端版本及设备授权');
    if(result.usage){quotaSeq++;showQuota(result.usage)}else quota();
    try{localStorage.setItem(usageKey,String(Date.now()))}catch{}
    const parsed=DailyCore.merge(result.sheet,result.review,smart,result.provider);
    const night=$('night').value;
    for(const d of [result.sheet.date,result.review?.date])if(d&&d!==night)parsed.warnings.push('照片日期 '+d+' 与所选夜班不一致');
    if(!result.sheet.date)parsed.warnings.push('未确认照片日期，请核对夜班日期');
    if(!parsed.rows.length)throw Error('没有有效车辆，请检查原图');
    openReport({...parsed,date:night},true,photo,grid?{grid,sheet:result.sheet}:null);
  }catch(e){
    if(stage==='request'){
      quota();
      msg(e.name==='AbortError'?'日检服务响应超时，未收到结果，请稍后查看次数':'日检连接中断，未收到结果，请稍后查看次数');
    }else if(e instanceof TypeError)msg(stage==='photo'?'照片处理失败，请重新选择原图':'已收到日检响应，清单生成失败');
    else msg(e.message);
  }
  finally{clearTimeout(timer);busy=false;controls.forEach(b=>b.disabled=false)}
});
function pos(r){return /^[0-9]+[AC]$/.test(r.track)?(r.track.endsWith('A')?'东区':'西区')+r.track.slice(0,-1)+'道':'股道待核实'}
function when(r){return r.state==='回'?(r.time?(r.time<'12'?'次日 ':'')+r.time:'时间待核实'):states[r.state]}
let sourceGrid;
function offerSample(el,r,input,track){
  const m=/^(\d+)([AC])$/.exec(r.track||'');
  if(!sourceGrid||!m||!r.no||m[1]<1||m[1]>20)return;
  const {grid,sheet}=sourceGrid;
  const col=m[2]==='A'?sheet.east:sheet.west,i=Number(m[1])-1;
  if(col?.length!==20||col[i]?.trim()!==r.no)return;
  const label=document.createElement('label'),box=document.createElement('input'),preview=document.createElement('img');
  label.hidden=true;box.type='checkbox';preview.width=100;preview.alt='原车号格';
  label.append(box,preview,'确认笔迹并保存到本机');el.append(label);
  el.addEventListener('input',e=>{
    if(e.target!==input&&e.target!==track)return;
    label.hidden=true;box.checked=false;
    if(!/^\d{3}$/.test(input.value)||input.value===r.no||track.value!==r.track)return;
    const img=$('dailyImage'),canvas=document.createElement('canvas');
    const left=grid.x+(m[2]==='A'?0:1.45*grid.step),top=grid.lines[i];
    const w=grid.step,h=grid.lines[i+1]-top;
    canvas.width=w*3;canvas.height=h*3;
    const ctx=canvas.getContext('2d');
    if(!ctx||!img.naturalWidth)return;
    ctx.setTransform(3,0,-3*grid.slope,3,3*(grid.slope*grid.mid-left),-3*top);
    ctx.drawImage(img,0,0,640,grid.height);
    preview.src=canvas.toDataURL('image/jpeg',.94);
    label.hidden=false;
  });
  el.sample=()=>!label.hidden&&box.checked&&track.value===r.track&&input.value!==r.no?
    {image:preview.src,confirmed_value:input.value,model_value:r.no,original_value:r.no,created_at:new Date().toISOString()}:null;
}
function saveSamples(){
  const learned=Array.from($('dailyRows').children,x=>x.sample?.()).filter(Boolean);
  if(!learned.length)return;
  const images=new Set(learned.map(x=>x.image));
  localStorage.setItem(memoryKey,JSON.stringify(learned.concat(samples().filter(x=>!images.has(x.image))).slice(0,12)));
  memoryStatus();
}
function openReport(value,isNew,url,source=null){
  sourceGrid=source;
  record=value;draft=isNew;msg('');
  $('dailyInput').hidden=true;$('dailyResult').hidden=false;
  $('originalDaily').hidden=!url;
  if(url)$('originalDaily').href=url;else $('originalDaily').removeAttribute('href');
  $('editNight').value=record.date;
  $('dailyRows').replaceChildren();
  record.rows.forEach(addRow);
  $('editMsg').textContent='';
  editing(isNew&&!record.rows.length);
  refresh();
  $('dailyResult').scrollIntoView({block:'start'});
}
function editing(active){
  $('reviewDaily').hidden=!active;
  $('dailyLists').hidden=active;
  $('editDaily').textContent=active?'看清单':'修改';
  $('copyDaily').hidden=active;
}
click('editDaily',()=>editing($('reviewDaily').hidden));
function sections(g){
  return [[team+'日检车辆',g.main,'main'],['全整车',g.full,'full'],['查空调车',g.flat,'flat']];
}
function render(db){
  const g=DailyCore.group(record.rows,db,team);
  $('report').innerHTML=sections(g).map(([label,list,kind])=>
    '<h3 class="'+kind+'">'+esc(label)+'</h3>'+
    (list.length?'<table><thead><tr><th>车号</th><th>股道</th><th>回库时间</th></tr></thead><tbody>'+
      list.map(r=>'<tr><td><b>'+esc(r.no)+'</b></td><td>'+pos(r)+'</td><td>'+esc(when(r))+'</td></tr>').join('')+
      '</tbody></table>':'<p>无</p>')).join('');
  $('copyDaily').disabled=draft||!!DailyCore.check(record.rows).length;
  $('saveDaily').hidden=!draft;
}
function addRow(r={}){
  const el=document.createElement('fieldset');
  el.innerHTML='<div class="line"><input aria-label="车号" placeholder="车号" maxlength="3" inputmode="numeric"><input aria-label="股道" placeholder="例 12A"><select aria-label="状态">'+Object.entries(states).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select></div><div class="line"><input aria-label="回库时间" placeholder="时:分:秒"><label><input type="checkbox">平</label><label><input type="checkbox">全</label><button>删除</button></div>';
  const [v,k,state,t,p,q]=el.querySelectorAll('input,select');
  v.value=r.no||'';k.value=r.track||'';state.value=r.state||'回';t.value=r.time||'';
  p.checked=!!r.marks?.includes('平');q.checked=!!r.marks?.includes('全');
  const sync=()=>{t.hidden=state.value!=='回'};
  sync();state.onchange=sync;
  el.read=()=>({no:v.value.trim().padStart(3,'0'),track:k.value.trim().toUpperCase().replace(/^0(?=\d)/,''),state:state.value,
    time:state.value==='回'?t.value.trim():'',marks:(p.checked?'平':'')+(q.checked?'全':''),note:r.note||''});
  el.querySelector('button').onclick=()=>{el.remove();update()};
  offerSample(el,r,v,k);
  el.oninput=update;el.onchange=update;$('dailyRows').append(el);
}
function update(){
  draft=true;record.rows=Array.from($('dailyRows').children,x=>x.read());record.date=$('editNight').value;
  $('editMsg').textContent='';
  refresh();
}
$('editNight').onchange=update;
click('addDaily',()=>{addRow();update()});
click('saveDaily',()=>{
  update();
  const issues=DailyCore.check(record.rows);
  if(!record.date||!record.rows.length||issues.length){
    editing(true);
    $('editMsg').textContent=!record.date||!record.rows.length?'请填写夜班日期及车辆':issues.join('\n');
    $('editMsg').scrollIntoView({block:'center'});
    return;
  }
  if(!confirm('保存这份日检清单？保存后将替换上次清单。'))return;
  const saved={date:record.date,rows:record.rows,warnings:[]};
  try{localStorage.setItem(key,JSON.stringify(saved))}catch{return msg('本机保存失败，请检查存储空间')}
  let status='清单已保存到本机';
  try{saveSamples()}catch{status+='，笔迹样本保存失败'}
  openReport(saved,false,$('originalDaily').hidden?null:photo);msg(status);
});
click('returnDaily',()=>{
  if(draft&&!confirm('尚未保存，确定放弃这份草稿？'))return;
  record=null;$('dailyResult').hidden=true;$('dailyInput').hidden=false;msg('');refresh();
});
click('lastDaily',()=>{const saved=latest();if(saved)openReport(saved,false,null)});
click('manualDaily',()=>{if(!$('night').value)return msg('请选择夜班日期');openReport({date:$('night').value,rows:[],warnings:[]},true,photo);addRow()});
click('copyDaily',async()=>{
  const g=DailyCore.group(record.rows,roster(),team);
  const text=sections(g).map(([label,list])=>[label,...(list.length?list.map(r=>[r.no,pos(r),when(r)].join(' ')):['无'])].join('\n')).join('\n\n');
  try{await navigator.clipboard.writeText(text);msg('清单已复制')}catch{prompt('请手动复制清单',text)}
});
document.querySelector('[data-view="dailyView"]').addEventListener('click',refresh);
window.addEventListener('storage',e=>{if(e.key===STORAGE_KEY||!e.key)refresh()});
mode(true);refresh();
})();
