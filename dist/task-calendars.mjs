import {calculate,day,iso} from './schedule.mjs';
import {esc,planningDialog} from './planning-dialog.mjs';

export function editCalendars(model,selected,apply){
  const signature=JSON.stringify(model),base=calculate(model);
  const rows=base.rows.filter(r=>!r.summary);
  const calendars=structuredClone(model.calendars??[]);
  const tasks=model.tasks.map(t=>({...t}));
  const teams=[...new Set(rows.flatMap(r=>r.task.owners??[]))].sort();
  const dateInput='type="date" min="1901-01-01" max="2199-12-31" style="min-width:0;width:100%"';
  const dlg=planningDialog('task-calendars','Task calendars &amp; limits',`
    <p class="planning-caption">Durations stay in calendar days. Auto starts and working-day links follow the task calendar. Manual dates stay fixed.</p>
    <form data-form>
      <label style="display:grid;gap:4px">Task<select style="width:100%;min-width:0" data-task>${rows.map(r=>`<option value="${esc(r.task.id)}">${r.wbs} · ${esc(r.task.name)}</option>`).join('')}</select></label>
      <div class="planning-form">
        <label style="flex:1;min-width:120px">Calendar<select data-calendar style="width:100%"></select></label>
        <button type="button" class="button" data-new>+ Calendar</button>
        <button type="button" class="button" data-edit>Edit</button>
      </div>
      <div data-editor hidden style="padding:12px;background:#f4f7fc;border-radius:8px">
        <label>Name <input data-name maxlength="50" placeholder="Site team"></label>
        <p>Non-working days</p>
        <div style="display:flex;flex-wrap:wrap;gap:10px">${['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((label,i)=>`<label><input type="checkbox" style="min-height:0;width:16px;height:16px" value="${(i+1)%7}" data-off> ${label}</label>`).join('')}</div>
        <p><label><input type="checkbox" style="min-height:0;width:16px;height:16px" data-inherit> Include project holidays</label></p>
        <label>Extra days off · YYYY-MM-DD, separated by commas<input style="width:100%" data-days placeholder="2027-01-01, 2027-04-13"></label>
        <div class="planning-form"><button class="button" type="button" data-stage>Use calendar</button><button class="button" type="button" data-cancel>Cancel edit</button></div>
      </div>
      <div class="planning-form">
        <label style="flex:1;min-width:150px">Start no earlier than<input ${dateInput} data-floor></label>
        <label style="flex:1;min-width:150px">Finish no later than<input ${dateInput} data-limit></label>
      </div>
      <p class="planning-caption">Finish limits flag delays and affect float. Clear a date to remove that limit.</p>
      ${teams.length?'<div class="planning-form"><label>Copy calendar to tasks assigned to<select data-team><option value="">Selected task only</option>'+teams.map(t=>'<option value="'+esc(t)+'">'+esc(t)+'</option>').join('')+'</select></label></div>':''}
      <p class="planning-caption">Shared calendar edits affect all linked tasks. Calendar settings and limits are stored in the web planner. Excel round trips may lose them.</p>
      <p role="alert" style="color:#ae3525" data-message></p>
      <div data-preview></div>
    </form>`,
    '<button type="button" class="button" data-preview-btn>Preview</button><button class="button primary" type="button" data-save disabled>Apply</button>');
  const q=s=>dlg.querySelector(s),field=k=>q('[data-'+k+']');
  const pick=field('calendar'),task=field('task'),editor=field('editor'),save=field('save');
  const checks=[...editor.querySelectorAll('[data-off]')];
  const current=()=>tasks.find(t=>t.id===task.value);
  let editing,proposal;
  function reset(){
    save.disabled=true;proposal=null;field('message').textContent='';field('preview').replaceChildren();
  }
  function error(message){field('message').textContent=message}
  function options(id){
    pick.innerHTML='<option value="">Project calendar</option>'+calendars.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
    pick.value=id??'';
    field('edit').disabled=!pick.value;
  }
  function load(){
    reset();
    const t=current();
    options(t?.calendarId);
    field('floor').value=iso(t?.startFloor);
    field('limit').value=iso(t?.finishLimit);
    if(field('team'))field('team').value='';
  }
  function lock(active){
    editor.hidden=!active;
    for(const k of ['task','calendar','new','preview-btn'])field(k).disabled=active;
    field('edit').disabled=active||!pick.value;
  }
  function edit(c){
    reset();editing=c;lock(true);
    field('name').value=c?.name??'';
    checks.forEach(el=>el.checked=(c?.weekend??model.weekend).includes(+el.value));
    field('inherit').checked=c?.inherit!==false;
    field('days').value=c?.dates.map(iso).join(', ')??'';
    field('name').focus();
  }
  field('new').onclick=()=>edit(null);
  field('edit').onclick=()=>edit(calendars.find(c=>c.id===pick.value));
  field('cancel').onclick=()=>{reset();lock(false)};
  field('stage').onclick=()=>{
    const name=field('name').value.trim(),weekend=checks.filter(el=>el.checked).map(el=>+el.value);
    const tokens=field('days').value.trim().split(/[,\s]+/).filter(Boolean);
    if(!name||calendars.some(c=>c!==editing&&c.name.toLowerCase()===name.toLowerCase()))return error('Enter a unique calendar name.');
    if(weekend.length===7)return error('Choose at least one working day.');
    if(tokens.some(t=>t<'1901-01-01'||t>'2199-12-31'||iso(day(t))!==t))return error('Check the extra days off. Use YYYY-MM-DD.');
    const c=editing??{id:crypto.randomUUID()};
    Object.assign(c,{name,weekend,inherit:field('inherit').checked,dates:[...new Set(tokens.map(day))]});
    if(!editing)calendars.push(c);
    reset();lock(false);options(c.id);
  };
  field('form').oninput=reset;
  field('form').onsubmit=e=>e.preventDefault();
  pick.onchange=()=>{reset();field('edit').disabled=!pick.value};
  task.onchange=load;
  function preview(){
    reset();
    if(!field('form').reportValidity())return;
    const startFloor=day(field('floor').value),finishLimit=day(field('limit').value);
    if(startFloor!=null&&finishLimit!=null&&finishLimit<startFloor)return error('Finish limit is earlier than the start limit.');
    const team=field('team')?.value;
    const next=tasks.map(t=>{
      const row=base.index.get(t.id);
      if(row.summary||t.id!==task.value&&!(team&&t.owners?.includes(team)))return t;
      const copy={...t};
      if(pick.value)copy.calendarId=pick.value;else delete copy.calendarId;
      if(t.id===task.value){
        if(startFloor==null)delete copy.startFloor;else copy.startFloor=startFloor;
        if(finishLimit==null)delete copy.finishLimit;else copy.finishLimit=finishLimit;
      }
      return copy;
    });
    const plan=calculate({...model,tasks:next,calendars});
    const affected=plan.rows.filter(r=>{
      const old=base.index.get(r.task.id);
      return !r.summary&&(r.task.id===task.value||old.task.calendarId!==r.task.calendarId||r.start!==old.start||r.end!==old.end||r.work!==old.work||r.issues.length);
    });
    const dates=r=>(iso(r.start)||'—')+' → '+(iso(r.end)||'—');
    field('preview').innerHTML='<div class="planning-scroll">'+affected.map(r=>{
      const old=base.index.get(r.task.id);
      return `<p><b>${r.wbs} ${esc(r.task.name)}</b> · ${esc(calendars.find(c=>c.id===r.task.calendarId)?.name??'Project')}<br>
      Before · ${dates(old)} · ${old.work??'—'} wd<br>After · ${dates(r)} · ${r.work??'—'} wd
      <br><span style="color:#b14423">${esc(r.issues.join(' · '))}</span></p>`;
    }).join('')+'</div>';
    if(affected.some(r=>r.end!=null&&r.end>day('2199-12-31')))return error('Dates exceed the supported range.');
    proposal=next;save.disabled=false;
    field('preview').scrollIntoView({block:'nearest'});
  }
  field('preview-btn').onclick=preview;
  save.onclick=()=>{
    if(!proposal||!apply(model,signature,proposal,calendars))return error('Plan changed. Close and reopen to refresh.');
    dlg.close();
  };
  if(rows.some(r=>r.task.id===selected))task.value=selected;
  load();
  if(!rows.length){error('Add a task first.');field('preview-btn').disabled=true;field('new').disabled=true;}
  dlg.onclose=()=>dlg.remove();
  dlg.showModal();
}
