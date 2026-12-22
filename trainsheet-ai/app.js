const $=id=>document.getElementById(id);
const E={settingsBtn:$('settingsBtn'),settingsPanel:$('settingsPanel'),closeSettings:$('closeSettings'),workerUrl:$('workerUrl'),saveWorker:$('saveWorker'),debugModelBtn:$('debugModelBtn'),connectionState:$('connectionState'),logoutBtn:$('logoutBtn'),authCard:$('authCard'),accessCode:$('accessCode'),authorizeBtn:$('authorizeBtn'),authStatus:$('authStatus'),mainCard:$('mainCard'),providerHint:$('providerHint'),imageInput:$('imageInput'),preview:$('preview'),previewWrap:$('previewWrap'),focusTableBtn:$('focusTableBtn'),resetZoomBtn:$('resetZoomBtn'),removeImage:$('removeImage'),recognizeBtn:$('recognizeBtn'),progress:$('progress'),status:$('status'),quota:$('quota'),resultCard:$('resultCard'),summary:$('summary'),resultBody:$('resultBody'),clearResult:$('clearResult'),copyBtn:$('copyBtn'),csvBtn:$('csvBtn'),xlsxBtn:$('xlsxBtn'),xlsxScope:$('xlsxScope'),hardRuleGate:$('hardRuleGate'),editAllBtn:$('editAllBtn'),compareWorkspace:$('compareWorkspace'),trainMin:$('trainMin'),trainMax:$('trainMax'),configBody:$('configBody'),configCount:$('configCount'),addConfigRow:$('addConfigRow'),sortConfig:$('sortConfig'),restoreConfig:$('restoreConfig'),saveConfig:$('saveConfig'),configStatus:$('configStatus')};
let file=null,rows=[],originalRows=[],editAllMode=false,reviewing=false,providerAvailability=null,activeReviewSession=null,singleReviewInFlight=false;
const MAX_SINGLE_REVIEW_RETRIES=2;
const DEFAULT_CONFIG={entries:[{table_no:31,time:'4:21'},{table_no:32,time:'4:46'},{table_no:33,time:'4:50'},{table_no:34,time:'4:52'},{table_no:35,time:'5:00'},{table_no:36,time:'5:08'},{table_no:37,time:'5:10'},{table_no:38,time:'5:16'},{table_no:39,time:'5:18'},{table_no:40,time:'5:38'},{table_no:41,time:'5:47'},{table_no:42,time:'5:51'},{table_no:43,time:'5:55'},{table_no:44,time:'5:59'},{table_no:45,time:'6:05'},{table_no:46,time:'6:09'},{table_no:47,time:'6:13'},{table_no:48,time:'6:19'},{table_no:49,time:'6:23'},{table_no:50,time:'6:27'},{table_no:51,time:'6:31'},{table_no:52,time:'6:35'},{table_no:53,time:'6:39'},{table_no:54,time:'6:43'},{table_no:55,time:'6:47'},{table_no:56,time:'6:51'},{table_no:57,time:'6:55'},{table_no:58,time:'7:00'},{table_no:59,time:'7:05'},{table_no:60,time:'7:17'},{table_no:61,time:'7:35'}],train_number:{min:1,max:112,unique:true}};
function cloneConfig(c){return JSON.parse(JSON.stringify(c))}
function sanitizeLocalConfig(raw){
  const fallback=cloneConfig(DEFAULT_CONFIG),src=raw&&typeof raw==='object'?raw:{};
  const entries=[];const seen=new Set();
  for(const x of Array.isArray(src.entries)?src.entries:[]){const n=Number(x.table_no),time=String(x.time??'').trim();if(!Number.isInteger(n)||n<1||n>9999||seen.has(n)||!time)continue;seen.add(n);entries.push({table_no:n,time:time.slice(0,20)})}
  if(!entries.length)return fallback;
  const min=Number(src.train_number?.min),max=Number(src.train_number?.max);
  return {entries,train_number:{min:Number.isInteger(min)&&min>=0&&min<=999?min:fallback.train_number.min,max:Number.isInteger(max)&&max>=0&&max<=999?max:fallback.train_number.max,unique:true}};
}
function loadConfig(){try{return sanitizeLocalConfig(JSON.parse(localStorage.getItem('ts_config_v253')||'null'))}catch{return cloneConfig(DEFAULT_CONFIG)}}
let sheetConfig=loadConfig(),draftConfig=cloneConfig(sheetConfig);
function configEntries(){return sheetConfig.entries}
function apiConfig(){return {entries:sheetConfig.entries.map(x=>({table_no:x.table_no,time:x.time})),train_number:{...sheetConfig.train_number,unique:true},track_unique:true}}
const state={get base(){return(localStorage.getItem('ts_worker')||'').replace(/\/+$/,'')},get token(){return localStorage.getItem('ts_token')||''},get recognitionMode(){const v=localStorage.getItem('ts_recognition_mode');return['smart','fast'].includes(v)?v:'smart'},setToken(v){v?localStorage.setItem('ts_token',v):localStorage.removeItem('ts_token')},setRecognitionMode(v){localStorage.setItem('ts_recognition_mode',['smart','fast'].includes(v)?v:'smart')}};
function selectedMode(){return document.querySelector('input[name="recognitionMode"]:checked')?.value||state.recognitionMode}
function selectedProvider(){return'doubao'}
function autoReviewEnabled(){return selectedMode()!=='fast'}
function providerLabel(provider=selectedProvider()){return provider==='doubao'?'豆包 AI':provider==='qwen'?'千问 AI':'大模型'}
function updateProviderHint(availability){
  if(availability)providerAvailability=availability;
  if(!E.providerHint)return;
  const mode=selectedMode();
  const provider=selectedProvider();
  const available=availability||providerAvailability;
  if(available&&available[provider]===false){E.providerHint.textContent=`${providerLabel(provider)} 尚未在后端配置，请先完成 Cloudflare 环境变量设置。`;E.providerHint.classList.add('provider-warning');return}
  if(mode==='fast')E.providerHint.textContent='快速识别：豆包 AI 使用右侧31—61表格图，不自动复核。';
  else E.providerHint.textContent=providerAvailability?.qwen===false?'智能识别：豆包 AI 使用右侧表格图主识别；千问未配置，疑难行将保留人工核对。':'智能识别：豆包 AI 使用右侧表格图主识别，千问 AI 使用分段放大右表＋完整原图证据图复核。豆包限流时自动改用千问单独识别。';
  E.providerHint.classList.remove('provider-warning');
}
function status(el,msg,type=''){el.textContent=msg;el.className=`status ${type}`.trim()}
function authUI(ok){E.authCard.classList.toggle('hidden',ok);E.mainCard.classList.toggle('hidden',!ok)}
function headers(auth=true){const h={'Content-Type':'application/json'};if(auth&&state.token)h.Authorization=`Bearer ${state.token}`;return h}
async function api(path,options={}){if(!state.base)throw new Error('请先填写 Worker 地址');const r=await fetch(state.base+path,options);let d;try{d=await r.json()}catch{throw new Error('服务返回异常（HTTP '+r.status+'），请刷新用量后再试')}if(!r.ok){const e=new Error(d.error||`请求失败：${r.status}`);e.status=r.status;throw e}return d}
async function check(){if(!state.base){E.connectionState.textContent='请填写 Worker 地址。';authUI(false);return}try{const d=await api('/health',{headers:headers(false)});E.connectionState.textContent=d.ok?'Worker 连接正常。':'Worker 尚未配置完整。';updateProviderHint(d.providers);if(state.token){try{const me=await api('/me',{headers:headers()});authUI(true);showQuota(me)}catch(e){if(e.status===401)state.setToken('');authUI(false)}}}catch(e){E.connectionState.textContent='连接失败：'+e.message;authUI(false)}}
function showQuota(d){if(!d)return;E.quota.textContent=`今日本设备 ${d.device_used}/${d.device_limit} 次；服务总计 ${d.global_used}/${d.global_limit} 次。令牌有效至 ${new Date(d.expires_at*1000).toLocaleDateString()}。`}
async function authorize(){const code=E.accessCode.value.trim();if(!code)return status(E.authStatus,'请输入设备授权码。','error');E.authorizeBtn.disabled=true;status(E.authStatus,'正在验证……');try{const d=await api('/auth',{method:'POST',headers:headers(false),body:JSON.stringify({code,device_name:navigator.userAgent.slice(0,120)})});state.setToken(d.token);E.accessCode.value='';authUI(true);showQuota(d);status(E.status,'设备已授权，请选择照片。','success')}catch(e){status(E.authStatus,e.message,'error')}finally{E.authorizeBtn.disabled=false}}
function clearReviewSession(){activeReviewSession=null;singleReviewInFlight=false}
const sampleKey='vehicle_handwriting_examples_v1';
let recognizedPhoto=null;
function sheetSamples(){
  try{
    return JSON.parse(localStorage.getItem(sampleKey)||'[]').filter(x=>
      /^\d{3}$/.test(x?.confirmed_value)&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(x.image)).slice(0,12);
  }catch{return []}
}
function sampleRequest(){
  return sheetSamples().filter(x=>x.image.length<=300000).slice(0,4).map(({image,confirmed_value})=>({image,confirmed_value}));
}
function sampleStatus(){
  const n=sheetSamples().length;
  $('sampleCount').textContent='与车号实验、日检共用 '+n+' 条本机笔迹样本。默认单图识别，复核可参考最近 4 条。';
  $('forgetSamples').hidden=!n;
}
$('forgetSamples').onclick=()=>{
  if(!confirm('清除车表识别、车号实验和日检共用的全部本机笔迹样本？已导入的数据和文字纠错记录不受影响。'))return;
  localStorage.removeItem(sampleKey);sampleStatus();
};
window.addEventListener('storage',e=>{
  if(!e.key||e.key===sampleKey)sampleStatus();
  if(e.key==='metro_usage_refresh'&&state.token&&navigator.onLine)api('/me',{headers:headers()}).then(showQuota).catch(()=>{});
});
window.addEventListener('pageshow',sampleStatus);
sampleStatus();
function selectSample(i){
  const row=rows[i],no=row.train_number,dialog=$('sampleDialog'),img=$('samplePhoto'),canvas=$('sampleCrop'),save=$('saveSample');
  if(!file||file!==recognizedPhoto||!/^\d{3}$/.test(no)||hasHardRuleConflict(row))return;
  const hint=$('sampleHint');
  $('sampleTitle').textContent='表号 '+row.table_no+' · 车号 '+no;
  let start;
  function reset(){
    start=null;save.disabled=true;canvas.hidden=true;
    hint.textContent='滑动找到车号，依次点车号格的左上角和右下角。';
  }
  reset();img.src=E.preview.src;
  img.onclick=e=>{
    const rect=img.getBoundingClientRect(),x=(e.clientX-rect.left)/rect.width,y=(e.clientY-rect.top)/rect.height;
    if(!start){reset();start={x,y};hint.textContent='请点同一车号格的右下角。';return}
    const w=(x-start.x)*img.naturalWidth,h=(y-start.y)*img.naturalHeight;
    if(w<8||h<5||w<h*.8||w>h*8||y-start.y>.12||x-start.x>.6){
      reset();hint.textContent='请重新点选单个车号格的左上角、右下角。';return;
    }
    canvas.width=200;canvas.height=Math.round(200*h/w);
    canvas.getContext('2d').drawImage(img,start.x*img.naturalWidth,start.y*img.naturalHeight,w,h,0,0,canvas.width,canvas.height);
    start=null;canvas.hidden=false;save.disabled=false;
    hint.textContent='确认小图里只有 '+no+' 的笔迹。点原图可重新选取。';
  };
  save.onclick=()=>{
    if(save.disabled||file!==recognizedPhoto||rows[i]!==row||row.train_number!==no)return;
    try{
      const image=encodeCanvas(canvas,.94,300000);
      const entry={image,confirmed_value:no,original_value:originalRows[i]?.train_number||'',model_value:originalRows[i]?.train_number||'',created_at:new Date().toISOString()};
      localStorage.setItem(sampleKey,JSON.stringify([entry,...sheetSamples().filter(x=>x.image!==image)].slice(0,12)));
      sampleStatus();dialog.close();status(E.status,'已保存 '+no+' 的局部笔迹。');
    }catch{hint.textContent='保存失败，请检查本机存储空间。'}
  };
  dialog.showModal();
  img.parentElement.scrollLeft=img.parentElement.scrollWidth;
}
function resetImage(){photoAutoFocusPending=false;resetPhotoZoom();clearReviewSession();file=null;reviewing=false;E.imageInput.value='';E.preview.src='';E.previewWrap.classList.add('hidden');E.recognizeBtn.disabled=true;status(E.status,'请选择照片。')}
function compress(file,max=1900,quality=.86,maxLength=7200000){return new Promise((res,rej)=>{const img=new Image(),u=URL.createObjectURL(file);img.onload=()=>{let w=img.width,h=img.height,s=Math.min(1,max/Math.max(w,h));w=Math.max(1,Math.round(w*s));h=Math.max(1,Math.round(h*s));let c=document.createElement('canvas');const draw=()=>{c.width=w;c.height=h;c.getContext('2d').drawImage(img,0,0,w,h)};draw();let q=quality,data=c.toDataURL('image/jpeg',q);while(data.length>maxLength&&q>.66){q=Math.max(.66,q-.06);data=c.toDataURL('image/jpeg',q)}for(let round=0;data.length>maxLength&&round<4;round++){const shrink=Math.max(.65,Math.min(.92,Math.sqrt(maxLength/data.length)*.92));w=Math.max(1,Math.round(w*shrink));h=Math.max(1,Math.round(h*shrink));c=document.createElement('canvas');draw();data=c.toDataURL('image/jpeg',Math.min(q,.8))}URL.revokeObjectURL(u);if(data.length>maxLength)return rej(new Error('照片压缩后仍然过大'));res(data)};img.onerror=()=>{URL.revokeObjectURL(u);rej(new Error('照片读取失败'))};img.src=u})}
const FULL_SHEET_TABLE_REGION={left:.43,top:.06,right:1,bottom:.97};
const FULL_SHEET_DETAIL_REGION={left:.50,top:.11,right:1,bottom:.92,rowTop:.20,rowBottom:.85};
const NARROW_TABLE_REGION={left:0,top:0,right:1,bottom:1,rowTop:.08,rowBottom:.92};
function sourcePhotoGeometry(width,height){
  const aspect=width/Math.max(1,height);
  if(aspect<.44)return{mode:'table-only',recognition:{...NARROW_TABLE_REGION},detail:{...NARROW_TABLE_REGION}};
  if(aspect<=.85)return{mode:'full-sheet',recognition:{...FULL_SHEET_TABLE_REGION},detail:{...FULL_SHEET_DETAIL_REGION}};
  return{mode:'unknown',recognition:{left:0,top:0,right:1,bottom:1},detail:{...NARROW_TABLE_REGION}};
}
function pixelRegion(image,region){
  const left=Math.max(0,Math.min(1,region.left)),top=Math.max(0,Math.min(1,region.top));
  const right=Math.max(left+.001,Math.min(1,region.right)),bottom=Math.max(top+.001,Math.min(1,region.bottom));
  return{x:image.width*left,y:image.height*top,width:image.width*(right-left),height:image.height*(bottom-top)};
}
function loadLocalImage(inputFile){return new Promise((resolve,reject)=>{const image=new Image(),url=URL.createObjectURL(inputFile);image.onload=()=>resolve({image,url});image.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('照片读取失败'))};image.src=url})}
function encodeCanvas(canvas,quality=.88,maxLength=7200000){
  let current=canvas,q=quality,data=current.toDataURL('image/jpeg',q);
  while(data.length>maxLength&&q>.66){q=Math.max(.66,q-.06);data=current.toDataURL('image/jpeg',q)}
  for(let round=0;data.length>maxLength&&round<4;round++){
    const shrink=Math.max(.65,Math.min(.92,Math.sqrt(maxLength/data.length)*.92));
    const next=document.createElement('canvas');
    next.width=Math.max(1,Math.round(current.width*shrink));next.height=Math.max(1,Math.round(current.height*shrink));
    next.getContext('2d').drawImage(current,0,0,next.width,next.height);
    current=next;data=current.toDataURL('image/jpeg',Math.min(q,.8));
  }
  if(data.length>maxLength)throw new Error('证据图压缩后仍然过大');
  return data;
}
function drawImageContain(ctx,image,source,target){
  const scale=Math.min(target.width/source.width,target.height/source.height);
  const width=source.width*scale,height=source.height*scale;
  const x=target.x+(target.width-width)/2,y=target.y+(target.height-height)/2;
  ctx.drawImage(image,source.x,source.y,source.width,source.height,x,y,width,height);
  return{x,y,width,height};
}
async function createTableRecognitionImage(inputFile,max=2400){
  const loaded=await loadLocalImage(inputFile);
  try{
    const geometry=sourcePhotoGeometry(loaded.image.width,loaded.image.height),source=pixelRegion(loaded.image,geometry.recognition);
    const scale=Math.min(1,max/Math.max(source.width,source.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(source.width*scale));canvas.height=Math.max(1,Math.round(source.height*scale));
    canvas.getContext('2d').drawImage(loaded.image,source.x,source.y,source.width,source.height,0,0,canvas.width,canvas.height);
    return{image:encodeCanvas(canvas,.9),cropped:geometry.mode==='full-sheet',mode:geometry.mode};
  }finally{URL.revokeObjectURL(loaded.url)}
}
function reviewGroupBand(image,startIndex,endIndex){
  const geometry=sourcePhotoGeometry(image.width,image.height),detail=geometry.detail,entries=configEntries();
  const count=Math.max(1,entries.length),step=(detail.rowBottom-detail.rowTop)/Math.max(1,count-1);
  const firstCenter=detail.rowTop+Math.min(startIndex,count-1)*step,lastCenter=detail.rowTop+Math.min(endIndex,count-1)*step;
  const top=Math.max(detail.top,firstCenter-step*.8),bottom=Math.min(detail.bottom,lastCenter+step*.8);
  return{geometry,source:pixelRegion(image,{left:detail.left,top,right:detail.right,bottom})};
}
async function createReviewEvidenceImage(inputFile){
  const loaded=await loadLocalImage(inputFile);
  try{
    const entries=configEntries();
    if(!entries.length)throw new Error('缺少车表配置');
    const image=loaded.image,geometry=sourcePhotoGeometry(image.width,image.height);
    const groupSize=Math.ceil(entries.length/3),groups=[];
    for(let start=0;start<entries.length;start+=groupSize)groups.push({start,end:Math.min(entries.length-1,start+groupSize-1)});
    const canvas=document.createElement('canvas');canvas.width=1600;canvas.height=2200;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#f8fafc';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle='#101828';ctx.font='bold 42px sans-serif';ctx.fillText('车表复核证据图：只读取请求中指定的表号',40,62);
    ctx.fillStyle='#475467';ctx.font='28px sans-serif';ctx.fillText('左侧：31—61号表分段放大　右侧：完整右表与整张原图',40,104);

    const leftX=40,leftW=1000,topY=130,slotH=Math.min(650,Math.floor(2020/groups.length));
    groups.forEach((group,groupIndex)=>{
      const band=reviewGroupBand(image,group.start,group.end),source=band.source,slotY=topY+groupIndex*slotH;
      const first=entries[group.start]?.table_no,last=entries[group.end]?.table_no;
      ctx.fillStyle='#b42318';ctx.font='bold 32px sans-serif';ctx.fillText(`分段放大：表号 ${first}—${last}`,leftX,slotY+34);
      const target={x:leftX,y:slotY+50,width:leftW,height:slotH-74};
      drawImageContain(ctx,image,source,target);
    });

    const rightX=1080,rightW=480;
    ctx.fillStyle='#344054';ctx.font='bold 30px sans-serif';ctx.fillText('完整右表',rightX,150);
    const tableSource=pixelRegion(image,geometry.recognition);
    drawImageContain(ctx,image,tableSource,{x:rightX,y:175,width:rightW,height:1270});

    ctx.fillStyle='#344054';ctx.font='bold 30px sans-serif';ctx.fillText('整张原图（跨行补写参考）',rightX,1500);
    drawImageContain(ctx,image,{x:0,y:0,width:image.width,height:image.height},{x:rightX,y:1525,width:rightW,height:635});
    return encodeCanvas(canvas,.88);
  }finally{URL.revokeObjectURL(loaded.url)}
}
async function imageFingerprint(image){const bytes=new TextEncoder().encode(String(image||'')),digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));return[...digest].slice(0,12).map(x=>x.toString(16).padStart(2,'0')).join('')}
function normalizeTrackName(value){let s=String(value??'').trim().toUpperCase();s=s.replace(/[→➡➜➝]/g,'').replace(/-?>/g,'').replace(/\s+/g,'').replace(/[，。,.；;:：]/g,'');const c=s.match(/^(\d{1,2})(东|西)$/);if(c)return c[1]+c[2];const a=s.match(/^(\d{1,2})(A|C)$/);if(a)return a[1]+(a[2]==='A'?'东':'西');return s}
function norm(input){const entries=configEntries(),allowed=new Set(entries.map(x=>x.table_no)),times=new Map(entries.map(x=>[x.table_no,x.time])),m=new Map();(Array.isArray(input)?input:[]).forEach(x=>{const n=Number(x.table_no);if(!allowed.has(n)||m.has(n))return;m.set(n,{table_no:n,time:times.get(n)||'',train_number:String(x.train_number??'').trim(),track_name:normalizeTrackName(x.track_name),old_train_number:String(x.old_train_number??'').trim(),old_track_name:normalizeTrackName(x.old_track_name),train_modified:Boolean(x.train_modified),track_modified:Boolean(x.track_modified),ambiguity:Boolean(x.ambiguity),needs_review:Boolean(x.needs_review),review_reasons:Array.isArray(x.review_reasons)?x.review_reasons.map(String):[],review_status:String(x.review_status||''),review_candidates:x.review_candidates||null,note:String(x.note??'').trim(),confidence:Math.max(0,Math.min(1,Number(x.confidence)||0))})});return entries.map(e=>m.get(e.table_no)||{table_no:e.table_no,time:e.time,train_number:'',track_name:'',old_train_number:'',old_track_name:'',train_modified:false,track_modified:false,ambiguity:true,needs_review:true,review_reasons:['模型未返回该表号'],review_status:'',review_candidates:null,note:'模型未返回该表号',confidence:0})}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]))}
function cloneRows(value=rows){return JSON.parse(JSON.stringify(value))}
function reviewConfig(tableNos){const wanted=new Set(tableNos.map(Number));return{entries:sheetConfig.entries.filter(x=>wanted.has(x.table_no)).map(x=>({...x})),train_number:{...sheetConfig.train_number,unique:true},track_unique:true}}
function splitReviewBatches(tableNos,size=3){const batches=[];for(let i=0;i<tableNos.length;i+=size)batches.push(tableNos.slice(i,i+size));return batches}
const RESOLVED_REVIEW_STATUSES=new Set(['agreed','corrected','accepted_secondary','manual_corrected']);
function isResolvedReviewStatus(value){return RESOLVED_REVIEW_STATUSES.has(value)}
function hardRuleReasons(row){
  return (row?.review_reasons||[]).filter(reason=>
    /车号为空|股道为空|车号不在|股道格式不正确|车号\d{3}重复|股道.+重复/.test(reason)
  );
}
function hasHardRuleConflict(row){return hardRuleReasons(row).length>0}
function hardConflictRows(){return rows.filter(hasHardRuleConflict)}
function isFinallyVerified(row){return isResolvedReviewStatus(row?.review_status)&&!hasHardRuleConflict(row)}
function hardConflictMessage(conflicts=hardConflictRows()){
  const tableNos=conflicts.map(row=>row.table_no).join('、');
  const details=[...new Set(conflicts.flatMap(hardRuleReasons))].join('；');
  return `永久规则冲突：表号 ${tableNos}。${details}。修正前不会保存学习，也不能导出文件。`;
}
function revalidateRows(){
  const trainMap=new Map(),trackMap=new Map(),min=sheetConfig.train_number.min,max=sheetConfig.train_number.max;
  rows.forEach(r=>{
    const reasons=(r.review_reasons||[]).filter(x=>/自动复核失败|双模型结果不一致|复核模型仍不确定|再次复核结果待人工选择/.test(x));
    const n=Number(r.train_number);
    if(!r.train_number)reasons.push('车号为空');
    else if(!/^\d{3}$/.test(r.train_number)||n<min||n>max)reasons.push(`车号不在${String(min).padStart(3,'0')}—${String(max).padStart(3,'0')}范围内`);
    if(!r.track_name)reasons.push('股道为空');
    else{
      const track=normalizeTrackName(r.track_name),match=track.match(/^(\d{1,2})(东|西)$/),trackNo=Number(match?.[1]);
      r.track_name=track;
      if(!match||trackNo<1||trackNo>20)reasons.push('股道格式不正确（应为1—20东/西）');
    }
    if(!isResolvedReviewStatus(r.review_status)){
      if(r.train_modified)reasons.push('车号存在划掉或重写');
      if(r.track_modified)reasons.push('股道存在划掉或重写');
      if(r.ambiguity)reasons.push('模型认为最终值仍不确定');
      if(r.confidence<.88)reasons.push('最终值置信度不足');
    }
    r.review_reasons=[...new Set(reasons)];
    if(/^\d{3}$/.test(r.train_number)&&n>=min&&n<=max){if(!trainMap.has(r.train_number))trainMap.set(r.train_number,[]);trainMap.get(r.train_number).push(r)}
    if(r.track_name){if(!trackMap.has(r.track_name))trackMap.set(r.track_name,[]);trackMap.get(r.track_name).push(r)}
  });
  for(const [value,list]of trainMap)if(list.length>1)list.forEach(r=>r.review_reasons.push(`车号${value}重复`));
  for(const [value,list]of trackMap)if(list.length>1)list.forEach(r=>r.review_reasons.push(`股道${value}重复`));
  rows.forEach(r=>{r.review_reasons=[...new Set(r.review_reasons)];r.needs_review=r.review_reasons.length>0});
}
function mergeReview(reviewRows,provider,tableNos){
  const secondary=new Map((Array.isArray(reviewRows)?reviewRows:[]).map(r=>[Number(r.table_no),r]));
  const selected=new Set(tableNos.map(Number));
  rows.forEach(primary=>{
    if(!selected.has(primary.table_no))return;
    const second=secondary.get(primary.table_no);
    if(!second){primary.review_status='failed';primary.review_attempts=[];primary.review_reasons=[...(primary.review_reasons||[]),'自动复核失败：未返回该表号'];return}
    const secondTrain=String(second.train_number??'').trim(),secondTrack=normalizeTrackName(second.track_name),secondOldTrain=String(second.old_train_number??'').trim(),secondOldTrack=normalizeTrackName(second.old_track_name);
    const confidence=Number(second.confidence)||0,certain=Boolean(secondTrain&&secondTrack&&!second.ambiguity&&confidence>=.75),correctionCertain=confidence>=.88;
    const trainDiff=secondTrain!==primary.train_number,trackDiff=secondTrack!==primary.track_name;
    const trainCorrection=trainDiff&&correctionCertain&&Boolean(second.train_modified)&&secondOldTrain===primary.train_number;
    const trackCorrection=trackDiff&&correctionCertain&&Boolean(second.track_modified)&&secondOldTrack===primary.track_name;
    const canResolve=certain&&(!trainDiff||trainCorrection)&&(!trackDiff||trackCorrection);
    if(canResolve){
      if(trainCorrection)primary.train_number=secondTrain;
      if(trackCorrection)primary.track_name=secondTrack;
      if(secondOldTrain)primary.old_train_number=secondOldTrain;
      if(secondOldTrack)primary.old_track_name=secondOldTrack;
      primary.train_modified=Boolean(primary.train_modified||second.train_modified);
      primary.track_modified=Boolean(primary.track_modified||second.track_modified);
      primary.review_status=trainCorrection||trackCorrection?'corrected':'agreed';primary.review_candidates=null;primary.review_attempts=[];primary.ambiguity=false;primary.confidence=Math.max(primary.confidence,Number(second.confidence)||0);
    }else if(secondTrain||secondTrack){
      const firstAttempt={provider,train_number:secondTrain,track_name:secondTrack,attempt:0};
      primary.review_status='disagreed';primary.review_candidates={provider,primary:{train_number:primary.train_number,track_name:primary.track_name},secondary:{train_number:secondTrain,track_name:secondTrack}};primary.review_attempts=[firstAttempt];primary.review_retry_count=0;primary.review_reasons=[...(primary.review_reasons||[]),'双模型结果不一致'];
    }else{
      primary.review_status='uncertain';primary.review_candidates=null;primary.review_attempts=[];primary.review_retry_count=0;primary.review_reasons=[...(primary.review_reasons||[]),'复核模型仍不确定'];
    }
  });
  revalidateRows();
}
function markReviewFailure(tableNos,message){const selected=new Set(tableNos.map(Number));rows.forEach(r=>{if(selected.has(r.table_no)){r.review_status='failed';r.review_reasons=[...(r.review_reasons||[]),`自动复核失败：${message}`]}});revalidateRows()}
function setCompareMode(on){
  const entering=on&&!E.compareWorkspace.classList.contains('has-results');
  E.compareWorkspace.classList.toggle('has-results',on);
  document.querySelector('.app').classList.toggle('compare-active',on);
  if(entering&&photoAutoFocusPending)schedulePhotoTableFocus();
}
function reviewAttempts(row){
  const attempts=Array.isArray(row?.review_attempts)?row.review_attempts.filter(Boolean):[];
  if(attempts.length)return attempts;
  const secondary=row?.review_candidates?.secondary;
  return secondary?[{provider:row.review_candidates.provider||'qwen',train_number:secondary.train_number,track_name:secondary.track_name,attempt:0}]:[];
}
function canRetrySingleRow(row){
  return Boolean(
    activeReviewSession&&
    !reviewing&&
    (!isResolvedReviewStatus(row?.review_status)||hasHardRuleConflict(row))&&
    activeReviewSession.tableNos.has(Number(row?.table_no))&&
    Number(row?.review_retry_count||0)<MAX_SINGLE_REVIEW_RETRIES
  );
}
function acceptReviewCandidate(index,attemptIndex=0){
  if(reviewing||singleReviewInFlight)return;
  const row=rows[index],review=row?.review_candidates,candidate=reviewAttempts(row)[attemptIndex];
  if(!row||!candidate)return;
  const acceptedProvider=candidate.provider||review?.provider||'qwen';
  const trainNumber=String(candidate.train_number??'').trim();
  const trackName=normalizeTrackName(candidate.track_name);
  if(!trainNumber&&!trackName)return status(E.status,'该次复核没有给出可采用的车号或股道。','error');
  if(trainNumber)row.train_number=trainNumber;
  if(trackName)row.track_name=trackName;
  row.review_status='accepted_secondary';
  row.accepted_review_provider=acceptedProvider;
  row.review_candidates=null;
  row.review_attempts=[];
  row.review_reasons=[];
  row.ambiguity=false;
  revalidateRows();
  render(false);
  status(E.status,`已采用${providerLabel(acceptedProvider)}对表号 ${row.table_no} 的复核结果；尚未保存学习，可继续修改。`,'success');
}
async function retrySingleRow(index){
  const row=rows[index];
  if(!row||reviewing||singleReviewInFlight)return;
  if(!activeReviewSession)return status(E.status,'本次识别的复核会话已失效，请重新识别原照片后再试。','error');
  if(!activeReviewSession.tableNos.has(Number(row.table_no)))return status(E.status,`表号 ${row.table_no} 不在本次千问复核范围内。`,'error');
  const retryCount=Number(row.review_retry_count||0);
  if(retryCount>=MAX_SINGLE_REVIEW_RETRIES)return status(E.status,`表号 ${row.table_no} 已达到再次复核上限，请人工核对。`,'error');
  const session=activeReviewSession;
  singleReviewInFlight=true;
  row.review_retrying=true;
  render(false);
  status(E.status,`正在使用右表分段放大证据图重新复核表号 ${row.table_no}，只判断这一行……`);
  try{
    const d=await api('/recognize',{
      method:'POST',
      headers:headers(),
      body:JSON.stringify({
        mode:'review',
        review_token:session.token,
        image:session.image,handwriting_examples:sampleRequest(),
        config:reviewConfig([row.table_no]),
        provider:session.provider,
        focus_table_no:row.table_no,
        focus_instruction:'证据图左侧是31—61号表的分段放大，右侧保留完整右表与整张原图。只判断目标表号的车号和股道，可参考上下相邻行及跨行补写；不要读取或改动其他表号。',
        retry_attempt:retryCount+1
      })
    });
    if(activeReviewSession!==session||rows[index]!==row)return;
    const result=(Array.isArray(d.rows)?d.rows:[]).find(item=>Number(item.table_no)===Number(row.table_no));
    const attempt={
      provider:session.provider,
      train_number:String(result?.train_number??'').trim(),
      track_name:normalizeTrackName(result?.track_name),
      attempt:retryCount+1
    };
    const attempts=reviewAttempts(row);
    row.review_attempts=[...attempts,attempt];
    row.review_retry_count=retryCount+1;
    row.review_candidates={
      provider:session.provider,
      primary:row.review_candidates?.primary||{train_number:row.train_number,track_name:row.track_name},
      secondary:row.review_candidates?.secondary||{train_number:attempt.train_number,track_name:attempt.track_name}
    };
    row.review_status=attempt.train_number||attempt.track_name?'disagreed':'uncertain';
    row.review_reasons=(row.review_reasons||[]).filter(reason=>!/自动复核失败|复核模型仍不确定/.test(reason));
    row.review_reasons.push(attempt.train_number||attempt.track_name?'再次复核结果待人工选择':'复核模型仍不确定');
    row.ambiguity=true;
    revalidateRows();
    showQuota(d.usage);
    const remaining=MAX_SINGLE_REVIEW_RETRIES-row.review_retry_count;
    status(E.status,attempt.train_number||attempt.track_name?`表号 ${row.table_no} 再次复核完成。请对照原照片选择结果；${remaining?`还可再次复核 ${remaining} 次。`:'已达到再次复核上限。'}`:`表号 ${row.table_no} 再次复核仍未得到可用结果，请人工核对。`,'success');
  }catch(error){
    if(activeReviewSession!==session||rows[index]!==row)return;
    if(error.status===401){state.setToken('');authUI(false)}
    status(E.status,`表号 ${row.table_no} 再次复核失败：${error.message}`,'error');
  }finally{
    row.review_retrying=false;
    if(activeReviewSession===session){
      singleReviewInFlight=false;
      if(rows[index]===row)render(false);
    }
  }
}
function render(shouldScroll=true){
  E.resultBody.innerHTML='';
  let n=0,modified=0,conflicts=0,verified=0;
  rows.forEach((r,i)=>{
    const empty=!r.train_number||!r.track_name,review=Boolean(r.needs_review)||empty,hardConflict=hasHardRuleConflict(r);
    if(review)n++;
    if(isFinallyVerified(r))verified++;
    if(r.train_modified||r.track_modified)modified++;
    if((r.review_reasons||[]).some(x=>x.includes('重复')))conflicts++;
    const tr=document.createElement('tr');
    if(review)tr.classList.add('review');
    if(r.review_status==='pending')tr.classList.add('reviewing-row');
    if(isFinallyVerified(r))tr.classList.add('review-agreed');
    if(r.ambiguity||hardConflict)tr.classList.add('high-risk');
    if(empty)tr.classList.add('empty');
    const reasons=(r.review_reasons||[]).join('；')||r.note||'';
    if(reasons)tr.title=`表号${r.table_no}：${reasons}`;
    let badge=review?'<span class="row-alert">需核对</span>':'';
    if(r.review_status==='pending')badge='<span class="review-badge pending">自动复核中</span>';
    if(r.review_status==='agreed')badge='<span class="review-badge">双模型一致</span>';
    if(r.review_status==='corrected')badge='<span class="review-badge">复核已更正</span>';
    if(r.review_status==='accepted_secondary')badge='<span class="review-badge">已采用千问</span>';
    if(r.review_status==='disagreed')badge='<span class="review-badge disagreed">双模型不一致</span>';
    if(r.review_status==='failed')badge='<span class="review-badge disagreed">复核失败</span>';
    if(r.review_status==='uncertain')badge='<span class="review-badge disagreed">复核仍不确定</span>';
    if(r.review_status==='manual_corrected')badge='<span class="review-badge manual">人工已更正</span>';
    if(hardConflict){
      const conflictLabel=r.review_status==='manual_corrected'?'人工修改后仍有规则冲突':isResolvedReviewStatus(r.review_status)?'模型一致但规则冲突':'永久规则冲突';
      badge=`<span class="review-badge hard-conflict">${conflictLabel}</span>`;
    }
    if(r.review_retrying)badge='<span class="review-badge pending">再次复核中</span>';
    const locked=reviewing||r.review_retrying||(!editAllMode&&!review);
    tr.innerHTML=`<td class="table-number">${esc(r.table_no)}</td><td class="fixed-time">${esc(r.time)}${badge}</td><td><input aria-label="表号${r.table_no}车号" data-i="${i}" data-k="train_number" value="${esc(r.train_number)}" placeholder="空" ${locked?'readonly':''}></td><td><input aria-label="表号${r.table_no}股道" data-i="${i}" data-k="track_name" value="${esc(r.track_name)}" placeholder="空" ${locked?'readonly':''}></td>`;
    if(locked)tr.classList.add('locked-row');
    if(!reviewing&&file&&file===recognizedPhoto&&r.review_status==='manual_corrected'&&!hardConflict&&/^\d{3}$/.test(r.train_number)&&r.train_number!==originalRows[i]?.train_number){
      const learn=document.createElement('button');
      learn.type='button';learn.style.cssText='display:block;width:100%;min-width:0;padding:6px 0;font-size:12px;white-space:normal;color:#155bc4;background:#edf4ff;border:0;border-radius:6px';learn.textContent='保存笔迹';
      learn.onclick=()=>selectSample(i);tr.cells[2].append(learn);
    }
    E.resultBody.appendChild(tr);
    const attempts=reviewAttempts(r),canRetry=canRetrySingleRow(r),showReviewPanel=attempts.length||canRetry||r.review_retrying;
    if(showReviewPanel&&(!isResolvedReviewStatus(r.review_status)||hardConflict)){
      const primary=r.review_candidates?.primary||{train_number:r.train_number,track_name:r.track_name};
      const retryCount=Number(r.review_retry_count||0);
      const attemptCards=attempts.map((candidate,attemptIndex)=>{
        const attemptNumber=Number(candidate.attempt||0);
        const label=attemptNumber===0?`${providerLabel(candidate.provider)}首次复核`:`${providerLabel(candidate.provider)}再次复核 ${attemptNumber}`;
        const hasValue=Boolean(String(candidate.train_number??'').trim()||String(candidate.track_name??'').trim());
        return `<div class="review-choice-value secondary"><span>${esc(label)}</span><strong>${esc(candidate.train_number||'空')} / ${esc(candidate.track_name||'空')}</strong><button type="button" class="review-choice-btn compact-choice" data-accept-review="${i}" data-attempt="${attemptIndex}" ${hasValue&&!singleReviewInFlight?'':'disabled'}>采用这次结果</button></div>`;
      }).join('');
      const retryUnavailable=retryCount>=MAX_SINGLE_REVIEW_RETRIES?'已达到再次复核上限，请根据原照片选择或手工修改。':'再次复核会话已结束；如仍需复核，请重新识别原照片。';
      const retryButton=canRetry||r.review_retrying?`<button type="button" class="review-retry-btn" data-retry-review="${i}" ${singleReviewInFlight?'disabled':''}>${r.review_retrying?'正在再次复核……':`再次复核本行（剩余 ${MAX_SINGLE_REVIEW_RETRIES-retryCount} 次）`}</button>`:`<div class="review-retry-limit">${retryUnavailable}</div>`;
      const choice=document.createElement('tr');
      choice.className='review-choice-row';
      choice.innerHTML=`<td colspan="4"><div class="review-choice-panel${hardConflict?' hard-conflict-panel':''}"><div class="review-choice-title">表号 ${esc(r.table_no)}：${hardConflict?'永久规则冲突，请修改或再次复核':'请选择正确结果'}</div><div class="review-choice-values"><div class="review-choice-value"><span>豆包主识别</span><strong>${esc(primary.train_number||'空')} / ${esc(primary.track_name||'空')}</strong></div>${attemptCards}</div>${retryButton}<p>${hardConflict?esc(hardRuleReasons(r).join('；'))+'。':''}再次复核只判断本行；修正规则冲突后才能保存学习和下载 XLSX。</p></div></td>`;
      E.resultBody.appendChild(choice);
    }
  });
  const phase=reviewing?'正在分批复核疑难行，结果暂时锁定；':verified?`${verified}行已完成双模型复核；`:'';
  E.summary.textContent=`${rows.length}条记录，${n}行需要人工确认；${phase}检测到${modified}行涂改，${conflicts}行涉及重复冲突。红色行违反永久规则，修正前禁止学习和导出；黄色行可直接修改。`;
  const hardConflicts=hardConflictRows();
  if(E.hardRuleGate){
    E.hardRuleGate.classList.toggle('hidden',!hardConflicts.length);
    E.hardRuleGate.textContent=hardConflicts.length?`⛔ ${hardConflictMessage(hardConflicts)}`:'';
  }
  E.editAllBtn.disabled=reviewing||singleReviewInFlight;
  E.xlsxBtn.disabled=reviewing||singleReviewInFlight||hardConflicts.length>0;
  E.csvBtn.disabled=reviewing||singleReviewInFlight||hardConflicts.length>0;
  E.editAllBtn.textContent=editAllMode?'完成全部编辑':'编辑全部车号/股道';
  E.editAllBtn.classList.toggle('active',editAllMode);
  E.resultCard.classList.remove('hidden');
  setCompareMode(true);
  if(!reviewing&&shouldScroll)requestAnimationFrame(()=>E.compareWorkspace.scrollIntoView({behavior:'smooth',block:'start'}));
}

