import assert from 'node:assert/strict';
import {snapshot,conflicts} from '../dist/portfolio.mjs';
import {day} from '../dist/schedule.mjs';

const start=day('2026-12-28');
const model={start,title:'MEP',holidays:[],weekend:[0,6],cashForecast:{contract:100000,remaining:30000},
  cashEntries:[{kind:'expense',date:start,cents:10000}],tasks:[{name:'Install',id:'a',owners:['Crew'],mode:'Manual',manual:start,duration:2,estimatedHours:12,progress:.25,deps:[]}]};
const a=snapshot(model,start,7);
const b=snapshot({...model,title:'Piping',cashForecast:null,resources:{Crew:{hoursPerDay:7}}},start,7);
assert.equal(a.actual,.25);
assert.equal(a.planned,.5);
assert.equal(a.profit,60000);
assert.equal(b.profit,null);
assert.equal(a.hours,12);
assert.equal(conflicts([a]).length,0);
assert.deepEqual(conflicts([a,b]).map(g=>g.hours-g.limit),[5,5]);
assert.equal(snapshot(model,start+2,14).late,1);
assert.equal(snapshot(model,start+2,14).hours,0);
assert.equal(snapshot({...model,tasks:[{...model.tasks[0],owners:[]}]},start,28).unassigned,12);
console.log('Portfolio checks passed');
