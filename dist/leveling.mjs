import {calculate,day,iso} from './schedule.mjs';
import {esc,planningDialog} from './planning-dialog.mjs';

const owners=t=>[...new Set((t.owners??[]).map(s=>s.trim()).filter(Boolean))];
const finish=p=>Math.max(...p.rows.map(r=>r.end??-Infinity));
const fmt=h=>Number(h.toFixed(2))+' h';
const priority=t=>['P0','P1','P2','P3','P4'].indexOf(t.priority);
const maxDate=day('2199-12-31');

function workload(plan,model,start,count){
  const days=Array.from({length:count},()=>new Map());
  for(const r of plan.rows){
    if(r.summary||!r.work||!r.task.estimatedHours||r.end<start||r.start>=start+count)continue;
    const team=owners(r.task);
    if(!team.length)continue;
    const hours=r.task.estimatedHours/r.work/team.length;
    for(let d=Math.max(start,r.start);d<=Math.min(start+count-1,r.end);d++){
      if(r.calendar.isOff(d))continue;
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
  return {excess,total,days};
}

export function levelPlan(model,today,{keepFinish=true,clear=false,count=14}={}){
  if(![7,14,28].includes(count))throw Error('Choose 7, 14 or 28 days.');
  const base=calculate(model),before=workload(base,model,today,count);
  const logged=new Set((model.timeLogs??[]).filter(l=>l.hours>0).map(l=>l.taskId));
  const locked=r=>r.task.mode!=='Auto'||r.start==null||r.start<today||r.progress>0||r.task.actualStart!=null||r.task.actualFinish!=null||logged.has(r.task.id);
  const valid=p=>p.rows.every(r=>{
    const old=base.index.get(r.task.id);
    if(r.summary)return true;
    if(r.issues.length>old.issues.length||r.end>maxDate)return false;
    if(old.start===r.start)return true;
    return !locked(old)&&r.start!=null&&r.end!=null&&r.start>=today&&!r.issues.length&&
      (clear||(r.start>=old.start&&r.end<today+count&&(!r.task.estimatedHours||r.work>0)));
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
    load=workload(plan,model,today,count);
  }else{
    if(base.rows.some(r=>r.issues.length))throw new Error('Resolve schedule issues before leveling.');
    // Greedy search. Keep each accepted change free of new daily capacity conflicts.
    outer:while(load.excess.size&&trials<350){
      const candidates=new Set();
      for(const g of load.excess.values())for(const r of g.rows)
        if(!locked(r)&&r.duration>0&&r.end<today+count-1&&!moved.has(r.task.id))candidates.add(r);
      const rank=r=>priority(r.task)<0?5:priority(r.task);
      for(const r of [...candidates].sort((a,b)=>rank(b)-rank(a)||b.start-a.start)){
        const team=owners(r.task);
        for(let d=r.start+1;d+(r.end-r.start)<today+count;d++){
          if(r.calendar.isOff(d))continue;
          const work=r.calendar.work(d,d+r.end-r.start);
          if(team.some(n=>r.task.estimatedHours/work/team.length>(model.resources?.[n]?.hoursPerDay??8)+1e-6))continue;
          if(++trials>350)break outer;
          const next=tasks.map(t=>t.id===r.task.id?{...t,levelStart:d}:t);
          const p=calculate({...model,tasks:next});
          if(!valid(p)||(keepFinish&&finish(p)>finish(base)))continue;
          const w=workload(p,model,today,count);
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

function showDemand(root,before,after,start){
  const sum=entries=>entries.reduce((n,g)=>n+g.hours,0);
  const days=before.days.map((day,i)=>{
    const old=[...day.values()],next=[...after.days[i].values()];
    return {old,next,a:sum(old),b:sum(next),extra:next.reduce((n,g)=>n+Math.max(0,g.hours-g.capacity),0)};
  });
  const max=Math.max(1,...days.flatMap(d=>[d.a,d.b]));
  const bar=(h,color)=>'<span style="width:10px;border-radius:2px 2px 0 0;background:'+color+';height:'+h*100/max+'%"></span>';
  const label=(d,i)=>iso(start+i)+' · '+fmt(d.a)+' → '+fmt(d.b)+' · '+fmt(d.extra)+' over';
  root.innerHTML='<h3>Daily workload</h3><p class="planning-caption">Assigned hours · Grey current · Blue proposed · Red over capacity</p>'+
    '<div data-bars style="display:flex;overflow-x:auto;gap:2px;padding:3px 0">'+days.map((d,i)=>
    '<button type="button" data-day="'+i+'" aria-label="'+label(d,i)+'" title="'+label(d,i)+'" style="flex:1 0 38px;padding:4px 0;border:1px solid transparent;border-radius:4px;color:inherit;font:inherit;font-size:12px;cursor:pointer">'+
    '<span style="display:flex;gap:2px;align-items:end;justify-content:center;height:72px;border-bottom:1px solid #cad5e1">'+
    bar(d.a,'#aab9cd')+bar(d.b,d.extra>1e-6?'linear-gradient(to top,#3575cc '+(100-100*d.extra/d.b)+'%,#cc4934 0)':'#3575cc')+'</span>'+iso(start+i).slice(5)+'</button>').join('')+'</div><div data-detail></div>';
  const buttons=[...root.querySelectorAll('[data-day]')];
  function select(i){
    buttons.forEach((b,j)=>{
      b.setAttribute('aria-pressed',String(i===j));
      b.style.background=i===j?'#eaf3ff':'transparent';
      b.style.borderColor=i===j?'#6497da':'transparent';
    });
    const d=days[i],detail=root.querySelector('[data-detail]');
    const names=[...new Set([...d.old,...d.next].map(g=>g.name))];
    const entries=groups=>new Map(groups.map(g=>[g.name,g]));
    const old=entries(d.old),next=entries(d.next);
    const tasks=g=>g?.rows.map(r=>esc(r.wbs+' '+r.task.name)).join('<br>')||'—';
    detail.innerHTML='<p><b>'+label(d,i)+'</b></p>'+(names.length?
      '<div class="planning-scroll" style="max-height:190px"><table style="table-layout:fixed;width:100%"><thead><tr><th>Team / limit</th><th>Current</th><th>Proposed</th></tr></thead><tbody>'+
      names.map(name=>{
        const a=old.get(name),b=next.get(name);
        const cell=g=>'<td style="white-space:normal;overflow-wrap:anywhere;vertical-align:top"><b>'+fmt(g?.hours??0)+'</b>'+
          (g&&g.hours>g.capacity+1e-6?' <strong style="color:#b53120">+'+fmt(g.hours-g.capacity)+'</strong>':'')+'<br>'+tasks(g)+'</td>';
        return '<tr><td style="white-space:normal;overflow-wrap:anywhere">'+esc(name)+'<br>'+fmt((a||b).capacity)+'</td>'+cell(a)+cell(b)+'</tr>';
      }).join('')+'</tbody></table></div>':'<p>No assigned hours on this date.</p>');
  }
  buttons.forEach((b,i)=>b.onclick=()=>select(i));
  const first=days.findIndex(d=>d.old.some(g=>g.hours>g.capacity+1e-6));
  const index=first<0?Math.max(0,days.findIndex(d=>d.a>0)):first;
  select(index);
  const strip=root.querySelector('[data-bars]');
  strip.scrollLeft=buttons[index].offsetLeft-buttons[0].offsetLeft-strip.clientWidth/2+20;
}

export function openLeveling(model,today,apply){
  const signature=JSON.stringify(model);
  const dlg=planningDialog('leveling','Resource Leveling',`
    <p class="planning-caption">Assigned work with estimated hours. Lower priorities move first. Manual, past, started and logged tasks stay fixed.</p>
    <div class="planning-form"><label>Planning window<select data-window><option value="7">7 days</option><option value="14" selected>14 days</option><option value="28">28 days</option></select></label><label style="display:flex;align-items:center;gap:6px;min-height:34px"><input style="width:17px;height:17px;min-height:0" type="checkbox" checked data-keep> Keep project finish</label>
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
      result=levelPlan(model,today,{clear,count:Number(q('[data-window]').value),keepFinish:q('[data-keep]').checked});
      const {base,plan,changes,before,load,limited,changed}=result;
      const dates=r=>iso(r.start)+(r.start===r.end?'':'<br>'+iso(r.end));
      const end=p=>Number.isFinite(finish(p))?iso(finish(p)):'—';
      output.innerHTML=`<p><b>Excess hours</b> ${fmt(before.total)} → ${fmt(load.total)}<br>
        Project finish · ${end(base)} → ${end(plan)}</p>`+
        '<div data-demand style="min-width:0;max-width:100%"></div>'+
        (changes.length?'<div class="planning-scroll"><table style="table-layout:fixed;width:100%;font-size:12px"><thead><tr><th>Task</th><th>Current</th><th>Proposed</th></tr></thead><tbody>'+
          changes.map(r=>`<tr><td style="white-space:normal;overflow-wrap:anywhere">${r.wbs} ${esc(r.task.name)}</td><td style="padding:4px 1px">${dates(base.index.get(r.task.id))}</td><td style="padding:4px 1px">${dates(r)}</td></tr>`).join('')+'</tbody></table></div>':
          '<p>'+(clear?(changed?'Limits can be released without moving dates.':'No eligible limits.'):before.total?'No safe move found within this window.':'No overload for assigned estimates.')+'</p>')+
        (limited?'<p>Search limit reached. Review remaining conflicts.</p>':'')+
        (load.excess.size?'<details open><summary>Remaining overload</summary><ul class="planning-scroll">'+[...load.excess.values()].map(g=>`<li>${iso(g.date)} · ${esc(g.name)} · +${fmt(g.extra)}</li>`).join('')+'</ul></details>':'');
      showDemand(q('[data-demand]'),before,load,today);
      save.disabled=!changed;
    }catch(e){output.textContent=e.message}
  }
  q('[data-window]').onchange=q('[data-keep]').onchange=q('[data-run]').onclick=()=>preview();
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
