import {iso} from './schedule.mjs';
import {laborSummary} from './labor-report.mjs';
import {esc,planningDialog} from './planning-dialog.mjs';

const num=n=>n.toLocaleString('en-GB',{maximumFractionDigits:2});
const sum=(items,fn)=>items.reduce((s,r)=>s+fn(r),0);

export function reviewPlan(model,plan,path,today){
  const tasks=plan.rows.filter(r=>!r.summary);
  const issues=[],critical=[],near=[],late=[];
  let hours=0,earned=0,planned=0,estimated=0,missingProgress=0;
  for(const r of tasks){
    const float=path.float.get(r.task.id)?.work;
    if(r.issues.length||r.start==null||r.end==null){
      issues.push([r,r.issues.join(' · ')||'Missing dates']);
      continue;
    }
    if((r.progress??0)<1){
      if(r.end<today)late.push([r,(today-r.end)+' days overdue']);
      if(path.tasks.has(r.task.id))critical.push([r,'Critical']);
      else if(float>0&&float<=3)near.push([r,float+' workdays float']);
    }
    const h=r.task.estimatedHours;
    if(h>0&&r.work>0){
      estimated++;
      hours+=h;
      if(r.progress==null)missingProgress++;
      earned+=h*(r.progress??0);
      planned+=h*plan.calendar.work(r.start,Math.min(r.end,today))/r.work;
    }
  }
  const days=Array.from({length:14},(_,i)=>{
    const date=today+i;
    const {groups}=laborSummary(model,plan,date,date);
    const overload=groups.filter(g=>g.capacity!=null&&g.allocated>g.capacity+1e-6);
    const spare=new Map(groups.filter(g=>g.capacity>g.allocated).map(g=>[g.name,g.capacity-g.allocated]));
    return {date,spare,overload,hours:sum(groups,g=>g.allocated),unassigned:groups.find(g=>g.capacity==null)?.allocated??0};
  });
  // Reserve spare hours once per person. This is a capacity check only.
  for(const d of days)for(const g of d.overload){
    let excess=g.allocated-g.capacity;
    const slots=[];
    for(const next of days){
      if(next.date<=d.date||excess<1e-6)continue;
      const free=next.spare.get(g.name)??0;
      if(free<=0)continue;
      const h=Math.min(excess,free);
      next.spare.set(g.name,free-h);
      slots.push(iso(next.date)+' ('+num(h)+' h)');
      excess-=h;
    }
    if(excess>1e-6)slots.push(num(excess)+' h without capacity');
    g.options=slots.join(', ');
  }
  const logs=(model.timeLogs??[]).filter(l=>l.date<=today);
  return {tasks,issues,critical,near,late,days,hours,earned,planned,estimated,missingProgress,
    actual:sum(logs,l=>l.hours*l.rate),logged:sum(logs,l=>l.hours),unpriced:logs.some(l=>l.hours>0&&!l.rate)};
}

function exportReview(data){
  const rows=[['WBS','Task','Assignee','Finish','Review']];
  for(const list of [data.issues,data.late,data.critical,data.near]){
    for(const [r,note] of list)rows.push([r.wbs,r.task.name,r.task.owners?.join(', '),iso(r.end),note]);
  }
  for(const d of data.days)for(const g of d.overload)
    rows.push(['',g.tasks.map(t=>t.name).join(', '),g.name,iso(d.date),'Over capacity by '+num(g.allocated-g.capacity)+' h. Review capacity: '+g.options]);
  const cell=v=>{const s=String(v??'');return '"'+(/^\s*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"'};
  const csv=rows.map(row=>row.map(cell).join(',')).join('\r\n');
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));
  a.download='Schedule-review-'+iso(data.days[0].date)+'.csv';
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}

import {openLeveling} from './leveling.mjs';