async function debugModel(){
  if(!state.token){status(E.authStatus,'请先完成设备授权。','error');return}
  E.debugModelBtn.disabled=true;
  E.progress.classList.remove('hidden');
  const provider=selectedProvider();
  status(E.status,`正在测试${providerLabel(provider)}文字接口，不上传照片……`);
  E.connectionState.textContent=`正在测试${providerLabel(provider)}连接……`;
  const t0=Date.now();
  try{
    const d=await api('/debug-model',{method:'POST',headers:headers(),body:JSON.stringify({provider})});
    const sec=((Date.now()-t0)/1000).toFixed(1);
    E.connectionState.textContent=`大模型连接正常：${d.provider||''} / ${d.model||''}，耗时${d.elapsed_ms||Math.round(sec*1000)}ms。`;
    status(E.status,`${providerLabel(provider)}文字测试成功，耗时${sec}秒。现在可以测试照片识别。`,'success');
  }catch(e){
    if(e.status===401){state.setToken('');authUI(false)}
    E.connectionState.textContent='大模型连接测试失败：'+e.message;
    status(E.status,'大模型连接测试失败：'+e.message,'error');
  }finally{
    E.progress.classList.add('hidden');
    E.debugModelBtn.disabled=false;
  }
}
async function recognize(){
  if(!file)return;
  clearReviewSession();
  const inputPhoto=file;
  const chosen=selectedProvider();
  E.recognizeBtn.disabled=true;E.progress.classList.remove('hidden');
  let timer=null,phase=`${providerLabel(chosen)}正在识别当前配置的 ${sheetConfig.entries.length} 个表号`;
  status(E.status,'正在本地压缩照片……');
  try{
    status(E.status,'正在提取右侧31—61号表格，准备主识别图片……');
    let image,mainImageCropped=false;
    try{
      const primaryImage=await createTableRecognitionImage(file);
      image=primaryImage.image;mainImageCropped=primaryImage.cropped;
    }catch{
      image=await compress(file);
    }
    let reviewImage=image,reviewImageHash='',reviewImageIsEvidence=false;
    if(autoReviewEnabled()){
      status(E.status,'正在本地生成复核证据图：分段放大右表，并保留完整右表和整张原图……');
      try{reviewImage=await createReviewEvidenceImage(file);reviewImageIsEvidence=true}catch{
        try{reviewImage=await compress(file,3000,.9,7200000)}catch{reviewImage=image}
      }
      reviewImageHash=await imageFingerprint(reviewImage);
    }
    const start=Date.now();
    timer=setInterval(()=>status(E.status,`${phase}……已等待 ${Math.floor((Date.now()-start)/1000)} 秒`),1000);
    status(E.status,`${phase}……已等待 0 秒`);
    const primaryProvider=chosen;
    const mode=reviewImageHash?'smart':'fast';
    const d=await api('/recognize',{method:'POST',headers:headers(),body:JSON.stringify({image,mode,handwriting_examples:$('primarySamples').checked?sampleRequest():[],review_image_hash:reviewImageHash,config:apiConfig(),provider:primaryProvider})});

    recognizedPhoto=inputPhoto;
    try{localStorage.setItem('metro_usage_refresh',String(Date.now()))}catch{}
    rows=norm(d.rows);revalidateRows();showQuota(d.usage);
    const primaryExtra=`${providerLabel(d.model_provider||primaryProvider)}${mainImageCropped?'右表裁切识别':'原图识别'}耗时${Math.round((d.elapsed_ms||0)/1000)}秒`;
    const reviewInfo=autoReviewEnabled()&&d.review?.token&&Array.isArray(d.review.table_nos)&&d.review.table_nos.length?d.review:null;
    if(!reviewInfo){
      originalRows=cloneRows();render();
      const reason=d.fallback?(d.fallback_reason||'豆包识别未完成')+'，本次由千问单图识别，请核对结果。':autoReviewEnabled()?'没有可用的自动复核任务；疑难行已保留人工核对。':'快速模式不自动复核。';
      status(E.status,`识别完成（${primaryExtra}）。${reason}`,'success');
      return;
    }

    activeReviewSession={
      token:reviewInfo.token,
      provider:reviewInfo.provider||'qwen',
      image:reviewImage,
      evidence:reviewImageIsEvidence,
      tableNos:new Set(reviewInfo.table_nos.map(Number))
    };
    const selected=new Set(reviewInfo.table_nos.map(Number));
    rows.forEach(r=>{if(selected.has(r.table_no))r.review_status='pending'});
    reviewing=true;render();
    const batches=splitReviewBatches(reviewInfo.table_nos,Math.max(1,Math.min(3,Number(reviewInfo.batch_size)||3)));
    phase=`${providerLabel(reviewInfo.provider)}正在使用${reviewImageIsEvidence?'右表分段放大证据图':'当前照片'}分${batches.length}批复核 ${reviewInfo.table_nos.length} 个疑难表号`;
    status(E.status,`${primaryExtra}，结果已显示；${phase}。`);
    try{
      const reviewStarted=Date.now();
      const settled=await Promise.allSettled(batches.map(batch=>api('/recognize',{method:'POST',headers:headers(),body:JSON.stringify({mode:'review',review_token:reviewInfo.token,image:reviewImage,handwriting_examples:sampleRequest(),config:reviewConfig(batch),provider:reviewInfo.provider,evidence_mode:reviewImageIsEvidence?'segmented_right_table':'full_image',focus_table_nos:batch,focus_instruction:'证据图左侧按表号分段放大右侧31—61表格，右侧保留完整右表与整张原图。只返回本批配置中的表号，严格按印刷表号所在行读取车号和股道，不得从其他行复制。'})})));
      let succeeded=0,failed=0;
      settled.forEach((result,i)=>{const batch=batches[i];if(result.status==='fulfilled'){succeeded++;mergeReview(result.value.rows,reviewInfo.provider,batch);showQuota(result.value.usage)}else{failed++;markReviewFailure(batch,result.reason?.message||'请求失败')}});
      const limited=Number(reviewInfo.total_flagged)>reviewInfo.table_nos.length?`已优先复核最疑难的${reviewInfo.table_nos.length}行，其余疑难行保留人工确认。`:'';
      const elapsed=Math.round((Date.now()-reviewStarted)/1000),summary=`${succeeded}/${batches.length}批完成`;
      status(E.status,`主识别${primaryExtra}；分批复核${summary}，耗时${elapsed}秒。${failed?'失败批次已保留人工核对。':''}${limited}`,failed?'error':'success');
    }catch(reviewError){
      markReviewFailure(reviewInfo.table_nos,reviewError.message);
      status(E.status,`主识别已完成（${primaryExtra}）；自动复核未完成：${reviewError.message}。第一模型结果已保留，可手工核对。`,'error');
    }finally{
      reviewing=false;originalRows=cloneRows();render();
    }
  }catch(e){
    reviewing=false;
    if(e.status===401){state.setToken('');authUI(false)}
    status(E.status,e.message,'error');
  }finally{
    if(timer)clearInterval(timer);
    E.progress.classList.add('hidden');E.recognizeBtn.disabled=!file;
  }
}
function csvEsc(v){const s=String(v??'');return /[",\n]/.test(s)?`"${s.replace(/"/g,'""')}"`:s}
function enforceHardRuleGate(){
  revalidateRows();
  const conflicts=hardConflictRows();
  if(!conflicts.length)return true;
  render(false);
  status(E.status,hardConflictMessage(conflicts),'error');
  E.hardRuleGate?.scrollIntoView({behavior:'smooth',block:'center'});
  return false;
}
function exportCsv(){if(!enforceHardRuleGate())return;const lines=[['表号','车号','时间','股道'],...rows.map(r=>[r.table_no,r.train_number,r.time,r.track_name])].map(x=>x.map(csvEsc).join(','));const b=new Blob(['\uFEFF'+lines.join('\n')],{type:'text/csv;charset=utf-8'}),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=`全股道时刻表_${safeFileDate()}.csv`;a.click();URL.revokeObjectURL(a.href)}
function safeFileDate(){const d=new Date(),pad=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(d.getMinutes())}`}
async function saveLearning(){revalidateRows();const conflicts=hardConflictRows();if(conflicts.length){const error=new Error(hardConflictMessage(conflicts));error.hardRuleConflict=true;throw error}const corrections=[];for(let i=0;i<rows.length;i++){const before=originalRows[i]||{},after=rows[i]||{};for(const fieldType of ['train_number','track_name']){const originalValue=String(before[fieldType]??'').trim(),correctedValue=String(after[fieldType]??'').trim();if(originalValue!==correctedValue)corrections.push({table_no:Number(after.table_no),field_type:fieldType,original_value:originalValue,corrected_value:correctedValue,old_value:fieldType==='train_number'?String(before.old_train_number??''):String(before.old_track_name??''),modified:fieldType==='train_number'?Boolean(before.train_modified):Boolean(before.track_modified),ambiguity:Boolean(before.ambiguity),model_note:String(before.note??'').slice(0,300),review_reasons:Array.isArray(before.review_reasons)?before.review_reasons.slice(0,8):[]})}}if(!corrections.length)return{saved:0,total:0};return api('/learn',{method:'POST',headers:headers(),body:JSON.stringify({corrections})})}
async function downloadBlob(blob, filename){
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;
  a.download=filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
}
async function exportXlsx(){
  if(!rows.length)return status(E.status,'当前没有可导出的识别结果。','error');
  if(!enforceHardRuleGate())return;
  if(typeof ExcelJS==='undefined')return status(E.status,'Excel 模板组件尚未加载，请检查网络后刷新页面。','error');
  const scope=E.xlsxScope?.value==='east'?'east':'all';
  const areaOf=r=>{const track=normalizeTrackName(r.track_name);return track.endsWith('东')?'east':track.endsWith('西')?'west':'unknown'};
  if(scope==='east'){
    const unknownRows=rows.filter(r=>areaOf(r)==='unknown');
    if(unknownRows.length){
      return status(E.status,`仍有 ${unknownRows.length} 条记录的股道无法判断东区或西区，请先确认股道后再导出东区表格。`,'error');
    }
  }
  const exportRows=scope==='east'?rows.filter(r=>areaOf(r)==='east'):rows;
  if(!exportRows.length)return status(E.status,'当前识别结果中没有东区记录，无法生成东区表格。','error');
  const missing=exportRows.some(r=>!String(r.train_number).trim()||!String(r.track_name).trim());
  const scopeMessage=scope==='east'?`将导出 ${exportRows.length} 条东区记录，并彻底删除西区记录。`:'将导出全部东区和西区记录。';
  const message=missing?`仍有车号或股道为空。${scopeMessage}\n\n确认这些确实为空，并保存学习、下载 XLSX 吗？`:`确认已对照原照片核对完毕吗？${scopeMessage}\n\n确认后将保存纠错并按原始模板下载 XLSX。`;
  if(!window.confirm(message))return;
  E.xlsxBtn.disabled=true;
  status(E.status,'正在保存人工纠错……');
  let learnMessage='';
  try{
    const learned=await saveLearning();
    learnMessage=Number(learned.saved||0)>0?`已保存 ${learned.saved} 条纠错记忆。`:'本次没有需要保存的修正。';
    originalRows=rows.map(r=>({...r}));
  }catch(e){
    if(e.hardRuleConflict){
      status(E.status,e.message,'error');
      render(false);
      return;
    }
    if(!window.confirm(`纠错记忆保存失败：${e.message}

是否仍然下载 XLSX？`)){
      status(E.status,'已取消下载。','error');
      E.xlsxBtn.disabled=false;
      return;
    }
    learnMessage='纠错记忆保存失败，但已继续导出。';
  }
  try{
    status(E.status,'正在套用原始 Excel 模板……');
    const response=await fetch('./template.xlsx',{cache:'no-store'});
    if(!response.ok)throw new Error(`模板读取失败：${response.status}`);
    const buffer=await response.arrayBuffer();
    const workbook=new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    const worksheet=workbook.getWorksheet('全股道时刻表')||workbook.worksheets[0];
    if(!worksheet)throw new Error('模板中找不到工作表');

    const originalRowCount=worksheet.rowCount;
    const styleSourceRow=Math.min(Math.max(2,originalRowCount),32);
    while(worksheet.rowCount<exportRows.length+1){
      const target=worksheet.addRow([]),source=worksheet.getRow(styleSourceRow);
      target.height=source.height;
      for(let col=1;col<=3;col++){
        const s=source.getCell(col),t=target.getCell(col);
        t.style=JSON.parse(JSON.stringify(s.style||{}));
        if(s.numFmt)t.numFmt=s.numFmt;
        t.alignment=s.alignment?JSON.parse(JSON.stringify(s.alignment)):t.alignment;
        t.border=s.border?JSON.parse(JSON.stringify(s.border)):t.border;
        t.fill=s.fill?JSON.parse(JSON.stringify(s.fill)):t.fill;
        t.font=s.font?JSON.parse(JSON.stringify(s.font)):t.font;
      }
    }
    exportRows.forEach((r,i)=>{
      const row=i+2;
      const train=String(r.train_number??'').trim().padStart(3,'0').slice(-3);
      const track=normalizeTrackName(r.track_name);
      const trainCell=worksheet.getCell(`A${row}`);
      trainCell.value=train;
      trainCell.numFmt='@';
      worksheet.getCell(`B${row}`).value=String(r.time??'').trim();
      worksheet.getCell(`C${row}`).value=track;
      const fillColor=scope==='all'&&areaOf(r)==='east'?'FFDCEEFF':'FFFFFFFF';
      for(let col=1;col<=3;col++){
        const cell=worksheet.getCell(row,col);
        cell.style=JSON.parse(JSON.stringify(cell.style||{}));
        cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:fillColor}};
      }
    });
    const firstUnusedRow=exportRows.length+2;
    if(scope==='east'&&worksheet.rowCount>=firstUnusedRow){
      for(let row=worksheet.rowCount;row>=firstUnusedRow;row--)worksheet.spliceRows(row,1);
    }else{
      for(let row=firstUnusedRow;row<=worksheet.rowCount;row++){
        worksheet.getCell(`A${row}`).value=null;
        worksheet.getCell(`B${row}`).value=null;
        worksheet.getCell(`C${row}`).value=null;
      }
    }

    if(scope==='east')worksheet.name='东区时刻表';
    const output=await workbook.xlsx.writeBuffer();
    const filename=scope==='east'?`东区时刻表-按车号排列_${safeFileDate()}.xlsx`:`全股道时刻表-按车号排列_${safeFileDate()}.xlsx`;
    await downloadBlob(new Blob([output],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),filename);
    status(E.status,`${learnMessage} 已按原始模板生成${scope==='east'?`仅含 ${exportRows.length} 条东区记录的`:'完整'} XLSX。`,'success');
  }catch(e){
    status(E.status,'生成模板 XLSX 失败：'+e.message,'error');
  }finally{
    E.xlsxBtn.disabled=false;
  }
}


function renderConfigEditor(){
  E.trainMin.value=draftConfig.train_number.min;E.trainMax.value=draftConfig.train_number.max;E.configBody.innerHTML='';
  draftConfig.entries.forEach((entry,i)=>{const tr=document.createElement('tr');tr.innerHTML=`<td><input data-config-i="${i}" data-config-k="table_no" type="number" min="1" max="9999" inputmode="numeric" value="${esc(entry.table_no)}"></td><td><input data-config-i="${i}" data-config-k="time" type="text" maxlength="20" value="${esc(entry.time)}" placeholder="例如 4:21"></td><td><button class="config-delete" data-config-delete="${i}" type="button" aria-label="删除">×</button></td>`;E.configBody.appendChild(tr)});
  E.configCount.textContent=`当前草稿共 ${draftConfig.entries.length} 个表号。`;
}
function syncDraftConfig(){draftConfig.train_number.min=Number(E.trainMin.value);draftConfig.train_number.max=Number(E.trainMax.value);}
function validateDraftConfig(){syncDraftConfig();if(!Number.isInteger(draftConfig.train_number.min)||!Number.isInteger(draftConfig.train_number.max)||draftConfig.train_number.min<0||draftConfig.train_number.max>999||draftConfig.train_number.min>draftConfig.train_number.max)throw new Error('车号范围必须是0—999之间的有效整数，且最小值不能大于最大值。');if(!draftConfig.entries.length)throw new Error('至少需要保留一个表号。');if(draftConfig.entries.length>100)throw new Error('一次最多配置100个表号。');const seen=new Set();for(const x of draftConfig.entries){const n=Number(x.table_no),time=String(x.time??'').trim();if(!Number.isInteger(n)||n<1||n>9999)throw new Error('表号必须是1—9999之间的整数。');if(seen.has(n))throw new Error(`表号${n}重复。`);seen.add(n);if(!time)throw new Error(`表号${n}还没有填写时间。`);x.table_no=n;x.time=time.slice(0,20)}return true}
function resetRecognitionForConfigChange(){if(rows.length){rows=[];originalRows=[];editAllMode=false;reviewing=false;E.resultCard.classList.add('hidden');setCompareMode(false)}}
function openConfigEditor(){draftConfig=cloneConfig(sheetConfig);renderConfigEditor()}
E.configBody.oninput=e=>{const x=e.target.closest('[data-config-i]');if(!x)return;const i=Number(x.dataset.configI),k=x.dataset.configK;if(!draftConfig.entries[i])return;draftConfig.entries[i][k]=k==='table_no'?Number(x.value):x.value;E.configCount.textContent=`当前草稿共 ${draftConfig.entries.length} 个表号。`};
E.configBody.onclick=e=>{const b=e.target.closest('[data-config-delete]');if(!b)return;draftConfig.entries.splice(Number(b.dataset.configDelete),1);renderConfigEditor()};
E.addConfigRow.onclick=()=>{syncDraftConfig();const max=draftConfig.entries.reduce((m,x)=>Math.max(m,Number(x.table_no)||0),30);draftConfig.entries.push({table_no:max+1,time:''});renderConfigEditor();setTimeout(()=>E.configBody.querySelector('tr:last-child input')?.focus(),0)};
E.sortConfig.onclick=()=>{syncDraftConfig();draftConfig.entries.sort((a,b)=>(Number(a.table_no)||0)-(Number(b.table_no)||0));renderConfigEditor()};
E.restoreConfig.onclick=()=>{if(!window.confirm('恢复为当前默认的31—61表号和时间吗？'))return;draftConfig=cloneConfig(DEFAULT_CONFIG);renderConfigEditor();status(E.configStatus,'已恢复默认草稿，点击“保存车表配置”后生效。','success')};
E.saveConfig.onclick=()=>{try{validateDraftConfig();sheetConfig=cloneConfig(draftConfig);localStorage.setItem('ts_config_v253',JSON.stringify(sheetConfig));resetRecognitionForConfigChange();renderConfigEditor();status(E.configStatus,`配置已保存：${sheetConfig.entries.length}个表号，车号范围${String(sheetConfig.train_number.min).padStart(3,'0')}—${String(sheetConfig.train_number.max).padStart(3,'0')}。`,'success');status(E.status,'车表配置已更新，请重新选择或识别照片。','success')}catch(e){status(E.configStatus,e.message,'error')}};

// 左侧原图独立手势控制：只缩放/拖动图片，不触发整页缩放
const photoStage = E.previewWrap ? E.previewWrap.querySelector('.photo-stage') : null;
const photoGesture = {
  scale: 1,
  x: 0,
  y: 0,
  startScale: 1,
  startX: 0,
  startY: 0,
  startMidX: 0,
  startMidY: 0,
  startDistance: 0,
  lastTouchX: 0,
  lastTouchY: 0,
  dragging: false
};
const TABLE_FOCUS_REGION={left:.54,top:.12,right:.99,bottom:.91};
let photoViewMode='full';
let photoAutoFocusPending=false;
let photoFocusFrame=0;

function setPhotoViewMode(mode){
  photoViewMode=mode;
  if(mode==='custom')photoAutoFocusPending=false;
  E.focusTableBtn?.classList.toggle('active',mode==='table');
  E.resetZoomBtn?.classList.toggle('active',mode==='full');
}

function applyPhotoTransform(){
  if(!E.preview) return;
  E.preview.style.transform = `translate3d(${photoGesture.x}px, ${photoGesture.y}px, 0) scale(${photoGesture.scale})`;
}

function clampPhotoPosition(){
  if(!photoStage || !E.preview) return;
  const stageW = photoStage.clientWidth;
  const stageH = photoStage.clientHeight;
  const baseW = E.preview.offsetWidth;
  const baseH = E.preview.offsetHeight;
  const scaledW = baseW * photoGesture.scale;
  const scaledH = baseH * photoGesture.scale;

  const minX = Math.min(0, stageW - scaledW);
  const minY = Math.min(0, stageH - scaledH);
  const maxX = Math.max(0, (stageW - scaledW) / 2);
  const maxY = Math.max(0, (stageH - scaledH) / 2);

  photoGesture.x = Math.min(maxX, Math.max(minX, photoGesture.x));
  photoGesture.y = Math.min(maxY, Math.max(minY, photoGesture.y));
}

function resetPhotoZoom(){
  photoGesture.scale = 1;
  photoGesture.x = 0;
  photoGesture.y = 0;
  applyPhotoTransform();
  setPhotoViewMode('full');
}

function focusPhotoTable(){
  if(!photoStage||!E.preview||!E.preview.src)return false;
  const stageW=photoStage.clientWidth;
  const stageH=photoStage.clientHeight;
  const baseW=E.preview.offsetWidth;
  const baseH=E.preview.offsetHeight;
  if(!stageW||!stageH||!baseW||!baseH)return false;

  const regionW=baseW*(TABLE_FOCUS_REGION.right-TABLE_FOCUS_REGION.left);
  const regionH=baseH*(TABLE_FOCUS_REGION.bottom-TABLE_FOCUS_REGION.top);
  const scale=Math.min(5,Math.max(1,Math.min(stageW/regionW,stageH/regionH)));
  const centerX=baseW*(TABLE_FOCUS_REGION.left+TABLE_FOCUS_REGION.right)/2;
  const centerY=baseH*(TABLE_FOCUS_REGION.top+TABLE_FOCUS_REGION.bottom)/2;

  photoGesture.scale=scale;
  photoGesture.x=stageW/2-centerX*scale;
  photoGesture.y=stageH/2-centerY*scale;
  clampPhotoPosition();
  applyPhotoTransform();
  setPhotoViewMode('table');
  photoAutoFocusPending=false;
  return true;
}

function schedulePhotoTableFocus(){
  if(photoFocusFrame)cancelAnimationFrame(photoFocusFrame);
  photoFocusFrame=requestAnimationFrame(()=>{
    photoFocusFrame=requestAnimationFrame(()=>{
      photoFocusFrame=0;
      if(photoAutoFocusPending&&!focusPhotoTable()){
        E.preview.addEventListener('load',schedulePhotoTableFocus,{once:true});
      }
    });
  });
}

function touchDistance(a,b){
  return Math.hypot(b.clientX-a.clientX,b.clientY-a.clientY);
}
function touchMidpoint(a,b,rect){
  return {
    x:(a.clientX+b.clientX)/2-rect.left,
    y:(a.clientY+b.clientY)/2-rect.top
  };
}

if(photoStage){
  photoStage.addEventListener('touchstart', event=>{
    if(event.touches.length===2){
      event.preventDefault();
      const rect=photoStage.getBoundingClientRect();
      const mid=touchMidpoint(event.touches[0],event.touches[1],rect);
      photoGesture.startDistance=touchDistance(event.touches[0],event.touches[1]);
      photoGesture.startScale=photoGesture.scale;
      photoGesture.startX=photoGesture.x;
      photoGesture.startY=photoGesture.y;
      photoGesture.startMidX=mid.x;
      photoGesture.startMidY=mid.y;
      photoGesture.dragging=false;
    }else if(event.touches.length===1 && photoGesture.scale>1){
      event.preventDefault();
      photoGesture.lastTouchX=event.touches[0].clientX;
      photoGesture.lastTouchY=event.touches[0].clientY;
      photoGesture.dragging=true;
    }
  },{passive:false});

  photoStage.addEventListener('touchmove', event=>{
    if(event.touches.length===2 && photoGesture.startDistance>0){
      event.preventDefault();
      const rect=photoStage.getBoundingClientRect();
      const mid=touchMidpoint(event.touches[0],event.touches[1],rect);
      const rawScale=photoGesture.startScale*
        (touchDistance(event.touches[0],event.touches[1])/photoGesture.startDistance);
      const newScale=Math.min(5,Math.max(1,rawScale));
      const ratio=newScale/photoGesture.startScale;

      // 以两指中心为缩放中心，保持照片指向稳定
      photoGesture.x=mid.x-(photoGesture.startMidX-photoGesture.startX)*ratio;
      photoGesture.y=mid.y-(photoGesture.startMidY-photoGesture.startY)*ratio;
      photoGesture.scale=newScale;
      clampPhotoPosition();
      applyPhotoTransform();
      setPhotoViewMode('custom');
    }else if(event.touches.length===1 && photoGesture.dragging && photoGesture.scale>1){
      event.preventDefault();
      const touch=event.touches[0];
      photoGesture.x+=touch.clientX-photoGesture.lastTouchX;
      photoGesture.y+=touch.clientY-photoGesture.lastTouchY;
      photoGesture.lastTouchX=touch.clientX;
      photoGesture.lastTouchY=touch.clientY;
      clampPhotoPosition();
      applyPhotoTransform();
      setPhotoViewMode('custom');
    }
  },{passive:false});

  photoStage.addEventListener('touchend', event=>{
    if(event.touches.length<2) photoGesture.startDistance=0;
    if(event.touches.length===0) photoGesture.dragging=false;
    if(photoGesture.scale<=1.01){
      photoAutoFocusPending=false;
      resetPhotoZoom();
    }
  },{passive:false});
}

if(E.resetZoomBtn) E.resetZoomBtn.onclick=()=>{
  photoAutoFocusPending=false;
  resetPhotoZoom();
};
if(E.focusTableBtn) E.focusTableBtn.onclick=()=>{
  photoAutoFocusPending=false;
  if(!focusPhotoTable())status(E.status,'照片尚未加载完成，请稍后再试。','error');
};
window.addEventListener('resize',()=>{
  if(photoViewMode==='table'){
    photoAutoFocusPending=true;
    schedulePhotoTableFocus();
  }
  else if(photoViewMode==='full')resetPhotoZoom();
});

E.settingsBtn.onclick=()=>{const opening=E.settingsPanel.classList.contains('hidden');E.settingsPanel.classList.toggle('hidden');if(opening)openConfigEditor()};
E.closeSettings.onclick=()=>E.settingsPanel.classList.add('hidden');
E.saveWorker.onclick=()=>{localStorage.setItem('ts_worker',E.workerUrl.value.trim().replace(/\/+$/,''));check()};
E.debugModelBtn.onclick=debugModel;
E.logoutBtn.onclick=()=>{state.setToken('');authUI(false);status(E.authStatus,'本机令牌已删除。','success')};
E.authorizeBtn.onclick=authorize;
E.imageInput.onchange=()=>{
  const f=E.imageInput.files?.[0];
  if(!f)return;
  if(!/^image\/(jpeg|png|webp)$/.test(f.type))return status(E.status,'只支持JPG、PNG或WebP。','error');
  if(f.size>12*1024*1024)return status(E.status,'原图不能超过12MB。','error');
  clearReviewSession();
  file=f;
  resetPhotoZoom();
  photoAutoFocusPending=true;
  E.preview.src=URL.createObjectURL(f);
  E.previewWrap.classList.remove('hidden');
  E.recognizeBtn.disabled=false;
  status(E.status,'照片已选择。');
};
E.removeImage.onclick=resetImage;
E.recognizeBtn.onclick=recognize;
E.resultBody.onclick=e=>{
  const acceptButton=e.target.closest('[data-accept-review]');
  if(acceptButton)return acceptReviewCandidate(Number(acceptButton.dataset.acceptReview),Number(acceptButton.dataset.attempt||0));
  const retryButton=e.target.closest('[data-retry-review]');
  if(retryButton)retrySingleRow(Number(retryButton.dataset.retryReview));
};
E.resultBody.oninput=e=>{const x=e.target.closest('input[data-i]');if(x){const i=Number(x.dataset.i),k=x.dataset.k;rows[i][k]=k==='track_name'?normalizeTrackName(x.value):x.value.trim();const before=originalRows[i]||{},changed=String(rows[i].train_number??'').trim()!==String(before.train_number??'').trim()||normalizeTrackName(rows[i].track_name)!==normalizeTrackName(before.track_name);if(changed){rows[i].review_status='manual_corrected';rows[i].ambiguity=false}revalidateRows();if(k==='track_name'&&document.activeElement!==x)x.value=rows[i][k]}};
E.resultBody.onchange=e=>{const x=e.target.closest('input[data-i]');if(!x)return;const i=Number(x.dataset.i);if(x.dataset.k==='track_name'){rows[i].track_name=normalizeTrackName(x.value);x.value=rows[i].track_name}revalidateRows();render(false)};
E.editAllBtn.onclick=()=>{if(reviewing||singleReviewInFlight)return;editAllMode=!editAllMode;render();status(E.status,editAllMode?'已开放全部车号和股道，可逐项修改。':'已结束全部编辑；黄色行仍可继续修改。','success')};
E.clearResult.onclick=()=>{clearReviewSession();rows=[];originalRows=[];editAllMode=false;reviewing=false;E.resultCard.classList.add('hidden');setCompareMode(false)};
E.copyBtn.onclick=async()=>{const t=[['表号','车号','时间','股道'],...rows.map(r=>[r.table_no,r.train_number,r.time,r.track_name])].map(x=>x.join('\t')).join('\n');try{await navigator.clipboard.writeText(t);status(E.status,'已复制，可粘贴到WPS或Excel。','success')}catch{status(E.status,'复制失败，请导出XLSX。','error')}};
E.csvBtn.onclick=exportCsv;
E.xlsxBtn.onclick=exportXlsx;
document.querySelectorAll('input[name="recognitionMode"]').forEach(input=>{input.checked=input.value===state.recognitionMode;input.addEventListener('change',()=>{if(!input.checked)return;state.setRecognitionMode(input.value);updateProviderHint();const message=input.value==='smart'?'已选择智能识别：豆包主识别，千问复核。':'已选择快速识别：仅使用豆包。';status(E.status,message,'success')})});
updateProviderHint();
E.workerUrl.value=state.base;
openConfigEditor();
authUI(!!state.token);
check();
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
