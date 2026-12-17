import assert from 'node:assert/strict';
import {calculate,day,durationForWorkDays} from '../dist/schedule.mjs';
import {criticalPath} from '../dist/critical-path.mjs';
import {laborSummary} from '../dist/labor-report.mjs';
import {levelPlan} from '../dist/leveling.mjs';
const fri=day('2026-12-18');
const task=(id,props={})=>({id,name:id,owners:['Site'],estimatedHours:8,duration:1,mode:'Auto',deps:[],...props});
const A=task('A',{priority:'P0'}),B=task('B',{calendarId:'site',deps:[{type:'FS',id:'A',lag:0}]});
const model={start:fri,weekend:[0,6],holidays:[{date:fri+3}],calendars:[
  {id:'site',weekend:[0],dates:[fri+4]},
  {id:'seven',weekend:[],dates:[],inherit:false}
],tasks:[A,B]};
const p=calculate(model);
assert.equal(p.rows[1].start,fri+1);
assert.equal(durationForWorkDays(p.rows[1],p.calendar,2),5);
const sat=laborSummary(model,p,fri+1,fri+1).groups[0];
assert.equal(sat.allocated,8);
assert.equal(sat.capacity,8);
const plan=t=>calculate({...model,tasks:[A,t]});
assert.equal(plan({...B,startFloor:fri+2}).rows[1].start,fri+5);
assert.equal(plan({...B,calendarId:'seven',startFloor:fri+3}).rows[1].start,fri+3);
const manual=plan({...B,mode:'Manual',manual:fri+2,startFloor:fri+3});
assert.equal(manual.rows[1].start,fri+2);
assert.equal(manual.rows[1].issues.length,2);
const missed=plan({...B,finishLimit:fri});
assert.equal(missed.rows[1].end,fri+1);
assert.ok(missed.rows[1].issues.length);
const path=criticalPath(missed.rows,missed.calendar);
assert.equal(path.float.get('B').work,-1);
assert.equal(path.float.get('A').work,-1);
const leveled=levelPlan({...model,tasks:[A,task('C',{calendarId:'site',priority:'P4'})]},fri,{keepFinish:false});
assert.equal(leveled.plan.rows[1].start,fri+1);
assert.equal(leveled.load.total,0);
assert.equal(plan({...B,calendarId:null}).rows[1].start,fri+4);
console.log('Calendar and constraint checks passed');
