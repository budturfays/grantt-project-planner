import {revisedForecast} from './variations.mjs';
import {calculate,iso,today} from './schedule.mjs';
import {esc,pct,planningDialog} from './planning-dialog.mjs';
import {progressProfile} from './progress.mjs';
import {summarize,projectForecast} from './cash-flow.mjs';
import {laborSummary} from './labor-report.mjs';

const num=n=>Number(n.toFixed(2));
const money=n=>n==null?'—':(n/100).toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2});
const key=s=>s.trim().normalize().toLowerCase();

export function snapshot(model,now,count){
  const plan=calculate(model),profile=progressProfile(plan.rows);
  const open=plan.rows.filter(r=>!r.summary&&r.progress!==1&&r.task.actualFinish==null);
  const report=summarize(model.cashEntries??[],model.timeLogs??[],now);
  const input=revisedForecast(model);
  const forecast=[input?.contract,input?.remaining].every(n=>Number.isSafeInteger(n)&&n>=0)
    ?projectForecast(report,now,input.contract,input.remaining):null;
  let hours=0,unassigned=0;
  const days=Array.from({length:count},(_,i)=>{
    const groups=laborSummary(model,plan,now+i,now+i).groups;
    const assigned=[];
    for(const g of groups){
      if(!g.allocated)continue;
      if(g.capacity==null){unassigned+=g.allocated;continue}
      hours+=g.allocated;
      assigned.push({name:g.name,hours:g.allocated,limit:g.capacity});
    }
    return assigned;
  });
  return {title:model.title,planned:profile.planned(now),actual:profile.actual,
    late:open.filter(r=>r.end!=null&&r.end<now).length,cost:report.total.cost,
    profit:forecast?.profit??null,margin:forecast?.margin??null,unpriced:report.unpriced,
    hours,unassigned,days};
}

export function conflicts(rows){
  const result=[];
  for(let i=0;i<(rows[0]?.days.length??0);i++){
    const teams=new Map();
    for(const row of rows)for(const g of row.days[i]){
      const id=key(g.name);
      if(!teams.has(id))teams.set(id,{name:g.name,day:i,hours:0,limit:g.limit,projects:new Map()});
      const team=teams.get(id);
      team.hours+=g.hours;
      team.limit=Math.min(team.limit,g.limit);
      team.projects.set(row,(team.projects.get(row)??0)+g.hours);
    }
    for(const team of teams.values())if(team.projects.size>1&&team.hours>team.limit+1e-6)result.push(team);
  }
  return result;
}

export function portfolio(current,copies){
  const now=today(),sources=[{name:'Current plan',model:current},...copies];
  const cache=new Map();
  const dlg=planningDialog('portfolio','Portfolio',
    '<p class="planning-caption">Personal plans · '+iso(now)+' · THB · Saved copies reflect their save date. Select one version per project.</p>'+
    '<details open><summary style="cursor:pointer;font-weight:600">Choose projects</summary>'+
    '<div style="max-height:23vh;overflow:auto;margin:8px 0">'+sources.map((s,i)=>
      '<label style="display:flex;gap:9px;align-items:center;padding:7px 0;border-bottom:1px solid #94a3b840;cursor:pointer">'+
      '<input type="checkbox" style="flex:none;width:18px;height:18px;min-height:0" value="'+i+'" '+(i?'':'checked')+'>'+
      '<span style="overflow-wrap:anywhere">'+esc(s.model.title)+'<small style="display:block">'+esc(s.name)+(i?' · '+esc(new Date(s.at).toLocaleString('en-GB')):'')+'</small></span></label>').join('')+
    (copies.length?'':'<p>Save a copy in Project library to compare it with another plan.</p>')+'</div></details>'+
    '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><label>Workload <select aria-label="Workload window"><option>7</option><option selected>14</option><option>28</option></select> days</label><button type="button" class="button" data-reset>Current only</button></div>'+
    '<div data-results aria-live="polite"></div>');
  dlg.style.width='min(1060px,96vw)';
  const q=s=>dlg.querySelector(s),result=q('[data-results]'),checks=[...dlg.querySelectorAll('input[type=checkbox]')];
  function table(head,body){
    return '<div class="planning-scroll" style="overflow:auto;max-height:42vh"><table style="width:100%;font-variant-numeric:tabular-nums"><thead><tr>'+
      head.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+body.map(row=>'<tr>'+row.map((v,i)=>'<td style="padding:8px;'+(i?'white-space:nowrap':'min-width:132px;white-space:normal;overflow-wrap:anywhere')+'">'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  }
  function draw(){
    const count=Number(q('select').value),rows=[],titles=new Set();
    for(const box of checks.filter(c=>c.checked)){
      const s=sources[+box.value],name=key(s.model.title);
      if(titles.has(name)){result.textContent='Duplicate project title: '+s.model.title+'. Choose one copy or rename distinct projects before comparing.';return}
      titles.add(name);
      const id=box.value+'-'+count;
      try{
        if(!cache.has(id))cache.set(id,snapshot(s.model,now,count));
        rows.push(cache.get(id));
      }catch{result.textContent='Cannot calculate '+s.name+'. Deselect this copy and check its data.';return}
    }
    if(!rows.length){result.textContent='Select a project to compare.';return}
    const priced=rows.filter(r=>r.profit!=null),over=conflicts(rows);
    const sum=k=>rows.reduce((n,r)=>n+(r[k]??0),0);
    const stats=[['Projects',rows.length],['Overdue tasks',sum('late')],['Forecast profit ('+priced.length+'/'+rows.length+')',money(priced.length?sum('profit'):null)],['Assigned hours',num(sum('hours'))]];
    result.innerHTML='<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(165px,100%),1fr));gap:12px;padding:14px 0">'+stats.map(([k,v])=>'<div>'+k+'<strong style="display:block;font-size:18px;overflow-wrap:anywhere">'+v+'</strong></div>').join('')+'</div>'+
      table(['Project','Planned','Actual','Overdue','Actual cost','Profit','Margin','Assigned h'],rows.map(r=>[
        esc(r.title),pct(r.planned),pct(r.actual),r.late,money(r.cost),r.profit<0?'<b style="color:#c24125">'+money(r.profit)+'</b>':money(r.profit),
        r.margin==null?'—':r.margin.toFixed(2)+'%',num(r.hours)]))+
      '<p class="planning-caption">Profit includes only projects with saved forecasts. '+sum('unpriced')+' zero-rate time logs · '+num(sum('unassigned'))+' unassigned hours.</p>'+
      '<h3>Shared team overload · '+over.length+'</h3>'+
      '<p class="planning-caption">'+iso(now)+' to '+iso(now+count-1)+' · Matching names share one daily capacity. The lowest active limit is used. Only assigned tasks with estimated hours are included.</p>'+
      (over.length?table(['Team','Date','Hours / limit','Excess','Project hours'],over.map(g=>[esc(g.name),iso(now+g.day),num(g.hours)+' / '+num(g.limit),'+'+num(g.hours-g.limit),
        [...g.projects].map(([r,h])=>esc(r.title)+' · '+num(h)+' h').join('<br>')])):rows.length===1?'Select another project to check shared teams.':'No shared team exceeds its daily limit.');
  }
  dlg.onchange=draw;
  q('[data-reset]').onclick=()=>{checks.forEach((c,i)=>c.checked=i===0);draw()};
  dlg.onclose=()=>dlg.remove();draw();dlg.showModal();
}
