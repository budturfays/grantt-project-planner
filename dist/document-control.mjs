import {calculate,day,iso,today} from './schedule.mjs';
import {planningDialog,esc} from './planning-dialog.mjs';

const types=['Shop drawing','Material approval','RFI','Inspection'];
const states=['Draft','Submitted','Revise','Approved','Rejected'];
const key=s=>s.trim().toLowerCase();
const fail=message=>{throw Error(message)};
const dateOK=s=>s&&day(s)>=day('1901-01-01')&&day(s)<=day('2199-12-31')&&iso(day(s))===s;
export function latest(log=[]){
  return [...new Map(log.map(d=>[d.id,d])).values()];
}

export function prepareDocument(model,plan,data,link,now=today()){
  const log=model.documentLog??[],current=latest(log);
  const previous=current.find(d=>d.id===data.id);
  const row=plan.index.get(data.task);
  if(!row||row.summary)fail('Select a current task or milestone.');
  if(!types.includes(data.type)||!states.includes(data.state)||!data.ref.trim()||!data.rev.trim()||!data.title.trim())fail('Enter a reference, revision and title.');
  if(current.some(d=>d.id!==data.id&&d.type===data.type&&key(d.ref)===key(data.ref)))fail('Reference already registered. Open the existing document to revise it.');
  if(log.some(d=>d.id===data.id&&key(d.rev)===key(data.rev))&&key(previous.rev)!==key(data.rev))fail('Revision already used.');
  if(previous?.state==='Approved'&&key(previous.rev)===key(data.rev)){
    const unchanged=['task','type','ref','rev','title','state','submitted','date','owner','approved','by','note'].every(k=>previous[k]===data[k]);
    if(!link||previous.linked||!unchanged)fail('Enter a new revision to change an approved document.');
  }
  if(!dateOK(data.date))fail('Enter the review due date.');
  if(data.state!=='Draft'&&(!dateOK(data.submitted)||day(data.submitted)>now))fail('Enter a submission date through today.');
  if(data.state==='Approved'&&(!dateOK(data.approved)||day(data.approved)>now||data.approved<data.submitted||!data.by.trim()))fail('Enter the reviewer and approval date from submission through today.');
  const entry={...data,id:data.id||crypto.randomUUID(),at:Date.now(),submitted:data.state==='Draft'?'':data.submitted,
    approved:data.state==='Approved'?data.approved:'',by:data.state==='Approved'?data.by:'',taskName:row.task.name,linked:link};
  let tasks=model.tasks;
  const changes=[];
  if(link){
    if(data.state!=='Approved')fail('Record approval before setting a Gantt date.');
    const logged=new Set((model.timeLogs??[]).filter(l=>l.hours>0).map(l=>l.taskId));
    const protectedRow=r=>r.task.mode!=='Auto'||r.task.actualStart!=null||r.task.actualFinish!=null||r.progress>0||logged.has(r.task.id);
    if(protectedRow(row))fail('Only unstarted Auto tasks can use an approval date. Save without the Gantt option.');
    const floor=Math.max(day(data.approved),row.task.startFloor??-Infinity);
    tasks=model.tasks.map(t=>t.id===data.task?{...t,startFloor:floor}:t);
    const next=calculate({...model,tasks});
    for(const n of next.rows){
      if(n.summary)continue;
      const old=plan.index.get(n.task.id);
      if(old.start===n.start&&old.end===n.end&&n.task.id!==data.task)continue;
      if(protectedRow(old)||n.issues.length||n.start==null||n.cycle)fail('Cannot safely update WBS '+n.wbs+'. Save without the Gantt option.');
      if(n.start!==old.start)changes.push(n.wbs+' · '+n.task.name+' · '+(iso(old.start)||'—')+' → '+iso(n.start));
    }
    entry.floor=floor;
  }
  return {change:{tasks,documentLog:[...log,entry]},changes};
}

