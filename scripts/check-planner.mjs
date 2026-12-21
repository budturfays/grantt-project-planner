import assert from 'node:assert/strict';
import {planPreview,quickPlan,readAnswer,localDraft,draftRequest} from '../dist/ai-planner.mjs';
import {iso} from '../dist/schedule.mjs';
const settings={start:'2026-12-19',nonWorkingWeekdays:[0,6],title:'งานระบบ'};
const scope='ติดตั้งระบบดับเพลิง และระบบ HVAC';
const response=quickPlan(scope);
const draft=planPreview(settings,response);
assert.equal(draft.plan.rows.length,42);
assert.equal(draft.plan.rows.at(-1).edges.length,2);
assert.equal(iso(draft.model.start),'2026-12-21');
assert.throws(()=>quickPlan('Unrecognized scope'));
const manual=quickPlan('Survey 2 days\nติดตั้ง 3 วัน\nส่งมอบ 0 วัน');
assert.equal(iso(planPreview(settings,manual).finish),'2026-12-28');
assert.throws(()=>readAnswer('{"tasks":[]}'));
let freed=false;
const stub={create:async()=>({
  prompt:async(text,options)=>{
    assert.ok(text.includes(scope)&&options.responseConstraint.properties.tasks);
    return JSON.stringify(manual);
  },destroy(){freed=true}
})};
const answer=await localDraft(stub,draftRequest(settings,scope),new AbortController().signal);
assert.ok(freed);
assert.equal(planPreview(settings,answer).plan.rows.length,4);
console.log('Planning rules, response validation and simulated local model passed');
