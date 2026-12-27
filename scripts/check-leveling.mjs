import assert from 'node:assert/strict';
import {day} from '../dist/schedule.mjs';
import {levelPlan} from '../dist/leveling.mjs';
const today=day('2026-12-18');
const task=(id,fields)=>({id,name:id,mode:'Auto',owners:['Site'],estimatedHours:8,duration:1,deps:[],...fields});
const high=task('A',{priority:'P0'}),low=task('B',{priority:'P4'});
const model={start:today,holidays:[{date:today+3}],weekend:[0,6],tasks:[high,low]};
const run=(tasks,extra={})=>levelPlan({...model,tasks,...extra},today,{keepFinish:false});
assert.equal(levelPlan(model,today).changed,false);
const p=run([high,low]);
assert.equal(p.before.total,8);
assert.equal(p.load.total,0);
assert.equal(p.tasks[1].levelStart,today+4);
assert.equal(p.tasks[1].mode,'Auto');
assert.equal(low.levelStart,undefined);
assert.equal(levelPlan({...model,tasks:p.tasks},today,{clear:true}).tasks[1].levelStart,undefined);
for(const patch of [{mode:'Manual',manual:today},{progress:.3},{duration:0}]){
  const fixed=run([high,{...low,...patch}]);
  assert.equal(fixed.tasks[1].levelStart,undefined);
}
assert.equal(run([high,low],{timeLogs:[{taskId:'B',hours:1}]}).tasks[1].levelStart,undefined);
assert.equal(run([high,low],{resources:{Site:{hoursPerDay:16}}}).changed,false);
const next=task('C',{owners:['QC'],deps:[{type:'FS',id:'B',lag:0}]});
const linked=run([high,low,next]);
assert.equal(linked.plan.index.get('C').start,today+5);
assert.equal(linked.changes.length,2);
assert.equal(run([high,low,{...next,progress:.2}]).plan.index.get('B').start,today);
assert.equal(run([high,low,{...next,mode:'Manual',manual:today+4}]).plan.index.get('B').start,today);
assert.equal(run([high,low,task('D',{mode:'Manual',manual:today+4})]).tasks[1].levelStart,today+5);
assert.equal(run([high,low],{start:today-1}).changed,false);
assert.equal(run([high,low],{resources:{Site:{hoursPerDay:4}}}).load.total,12);
assert.throws(()=>run([task('cycle',{deps:[{id:'cycle',lag:0}]})]));
assert.throws(()=>levelPlan(model,today,{count:0}));
const later={...model,start:today+14};
assert.equal(levelPlan(later,today).before.total,0);
const long=levelPlan(later,today,{count:28,keepFinish:false});
assert.equal(long.before.days[14].get('Site').hours,16);
assert.equal(long.load.days[14].get('Site').hours,8);
assert.equal(long.load.total,0);
assert.equal(levelPlan(model,today,{count:7}).load.days.length,7);
for(const key of ['actualStart','actualFinish']){
  const result=run([high,{...low,[key]:today}]);
  assert.equal(result.plan.index.get('B').start,today);
  assert.equal(result.plan.index.get('A').start,today+4);
}
console.log('Leveling checks passed');
