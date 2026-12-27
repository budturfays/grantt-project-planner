import assert from 'node:assert/strict';
import {calculate,day} from '../dist/schedule.mjs';
import {manpower,simulate,executiveFinance} from '../dist/field-center.mjs';
const start=day('2027-01-04');
const finance=executiveFinance({cashEntries:[
  {kind:'expense',cents:120000,date:start},
  {kind:'budget',cents:130000,date:start}
],cashForecast:{date:start,remaining:30000,contract:200000}},start);
for(const value of ['500.00','25.00%','1,500.00','-200.00','Estimated cost exceeds budget','Largest cash shortfall'])assert.ok(finance.includes(value),value);
assert.match(executiveFinance({},start),/Set contract/);
assert.match(executiveFinance({cashForecast:{contract:0,remaining:300}},start),/Forecast loss/);
const first={id:'a',name:'Supply',mode:'Manual',manual:start,duration:3,deps:[],owners:['Team'],estimatedHours:36};
const next={id:'b',name:'Install',mode:'Auto',deps:[{type:'FS',lag:1,id:'a'}],duration:2,owners:['Team'],estimatedHours:12};
const model={start,tasks:[first,next],weekend:[0,6],holidays:[],resources:{Team:{hoursPerDay:8}}};
const plan=calculate(model);
const days=manpower(model,plan,start,14,8);
assert.equal(days.length,14);
assert.equal(days[0].people,1.5);
assert.equal(days[0].over[0].name,'Team');
assert.equal(days[5].demand,0);
assert.equal(days.reduce((n,d)=>n+d.demand,0),48);
const trial=simulate(model,new Map([['a',1]]));
assert.equal(trial.end,plan.index.get('b').end-1);
assert.equal(first.duration,3);
assert.equal(trial.tasks[0].duration,2);
assert.equal(simulate({...model,tasks:[]},new Map()).end,null);
console.log('Manpower, overload and dependency recovery passed');
