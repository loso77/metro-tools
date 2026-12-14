const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const lab = read('vehicle-query-lab-v016/vehicle-lab-v018.js');
const source = read('vehicle-query-lab-v016/index.html');

test('offline vehicle lab uses the same planner as train query',()=>{
  const train = read('train-query/index.html');
  const core = train.slice(train.indexOf('function chaseServiceSec('),train.indexOf('function chaseQuery('));
  assert.ok(core.length>1000 && lab.includes(core));
});

function fixture() {
  const day={date:'2026-12-13',base:{37:'031',38:'045'},adjustments:[]};
  const fields={vehicleAdjustTime:'12:00',vehicleAdjustTable:'38',vehicleAdjustNumber:'031',vehicleConflictResolution:'swap'};
  const ctx=vm.createContext({
    SERVICE_CUTOFF_HOUR:3,dayData:()=>day,selectedServiceDate:day.date,store:{days:{[day.date]:day}},
    $:k=>({value:fields[k]}),adjustmentConflict:null,saveStore(){},refreshVehicleOptions(){},
    renderManageStage(){},setManageStatus(msg,type){assert.equal(type,'success',msg);}
  });
  for (const name of ['formatTable','formatVehicle','timeToServiceSeconds','mappingAt','tableForVehicle',
                      'validateMapping','validateDayTimeline','saveAdjustment','describeAdjustment']) {
    const i=lab.indexOf('function '+name+'(');
    vm.runInContext(lab.slice(i,lab.indexOf('\n  }',i)+4),ctx);
  }
  ctx.saveAdjustment();
  return ctx;
}

test('swap takes effect at noon and persists after midnight',()=>{
  const ctx=fixture();
  for (const time of ['11:27:00','11:59:59','12:00:00','12:00:01','00:05:00']) {
    const map=ctx.mappingAt(ctx.selectedServiceDate,time);
    const before=time.startsWith('11:');
    assert.equal(ctx.tableForVehicle(map,'031'),before?'37':'38');
    assert.equal(ctx.tableForVehicle(map,'045'),before?'38':'37');
  }
});

test('lookup fixes the table at departure, then checks the meeting vehicle independently',()=>{
  const ctx=fixture();
  vm.runInContext(source.split('\n').find(line=>line.startsWith('const BUILTIN_WEEKEND =')),ctx);
  vm.runInContext('const DATA=BUILTIN_WEEKEND;',ctx);
  vm.runInContext(source.slice(source.indexOf('const DEPOTS ='),source.indexOf('function dispName(')),ctx);
  const start=source.indexOf('function toSec(');
  vm.runInContext(source.slice(start,source.indexOf('\n}',start)+2),ctx);
  vm.runInContext(lab.slice(lab.indexOf('function chaseServiceSec('),lab.indexOf('  let chasing =')),ctx);
  const sec=ctx.chaseServiceSec;
  const journeys=ctx.chaseJourneys();
  for (const [time,train,station,vehicle] of [['11:27:00','2076','八里桥','045'],['12:00:00','2079','高碑店','031']]) {
    const key=ctx.tableForVehicle(ctx.mappingAt(ctx.selectedServiceDate,time),'031');
    const target=ctx.chaseTargetRows(key);
    assert.equal(target.table,ctx.chaseTargetRows(train).table);
    const rows=[...target.rows].sort((a,b)=>sec(a.a)-sec(b.a));
    const plan=ctx.chaseFindPlan(rows,'古城',sec(time),2,journeys);
    assert.equal(plan.goal.s,station);
    assert.equal(ctx.mappingAt(ctx.selectedServiceDate,plan.goal.a)[key],vehicle);
  }
});
