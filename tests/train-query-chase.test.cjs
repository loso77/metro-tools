// Run: node --test tests/train-query-chase.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../train-query/index.html'), 'utf8');
const ctx = vm.createContext({});
for (const name of ['BUILTIN_DATA', 'BUILTIN_WEEKEND']) {
  vm.runInContext(source.split('\n').find(line => new RegExp('^const ' + name + '\\s*=').test(line)), ctx);
}
vm.runInContext("let DATA; const DEPOTS=['四惠段二','土桥车辆段','古段'];", ctx);
for (const name of ['toSec', 'dispName', 'chaseServiceSec', 'chaseTimeText', 'chaseJourneys', 'chasePassengerStation', 'chaseTargetRows', 'chaseFindPlan', 'chaseVehicleState', 'chaseRunEnd', 'chaseTurnText']) {
  const start = source.indexOf('function ' + name + '(');
  vm.runInContext(source.slice(start, source.indexOf('\n}', start) + 2), ctx);
}
vm.runInContext('function isDepot(name) { return DEPOTS.includes(name); }', ctx);
const sec = ctx.chaseServiceSec;
const row = (s, a, c='1001', d='up', o='A', e='C', p=a) => ({ s,a,p,c,d,o,e });
const journey = rows => ({ table:'01', train:rows[0].c, rows });
const sorted = rows => [...rows].sort((a,b) => sec(a.a)-sec(b.a));
const solve = (goals, rides, start='10:00:00', safety=2, station='A') => ctx.chaseFindPlan(sorted(goals), station, sec(start), safety, rides.map(journey));

test('can stay at the origin without pretending to board or arrive before now', () => {
  const plan = solve([row('A','10:05:00')], []);
  assert.equal(plan.ride, null); assert.equal(plan.ownArrival, sec('10:00:00'));
});
test('later service beyond a short-turn first service is considered', () => {
  const plan = solve([row('C','10:11:00')], [
    [row('A','10:00:00'),row('B','10:04:00')],
    [row('A','10:02:00','1003'),row('C','10:08:00','1003')]
  ]);
  assert.equal(plan.goal.s,'C'); assert.equal(plan.ride.journey.train,'1003');
});
test('waiting after the ridden train terminates is allowed', () => {
  const plan = solve([row('B','10:15:00')], [[row('A','10:00:00'),row('B','10:05:00')]]);
  assert.equal(plan.lead,600);
});
test('missed departures, insufficient margins and backwards records cannot produce rides', () => {
  const rides=[[row('A','10:00:00'),row('B','10:05:00')]];
  assert.equal(solve([row('B','10:15:00')],rides,'10:00:01'),null);
  assert.equal(solve([row('B','10:06:59')],rides),null);
  assert.equal(solve([row('B','10:15:00')],[[row('A','10:01:00'),row('B','09:59:00')]]),null);
  assert(solve([row('B','10:07:00')],rides)); // exact safety boundary
});
test('rides end at depots and never meet at non-passenger locations', () => {
  assert.equal(solve([row('B','10:15:00')],[[row('A','10:00:00'),row('古段','10:02:00'),row('B','10:05:00')]]),null);
  assert.equal(solve([row('洞口','10:15:00')],[[row('A','10:00:00'),row('洞口','10:05:00')]]),null);
  assert.equal(solve([row('土桥28G','10:15:00')],[[row('A','10:00:00'),row('土桥28G','10:05:00')]]),null);
});
test('target lookup accepts padded tables and refuses ambiguous train numbers', () => {
  vm.runInContext('DATA=BUILTIN_WEEKEND',ctx);
  assert.equal(ctx.chaseTargetRows('037').table,'37');
  assert.equal(ctx.chaseTargetRows('2076').table,'37');
  ctx.fixture={'01':[row('A','10:00:00')],'02':[row('B','10:05:00')]};
  vm.runInContext('DATA=fixture',ctx);
  assert.match(ctx.chaseTargetRows('1001').error,/多个表号/);
});
test('chronological runs are separated by direction and route as well as train number', () => {
  ctx.fixture = { '01':[row('B','10:05:00'),row('A','10:00:00'),row('B','10:07:00','1001','down','B','A'),row('A','10:12:00','1001','down','B','A')] };
  vm.runInContext('DATA=fixture',ctx);
  const runs=ctx.chaseJourneys(); assert.equal(runs.length,2);
  assert.equal(runs[0].rows[0].s,'A'); assert.equal(runs[1].rows[0].d,'down');
});
test('midnight continuity and next-day display preserve seconds', () => {
  const plan=solve([row('B','00:08:25')],[[row('A','23:58:00'),row('B','00:04:00')]],'23:57:00');
  assert.equal(plan.lead,265); assert.equal(ctx.chaseTimeText(plan.targetArrival),'次日 00:08:25');
});
test('position distinguishes station, interval, turnback and depot', () => {
  const rows=sorted([row('A','10:00:00','1001','up','A','B','10:00:30'),row('B','10:05:00','1001','up','A','B','10:05:30'),row('B','10:10:00','1002','down','B','A','10:10:30')]);
  assert.match(ctx.chaseVehicleState(rows,sec('10:00:20')).text,/停靠上行A/);
  assert.match(ctx.chaseVehicleState(rows,sec('10:01:00')).text,/从上行A驶向B/);
  assert.match(ctx.chaseVehicleState(rows,sec('10:07:00')).text,/等待接续车次（折返）/);
  const depotRows=sorted([row('古段','05:00:00','1001','up','古段','B','05:01:00'),row('B','05:10:00'),row('土桥车辆段','06:00:00','1002','down','B','土桥车辆段')]);
  const before=ctx.chaseVehicleState(depotRows,sec('05:00:30'));
  assert(before.atDepot); assert.match(before.text,/计划05:01:00出库/);
  assert.match(ctx.chaseVehicleState(depotRows,sec('07:00:00')).text,/今日无后续出库记录/);
});