export function openControls(model,plan,path,today,apply){
  const data=reviewPlan(model,plan,path,today);
  const sections=[['Schedule issues',data.issues],['Overdue',data.late],['Critical',data.critical],['Near critical',data.near]];
  const peak=Math.max(1,...data.days.map(d=>d.hours));
  const columns=data.days.map(d=>`<div style="flex:1;min-width:42px;text-align:center;font-size:12px">
    <div>${num(d.hours)}</div>
    <div style="height:${Math.round(58*d.hours/peak)}px;background:${d.overload.length?'#c44730':'#3574d4'};margin:3px 5px;border-radius:3px 3px 0 0"></div>
    ${iso(d.date).slice(5)}</div>`).join('');
  const conflicts=data.days.flatMap(d=>d.overload.map(g=>`<li>${iso(d.date)} · <b>${esc(g.name)}</b> · ${num(g.allocated)} / ${num(g.capacity)} h · ${esc(g.tasks.map(t=>t.name).join(', '))}<br>Later capacity · ${g.options}</li>`));
  const dialog=planningDialog('project-controls','Project Controls',`
    <p class="planning-caption">${esc(model.title)} · ${iso(today)} · Current plan · ${data.tasks.length} tasks</p>
    <div class="planning-form">${sections.map(([name,list],i)=>`<button type="button" class="button" data-section="${i}">${name} · ${list.length}</button>`).join('')}</div>
    <div class="planning-scroll" style="max-height:24dvh" data-results></div>
    <div class="planning-form"><h3>Workload · 14 days</h3><button type="button" class="button" data-level>Level resources</button></div>
    ${data.hours?`<p class="planning-caption">Planned hours per day · Red indicates an overloaded assignee · ${num(sum(data.days,d=>d.unassigned))} h unassigned</p>
    <div style="display:flex;align-items:end;overflow:auto;padding:6px 0">${columns}</div>
    ${conflicts.length?`<details open><summary>Over capacity · ${conflicts.length} person-days</summary><p class="planning-caption">Check float and dependencies before moving work. No dates have changed.</p><ul class="planning-scroll">${conflicts.join('')}</ul></details>`:'<p>No overload found for assigned estimates.</p>'}`:'<p class="planning-caption">Assign tasks and add estimates in Time &amp; Cost to see the daily workload.</p>'}
    <h3>Labor cost · THB</h3>
    <p>Logged through today · ${num(data.logged)} h · ฿${num(data.actual)}${data.unpriced?' · Some hours have zero rate':''}</p>
    <p class="planning-caption">${data.estimated} of ${data.tasks.length} tasks have usable estimates. Planned hours are spread across working days. Blank progress counts as zero (${data.missingProgress} estimates). Actual cost includes all logged tasks.</p>
    ${data.hours?`<label>Budget rate (THB/h) <input type="number" min="0" max="1000000" step="0.01" placeholder="Enter rate" data-rate></label>
    <p data-value aria-live="polite"></p>`:'<p>Planned and earned values require estimated hours.</p>'}
  `,'<button type="button" class="button" data-cost>Time &amp; Cost</button><button type="button" class="button primary" data-export>Review CSV</button>');
  const find=s=>dialog.querySelector(s);
  const show=i=>{
    const list=sections[i][1];
    dialog.querySelectorAll('[data-section]').forEach((b,j)=>{b.classList.toggle('primary',j===i);b.setAttribute('aria-pressed',String(j===i))});
    find('[data-results]').innerHTML=list.length?'<table><thead><tr><th>Task</th><th>Finish</th><th>Review</th></tr></thead><tbody>'+
      list.map(([r,note])=>`<tr><td><button class="button" data-act="jump" data-id="${esc(r.task.id)}">${r.wbs}</button> ${esc(r.task.name)}</td><td>${iso(r.end)||'—'}</td><td>${esc(note)}</td></tr>`).join('')+'</tbody></table>':'<p>No matching tasks.</p>';
    find('[data-results]').scrollTop=0;
  };
  dialog.querySelectorAll('[data-section]').forEach((b,i)=>b.onclick=()=>show(i));
  show(Math.max(0,sections.findIndex(([,list])=>list.length)));
  const rate=find('[data-rate]');
  if(rate)rate.oninput=()=>{
    const n=rate.valueAsNumber;
    find('[data-value]').textContent=n>0&&rate.validity.valid?
      'Budget ฿'+num(n*data.hours)+' · Planned value ฿'+num(n*data.planned)+' · Earned value ฿'+num(n*data.earned)+' · SPI '+(data.planned?num(data.earned/data.planned):'—')+
      ' · CPI '+(data.actual&&!data.unpriced&&data.estimated===data.tasks.length?num(n*data.earned/data.actual):'—'):'';
  };
  find('[data-export]').onclick=()=>exportReview(data);
  find('[data-level]').onclick=()=>{dialog.close();openLeveling(model,today,apply)};
  find('[data-cost]').onclick=()=>{dialog.close();document.querySelector('[data-act=labor]').click()};
  dialog.addEventListener('click',e=>{if(e.target.closest('[data-act=jump]'))dialog.close()});
  dialog.onclose=()=>dialog.remove();
  dialog.showModal();
}