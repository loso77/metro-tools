const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs');
const {merge,group,check}=require('../group-query/daily-core.js');
function sample(){
  const east=Array(20).fill('-'),west=east.slice();
  east[15]='014';east[7]='006';west[2]='102';west[1]='101';west[17]='110';east[12]='018';east[16]='012';west[16]='010';west[19]='检测车';
  return {east,west,returns:['006 8A 22:34:37','101 2C 00:13:30','102 3C 23:59:30','018 13A 20:36:07','010 17C 22:00:37'],count:5,marks:['110平','010平','018全','012全','018全'],moves:['110 18C'],changes:[],extra:[],out:[],warnings:[]}
}
const html=fs.readFileSync(__dirname+'/../group-query/index.html','utf8');
const roster=JSON.parse(html.split('const INITIAL_DATA = ')[1].split(';')[0]);
const ids=rows=>rows.map(x=>x.no);
test('跨段乙班、跨午夜、专项去重与名单实时更新',()=>{
 const s=sample(),{rows,warnings}=merge(s,s,true);
 assert.deepEqual(warnings,[]);assert.deepEqual(check(rows),[]);
 const db={...roster},g=group(rows,db,'乙班');
 assert.deepEqual(ids(g.main),['014','006','102','101']);
 assert.deepEqual(ids(g.flat),['110','010']);assert.equal(g.full.length,2);
 assert(ids(group(rows,db,'丁班').main).includes('018'));
 delete db['006'];db['014']='古城 乙班';db['018']='四惠 乙班';
 assert.deepEqual(ids(group(rows,db,'乙班').main),['014','018','102','101']);
});
test('加开082不回库排除所有清单，040与034待定',()=>{
 let s=sample();s.west[1]='034';s.west[13]='082/099';s.west[18]='040';
 s.extra=['040','034','082'];s.returns[1]='099 14C 00:34:30';s.marks.push('082全','082平');
 const a=merge(s,null,false),g=group(a.rows,{'082':'四惠 乙班','099':'四惠 乙班'},'乙班');
 assert.deepEqual(ids(g.main),['099']);assert(!ids(g.flat.concat(g.full)).includes('082'));
 assert.equal(a.rows.filter(r=>r.state==='加').length,2);assert.deepEqual(check(a.rows),[]);
});
test('红笔三车轮换与调车最终位置',()=>{
 let s=sample();s.west[3]='001';s.west[6]='059';s.east[1]='102';s.west[2]='-';
 s.returns.push('001 4C 22:34:37','059 7C 23:40:42');s.returns[2]='102 2A 23:59:30';s.count=7;
 s.changes=['001 7C','059 2A','102 4C'];s.moves=['005 1A'];
 const a=merge(s);assert.deepEqual(check(a.rows),[]);
 for(const v of [...s.changes,...s.moves])assert(a.rows.some(r=>r.no+' '+r.track===v));
});
test('漏行不直接判为已在库，异常时间和重道阻止保存',()=>{
 let s=sample();s.returns.pop();const a=merge(s);
 assert(check(a.rows).length);assert(!a.rows.some(r=>r.state==='库'));
 s=sample();s.returns[1]='101 2C 00:67:00';s.moves=['110 8A'];assert(check(merge(s).rows).length>=2);
});
test('千问失败、两模型冲突和模糊车号提示核实',()=>{
 const s=sample(),q=sample();q.returns[0]='006 8A 22:34:38';
 assert(merge(s,q,true).warnings.length);assert(merge(s,null,true).warnings.length);
 s.returns[0]='? 8A 22:34:37';assert(merge(s).warnings.some(x=>x.includes('006')));
});
test('日检脚本与页面引用一致，原有内联脚本可解析',()=>{
 const js=fs.readFileSync(__dirname+'/../group-query/daily.js','utf8');
 for(const [,id] of js.matchAll(/(?:\$|click)\('([^']+)'/g))assert(html.includes('id="'+id+'"'),id);
 for(const [,code] of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(code);
 new Function(js)
});
test('四惠夜班表保留各段同班车辆，078 东区16道已在库',()=>{
 const s=sample();
 s.east='005 102 026 022 - 018 002 015 013 084 028 111 101 090 110 078 104 010 112 -'.split(' ');
 s.west='091 067 070 059 004 058 060 069 024 085 076 039 083 095 082 006 030 012 021 检测车'.split(' ');
 s.returns=['090 14A 20:25:37','030 17C 21:25:07','004 5C 21:38:07'];
 s.count=3;s.marks=['030平','012平','026全','022全'];s.moves=[];
 const {rows}=merge(s);
 const g=group(rows,roster,'丁班');
 assert.deepEqual(ids(g.main).sort(),['004','015','018','028','030','078','090','091']);
 assert.equal(g.main.find(r=>r.no==='078').track,'16A');
 assert.equal(g.main.find(r=>r.no==='078').state,'库');
 const db={...roster,'012':'古城 丁班','028':'四惠 甲班'};
 assert.deepEqual(ids(group(rows,db,'丁班').main).sort(),['004','012','015','018','030','078','090','091']);
});
test('千问单独成功时只显示真实的备用识别提示',()=>{
 const s=sample();s.warnings=['仅使用千问，请核对'];
 assert.deepEqual(merge(s,null,true,'qwen').warnings,s.warnings);
});
test('股道内的平全标记与备注不会产生虚假的车号警告',()=>{
 const s=sample();
 s.east[12]='018/全';s.west[16]='010平';s.marks=['004预','070夜','018全'];
 const a=merge(s,null,false);
 assert.deepEqual(a.warnings,[]);
 assert.equal(a.rows.find(r=>r.no==='018').marks,'全');
 assert.equal(a.rows.find(r=>r.no==='010').marks,'平');
 s.east[12]='???/全';
 assert.ok(merge(s,null,false).warnings.some(w=>w.includes('车号不清')));
});
test('清单只展示三类车辆，切换班组不影响专项，修改区独立',()=>{
 const source=fs.readFileSync(__dirname+'/../group-query/daily.js','utf8');
 const ui={},$=id=>ui[id]??={};
 const record={rows:[
  {no:'018',track:'6A',state:'库',marks:'',note:'已调整'},
  {no:'026',track:'3A',state:'回',time:'21:11:07',marks:'全'},
  {no:'012',track:'18C',state:'回',time:'20:15:07',marks:'平'},
  {no:'028',track:'11A',state:'库',marks:''}
 ],warnings:['车号不清']};
 const ctx={record,DailyCore:{group,check},$,click:(id,f)=>$(id).onclick=f,esc:String,team:'丁班',draft:true,states:{库:'已在库'}};
 require('node:vm').runInNewContext(source.slice(source.indexOf('function pos('),source.indexOf('function addRow(')),ctx);
 const db={'018':'古城 丁班','026':'四惠 乙班','012':'土桥 甲班'};
 ctx.editing(false);ctx.render(db);
 assert.equal($('reviewDaily').hidden,true);
 assert.equal($('saveDaily').hidden,false);
 assert.match($('report').innerHTML,/丁班日检车辆.*018.*东区6道.*已在库.*全整车.*026.*21:11:07.*查空调车.*012.*20:15:07/);
 assert.doesNotMatch($('report').innerHTML,/028|已调整|提示|未保存|车号不清|未分配/);
 ctx.team='乙班';ctx.render(db);
 assert.match($('report').innerHTML,/乙班日检车辆.*026.*全整车.*026.*查空调车.*012/);
 assert.doesNotMatch($('report').innerHTML,/018/);
 $('editDaily').onclick();assert.equal($('dailyLists').hidden,true);
 assert.equal($('reviewDaily').hidden,false);
 $('editDaily').onclick();assert.equal($('dailyLists').hidden,false);
});
test('修改区和保存弹窗不展示模型提示，仅保存失败时显示数据校验',()=>{
 const js=fs.readFileSync(__dirname+'/../group-query/daily.js','utf8');
 assert.doesNotMatch(html,/id="warnings"|id="recognitionSource"/);
 assert.doesNotMatch(js,/record\.warnings|record\.source|有待核对项|提示人工核对/);
 const save=js.slice(js.indexOf("click('saveDaily'"),js.indexOf("click('returnDaily'"));
 assert.match(save,/DailyCore\.check\(record.rows\)/);
 assert.match(save,/issues\.join/);
});
