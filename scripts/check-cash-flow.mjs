import assert from 'node:assert/strict';
import {day} from '../dist/schedule.mjs';
import {summarize} from '../dist/cash-flow.mjs';
const jan=day('2026-01-15'),feb=day('2026-02-21'),mar=day('2026-03-15');
const entries=[
  {task:'A',kind:'budget',date:jan,cents:500000,category:'Materials'},
  {task:'A',kind:'expense',date:jan,cents:100000,paid:feb,category:'Materials'},
  {task:'A',kind:'payment',date:feb,cents:50000,paid:mar,category:'Labor'},
  {task:'B',kind:'receipt',date:feb,cents:175000,paid:mar,category:'Client'},
  {task:'B',kind:'receipt',date:feb,cents:50000,category:'Client'},
  {task:'B',kind:'expense',date:feb,cents:10000,due:mar,category:'Other'}
];
const logs=[{date:jan,taskId:'A',hours:2.5,rate:200},{date:mar+1,taskId:'A',hours:1,rate:500}];
const r=summarize(entries,logs,mar);
assert.deepEqual(r.total,{budget:500000,cost:160000,inflow:175000,outflow:150000,dueIn:50000,dueOut:10000});
assert.equal(r.tasks.get('A').cost,150000);
assert.equal(r.cats.get('Labor').cost,50000);
assert.equal(r.overdue,1);
assert.deepEqual(r.series.map(m=>m.running),[0,-100000,25000]);
assert.deepEqual(r.series.map(m=>m.forecast),[0,-50000,65000]);
assert.equal(summarize([],[],mar).series.length,0);
assert.equal(summarize([],[{date:jan,taskId:'A',hours:.5,rate:10.01}],mar).total.cost,501);
console.log('Cash and cost checks passed');