export function openDocuments(model,plan,selected,save,desk){
  const now=today(),log=model.documentLog??[],tasks=plan.rows.filter(r=>!r.summary);
  const rows=latest(log);
  for(const r of tasks){
    for(const x of r.task.drawings??[])rows.push({...x,task:r.task.id,type:types[0],source:'drawings'});
    for(const x of r.task.siteRecords??[])if(x.type==='inspection')rows.push({...x,task:r.task.id,type:types[3],source:'inspection'});
  }
  const closed=d=>['Approved','Passed'].includes(d.state);
  const late=d=>!closed(d)&&d.date&&day(d.date)<now;
  const label=d=>{const r=plan.index.get(d.task);return r?r.wbs+' · '+r.task.name:'Removed · '+d.taskName};
  const options=xs=>xs.map(x=>'<option>'+esc(x)+'</option>').join('');
  const field=(title,control)=>'<label style="display:grid;gap:4px;min-width:0">'+title+control+'</label>';
  const input=(name,extra='')=>'<input style="width:100%;min-width:0" name="'+name+'" maxlength="160" '+extra+'>';
  const date='type="date" min="1901-01-01" max="2199-12-31"';
  const dlg=planningDialog('document-control','Document control',`
    <div data-register>
      <p class="planning-caption">References and titles may appear in risk reports. Existing drawings and site inspections open in their original tools. Inspection approvals here do not replace site QC checks.</p>
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin:12px 0">
        <input type="search" placeholder="Search reference, task or owner" aria-label="Search documents" style="min-width:0;flex:1 1 190px">
        <select aria-label="Document type"><option value="">All types</option>${options(types)}</select>
        <select aria-label="Review status"><option>All</option><option>Open</option><option>Overdue</option><option>Closed</option></select>
        <button class="button primary" data-new>+ Document</button>
      </div>
      <p data-count></p><div data-list class="planning-scroll" style="overflow:auto;max-height:52vh"></div>
    </div>
    <form id="doc-form" hidden>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(200px,100%),1fr));gap:12px">
        ${field('Type','<select name="kind">'+options(types)+'</select>')}
        ${field('Reference',input('ref','required'))}
        ${field('Revision',input('rev','required'))}
        ${field('Title',input('title','required'))}
        ${field('Gantt task','<select name="task" style="min-width:0;width:100%" required></select>')}
        ${field('Responsible',input('owner'))}
        ${field('Status','<select name="state">'+options(states)+'</select>')}
        ${field('Review due',input('date',date+' required'))}
        ${field('Submitted on',input('submitted',date))}
        ${field('Approved on',input('approved',date))}
        ${field('Approved by',input('by'))}
        ${field('Notes / file reference',input('note'))}
      </div>
      <p><label><input type="checkbox" name="link"> Set earliest Gantt start to approval date</label></p>
      <p class="planning-caption">Optional, one-time update. Later start limits stay in place. Future revisions do not release limits. Review them in task calendars.</p>
      <div data-history></div>
    </form><p role="alert" style="color:#b33120"></p>`,
    '<button class="button" data-back>Back</button><button class="button primary" type="submit" form="doc-form" data-save>Save document</button>');
  const q=s=>dlg.querySelector(s),form=q('#doc-form'),f=form.elements,search=q('[type=search]'),kind=q('[aria-label="Document type"]'),status=q('[aria-label="Review status"]'),alert=q('[role=alert]');
  for(const r of tasks)f.task.add(new Option(label({task:r.task.id}),r.task.id));
  let editing,dirty=false;
  const discard=()=>!dirty||window.confirm('Discard unsaved document changes?');
  function draw(){
    const visible=rows.map((d,i)=>({d,i})).filter(({d})=>
      (!kind.value||kind.value===d.type)&&key([label(d),d.ref,d.owner,d.title,d.rev].join(' ')).includes(key(search.value))&&
      (status.value==='All'||(status.value==='Overdue'?late(d):status.value==='Open'?!closed(d):closed(d))))
      .sort((a,b)=>Number(!!late(b.d))-Number(!!late(a.d))||(a.d.date||'9999').localeCompare(b.d.date||'9999'));
    q('[data-count]').textContent=visible.length+' shown · '+visible.filter(({d})=>late(d)).length+' overdue';
    q('[data-list]').innerHTML=visible.length?'<table style="width:100%"><thead><tr><th>Reference / revision</th><th>Task</th><th>Status</th><th>Due</th><th>Owner</th></tr></thead><tbody>'+
      visible.map(({d,i})=>'<tr><td style="min-width:160px;white-space:normal;overflow-wrap:anywhere"><button class="button" data-row-index="'+i+'" style="white-space:normal;overflow-wrap:anywhere">'+esc(d.ref||d.type)+' · '+esc(d.rev||'—')+'</button><br>'+esc(d.type)+(d.source?' · Project desk':'<br>'+esc(d.title))+'</td><td>'+esc(label(d))+'</td><td>'+esc(d.state)+(d.approved?'<br>'+esc(d.approved):'')+'</td><td>'+esc(d.date||'—')+(late(d)?'<br><b style="color:#bb4023">Overdue</b>':'')+'</td><td>'+esc(d.owner)+'</td></tr>').join('')+'</tbody></table>':'<p>No documents match. Add a document or change the filters.</p>';
  }
  function toggle(open){
    form.hidden=!open;q('[data-register]').hidden=open;
    q('[data-back]').hidden=q('[data-save]').hidden=!open;
    alert.textContent='';dirty=false;
  }
  function fields(){
    const approved=f.state.value==='Approved';
    f.submitted.disabled=f.state.value==='Draft';
    f.by.disabled=f.approved.disabled=f.link.disabled=!approved;
    if(!approved)f.link.checked=false;
  }
  function edit(d){
    if(d?.source){dlg.close();desk(d.source);return}
    if(!tasks.length){alert.textContent='Add a Gantt task first.';return}
    editing=d;form.reset();toggle(true);
    f.kind.value=d?.type??types[0];f.kind.disabled=!!d;
    f.task.value=d?.task??(tasks.some(r=>r.task.id===selected)?selected:tasks[0].task.id);
    f.rev.value='00';
    if(d)for(const k of ['ref','rev','title','owner','state','date','submitted','approved','by','note'])f[k].value=d[k]??'';
    f.ref.readOnly=!!d;
    q('[data-history]').innerHTML=d?'<button type="button" class="button" data-revise>New revision</button><h3>Revision history</h3>'+
      log.filter(x=>x.id===d.id).reverse().map(x=>'<p style="overflow-wrap:anywhere">'+esc([x.rev,x.state,x.title,x.taskName,x.owner,'Due '+x.date,x.submitted&&'Sent '+x.submitted,x.approved&&'Approved '+x.approved+' · '+x.by,x.linked&&'Start limit '+iso(x.floor),x.note,new Date(x.at).toLocaleString('en-GB')].filter(Boolean).join(' · '))+'</p>').join(''):'';
    if(d)q('[data-revise]').onclick=()=>{
      for(const k of ['rev','date','submitted','approved','by','note'])f[k].value='';
      f.state.value='Draft';fields();dirty=true;f.rev.focus();
    };
    fields();q('.dialog-body').scrollTop=0;
  }
  q('[data-new]').onclick=()=>edit(null);
  search.oninput=kind.onchange=status.onchange=draw;
  q('[data-list]').onclick=e=>{const b=e.target.closest('[data-row-index]');if(b)edit(rows[+b.dataset.rowIndex])};
  form.oninput=()=>{dirty=true;fields()};
  form.onsubmit=e=>{
    e.preventDefault();
    try{
      const data={id:editing?.id,type:f.kind.value};
      for(const k of ['ref','rev','title','owner','state','task','date','submitted','approved','by','note'])data[k]=f[k].value.trim();
      const {change,changes}=prepareDocument(model,plan,data,f.link.checked,now);
      if(f.link.checked&&!window.confirm('Set earliest start · '+iso(change.documentLog.at(-1).floor)+'\n'+changes.length+' dates change\n'+changes.slice(0,10).join('\n')+(changes.length>10?'\n…':'')))return;
      if(!save(change))fail('Plan changed. Reopen Document control.');
      dlg.close();
    }catch(err){alert.textContent=err.message}
  };
  q('[data-back]').onclick=()=>{if(discard())toggle(false)};
  q('header form').onsubmit=e=>{if(!discard())e.preventDefault()};
  dlg.oncancel=e=>{if(!discard())e.preventDefault()};
  dlg.onclose=()=>dlg.remove();toggle(false);draw();dlg.showModal();
}
