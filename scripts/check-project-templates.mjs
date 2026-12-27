import assert from 'node:assert/strict';
import {day,calculate} from '../dist/schedule.mjs';
import {templates,makeTemplate} from '../dist/template-library.mjs';
import {captureTemplate,instantiate} from '../dist/project-templates.mjs';

const start=day('2027-01-04');
for(const k of Object.keys(templates)){
  const original=makeTemplate(k,start);
  original.cashEntries=[{note:'private'}];
  original.file='private.xlsm';
  Object.assign(original.tasks[1],{owners:['private'],notes:'private',progress:.7,actualStart:start,estimatedHours:24,priority:'P1'});
  const data=captureTemplate(original);
  assert.ok(!JSON.stringify(data).includes('private'));
  const copy=instantiate(data,start+5,5);
  assert.equal(copy.start,start+7);
  assert.equal(copy.tasks[1].progress,null);
  assert.equal(copy.tasks[1].estimatedHours,24);
  assert.equal(copy.tasks[1].priority,'P1');
  assert.equal(copy.tasks[1].actualStart,undefined);
  assert.equal(copy.cashEntries,undefined);
  assert.ok(copy.tasks.every(t=>!original.tasks.some(o=>o.id===t.id)));
  const shape=m=>calculate(m).rows.map(r=>[r.wbs,r.task.name,r.start-m.start,r.end-m.start,r.duration]);
  assert.deepEqual(shape(copy),shape(original));
  assert.equal(original.tasks[1].progress,.7);
}
const m=makeTemplate('duct',start);
Object.assign(m.tasks[1],{mode:'Manual',manual:start});
Object.assign(m.tasks[2],{mode:'Manual',manual:start+3});
const copy=instantiate(captureTemplate(m),start+5,7);
assert.equal(copy.tasks[2].manual,start+8);
m.tasks[1].deps=[{id:m.tasks[2].id,type:'FS',lag:0}];
assert.throws(()=>captureTemplate(m),/Circular/);
console.log('Template checks passed',Object.keys(templates).length);
