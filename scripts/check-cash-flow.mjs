import assert from 'node:assert/strict';
import {day} from '../dist/schedule.mjs';
import {summarize,projectForecast} from '../dist/cash-flow.mjs';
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
const f=projectForecast(r,mar,800000,400000);
assert.equal(f.estimate,560000);
assert.equal(f.profit,240000);
assert.equal(f.margin,30);
assert.equal(f.variance,-60000);
assert.deepEqual(f.flow,[{month:'2026-03',incoming:50000,outgoing:10000,balance:65000}]);
const loss=projectForecast(summarize([{kind:'payment',date:feb,cents:12000},{kind:'receipt',date:mar,cents:20000}],[],jan),jan,0,100);
assert.equal(loss.margin,null);
assert.equal(loss.profit,-100);
assert.equal(loss.variance,null);
assert.equal(loss.gap,12000);
assert.equal(loss.when,'2026-02');
assert.throws(()=>projectForecast(r,mar,-1,0));
console.log('Cash and cost checks passed');
