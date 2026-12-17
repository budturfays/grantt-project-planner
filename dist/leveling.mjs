import {calculate,day,iso} from './schedule.mjs';
import {esc,planningDialog} from './planning-dialog.mjs';

const owners=t=>[...new Set((t.owners??[]).map(s=>s.trim()).filter(Boolean))];
const finish=p=>Math.max(...p.rows.map(r=>r.end??-Infinity));
const fmt=h=>Number(h.toFixed(2))+' h';
const priority=t=>['P0','P1','P2','P3','P4'].indexOf(t.priority);
const maxDate=day('2199-12-31');

function workload(plan,model,start){
  const days=Array.from({length:14},()=>new Map());
  for(const r of plan.rows){
    if(r.summary||!r.work||!r.task.estimatedHours||r.end<start||r.start>=start+14)continue;
    const team=owners(r.task);
    if(!team.length)continue;
    const hours=r.task.estimatedHours/r.work/team.length;
    for(let d=Math.max(start,r.start);d<=Math.min(start+13,r.end);d++){
      if(plan.calendar.isOff(d))continue;
      const daily=days[d-start];
      for(const name of team){
        if(!daily.has(name))daily.set(name,{name,capacity:model.resources?.[name]?.hoursPerDay??8,hours:0,rows:[]});
        const entry=daily.get(name);
        entry.hours+=hours;
        entry.rows.push(r);
      }
    }
  }
  const excess=new Map();
  let total=0;
  days.forEach((daily,i)=>{
    for(const g of daily.values())if(g.hours>g.capacity+1e-6){
      const key=JSON.stringify([i,g.name]),extra=g.hours-g.capacity;
      excess.set(key,{...g,date:start+i,extra});
      total+=extra;
    }
  });
  return {excess,total};
}

export function levelPlan(model,today,{keepFinish=true,clear=false}={}){
  const base=calculate(model),before=workload(base,model,today);
  const logged=new Set((model.timeLogs??[]).filter(l=>l.hours>0).map(l=>l.taskId));
  const locked=r=>r.task.mode!=='Auto'||r.start==null||r.start<today||r.progress>0||logged.has(r.task.id);
  const valid=p=>p.rows.every(r=>{
    const old=base.index.get(r.task.id);
    if(r.summary)return true;
    if(r.issues.length>old.issues.length||r.end>maxDate)return false;
    if(old.start===r.start)return true;
    return !locked(old)&&r.start!=null&&r.end!=null&&r.start>=today&&!r.issues.length&&
      (clear||(r.start>=old.start&&r.end<today+14&&(!r.task.estimatedHours||r.work>0)));
  });
  let tasks=model.tasks,plan=base,load=before,trials=0;
  const moved=new Set();
  if(clear){
    tasks=tasks.map(t=>{
      if(t.levelStart==null||locked(base.index.get(t.id)))return t;
      const copy={...t};delete copy.levelStart;return copy;
    });
    plan=calculate({...model,tasks});
    if(!valid(plan))throw new Error('Removing these limits would affect protected tasks or invalidate dates.');
    load=workload(plan,model,today);
  }else{
    if(base.rows.some(r=>r.issues.length))throw new Error('Resolve schedule issues before leveling.');
    // Greedy search. Keep each accepted change free of new daily capacity conflicts.
    outer:while(load.excess.size&&trials<350){
      const candidates=new Set();
      for(const g of load.excess.values())for(const r of g.rows)
        if(!locked(r)&&r.duration>0&&r.end<today+13&&!moved.has(r.task.id))candidates.add(r);
      const rank=r=>priority(r.task)<0?5:priority(r.task);
      for(const r of [...candidates].sort((a,b)=>rank(b)-rank(a)||b.start-a.start)){
        const team=owners(r.task);
        for(let d=r.start+1;d+(r.end-r.start)<today+14;d++){
          if(plan.calendar.isOff(d))continue;
          const work=plan.calendar.work(d,d+r.end-r.start);
          if(team.some(n=>r.task.estimatedHours/work/team.length>(model.resources?.[n]?.hoursPerDay??8)+1e-6))continue;
          if(++trials>350)break outer;
          const next=tasks.map(t=>t.id===r.task.id?{...t,levelStart:d}:t);
          const p=calculate({...model,tasks:next});
          if(!valid(p)||(keepFinish&&finish(p)>finish(base)))continue;
          const w=workload(p,model,today);
          if(w.total>=load.total-1e-6)continue;
          if([...w.excess].some(([k,g])=>g.extra>(load.excess.get(k)?.extra??0)+1e-6))continue;
          tasks=next;load=w;plan=p;moved.add(r.task.id);
          continue outer;
        }
      }
      break;
    }
  }
  const changes=plan.rows.filter(r=>!r.summary&&r.start!==base.index.get(r.task.id).start);
  return {tasks,base,plan,changes,before,load,limited:trials>=350,changed:tasks.some((t,i)=>t!==model.tasks[i])};
}

