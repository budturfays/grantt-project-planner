import {calculate,iso,day,today} from './schedule.mjs';
import {planningDialog,esc} from './planning-dialog.mjs';

const fixed=r=>r.task.actualStart!=null||r.task.actualFinish!=null||r.progress>0;
const dated=r=>!r.summary&&r.start!=null&&r.end!=null;
const finish=plan=>plan.rows.filter(dated).reduce((a,r)=>a==null?r.end:Math.max(a,r.end),null);
const signed=n=>(n>0?'+':'')+n+' d';
const date=n=>iso(n)||'—';
const problem=r=>r.issues.length||r.cycle||r.start==null||r.end==null;
const invalidManual=r=>r.task.mode==='Manual'&&(
  r.edges.some(e=>e.constraint!=null&&r.start<e.constraint)||
  r.task.startFloor!=null&&r.start<r.task.startFloor||
  r.customCalendar&&r.calendar.isOff(r.start));
export function propose(model,plan,{ids=[],offset=0,from=null}={}){
  const chosen=new Set(ids),group=chosen.size>0,changes=new Map(),blocked=[],reasons=new Map();
  if(group&&(!Number.isInteger(offset)||Math.abs(offset)>36500))throw Error('Enter a whole number of days within ±36500.');
  for(const r of plan.rows){
    const t=r.task,id=t.id;
    if(group){
      if(!chosen.has(id))continue;
      if(!dated(r)||fixed(r)){blocked.push(r.wbs+' · '+(r.summary?'Select tasks inside this phase':fixed(r)?'Already started':'Dates required'));continue}
      const start=r.start+offset;
      if(start<day('1901-01-01')||r.end+offset>day('2199-12-31')){blocked.push(r.wbs+' · Outside supported dates');continue}
      if(offset){
        if(t.mode==='Auto'&&t.deps.some(d=>chosen.has(d.id)))continue;
        changes.set(id,{...t,mode:'Manual',manual:start});
        reasons.set(id,t.mode==='Auto'?'Pin to Manual':'Move');
      }
    }else if(dated(r)&&!fixed(r)&&!r.cycle){
      const overdue=from!=null&&r.start<from;
      if(!overdue&&!invalidManual(r))continue;
      const floor=Math.max(t.startFloor??-Infinity,r.start,from??-Infinity);
      if(t.mode==='Manual'&&!t.deps.length){
        const start=r.customCalendar&&r.calendar.isOff(floor)?r.calendar.shift(floor,1):floor;
        if(start==null){blocked.push(r.wbs+' · No working day');continue}
        changes.set(id,{...t,manual:start});
      }else{
        changes.set(id,{...t,mode:'Auto',startFloor:floor});
      }
      reasons.set(id,t.mode==='Manual'&&t.deps.length?'Use Auto + earliest start':overdue?'Reschedule':'Respect calendar / limit');
    }
  }
  let tasks=model.tasks.map(t=>changes.get(t.id)??t);
  let next=calculate({...model,tasks});
  if(!group){
    // Each pass can expose a later manual successor. Each task converts at most once.
    while(changes.size && changes.size<tasks.length){
      const pending=next.rows.filter(r=>dated(r)&&!fixed(r)&&!changes.has(r.task.id)&&
        r.task.deps.length&&invalidManual(r)&&r.edges.some(e=>e.constraint>r.start));
      if(!pending.length)break;
      for(const r of pending){
        const t=r.task;
        changes.set(t.id,{...t,mode:'Auto',startFloor:Math.max(r.start,t.startFloor??-Infinity)});
        reasons.set(t.id,'Linked · switch to Auto');
      }
      tasks=model.tasks.map(t=>changes.get(t.id)??t);
      next=calculate({...model,tasks});
    }
  }
  const rows=[];
  const now=today();
  for(const r of next.rows){
    if(r.summary)continue;
    const before=plan.index.get(r.task.id),direct=changes.has(r.task.id);
    const moved=r.start!==before.start||r.end!==before.end;
    if(chosen.has(r.task.id)&&!direct&&!fixed(before)&&dated(before)&&r.start!==before.start+offset)
      blocked.push(r.wbs+' · Linked dates prevent this shift. Move the predecessor or check working days.');
    const newIssue=r.issues.some(m=>!before.issues.includes(m));
    if(moved&&fixed(before))blocked.push(r.wbs+' · Would move work already started');
    if(newIssue||((direct||moved)&&problem(r)))blocked.push(r.wbs+' · '+(r.issues.join(' · ')||'Check dates'));
    if(direct||moved||problem(r)||(!group&&r.progress!==1&&r.end!=null&&r.end<now)){
      const hint=reasons.get(r.task.id)??(moved?'Linked task':fixed(r)?'Verify actual progress':problem(r)?'Check constraints':'Check start date');
      rows.push({r,before,hint,moved,direct});
    }
  }
  return {tasks,rows,blocked,oldFinish:finish(plan),newFinish:finish(next),count:changes.size};
}

export function scheduleCheck({model,plan,ids=[],offset=1,apply}){
  const group=!!ids.length;
  const dlg=planningDialog('schedule-check',group?'Move selected tasks':'Schedule check',
    (group?'<label>Calendar days <input type="number" min="-36500" max="36500" required value="'+offset+'"></label><p>Positive moves later, negative moves earlier. Group leaders switch to Manual. Selected Auto successors follow their links.</p>':
    '<label><input type="checkbox"> Move unstarted work scheduled before today to '+iso(today())+' or later</label><p>Fix early manual starts using dependency dates and calendar limits. Linked tasks switch to Auto with an earliest start. Check remaining issues before applying.</p>')+
    '<div data-results></div>',
    '<span role="status"></span><button class="button primary" data-commit disabled>Apply changes</button>');
  const q=s=>dlg.querySelector(s),input=q('input'),results=q('[data-results]'),save=q('[data-commit]'),status=q('[role=status]');
  let result;
  function preview(){
    save.disabled=true;status.textContent='';results.replaceChildren();
    if(!input.validity.valid){status.textContent='Check the number of days.';return}
    result=propose(model,plan,{ids,offset:group?+input.value:0,from:!group&&input.checked?today():null});
    const {oldFinish,newFinish,rows,count,blocked}=result;
    const delta=oldFinish==null||newFinish==null?'':signed(newFinish-oldFinish);
    results.innerHTML='<div class="check-summary"><strong>Project finish</strong> '+date(oldFinish)+' → '+date(newFinish)+' <b>'+delta+'</b></div>'+
      (blocked.length?'<div class="check-warning">'+blocked.map(esc).join('<br>')+'</div>':'')+
      rows.map(({r,before,hint,moved})=>'<div class="check-row"><strong>'+esc(r.wbs+' '+r.task.name)+'</strong><span>'+esc(hint)+'</span><div>'+date(before.start)+' – '+date(before.end)+(moved?' → <b>'+date(r.start)+' – '+date(r.end)+'</b>':'')+'</div>'+
      (r.issues.length?'<small>'+esc(r.issues.join(' · '))+'</small>':'')+'</div>').join('');
    status.textContent=blocked.length?'Resolve conflicts before applying':count?count+' direct · '+rows.filter(x=>!x.direct&&x.moved).length+' linked':rows.length?'Review flagged tasks':'No changes needed';
    save.disabled=!count||!!blocked.length;
  }
  input.oninput=preview;
  save.onclick=()=>{
    if(save.disabled)return;
    if(apply(result.tasks))dlg.close();
    else{save.disabled=true;status.textContent='Plan changed. Reopen to refresh.'}
  };
  dlg.onclose=()=>dlg.remove();preview();dlg.showModal();
}
