import {calculate,day,depText,iso,parseDeps} from './schedule.mjs';
import {esc,planningDialog} from './planning-dialog.mjs';
import {bindPredecessorPicker} from './predecessor-picker.mjs';

export function mountScenario({read,apply,fmt,onChange,notify}){
  const dlg=planningDialog('scenario-dialog','What-if schedule',
    '<p class="planning-caption">ทดลองหลายรายการ ดูวันที่ที่จะเปลี่ยน แล้วเลือกเฉพาะรายการที่ต้องการนำไปใช้</p>'+
    '<form class="planning-form" id="scenario-form"><label>Task<select name="task" required></select></label>'+
    '<label>Start Mode<select name="mode"><option>Auto</option><option>Manual</option></select></label>'+
    '<label>Start<input name="start" type="date" min="1901-01-01" max="2199-12-31"></label>'+
    '<label>Cal. Days<input name="duration" type="number" min="0" max="36500"></label>'+
    '<label>Predecessor<input name="dep" maxlength="350" placeholder="1.2SS+2"></label>'+
    '<button type="submit" class="button">Stage change</button></form>'+
    '<p id="scenario-note" role="status" class="planning-caption"></p>'+
    '<section id="scenario-changes" class="scenario-changes" aria-label="Staged changes"></section>'+
    '<div class="planning-scroll" id="scenario-impact"></div>',
    '<button type="button" class="button" id="scenario-clear">Discard all</button><button type="button" class="button primary" id="scenario-apply">Apply selected</button>');
  const q=s=>dlg.querySelector(s),form=q('form#scenario-form'),elements=form.elements;
  const pending=new Map(),enabled=new Set();
  const matchKeys=['mode','manual','duration','deps'];
  let source,plan,changed,projected,summary='',invalid=false,baseline;
  const signature=model=>JSON.stringify([model.start,model.weekend,model.holidays,
    model.tasks.map(task=>[task.id,task.parent,task.phase,...matchKeys.map(key=>task[key])])]);
  const isCurrent=()=>source===read().model&&baseline===signature(read().model);
  const applyButton=q('#scenario-apply');
  let predecessor;
  function options(){
    elements.task.replaceChildren(...plan.rows.filter(row=>!row.summary).map(row=>new Option(row.wbs+' · '+row.task.name,row.task.id)));
  }
  function fill(){
    const row=plan.index.get(elements.task.value);
    if(!row)return;
    const task={...row.task,...pending.get(row.task.id)};
    elements.mode.value=task.mode;elements.start.value=iso(task.manual??row.start);
    elements.start.disabled=task.mode==='Auto';elements.start.required=task.mode==='Manual';
    elements.duration.value=task.duration??'';elements.dep.value=depText(task.deps,plan.index);
    if(predecessor!==row.task.id){
      const fresh=elements.dep.cloneNode();
      for(const attr of ['aria-controls','role','aria-autocomplete','aria-expanded','aria-activedescendant'])fresh.removeAttribute(attr);
      elements.dep.parentElement.querySelector('.predecessor-options')?.remove();
      elements.dep.replaceWith(fresh);
      bindPredecessorPicker(fresh,()=>plan.rows,row.task.id);
      predecessor=row.task.id;
    }
  }
  function preview(){
    if(!source)return;
    const list=q('#scenario-changes');
    list.innerHTML=[...pending].map(([id,patch])=>{
      const row=plan.index.get(id);
      const task={...row.task,...patch};
      const detail=[task.mode==='Manual'?'Start '+fmt(task.manual):'Auto Start',(task.duration??'—')+' d',depText(task.deps,plan.index)].filter(Boolean).join(' · ');
      return '<div><label><input type="checkbox" data-stage="'+esc(id)+'" '+(enabled.has(id)?'checked':'')+'> <strong>'+esc(row.wbs+' '+row.task.name)+'</strong><small>'+esc(detail)+'</small></label>'+
        '<button class="button" type="button" data-remove-stage="'+esc(id)+'" aria-label="Remove '+esc(row.task.name)+'">Remove</button></div>';
    }).join('');
    const tasks=source.tasks.map(task=>enabled.has(task.id)?{...task,...pending.get(task.id)}:task);
    const next=calculate({...source,tasks});
    const errors=next.rows.filter(row=>!row.summary&&(row.cycle&&!plan.index.get(row.task.id)?.cycle||enabled.has(row.task.id)&&row.issues.length));
    const dated=next.rows.filter(row=>!row.summary&&row.end!=null),oldDates=plan.rows.filter(row=>!row.summary&&row.end!=null);
    const finish=rows=>rows.length?Math.max(...rows.map(row=>row.end)):null;
    const affected=next.rows.filter(row=>{
      const old=plan.index.get(row.task.id);
      return !row.summary&&(row.start!==old.start||row.end!==old.end);
    }).sort((a,b)=>Number(b.duration===0)-Number(a.duration===0)||(a.end??Infinity)-(b.end??Infinity));
    invalid=Boolean(errors.length)||!isCurrent();
    changed=invalid?null:tasks;
    projected=next;
    const oldFinish=finish(oldDates),nextFinish=finish(dated),delta=oldFinish==null||nextFinish==null?null:nextFinish-oldFinish;
    const milestones=affected.filter(row=>row.duration===0).length;
    summary=invalid?'Review schedule issues':!affected.length?'Drag or resize a task to try a change':
      affected.length+' affected · '+milestones+' milestones · Project finish '+fmt(nextFinish,'full')+
      (delta===null?'':' ('+(delta>0?'+':'')+delta+' calendar days)');
    onChange();
    applyButton.disabled=!enabled.size||!changed;
    q('#scenario-note').textContent=errors.length?errors[0].wbs+' · '+errors[0].issues.join(' · '):
      enabled.size?'งานเปลี่ยนวันที่ '+affected.length+' งาน · Project Finish '+fmt(finish(oldDates))+' → '+fmt(finish(dated)):'ยังไม่มีรายการทดลอง';
    q('#scenario-impact').innerHTML=affected.length?'<table><thead><tr><th>Task</th><th>Current</th><th>What-if</th></tr></thead><tbody>'+
      affected.map(row=>{
        const before=plan.index.get(row.task.id);
        return '<tr><td>'+esc(row.wbs+' '+row.task.name)+(row.duration===0?' <span class="risk-tag">Milestone</span>':'')+
          '</td><td>'+fmt(before.start)+' – '+fmt(before.end)+'</td><td>'+fmt(row.start)+' – '+fmt(row.end)+'</td></tr>';
      }).join('')+'</tbody></table>':'';
  }
  form.onchange=event=>{
    if(event.target===elements.task)fill();
    if(event.target===elements.mode){elements.start.disabled=elements.mode.value==='Auto';elements.start.required=!elements.start.disabled;}
  };
  form.onsubmit=event=>{
    event.preventDefault();
    const id=elements.task.value,original=plan.index.get(id)?.task;if(!original)return;
    const deps=parseDeps(elements.dep.value,plan.byWbs);
    const patch={mode:elements.mode.value,manual:elements.mode.value==='Manual'?day(elements.start.value):original.manual,
      duration:elements.duration.value===''?null:Number(elements.duration.value),deps:depText(original.deps,plan.index)===elements.dep.value?original.deps:deps};
    stage(id,patch);
  };
  dlg.addEventListener('change',event=>{
    const id=event.target.dataset.stage;
    if(!id)return;
    if(event.target.checked)enabled.add(id);else enabled.delete(id);
    preview();
  });
  dlg.addEventListener('click',event=>{
    const id=event.target.closest('[data-remove-stage]')?.dataset.removeStage;
    if(!id)return;
    pending.delete(id);enabled.delete(id);fill();preview();
  });
  q('#scenario-clear').onclick=()=>{discard();dlg.close();};
  function reset(){
    source=plan=changed=projected=null;
    pending.clear();enabled.clear();
    summary='';invalid=false;
  }
  function discard(){
    reset();onChange();
  }
  function commit(){
    if(!source||!enabled.size)return;
    if(!isCurrent()){notify('Schedule changed while What-if was open. Discard and try again.',true);return;}
    if(!changed){notify('Review schedule issues before applying the scenario.',true);return;}
    const count=enabled.size;
    const tasks=source.tasks.map(task=>enabled.has(task.id)?{...task,...pending.get(task.id)}:task);
    if(dlg.open)dlg.close();
    reset();
    apply(tasks,count);
  }
  function stage(id,patch){
    if(!source)return false;
    if(!isCurrent()){notify('Schedule changed while What-if was open. Discard and try again.',true);return false;}
    const task=plan.index.get(id)?.task;
    if(!task)return false;
    const merged={...pending.get(id),...patch};
    const delta=Object.fromEntries(Object.entries(merged).filter(([key,value])=>JSON.stringify(task[key])!==JSON.stringify(value)));
    if(Object.keys(delta).length){pending.set(id,delta);enabled.add(id);}
    else {pending.delete(id);enabled.delete(id);}
    preview();return true;
  }
  function start(){
    if(source)return;
    ({model:source,plan}=read());
    baseline=signature(source);
    preview();
  }
  function review(selected){
    if(dlg.open)return;
    start();
    options();if(plan.index.has(selected)&&!plan.index.get(selected).summary)elements.task.value=selected;
    fill();preview();dlg.showModal();
  }
  applyButton.onclick=commit;
  return {start,review,stage,discard,commit,active:()=>Boolean(source),
    projection:()=>projected,summary:()=>summary,canApply:()=>Boolean(enabled.size&&changed&&!invalid)};
}