export function openLeveling(model,today,apply){
  const signature=JSON.stringify(model);
  const dlg=planningDialog('leveling','Resource Leveling',`
    <p class="planning-caption">Next 14 days · Assigned work with estimated hours. Lower priorities move first. Manual, past, started and logged tasks stay fixed.</p>
    <div class="planning-form"><label style="display:flex;align-items:center;gap:6px;min-height:34px"><input style="width:17px;height:17px;min-height:0" type="checkbox" checked data-keep> Keep project finish</label>
    <button class="button" data-run>Preview</button>
    <button class="button" data-clear>Remove limits…</button></div>
    <div data-preview aria-live="polite"></div>
    <p class="planning-caption">Moved tasks stay Auto with an earliest start limit. Use Remove limits to preview releasing those dates. Limits apply in the web planner and may be lost in Excel.</p>`,
    '<button type="button" class="button" data-back>Cancel</button><button type="button" class="button primary" data-apply disabled>Apply</button>');
  const q=s=>dlg.querySelector(s),output=q('[data-preview]'),save=q('[data-apply]');
  let result;
  q('[data-clear]').hidden=!model.tasks.some(t=>t.levelStart!=null);
  function preview(clear=false){
    save.disabled=true;
    save.textContent=clear?'Remove limits':'Apply';
    try{
      result=levelPlan(model,today,{clear,keepFinish:q('[data-keep]').checked});
      const {base,plan,changes,before,load,limited,changed}=result;
      const dates=r=>iso(r.start)+(r.start===r.end?'':'<br>'+iso(r.end));
      const end=p=>Number.isFinite(finish(p))?iso(finish(p)):'—';
      output.innerHTML=`<p><b>Excess hours</b> ${fmt(before.total)} → ${fmt(load.total)}<br>
        Project finish · ${end(base)} → ${end(plan)}</p>`+
        (changes.length?'<div class="planning-scroll"><table style="table-layout:fixed;width:100%;font-size:12px"><thead><tr><th>Task</th><th>Current</th><th>Proposed</th></tr></thead><tbody>'+
          changes.map(r=>`<tr><td style="white-space:normal;overflow-wrap:anywhere">${r.wbs} ${esc(r.task.name)}</td><td style="padding:4px 1px">${dates(base.index.get(r.task.id))}</td><td style="padding:4px 1px">${dates(r)}</td></tr>`).join('')+'</tbody></table></div>':
          '<p>'+(clear?(changed?'Limits can be released without moving dates.':'No eligible limits.'):before.total?'No safe move found within this window.':'No overload for assigned estimates.')+'</p>')+
        (limited?'<p>Search limit reached. Review remaining conflicts.</p>':'')+
        (load.excess.size?'<details open><summary>Remaining overload</summary><ul class="planning-scroll">'+[...load.excess.values()].map(g=>`<li>${iso(g.date)} · ${esc(g.name)} · +${fmt(g.extra)}</li>`).join('')+'</ul></details>':'');
      save.disabled=!changed;
    }catch(e){output.textContent=e.message}
  }
  q('[data-keep]').onchange=q('[data-run]').onclick=()=>preview();
  q('[data-clear]').onclick=()=>preview(true);
  q('[data-back]').onclick=()=>dlg.close();
  save.onclick=()=>{
    if(!apply(model,signature,result.tasks)){
      save.disabled=true;output.textContent='Schedule changed. Close and reopen Project Controls.';return;
    }
    dlg.close();
  };
  dlg.onclose=()=>dlg.remove();
  dlg.showModal();
  preview();
}
