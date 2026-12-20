import assert from 'node:assert/strict';
import {calculate,day,linkedStart} from '../dist/schedule.mjs';
import {editRows} from '../dist/sheet-tools.mjs';
import {construction,deliveries} from '../dist/construction.mjs';
import {criticalPath} from '../dist/critical-path.mjs';
const start=day('2026-12-14');
const first={id:'a',name:'A',mode:'Manual',manual:start,duration:4,progress:.25,deps:[],actualStart:start};
const second={id:'b',name:'B',mode:'Auto',duration:2,deps:[{type:'FS',id:'a',lag:0}]};
const model={tasks:[first,second],weekend:[0,6],start,holidays:[],cashEntries:[
 {task:'a',kind:'budget',cents:10000,date:start},{task:'a',kind:'expense',cents:1500,date:start},
 {task:'a',kind:'expense',cents:99999,date:start+3}],timeLogs:[{date:start,hours:1,rate:5}]};
const plan=calculate(model),x=construction(model,plan,null,start+1);
assert.deepEqual([x.ev,x.ac,x.pv,x.spi,x.cpi],[2500,2000,5000,.5,1.25]);
assert.equal(x.forecast.index.get('a').end,start+7);
assert.equal(x.forecast.index.get('b').start,start+8);
assert.equal(plan.index.get('a').end,start+3);
const edited=editRows(model,plan,['a','b'],['task','start','end'],[['One','14/12/2026','2026-12-16'],['Two','2026-12-18','2026-12-20']]);
assert.equal(edited[1].duration,3);
assert.equal(edited[0].name,'One');
assert.throws(()=>editRows(model,plan,['a','b'],['progress'],[['73%'],['101']]));
assert.equal(first.progress,.25);
assert.throws(()=>editRows(model,plan,['a'],['start'],[['2026-02-29']]));
assert.equal(deliveries({delivery:{item:'A'}})[0].item,'A');
assert.equal(deliveries({deliveries:[{},{}]}).length,2);
for(const [type,offset] of Object.entries({FS:4,SS:0,FF:2,SF:-1})){
  for(const lag of [-1,0,2])assert.equal(linkedStart({type,lag,unit:'calendar'},plan.index.get('a'),2,plan.calendar),start+offset+lag);
}
const big={...model,tasks:Array.from({length:700},(_,i)=>({...second,id:String(i),deps:i?[{id:String(i-1),lag:1}]:[]}))};
const tick=performance.now(),schedule=calculate(big),path=criticalPath(schedule.rows,schedule.calendar);
assert.equal(path.tasks.size,700);
assert.equal(schedule.rows.at(-1).end,start+1399);
console.log('Project tools passed. 700 linked tasks + critical path:',Math.round(performance.now()-tick),'ms');
