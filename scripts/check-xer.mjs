import assert from 'node:assert/strict';
import {readXer,writeXer} from '../dist/primavera.mjs';
import {calculate,day} from '../dist/schedule.mjs';
import {makeTemplate,templates} from '../dist/template-library.mjs';
import {comparison} from '../dist/import-review.mjs';

for(const k of Object.keys(templates)){
  const m=makeTemplate(k,day('2026-12-21'));
  m.tasks[1].name='ตรวจสอบ <test>';
  m.tasks[1].progress=.35;
  const raw=writeXer(m),result=readXer(raw);
  const summary=p=>p.rows.map(r=>[r.wbs,r.task.name,r.start,r.end,r.task.deps.map(d=>[p.index.get(d.id).wbs,d.type||'FS',d.lag-(d.type?0:1)])]);
  assert.deepEqual(summary(result.plan),summary(calculate(m)));
  assert.equal(result.model.tasks[1].progress,.35);
  m.tasks[1].name='old';
  assert.ok(comparison(m,result.plan).includes('&lt;test&gt;'));
  assert.throws(()=>readXer(raw.replace('2026-12-21','2026-02-30')),/date/);
  assert.throws(()=>readXer(raw.replace('%E','')),/Incomplete/);
  const [a,b]=raw.split('%T\tTASK\r\n')[1].split('%T')[0].split('\r\n').slice(1,3).map(l=>l.split('\t')[1]);
  const link=(x,y)=>['%R',999,x,y,1,1,'PR_SS',-8].join('\t')+'\r\n';
  assert.throws(()=>readXer(raw.replace('%E',link(a,'bad')+'%E')),/external/);
  assert.throws(()=>readXer(raw.replace('%E',link(a,b)+link(b,a)+'%E')),/Circular/);
}
console.log('XER round trips and invalid inputs passed');
