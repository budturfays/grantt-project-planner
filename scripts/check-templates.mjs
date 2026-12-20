import {strict as assert} from 'node:assert';
import {templates,makeTemplate} from '../dist/template-library.mjs';
import {calculate,day,weekday} from '../dist/schedule.mjs';
const sat=day('2026-12-19');
for(const key of Object.keys(templates)){
  for(const week of [5,6,7]){
    const model=makeTemplate(key,sat,week),plan=calculate(model);
    assert.equal(model.start,week===5?sat+2:sat);
    assert.equal(plan.rows.at(-1).duration,0);
    assert.equal(plan.rows.at(-1).end,Math.max(...plan.rows.map(r=>r.end)));
    assert.equal(plan.index.size,model.tasks.length);
    for(const r of plan.rows){
      assert.deepEqual(r.issues,[]);
      assert.ok(!model.weekend.includes(weekday(r.start)));
      for(const link of r.edges)assert.ok(link.source.end<r.start);
    }
    if(week===5)console.log(key,plan.rows.length,'rows',plan.rows.at(-1).end-model.start+1,'days');
  }
}
