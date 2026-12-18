(()=>{
'use strict';
const key='sihui-night-v1', esc=escapeHtml;
const states={库:'已在库',回:'计划回库',加:'加开 · 时间待定',出:'不回库',疑:'待核实'};
let team=localStorage.getItem(key+'-team')||'乙班', smart=true, file, photo, record, busy=false, draft=false;
const msg=t=>$('dailyMsg').textContent=t;
const click=(id,f)=>$(id).onclick=f;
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
  $('modeHint').textContent=smart?'智能识别：豆包 AI 识别左侧回库表和中间股道表，千问 AI 对照原图复核。仅一个模型成功时会提示人工核对。':'快速识别：仅用豆包 AI 识别，需自行核对修改痕迹。';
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
async function jpeg(){
  const img=$('dailyImage');await img.decode();
  const scale=Math.min(1,2300/Math.max(img.naturalWidth,img.naturalHeight));
  const canvas=document.createElement('canvas');
  canvas.width=Math.round(img.naturalWidth*scale);canvas.height=Math.round(img.naturalHeight*scale);
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
  const url=canvas.toDataURL('image/jpeg',.93);
  canvas.width=canvas.height=1;
  if(url.length>8800000)throw Error('照片过大，请裁去无关背景后重试');
  return url;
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
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),95000);
  msg(smart?'正在识别并交叉复核…':'正在识别…');
  try{
    const image=await jpeg();
    const res=await fetch(base+'/recognize-daily',{method:'POST',redirect:'error',signal:controller.signal,
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({image,mode:smart?'smart':'fast'})});
    const result=await res.json().catch(()=>null);
    if(!res.ok||!result?.sheet)throw Error(result?.error||'日检接口不可用，请检查后端版本及设备授权');
    const parsed=DailyCore.merge(result.sheet,result.review,smart,result.provider);
    const night=$('night').value;
    for(const d of [result.sheet.date,result.review?.date])if(d&&d!==night)parsed.warnings.push('照片日期 '+d+' 与所选夜班不一致');
    if(!result.sheet.date)parsed.warnings.push('未确认照片日期，请核对夜班日期');
    parsed.warnings=parsed.warnings.filter(w=>!['豆包未返回可用结果，仅使用千问识别，未经双模型复核，请对照原图确认。','千问未完成复核，请人工核对'].includes(w));
    parsed.source=result.review?'':(result.provider==='qwen'?'千问':'豆包')+'单模型识别 · 未交叉复核';
    if(!parsed.rows.length)throw Error('没有有效车辆，请检查原图');
    openReport({...parsed,date:night},true,photo);
  }catch(e){msg(e.name==='AbortError'?'识别超时，请检查网络后重试':e instanceof TypeError?'无法连接日检服务，请检查网络和接口配置':e.message)}
  finally{clearTimeout(timer);busy=false;controls.forEach(b=>b.disabled=false)}
});
function pos(r){return /^[0-9]+[AC]$/.test(r.track)?(r.track.endsWith('A')?'东区':'西区')+r.track.slice(0,-1)+'道':'股道待核实'}
function when(r){return r.state==='回'?(r.time?(r.time<'12'?'次日 ':'')+r.time:'时间待核实'):states[r.state]}
function openReport(value,isNew,url){
  record=value;draft=isNew;msg('');
  $('dailyInput').hidden=true;$('dailyResult').hidden=false;
  $('originalDaily').hidden=!url;
  if(url)$('originalDaily').href=url;else $('originalDaily').removeAttribute('href');
  $('editNight').value=record.date;
  $('dailyRows').replaceChildren();
  record.rows.forEach(addRow);
  $('recognitionSource').textContent=record.source||'';
  $('warnings').textContent=[...new Set(record.warnings)].join('\n');
  $('editMsg').textContent=DailyCore.check(record.rows).join('\n');
  $('reviewDaily').open=isNew&&!record.rows.length;
  refresh();
  $('dailyResult').scrollIntoView({block:'start'});
}
function render(db){
  const g=DailyCore.group(record.rows,db,team);
  const issues=[...record.warnings,...DailyCore.check(record.rows)];
  const excluded=record.rows.filter(r=>r.state==='出').map(r=>r.no);
  const special=(title,list)=>'<div><b>'+title+' · '+list.length+'</b>'+ (list.map(r=>'<p><b>'+esc(r.no)+'</b> '+pos(r)+'<br>'+esc(when(r))+'</p>').join('')||'<p>无</p>')+'</div>';
  $('report').innerHTML='<div class="total">'+esc(record.date)+' · 四惠夜班 · 不限车辆段<h2>'+esc(team)+'日检清单 · '+g.main.length+' 辆</h2>'+
    ['库','回','加','疑'].map(k=>{const n=g.main.filter(r=>r.state===k).length;return n?states[k]+' '+n:''}).filter(Boolean).join('　')+'</div>'+
    (draft?'<p class="warn">预览未保存 · '+(issues.length?issues.length+' 条提示，见清单下方':'核对后请保存')+'</p>':'')+
    '<table><tr><th>车号<th>最终股道<th>回库时间</tr>'+g.main.map(r=>'<tr><td><b>'+esc(r.no)+'</b> '+esc(r.marks)+'<td>'+pos(r)+'<small>'+esc(r.note||'')+'</small><td>'+esc(when(r))+'</tr>').join('')+'</table>'+
    (g.main.length?'':'<p>未匹配到本班车辆</p>')+'<h3>专项检修 <small>不限班组</small></h3><div class="special">'+special('平 · 空调螺丝',g.flat)+special('全 · 全整车辆',g.full)+'</div>'+
    (g.unknown.length?'<p class="warn">未分配班组 '+esc(g.unknown.map(r=>r.no).join('、'))+'</p>':'');
  $('copyDaily').disabled=draft||!!issues.length;
  if(draft&&excluded.length)$('report').insertAdjacentHTML('beforeend','<p class="warn">请核对排除车辆 '+esc(excluded.join('、'))+'</p>');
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
  el.oninput=update;el.onchange=update;$('dailyRows').append(el);
}
function update(){
  draft=true;record.rows=Array.from($('dailyRows').children,x=>x.read());record.date=$('editNight').value;
  $('editMsg').textContent=DailyCore.check(record.rows).join('\n');
  refresh();
}
$('editNight').onchange=update;
click('addDaily',()=>{addRow();update()});
click('saveDaily',()=>{
  update();
  if(!record.date||!record.rows.length)return $('editMsg').textContent='请填写夜班日期及车辆';
  if(DailyCore.check(record.rows).length)return;
  if(!confirm('已对照原表核实车号、股道、时间和专项标记？保存后将替换上次清单。'))return;
  const saved={...record,warnings:[]};
  try{localStorage.setItem(key,JSON.stringify(saved))}catch{return msg('本机保存失败，请检查存储空间')}
  openReport(saved,false,$('originalDaily').hidden?null:photo);msg('清单已保存到本机');
});
click('returnDaily',()=>{
  if(draft&&!confirm('尚未保存，确定放弃这份草稿？'))return;
  record=null;$('dailyResult').hidden=true;$('dailyInput').hidden=false;msg('');refresh();
});
click('lastDaily',()=>{const saved=latest();if(saved)openReport(saved,false,null)});
click('manualDaily',()=>{if(!$('night').value)return msg('请选择夜班日期');openReport({date:$('night').value,rows:[],warnings:[]},true,photo);addRow()});
click('copyDaily',async()=>{
  const g=DailyCore.group(record.rows,roster(),team);
  const text=[record.date+' 四惠夜班',...[[team+'日检',g.main],['平 · 空调螺丝',g.flat],['全 · 全整',g.full]].map(([label,a])=>[label+' '+a.length+'辆',...a.map(r=>[r.no,pos(r),when(r)].join(' '))].join('\n'))].join('\n');
  try{await navigator.clipboard.writeText(text);msg('清单已复制')}catch{prompt('请手动复制清单',text)}
});
document.querySelector('[data-view="dailyView"]').addEventListener('click',refresh);
window.addEventListener('storage',e=>{if(e.key===STORAGE_KEY||!e.key)refresh()});
mode(true);refresh();
})();
