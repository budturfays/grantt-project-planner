import assert from 'node:assert/strict';
import {calculate,day,iso,linkedStart} from '../dist/schedule.mjs';
import {criticalPath} from '../dist/critical-path.mjs';
import {reviewPlan} from '../dist/project-controls.mjs';
const start=day('2026-12-18');
const task=(id,prev)=>({id,name:id,mode:'Auto',duration:1,deps:prev?[{id:prev,type:'FS',lag:0}]:[]});
const model={start,weekend:[0,6],holidays:[{date:start+3}],tasks:[task('A'),task('B','A'),task('C')]};
Object.assign(model.tasks[0],{owners:['Team A'],estimatedHours:6,progress:.5});
Object.assign(model.tasks[2],{owners:['Team A'],estimatedHours:4});
model.timeLogs=[{date:start,person:'Team A',hours:2,rate:100},{date:start+1,person:'Team A',hours:2,rate:100}];
const p=calculate(model),c=criticalPath(p.rows,p.calendar);
assert.equal(iso(p.rows[1].start),'2026-12-22');
assert.deepEqual([...c.tasks],['A','B']);
assert.equal(c.float.get('C').work,1);
const d=reviewPlan(model,p,c,start);
assert.equal(d.days[0].overload.length,1);
assert.equal(d.days[0].hours,10);
assert.equal(d.days[1].hours,0);
assert.equal(d.days[0].overload[0].options,'2026-12-22 (2 h)');
assert.equal(d.actual,200);
assert.equal(d.earned,3);
assert.equal(d.planned,10);
assert.equal(d.near.length,1);
for(const [type,lag,delta] of [['FS',0,4],['SS',0,0],['FF',0,-1],['SF',0,-1],['FS',-1,0],['SS',1,4]]){
  assert.equal(linkedStart({type,lag},p.rows[0],2,p.calendar),start+delta);
}
assert.equal(linkedStart({lag:0},p.rows[0],2,p.calendar),start);
assert.equal(linkedStart({type:'FS',unit:'calendar',lag:0},p.rows[0],2,p.calendar),start+1);
const cycle=calculate({...model,tasks:[task('X','Y'),task('Y','X')]});
assert.ok(cycle.rows.every(r=>r.cycle));
const manual=calculate({...model,tasks:[task('A'),{...task('B','A'),mode:'Manual',manual:start}]});
assert.ok(manual.rows[1].issues.length);
for(const n of [700,10000]){
  const tasks=Array.from({length:n},(_,i)=>task(String(i),i?String(i-1):null));
  const t=performance.now();
  const plan=calculate({...model,tasks});
  const path=criticalPath(plan.rows,plan.calendar);
  assert.equal(path.tasks.size,n);
  console.log(n,'tasks, calculate + CPM',Math.round(performance.now()-t),'ms');
}
