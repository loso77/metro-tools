'use strict';
const DailyCore=(()=>{
  const validNo=v=>/^\d{3}$/.test(v)&&v!=='000';
  const track=v=>/^(?:[1-9]|1\d|20)[AC]$/.test(v);
  const time=v=>/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(v);
  const slot=v=>String(v||'').toUpperCase().replace(/^([AC])(\d{1,2})$/,'$2$1').replace(/^0(?=\d)/,'');
  const order=r=>r.state==='库'?'0':r.state==='回'?'1'+(r.time<'12'?'1':'0')+r.time:'2';
  function parse(s){
    const warnings=[...s.warnings], cars=new Map(), positions=new Map(), returns=[], adjustments=new Map();
    const repair=new Set((s.maintenance||[]).filter(validNo)), leaving=new Set(s.out), incoming=new Set();
    const moved=new Set(s.moves.map(x=>x.trim().split(/\s+/)[0]));
    for(const line of s.incoming||[]){
      const [no,k]=line.trim().split(/\s+/);
      if(validNo(no)){incoming.add(no);if(track(slot(k)))adjustments.set(no,slot(k))}
    }
    function car(no){
      if(!cars.has(no))cars.set(no,{no,track:'',time:'',state:'库',marks:'',note:''});
      return cars.get(no);
    }
    for(const [side,col] of [['A',s.east],['C',s.west]]){
      if(col.length!==20){warnings.push(side+'区股道数量异常，请逐道检查');continue}
      col.forEach((cell,i)=>{
        const key=(i+1)+side;
        if(['-','检测车',''].includes(cell.trim()))return;
        const cleaned=cell.replace(/(\d{3})\s*走/g,(_,no)=>{leaving.add(no);return no});
        const annotated=cleaned.trim().match(/^(\d{3})\s*\/?\s*([平全预夜万])$/);
        if(annotated?.[2]==='万')repair.add(annotated[1]);
        if(annotated && validNo(annotated[1]) && '平全'.includes(annotated[2])){
          car(annotated[1]).marks=annotated[2];
        }
        for(const v of annotated?[annotated[1]]:cleaned.split('/')){
          const no=v.trim();
          if(!validNo(no)){warnings.push(key+' 车号不清 '+no);continue}
          const r=car(no);
          if(r.track)warnings.push(no+' 多处出现 '+r.track+'、'+key);
          r.track=key;
          positions.set(key,[...(positions.get(key)||[]),no]);
        }
      });
    }
    for(const line of s.returns){
      const [no,k,t]=line.trim().split(/\s+/);
      returns.push({no,k:slot(k),t});
    }
    let incomplete=Number(s.count)!==returns.length||returns.some(x=>!time(x.t));
    if(incomplete)warnings.push('左表行数或内容不完整，请核实所有已在库车辆');
    for(const line of [...s.changes,...s.moves]){
      const [v,...route]=line.trim().split(/\s+/);
      const k=route.join('').split(/[-→—]+/).pop();
      if(validNo(v)&&track(slot(k)))adjustments.set(v,slot(k));
      else warnings.push('核对修改 '+line);
    }
    const seen=new Set();
    for(let {no,k,t} of returns){
      if(!validNo(no)){
        const candidates=(positions.get(k)||[]).filter(v=>!incoming.has(v)&&!leaving.has(v)&&!repair.has(v)&&!s.extra.includes(v)&&!returns.some(x=>x.no===v));
        if(candidates.length!==1){incomplete=true;warnings.push('回库车号待补 '+k+' '+t);continue}
        no=candidates[0];warnings.push(k+' 按股道推测为 '+no+'，请确认');
      }
      const r=car(no);
      if(seen.has(no)){warnings.push(no+' 重复回库 '+k+' '+t);continue}
      seen.add(no);
      if(!r.track&&!adjustments.has(no))warnings.push(no+' 中表未找到，请核对 '+k);
      if(r.track&&r.track!==k&&!adjustments.has(no))warnings.push(no+' 左表 '+k+'，中表 '+r.track);
      if(track(k))r.track=k;
      r.state='回';r.time=t||'';
    }
    for(const [v,k] of adjustments){const r=car(v);r.track=k;r.note='已调整'}
    const header=(s.headerMarks||[]).map(x=>x.replace(/\s/g,''));
    const authoritative=new Set(['平','全'].filter(tag=>(s.headerComplete||[]).includes(tag)&&
      header.some(m=>m.endsWith(tag))&&header.filter(m=>m.endsWith(tag)).every(m=>validNo(m.slice(0,-1))&&cars.has(m.slice(0,-1)))));
    for(const r of cars.values())for(const tag of authoritative)r.marks=r.marks.replace(tag,'');
    for(const m of [...s.marks,...header]){
      if(/^\d{3}\s*万$/.test(m)){repair.add(m.slice(0,3));continue}
      const v=m.slice(0,3),tag=m.slice(3).trim();
      if(validNo(v)&&['预','夜'].includes(tag))continue;
      if(!validNo(v)||!['平','全'].includes(tag)){warnings.push('专项标记不清 '+m);continue}
      if(authoritative.has(tag)&&!header.includes(v+tag))continue;
      const r=car(v);if(!r.marks.includes(tag))r.marks+=tag;
    }
    for(const no of incoming)if(!seen.has(no))car(no).state='转';
    for(const no of [...new Set([...s.extra,...leaving])]){
      if(!validNo(no)){warnings.push('核对加开车 '+no);continue}
      const r=car(no);
      const replacement=returns.some(x=>x.no!==no&&validNo(x.no)&&cars.get(x.no)?.track===r.track&&track(r.track));
      if(!leaving.has(no)&&(incoming.has(no)||repair.has(no)||moved.has(no)&&!s.extraEvidence?.some(x=>x.trim().startsWith(no))))continue;
      if(leaving.has(no)||(!seen.has(no)&&replacement&&!adjustments.has(no)&&positions.get(r.track)?.some(v=>v!==no&&seen.has(v)))){
        r.state='出';r.note='不回库';
        if(seen.has(no))warnings.push(no+' 同时标注回库和不回库');
      }else if(!seen.has(no))r.state='加';
    }
    for(const no of repair)if(cars.has(no)&&!leaving.has(no))car(no).state='修';
    if(incomplete)for(const r of cars.values())if(r.state==='库')r.state='疑';
    return {rows:[...cars.values()],warnings};
  }
  function check(rows){
    const issues=[],nos=new Set(),tracks=new Set();
    for(const r of rows){
      if(!validNo(r.no)||nos.has(r.no))issues.push('车号异常或重复 '+r.no);
      nos.add(r.no);
      if(r.state==='出')continue;
      if(!track(r.track)||tracks.has(r.track))issues.push(r.no+' 股道缺失或重复 '+r.track);
      tracks.add(r.track);
      if(r.state==='疑'||(r.state==='回'&&!time(r.time)))issues.push(r.no+' 回库状态或时间待核对');
    }
    return issues;
  }
  function merge(s,q,smart,provider='doubao'){
    const a=parse(s);
    if(!smart)return a;
    if(!q){if(provider!=='qwen')a.warnings.push('千问未完成复核，请人工核对');return a}
    const b=parse(q);
    // Only fill missing fields when independent identifiers agree.
    for(const r of a.rows){
      const v=b.rows.find(x=>x.no===r.no);
      if(!v||r.state!=='回'||v.state!=='回'||!track(v.track)||!time(v.time))continue;
      if(b.rows.some(x=>x!==v&&x.state!=='出'&&x.track===v.track))continue;
      if(!time(r.time)&&r.track===v.track)r.time=v.time;
      if(!track(r.track)&&r.time===v.time&&!a.rows.some(x=>x.track===v.track))r.track=v.track;
    }
    a.warnings.push(...b.warnings.map(x=>'千问 '+x));
    for(const side of [a,b]){
      const other=side===a?b:a;
      for(const r of side.rows){
        const v=other.rows.find(x=>x.no===r.no);
        if(!v)a.warnings.push((side===a?'仅豆包 ':'仅千问 ')+r.no+' '+r.track+' '+r.state+' '+r.time+' '+r.marks);
        else if(side===a&&['track','time','state','marks'].some(k=>r[k]!==v[k]))a.warnings.push('千问读为 '+v.no+' '+v.track+' '+v.state+' '+v.time+' '+v.marks+'，请核对');
      }
    }
    return a;
  }
  function group(rows,roster,team){
    const list=rows.filter(r=>r.state!=='出').sort((a,b)=>order(a).localeCompare(order(b)));
    return {main:list.filter(r=>r.state!=='修'&&roster[r.no]?.trim().replace(/（新车）$/,'').replace(/^\S+\s+/,'').trim()===team),
      flat:list.filter(r=>r.marks.includes('平')),full:list.filter(r=>r.marks.includes('全')),unknown:list.filter(r=>!roster[r.no])};
  }
  return {merge,check,group};
})();
if(typeof module!=='undefined')module.exports=DailyCore;