// Independent direct enumeration, without the optimized per-station index or pruning.
function reference(goals, station, start, margin, runs) {
  const reachable = new Map([[station,start]]);
  for(const run of runs)for(let i=0;i<run.rows.length-1;i++) {
    const board=run.rows[i]; if(board.s!==station || sec(board.p)<start)continue;
    let depart=sec(board.p);
    for(let j=i+1;j<run.rows.length;j++) {
      const stop=run.rows[j], arrive=sec(stop.a), leave=sec(stop.p);
      if(arrive<depart || leave<arrive || (/车辆段|段一|段二|古段|28G/.test(stop.s)))break;
      depart=leave;
      if(stop.s==='洞口')continue;
      if(!reachable.has(stop.s) || arrive<reachable.get(stop.s))reachable.set(stop.s,arrive);
    }
  }
  const options=[];
  for(const goal of goals) {
    if(/车辆段|段一|段二|古段|洞口|28G/.test(goal.s))continue;
    const meet=sec(goal.a), ready=reachable.get(goal.s);
    if(ready!==undefined && ready+(goal.s===station?0:margin*60)<=meet)options.push({time:meet,stay:goal.s===station});
  }
  options.sort((a,b)=>a.time-b.time || Number(b.stay)-Number(a.stay));
  return options[0] || null;
}
test('both built-in diagrams: timetable integrity and 240 independent exhaustive comparisons', () => {
  let checked=0, records=0;
  for(const diagram of ['BUILTIN_DATA','BUILTIN_WEEKEND']) {
    const data=vm.runInContext('DATA='+diagram+'; DATA',ctx);
    const runs=ctx.chaseJourneys();
    for(const rows of Object.values(data))for(const r of rows) {
      assert(Number.isFinite(sec(r.a))); assert(sec(r.p)>=sec(r.a)); records++;
    }
    const tables=Object.keys(data), stations=['古城','大望路','八里桥','四惠','环球度假区'];
    for(let i=0;i<120;i++) {
      const target=sorted(data[tables[(i*17)%tables.length]]), station=stations[i%stations.length];
      const start=sec(String([5,8,11,16,22,0][i%6]).padStart(2,'0')+':'+String((i*13)%60).padStart(2,'0')+':17');
      const margin=[2,4,6,8,30][Math.floor(i/6)%5];
      const actual=ctx.chaseFindPlan(target,station,start,margin,runs), expected=reference(target,station,start,margin,runs);
      assert.equal(actual ? actual.targetArrival : null,expected ? expected.time : null);
      if(actual) {
        assert(actual.ownArrival>=start); assert(actual.lead>=(actual.ride?margin*60:0));
        assert.equal(actual.own.s,actual.goal.s);
        assert.equal(!actual.ride,expected.stay);
        if(actual.ride)assert(actual.ride.depart>=start);
      }
      checked++;
    }
  }
  console.log('Checked '+records+' timetable rows and '+checked+' exhaustive comparisons');
});
test('original screenshot: correct current direction and actual turnback meet', () => {
  const rows=sorted(vm.runInContext('DATA=BUILTIN_WEEKEND; DATA["37"]',ctx));
  const start=sec('11:27:00'), state=ctx.chaseVehicleState(rows,start);
  assert.match(state.text,/停靠上行大望路（2076次）/);
  const plan=ctx.chaseFindPlan(rows,'古城',start,2,ctx.chaseJourneys());
  assert.equal(plan.goal.s,'八里桥'); assert.equal(plan.goal.c,'1108');
  assert.equal(plan.ride.journey.train,'2085'); assert.equal(plan.ride.board.p,'11:27:50');
  assert.equal(plan.own.a,'12:33:18'); assert.equal(plan.goal.a,'12:37:45'); assert.equal(plan.lead,267);
  assert.match(ctx.chaseTurnText(rows,start,plan.targetArrival),/在环球度假区折返为下行1108次/);
  assert.equal(ctx.chaseTurnText(rows,sec('12:25:00'),plan.targetArrival),'');
});
test('all inline scripts still parse', () => {
  for(const match of source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g))new vm.Script(match[1]);
});
test('page integration: riding, staying, empty target and failed validation', () => {
  const ids=['chaseStation','chaseTarget','chaseHour','chaseMinute','safetyCustom','result','hint'];
  const nodes=Object.fromEntries(ids.map(id=>[id,{value:'',innerHTML:'',style:{}}]));
  Object.assign(ctx,{
    document:{getElementById:id=>nodes[id],querySelector:()=>({dataset:{minutes:'2'}})},
    setQueryPageMessage(){},showResultPage(){}
  });
  const start=source.indexOf('function chaseQuery(');
  vm.runInContext(source.slice(start,source.indexOf('\n}',start)+2),ctx);
  nodes.chaseStation.value='古城';nodes.chaseTarget.value='37';nodes.chaseHour.value='11';nodes.chaseMinute.value='27';
  vm.runInContext('DATA=BUILTIN_WEEKEND;chaseQuery()',ctx);
  assert.match(nodes.result.innerHTML,/停靠上行大望路（2076次）/);
  assert.match(nodes.result.innerHTML,/12:33:18/);assert.match(nodes.result.innerHTML,/提前4分27秒/);
  ctx.document.querySelector=()=>({dataset:{minutes:'8'}});
  nodes.chaseStation.value='四惠';nodes.chaseTarget.value='1803';nodes.chaseHour.value='14';nodes.chaseMinute.value='20';
  vm.runInContext('DATA=BUILTIN_DATA;chaseQuery()',ctx);
  assert.match(nodes.result.innerHTML,/四惠.*原站等候/);
  assert.match(nodes.result.innerHTML,/14:27:05/);
  assert.match(nodes.result.innerHTML,/1185次/);
  assert.match(nodes.result.innerHTML,/原站等候7分5秒/);
  assert.doesNotMatch(nodes.result.innerHTML,/满足8分钟|乘坐下行|15:27:58/);
  nodes.chaseStation.value='五棵松';nodes.chaseTarget.value='31';nodes.chaseHour.value='16';nodes.chaseMinute.value='02';
  ctx.document.querySelector=()=>({dataset:{minutes:'2'}});
  vm.runInContext('chaseQuery()',ctx);
  assert.match(nodes.result.innerHTML,/表号 31 · 1245次 · 苹果园折返/);
  nodes.chaseStation.value='四惠';nodes.chaseHour.value='22';nodes.chaseMinute.value='39';
  vm.runInContext('chaseQuery()',ctx);
  assert.match(nodes.result.innerHTML,/2321次 · <strong class="chase-depot">四惠车辆段回库<\/strong>/);
  ctx.fixture={'01':[row('A','10:05:00')]};vm.runInContext('DATA=fixture',ctx);
  nodes.chaseStation.value='A';nodes.chaseTarget.value='01';nodes.chaseHour.value='10';nodes.chaseMinute.value='00';
  vm.runInContext('chaseQuery()',ctx);assert.match(nodes.result.innerHTML,/原站等候/);assert(!nodes.result.innerHTML.includes('undefined'));assert(!nodes.result.innerHTML.includes('下车'));
  nodes.chaseStation.value='';vm.runInContext('chaseQuery()',ctx);assert.match(nodes.result.innerHTML,/请选择所在车站/);assert.equal(ctx.hasActiveQuery,false);
  nodes.chaseStation.value='A';nodes.chaseHour.value='';nodes.chaseMinute.value='05';vm.runInContext('chaseQuery()',ctx);assert.match(nodes.result.innerHTML,/请先选择小时/);
  nodes.chaseHour.value='10';ctx.fixture={'01':[]};vm.runInContext('DATA=fixture;chaseQuery()',ctx);assert.match(nodes.result.innerHTML,/暂无运行记录/);
});

