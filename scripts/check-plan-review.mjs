import assert from 'node:assert/strict';
import {compareFinishes,quality} from '../dist/plan-review.mjs';
import {manpower} from '../dist/field-center.mjs';
import {calculate,day} from '../dist/schedule.mjs';

const start=day('2027-01-04');
const tasks=['Air','Pipe'].map((name,i)=>({id:name,name,mode:'Manual',manual:start,duration:2,
  deps:[],owners:[name],estimatedHours:16+i*8,progress:null}));
const model={start,tasks,weekend:[0,6],holidays:[]};
const plan=calculate(model);
assert.equal(quality([],start).score,null);
assert.equal(quality(plan.rows,start-1).score,100);
assert.equal(quality(plan.rows,start).failed,2);
const pin={rows:[{id:'Air',name:'Old',wbs:'1',end:start-1},{id:'Old',name:'Pipe',wbs:'3',end:start}]};
const results=compareFinishes(plan.rows,[pin]);
assert.deepEqual(results.map(x=>x.status),['Later','Added','Removed']);
assert.equal(results[0].delta,2);
const [pipe]=manpower(model,plan,start,1,8,'Pipe');
assert.equal(pipe.demand,12);
assert.equal(pipe.capacity,8);
assert.equal(pipe.over.length,1);
assert.equal(pipe.assignments.length,1);
assert.equal(manpower(model,plan,start,1,8)[0].demand,20);
console.log('Revision membership, health and resource filters passed');