test('missing weekend table 16 reports under chase target and never leaks across modes', () => {
  const ids=['queryPageMessage','chasePageMessage','chaseStationMessage','chaseTargetMessage','chaseStation','chaseTarget','chaseHour','chaseMinute','safetyCustom','result','hint','featureQuery','featureChase','queryControls','chaseControls'];
  const nodes=Object.fromEntries(ids.map(id=>[id,{value:'',textContent:'',innerHTML:'',style:{},classList:{toggle(name,value){this[name]=value;}}}]));
  nodes.chaseStation.value='军事博物馆';nodes.chaseTarget.value='16';
  const context=vm.createContext({
    document:{getElementById:id=>nodes[id],querySelector:selector=>selector.includes('safetyChips')?{dataset:{minutes:'2'}}:null},
    featureMode:'chase',resultViewMode:'paged',DATA:{'37':[]},showQueryPage(){}
  });
  for(const name of ['setQueryPageMessage','setFeatureMode','chaseTargetRows','chaseQuery']) {
    const start=source.indexOf('function '+name+'(');
    vm.runInContext(source.slice(start,source.indexOf('\n}',start)+2),context);
  }
  vm.runInContext('chaseQuery()',context);
  assert.match(nodes.chaseTargetMessage.textContent,/未找到“16”对应的表号或车次/);
  assert.equal(nodes.chaseTargetMessage.classList.visible,true);
  assert.equal(nodes.queryPageMessage.textContent,'');
  vm.runInContext("setFeatureMode('query')",context);
  assert.equal(nodes.queryPageMessage.textContent,'');assert.equal(nodes.chaseTargetMessage.textContent,'');assert.equal(nodes.result.innerHTML,'');
  vm.runInContext("setQueryPageMessage('未找到表号16')",context);
  assert.equal(nodes.chaseTargetMessage.textContent,'');
  vm.runInContext("setFeatureMode('chase')",context);
  assert.equal(nodes.queryPageMessage.textContent,'');assert.equal(nodes.chaseTargetMessage.textContent,'');
});
