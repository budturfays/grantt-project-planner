import {pathReport} from './path-report.mjs';
import {revisedForecast} from './variations.mjs';
import {summarize,projectForecast} from './cash-flow.mjs';
import {executive,summary,downloadDeck} from './executive.mjs';
import {siteDesk} from './site-records.mjs';
import {quality,healthReport,baselineReport} from './plan-review.mjs';
import {openLeveling} from './leveling.mjs';
import {weekly,readiness,drawingLine,drawingRegister,readDrawings,eligible,suggestCuts} from './site-week.mjs';
import {construction,deliveries,itemLine,readItems,suppliesMarkup,printLayout} from './construction.mjs';
import {calculate,day,iso,today} from './schedule.mjs';
import {esc,pct,planningDialog} from './planning-dialog.mjs';
import {laborSummary} from './labor-report.mjs';
import {progressProfile} from './progress.mjs';

const leaf=p=>p.rows.filter(r=>!r.summary);
const finish=rows=>rows.reduce((end,r)=>r.end!=null&&(end==null||r.end>end)?r.end:end,null);
const stamp=n=>iso(n)||'—';
const num=n=>Number(n.toFixed(2));
const label=r=>esc(r.wbs+'  '+r.task.name);
const span=(n,cls='')=>'<span class="'+cls+'">'+n+'</span>';
const diff=n=>n==null?'—':span((n>0?'+':'')+n+' d',n>0?'risk':n<0?'good':'');
const table=(heads,rows)=>rows.length?'<div class="field-table"><table><thead><tr>'+heads.map(s=>'<th>'+s+'</th>').join('')+'</tr></thead><tbody>'+rows.map(c=>'<tr>'+c.map((v,i)=>'<td data-column="'+heads[i]+'">'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p>No matching tasks.</p>';
const stats=items=>'<div class="field-stats">'+items.map(([k,v])=>'<div>'+k+'<strong>'+v+'</strong></div>').join('')+'</div>';
const note=s=>'<p class="field-note">'+s+'</p>';
const btn=(action,text,primary=false)=>'<button type="button" class="button'+(primary?' primary':'')+'" data-field="'+action+'">'+text+'</button>';
export const tabs={overview:'Dashboard',executive:'Executive',weekly:'Weekly report',meeting:'Site meeting',daily:'Daily report',inspection:'Inspections',procurement:'Procurement',payment:'Payments',health:'Schedule health',paths:'Critical Path Analysis',baselines:'Compare baselines',client:'Client report',delay:'Delay & baseline',recover:'Recovery plan',crew:'Manpower',ahead:'Lookahead',update:'Progress',actuals:'Actual dates',forecast:'Forecast & EVM',materials:'Materials',drawings:'Shop drawings',backup:'Backups',keys:'Shortcuts'};

const recentKey='grantt.desk.recent.v1';
export function recentPages(){
  try{
    const saved=JSON.parse(localStorage.getItem(recentKey));
    if(!Array.isArray(saved))return [];
    return [...new Set(saved.filter(k=>typeof k==='string'&&k!=='overview'&&Object.hasOwn(tabs,k)))].slice(0,3);
  }catch{return []}
}
export function clearRecentPages(){
  try{localStorage.removeItem(recentKey)}catch{}
}
function rememberPage(key){
  if(key==='overview'||!Object.hasOwn(tabs,key))return;
  const recent=recentPages();
  if(recent[0]===key)return;
  try{
    localStorage.setItem(recentKey,JSON.stringify([key,...recent.filter(k=>k!==key)].slice(0,3)));
  }catch{} // Private browsing or storage limits must not interrupt the report.
}

const deskGroups=[
  ['Overview','ภาพรวม',['overview','executive','paths','health','ahead']],
  ['Schedule','แผนงาน',['update','actuals','baselines','delay','recover','forecast']],
  ['Site & costs','หน้างานและต้นทุน',['crew','materials','procurement','drawings','inspection','payment']],
  ['Reports','รายงาน',['daily','weekly','meeting','client']],
  ['Utilities','เครื่องมือ',['backup','keys']]
];
function deskNavigation(mobile){
  const thai=document.documentElement.dataset.workspaceLanguage==='th';
  return deskGroups.map(([en,th,keys])=>{
    const label=thai?th:en;
    if(mobile)return '<optgroup label="'+label+'">'+keys.map(k=>'<option value="'+k+'">'+tabs[k]+'</option>').join('')+'</optgroup>';
    return '<div class="desk-category">'+label+'</div>'+keys.map(k=>btn(k,tabs[k])).join('');
  }).join('');
}

export function manpower(model,plan,start,count,hours,team=null){
  return Array.from({length:count},(_,i)=>{
    const date=start+i,{groups}=laborSummary(model,plan,date,date);
    const selected=team==null?groups:groups.filter(g=>g.name===team);
    const demand=selected.reduce((s,g)=>s+g.allocated,0);
    const capacity=selected.length&&selected.every(g=>g.capacity!=null||!g.allocated)?selected.reduce((s,g)=>s+(g.capacity??0),0):null;
    return {date,demand,people:demand/hours,capacity,assignments:team==null?[]:selected.flatMap(g=>g.tasks),over:selected.filter(g=>g.capacity!=null&&g.allocated>g.capacity+1e-6)};
  });
}
export function simulate(model,cuts){
  const tasks=model.tasks.map(t=>cuts.has(t.id)?{...t,duration:t.duration-cuts.get(t.id)}:t);
  const plan=calculate({...model,tasks});
  return {tasks,plan,end:finish(leaf(plan))};
}
export function executiveFinance(model,now){
  const report=summarize(model.cashEntries??[],model.timeLogs??[],now);
  const {total:t,unpriced,overdue}=report;
  const input=revisedForecast(model);
  const ready=[input?.contract,input?.remaining].every(n=>Number.isSafeInteger(n)&&n>=0);
  const f=projectForecast(report,now,ready?input.contract:0,ready?input.remaining:0);
  const thb=n=>n==null?'—':span((n/100).toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2}),n<0?'risk':'');
  const metrics=[['Budget',thb(t.budget||null)],['Actual cost',thb(t.cost)],['Forecast profit',thb(ready?f.profit:null)],
    ['Profit margin',ready&&f.margin!=null?span(f.margin.toFixed(2)+'%',f.margin<0?'risk':''):'—'],
    ['Cost at completion',thb(ready?f.estimate:null)],['Budget variance',thb(ready?f.variance:null)],
    ['Net cash',thb(t.inflow-t.outflow)],['Funding gap',f.gap?span(thb(f.gap),'risk'):'—']];
  const alerts=[];
  if(f.gap)alerts.push('Largest cash shortfall · '+f.when);
  if(overdue)alerts.push(overdue+' overdue cash entries');
  if(unpriced)alerts.push(unpriced+' time logs without rates');
  if(ready&&f.variance<0)alerts.push('Estimated cost exceeds budget');
  if(ready&&f.profit<0)alerts.push('Forecast loss');
  return '<div class="field-links" data-private-finance style="display:block;min-width:0;overflow-wrap:anywhere">'+
    '<details open><summary style="cursor:pointer;font-weight:600">Financial outlook · THB · Private</summary>'+
    note('Excluded from Print / PDF and PowerPoint. '+(ready?'Estimate dated '+stamp(input.date)+'.':'Set contract and cost to complete in Cost &amp; Cash Flow → Forecast.'))+
    stats(metrics)+(alerts.length?note(span(alerts.join(' · '),'risk')):'')+
    note('Cash outlook includes recorded receipts and payments only. Overdue entries fall in the current month.')+'</details></div>';
}

export function openField({model,plan,purchases,personal=false,path,baseline,tab,apply,history,restore,showPath,pathFilter}){
  const rows=leaf(plan),now=today(),end=finish(rows),base=new Map((baseline?.rows||[]).map(r=>[r.id,r]));
  const remaining=rows.filter(r=>r.progress!==1);
  const late=remaining.filter(r=>r.end!=null&&r.end<now);
  const critical=r=>path.tasks.has(r.task.id);
  const gap=r=>base.get(r.task.id)?.end!=null&&r.end!=null?r.end-base.get(r.task.id).end:null;
  const candidates=remaining.filter(r=>eligible(r,now)).sort((a,b)=>Number(critical(b))-Number(critical(a))||b.end-a.end);
  const audit=quality(rows,now),list=(model.revisions??[]).filter(p=>Array.isArray(p.rows));
  const ref=Math.max(0,list.findIndex(p=>p.id===baseline?.id));
  const pins=[ref,...list.map((_,i)=>i).reverse().filter(i=>i!==ref).slice(0,2)];
  const teams=[...new Set([...Object.keys(model.resources??{}),...rows.flatMap(r=>(r.task.owners??[]).map(x=>x.trim())).filter(Boolean),'Unassigned'])];
  let changed=false,team=null;
  const risks=readiness(rows,now,model.documentLog,model.purchaseOrders).filter(x=>x.issues.length);
  const dlg=planningDialog('field-center','Project desk',
    '<select class="desk-nav" aria-label="Project tool">'+deskNavigation(true)+'</select>'+
    '<nav aria-label="Project tools">'+deskNavigation(false)+'</nav><section></section>',
    '<span role="status"></span><div data-buttons></div>');
  const q=s=>dlg.querySelector(s),panel=q('section'),status=q('[role=status]'),buttons=q('[data-buttons]');
  const settings={paper:'A4',orientation:'landscape',scale:100,title:'',client:'',revision:'',prepared:'',checked:'',approved:''};
  const actuals=new Map(),drafts=new Map(),cuts=new Map(),supplies=new Map();
  let start=now,count=14,shift=8,target=finish(baseline?.rows||[])??end,preview,logo='',backups=[];
  let horizon=14,report,nearDays=pathFilter?.days??3,pathView=pathFilter?.mode??'risk';
  const notice=t=>status.textContent=t;
  const site=siteDesk({model,rows,now,table,stats,label,note,btn,draw,notice});
  const period=()=>'<div class="field-form"><label>From <input type="date" data-start value="'+iso(start)+'"></label><label>Weeks <select data-count>'+[14,21,28].map(n=>'<option value="'+n+'" '+(count===n?'selected':'')+'>'+n/7+'</option>').join('')+'</select></label>'+
    (tab==='crew'?'<label>Hours / person <input data-shift type="number" min="1" max="24" step=".5" value="'+shift+'"></label>':'')+'</div>';
  function recovery(){
    preview=simulate(model,cuts);
    const blocked=leaf(preview.plan).filter(r=>r.issues.length||r.end==null);
    q('[data-impact]').innerHTML=stats([['Current finish',stamp(end)],['Trial finish',stamp(preview.end)],['Days saved',end!=null&&preview.end!=null?end-preview.end:'—'],['Vs target',diff(target!=null&&preview.end!=null?preview.end-target:null)]])+
      (blocked.length?note('Resolve missing dates or schedule issues first · '+blocked.map(r=>esc(r.wbs)).join(', ')):'');
    q('[data-field=save]').disabled=!!blocked.length||!cuts.size;
    for(const el of panel.querySelectorAll('[data-trial]'))el.textContent=stamp(preview.plan.index.get(el.dataset.trial).end);
  }
  let lastPage;
  function draw(){
    notice('');
    q('.desk-nav').value=tab;
    for(const b of dlg.querySelectorAll('nav button'))b.setAttribute('aria-pressed',String(b.dataset.field===tab));
    const editable=['update','recover','materials','drawings','actuals'].includes(tab);
    buttons.innerHTML=editable?btn('save',tab==='recover'?'Apply plan':'Save changes',true):
      ['keys','backup'].includes(tab)?'':'<label class="field-logo">Logo<input type="file" accept="image/png,image/jpeg" data-logo></label>'+btn('layout','Layout')+btn('pdf','Print / PDF');
    let html='<div class="field-title"><img alt="" '+(logo?'src="'+logo+'"':'hidden')+'><div><strong>'+esc(model.title)+'</strong><small>'+tabs[tab]+' · '+iso(now)+'</small></div></div>';
    if(tab==='executive'){
      report=executive(model,plan,baseline,now,horizon);
      const urgent=late.filter(r=>r.task.actualFinish==null&&critical(r)).sort((a,b)=>a.end-b.end);
      const focus=urgent[0];
      const highlights='<div class="field-links">'+btn('delay','Critical overdue · '+urgent.length)+
        btn('risk-list','Supply & approval risks · '+risks.length)+btn('recover','Recovery plan')+'</div>'+
        (focus?note(span('Oldest critical delay · '+label(focus)+' · '+(now-focus.end)+' days overdue','risk')):'')+
        (personal?executiveFinance(model,now):'');
      html+=summary(report,{table,stats,note,highlights});
      buttons.insertAdjacentHTML('beforeend',btn('slides','PowerPoint',true));
    }
    if(tab==='procurement'&&purchases)html+='<div class="field-links">'+btn('purchases','Procurement tracker',true)+'</div>';
    html+=site.render(tab);
    if(site.drafts.size)buttons.insertAdjacentHTML('beforeend',btn('save','Save changes',true));
    if(tab==='weekly')html+=weekly(rows,now,{table,stats,label,stamp,note,critical,log:model.documentLog,orders:model.purchaseOrders});
    if(tab==='drawings')html+=note('Track each revision separately. Approval due is compared with the task start.')+drawingRegister(rows);
    if(tab==='client'){
      const profile=progressProfile(plan.rows);
      const delta=finish(baseline?.rows??[]);
      html+='<div class="client-meta"><span>Client <b>'+esc(settings.client||'—')+'</b></span><span>Revision <b>'+esc(settings.revision||'—')+'</b></span><span>Baseline <b>'+esc(baseline?.name||'—')+'</b></span></div>'+
        stats([['Scheduled finish',stamp(end)],['Vs baseline',diff(end==null||delta==null?null:end-delta)],['Planned',pct(profile.planned(now))],['Actual',pct(profile.actual)]])+
        '<h3>Schedule status</h3>'+table(['Activity','Start','Finish','Done','Status'],plan.rows.map(r=>[
          r.summary?'<strong>'+label(r)+'</strong>':label(r),stamp(r.start),stamp(r.end),pct(r.progress),
          r.summary?'Phase':r.progress===1?'Complete':r.end==null?'Unscheduled':r.end<now?span((now-r.end)+' d overdue','risk'):r.progress>0?'In progress':'Pending']))+
        '<div class="client-sign">'+[['Prepared by',settings.prepared],['Checked by',settings.checked],['Approved by',settings.approved]].map(([title,name])=>'<div>'+title+'<strong>'+esc(name)+'</strong><small>Date __________________</small></div>').join('')+'</div>';
    }
    if(tab==='paths')html+=pathReport(rows,path,nearDays,pathView,{table,note,stats,label});
    if(tab==='health')html+=healthReport(audit,{table,note,stats,label});
    if(tab==='baselines')html+=baselineReport(rows,list,pins,changed,{table,note,stats,diff});
    if(tab==='overview'){
      const profile=progressProfile(plan.rows),pending=remaining.filter(critical);
      html+=stats([['Finish',stamp(end)],['Planned',pct(profile.planned(now))],['Actual',pct(profile.actual)],['Complete',rows.length-remaining.length+' / '+rows.length]])+
        '<div class="field-links">'+btn('executive','Executive')+btn('paths','Critical Path Analysis')+btn('meeting','Site meeting')+btn('daily','Daily report')+btn('health','Data quality '+(audit.score==null?'—':audit.score+'%'))+btn('baselines','Compare baselines')+btn('weekly','Weekly report')+btn('drawings','Shop drawings')+btn('delay',late.length+' overdue')+btn('recover',pending.length+' critical open')+btn('update','Update progress')+'</div>'+
        '<h3>Attention required</h3>'+table(['Task','Finish','Done','Reason'],remaining.filter(r=>r.issues.length||late.includes(r)||critical(r)||r.end==null).sort((a,b)=>(a.end??Infinity)-(b.end??Infinity)).map(r=>[label(r),stamp(r.end),pct(r.progress),esc(r.issues.join(', '))|| (r.end==null?'Missing dates':late.includes(r)?span((now-r.end)+' d overdue','risk'):'Critical')]));
    }
    if(tab==='delay'){
      html+=note(baseline?'Baseline · '+esc(baseline.name)+' · Positive values mean a later finish.':'Select a baseline under Tools → Revisions to compare finish dates. Overdue days use today.')+
        stats([['Baseline finish',stamp(finish(baseline?.rows||[]))],['Current finish',stamp(end)],['Late vs baseline',rows.filter(r=>gap(r)>0).length],['Overdue',late.length]])+
        table(['Task','Baseline','Current','Shift','Overdue','Path / float'],[...rows].sort((a,b)=>(gap(b)??0)-(gap(a)??0)).map(r=>[label(r),stamp(base.get(r.task.id)?.end),stamp(r.end),diff(gap(r)),late.includes(r)?span((now-r.end)+' d','risk'):'—',critical(r)?'Critical':path.float.has(r.task.id)?path.float.get(r.task.id).work+' wd':'—']))+
        note('Task delays overlap. Compare project finish dates for the net change.')+
        '<h3 data-risk-list>Delivery & approval risks</h3>'+table(['Task','Type','Reference','Due','Start','Review'],risks.map(x=>[label(x.r),x.type,esc(x.name),stamp(x.date),stamp(x.r.start),x.issues.join(' · ')]))+
        '<div class="field-links">'+btn('recover','Recovery plan')+btn('materials','Materials')+btn('drawings','Shop drawings')+'</div>';
    }
    if(tab==='ahead'){
      const list=remaining.filter(r=>r.start!=null&&r.end!=null&&r.start<start+count&&r.end>=start).sort((a,b)=>a.start-b.start);
      html+=period()+note(iso(start)+' → '+iso(start+count-1)+' · '+list.length+' unfinished tasks in this window')+
        table(['Task','Start','Finish','Assigned','Done'],list.map(r=>[label(r),stamp(r.start),stamp(r.end),esc(r.task.owners?.join(', ')||r.task.lead||'—'),pct(r.progress)]));
    }
    if(tab==='crew'){
      const days=manpower(model,plan,start,count,shift,team),max=Math.max(1,...days.map(d=>d.people));
      const picker='<div class="field-form"><label>Team / person<select data-crew-choice><option value="-1">All</option>'+
        teams.map((name,i)=>'<option value="'+i+'" '+(name===team?'selected':'')+'>'+esc(name)+'</option>').join('')+
        '</select></label>'+btn('level','Resource leveling')+'</div>';
      const total=days.reduce((s,d)=>s+d.demand,0);
      const excess=days.reduce((s,d)=>s+d.over.reduce((n,g)=>n+g.allocated-g.capacity,0),0);
      html+=picker+'<h3>'+esc(team??'All resources')+'</h3>'+stats([['Planned hours',num(total)],['Peak people equiv.',num(Math.max(...days.map(d=>d.people)))],['Overload days',days.filter(d=>d.over.length).length],['Excess hours',num(excess)]]);
      if(team!=null)html+=note('Resource leveling checks the entire project. Capacity is based on resource calendars.');
      const missing=rows.filter(r=>r.duration>0&&(!r.task.estimatedHours||!r.work));
      html+=period()+note(iso(start)+' → '+iso(start+count-1)+' · Planned hours ÷ '+shift+' h per person. '+missing.length+' tasks in the project lack hours or working days.')+
        '<div class="field-bars">'+days.map(d=>'<div title="'+iso(d.date)+'"><b>'+num(d.people)+'</b><i class="'+(d.over.length?'hot':'')+'" style="height:'+100*d.people/max+'px"></i>'+iso(d.date).slice(8)+'</div>').join('')+'</div>'+
        '<h3>Daily demand & overload</h3>'+table(['Date','Hours','Capacity (h)','People equiv.','Over capacity'],days.map(d=>[iso(d.date),num(d.demand),d.capacity==null?'—':num(d.capacity),num(d.people),d.over.map(g=>span(esc(g.name)+' +'+num(g.allocated-g.capacity)+' h','risk')).join(', ')||'—']))+
        (team==null?'':'<h3>Assigned work</h3>'+table(['Date','Task','Hours'],days.flatMap(d=>d.assignments.map(a=>[iso(d.date),esc(a.name),num(a.hours)]))))+
        (missing.length?note('Check estimates · '+missing.map(r=>esc(r.wbs)).join(', ')):'');
    }
    if(tab==='recover'){
      html+='<label class="field-form">Target finish <input type="date" data-target value="'+stamp(target)+'"></label><div class="field-links">'+btn('suggest','Suggest cuts')+'</div><div data-impact></div>'+
        note('Reduce calendar days for unstarted tasks. Dependencies recalculate. Suggestions test up to 24 scenarios, critical tasks first. Verify crew, approvals and materials before applying.')+
        table(['Task','Days','Cut days','Trial finish'],candidates.map(r=>[label(r)+(critical(r)?' · Critical':''),r.duration,'<input aria-label="Cut days '+r.wbs+'" type="number" min="0" max="'+(r.duration-1)+'" data-cut="'+esc(r.task.id)+'" value="'+(cuts.get(r.task.id)||0)+'">','<span data-trial="'+esc(r.task.id)+'"></span>']));
    }
    if(tab==='update'){
      html+=note('Enter 0–100%. Clear a value to mark it unreported.')+rows.map((r,i)=>'<label class="field-progress"><span>'+label(r)+'<small>'+stamp(r.end)+'</small></span><input type="number" inputmode="decimal" step="any" min="0" max="100" data-progress="'+i+'" value="'+(drafts.get(i)??(r.progress==null?'':num(r.progress*100)))+'">%</label>').join('');
    }
    if(tab==='actuals'){
      html+=note('Record actual dates separately from planned dates. A finish requires a start and sets progress to 100%.')+
        table(['Task','Actual start','Actual finish'],rows.map((r,i)=>[label(r),...['actualStart','actualFinish'].map(k=>'<input type="date" aria-label="'+k+' '+r.wbs+'" min="1901-01-01" max="'+iso(now)+'" data-actual="'+i+'" data-kind="'+k+'" value="'+iso(r.task[k])+'">')]));
    }
    if(tab==='forecast'){
      const x=construction(model,plan,baseline,now);
      const money=n=>(n/100).toLocaleString('en-GB',{maximumFractionDigits:2});
      const projected=leaf(x.forecast),last=projected.some(r=>r.end==null)?null:finish(projected);
      html+=stats([['Planned finish',stamp(end)],['Forecast',stamp(last)],['SPI',x.spi==null?'—':num(x.spi)],['CPI',x.cpi==null?'—':num(x.cpi)]])+
        stats([['Budget · THB',money(x.bac)],['PV',money(x.pv)],['EV',money(x.ev)],['AC',money(x.ac)]])+
        note('PV uses linear calendar days on '+(baseline?'baseline '+esc(baseline.name):'current dates')+'. EV uses reported progress. AC includes expenses to date and rated time logs. Avoid duplicate labor costs.')+
        (!x.bac?note('Enter task budgets under Cost & Cash Flow.'): '')+
        (x.excluded||x.missing?note('Excluded budget · '+money(x.excluded)+' THB. Unpriced logs · '+x.missing+'. Indices may be incomplete.'):'')+
        note('Forecast assumes current progress per elapsed day continues, using actual start where available. Unstarted tasks move to tomorrow at the earliest. Completed tasks without actual dates retain planned dates.')+
        table(['Task','Planned','Forecast','Shift','Check'],rows.map(r=>{
          const f=x.forecast.index.get(r.task.id);
          return [label(r),stamp(r.end),stamp(f.end),diff(f.end==null||r.end==null?null:f.end-r.end),esc(f.issues.join(', '))||'—'];
        }));
    }
    if(tab==='materials')html+=note('Add deliveries per task. Red dates are overdue or later than the planned start.')+suppliesMarkup(rows,now);
    if(tab==='keys')html+=table(['Action','Key'],[['Dashboard','D'],['Progress update','U'],['Lookahead','L'],['Manpower','M'],['Today (timeline)','T'],['What-if','W'],['Undo / redo','Ctrl + Z / Ctrl + Y'],['Shortcuts','?']])+note('Use these keys outside text fields and dialogs.');
    if(tab==='backup'){
      html+=note(history?'Up to 8 previous saves on this browser, including the source workbook. Restoring replaces the current local plan.':'Available for personal plans saved in this browser.');
      if(history)history().then(items=>{
        if(tab!=='backup'||!dlg.open)return;
        backups=items;
        panel.insertAdjacentHTML('beforeend',items.length?table(['Plan','Saved before','Tasks',''],items.map((b,i)=>[esc(b.model.title),new Date(b.at).toLocaleString('en-GB'),b.model.tasks.length,btn('restore'+i,'Restore')])):note('No previous saves yet.'));
      }).catch(()=>notice('Backups unavailable.'));
    }
    panel.innerHTML=html;
    if(tab!==lastPage){rememberPage(tab);lastPage=tab}
    if(tab==='recover')recovery();
    panel.closest('.dialog-body').scrollTop=0;
    q('nav [aria-pressed=true]').scrollIntoView({block:'nearest',inline:'nearest'});
  }
  dlg.oninput=e=>{
    const el=e.target,d=el.dataset;
    if('progress' in d)drafts.set(+d.progress,el.value);
    if('cut' in d){
      if(el.validity.valid){cuts.delete(d.cut);if(+el.value)cuts.set(d.cut,+el.value);recovery()}
    }
    if('actual' in d){
      const i=+d.actual,t=rows[i].task;
      const value=actuals.get(i)??{actualStart:t.actualStart??null,actualFinish:t.actualFinish??null};
      value[d.kind]=day(el.value);actuals.set(i,value);
    }
    const box=el.closest('[data-row]');
    if(box)supplies.set(+box.dataset.row,tab==='drawings'?readDrawings(box):readItems(box,rows[+box.dataset.row],now));
  };
  dlg.onchange=e=>{
    const el=e.target,d=el.dataset;
    if('nearDays' in d||'pathView' in d){
      if('nearDays' in d)nearDays=Number(el.value);else pathView=el.value;
      draw();q('nearDays' in d?'[data-near-days]':'[data-path-view]').focus({preventScroll:true});return;
    }
    if('horizon' in d){horizon=+el.value;draw();return}
    if('dayFilter' in d){site.date(el.value);return}
    if(el.matches('.desk-nav')){
      q('nav [data-field="'+el.value+'"]').click();
      el.value=tab;return;
    }
    if('logo' in d){
      const f=el.files[0];if(!f)return;
      if(!['image/png','image/jpeg'].includes(f.type)||f.size>3000000)return notice('Choose a PNG or JPEG under 3 MB.');
      const reader=new FileReader();
      reader.onload=()=>{logo=reader.result;const img=q('.field-title img');img.src=logo;img.hidden=false};
      reader.readAsDataURL(f);return;
    }
    if(!el.reportValidity())return;
    if('pin' in d){
      const slot=+d.pin,next=+el.value,previous=pins.indexOf(next);
      if(previous>=0&&next>=0){
        if(previous===0&&!(pins[slot]>=0)){draw();return}
        pins[previous]=pins[slot]??-1;
      }
      pins[slot]=next;draw();return;
    }
    if('changes' in d){changed=el.checked;draw();return}
    if('crewChoice' in d){team=teams[+el.value]??null;draw();return}
    if('target' in d){target=day(el.value);recovery();return}
    if('start' in d&&el.value)start=day(el.value);
    else if('count' in d)count=+el.value;
    else if('shift' in d&&+el.value)shift=+el.value;
    else return;
    draw();
  };
  dlg.onclick=async e=>{
    const group=e.target.closest('.supply-group');
    if(group&&e.target.matches('button')){
      const i=+group.dataset.row;
      if(e.target.hasAttribute('data-add')){
        if(group.querySelectorAll('.supply-line').length>=50)return notice('Maximum 50 entries per task');
        e.target.insertAdjacentHTML('beforebegin',tab==='drawings'?drawingLine():itemLine({},rows[i],now));
      }else e.target.closest('.supply-line').remove();
      supplies.set(i,tab==='drawings'?readDrawings(group):readItems(group,rows[i],now));return;
    }
    const k=e.target.closest('[data-field]')?.dataset.field;
    if(!k)return;
    if(k==='show-path'&&showPath){
      dlg.close();
      showPath(pathView,nearDays);
      return;
    }
    if(k.startsWith('site-'))return site.action(tab,k);
    if(k==='purchases'&&purchases){dlg.close();purchases();return}
    if(k==='level'){
      openLeveling(model,now,(_source,_signature,tasks)=>{
        if(!apply(tasks))return false;
        dlg.close();return true;
      });
      return;
    }
    if(k==='suggest'){
      if(target==null||end==null||target>=end)return notice('Choose a target earlier than the current finish.');
      if(cuts.size&&!window.confirm('Replace the current trial cuts?'))return;
      const result=suggestCuts(model,candidates,target,simulate);
      cuts.clear();
      for(const [id,n] of result.cuts)cuts.set(id,n);
      draw();
      notice(result.tested+' trials · '+(cuts.size?'Review before applying.':'No earlier valid finish found.'));
      return;
    }
    if(k==='risk-list'&&tab==='executive'){
      tab='delay';draw();q('[data-risk-list]').scrollIntoView({block:'start'});return;
    }
    if(k in tabs){
      if(k===tab)return;
      if((site.drafts.size||actuals.size||drafts.size||cuts.size||supplies.size)&&!window.confirm('Discard unsaved changes?'))return;
      site.drafts.clear();actuals.clear();drafts.clear();cuts.clear();supplies.clear();tab=k;draw();return;
    }
    if(k==='layout'){
      const d=planningDialog('print-settings','Print layout',
        '<label>Paper<select name="paper"><option>A4</option><option>A3</option></select></label><label>Orientation<select name="orientation"><option>landscape</option><option>portrait</option></select></label><label>Scale (%)<input type="number" min="50" max="150" required name="scale"></label><label>Title block<input maxlength="160" name="title" placeholder="Company · Project no."></label><fieldset><legend>Client report</legend><label>Client<input name="client" maxlength="120"></label><label>Revision<input name="revision" maxlength="60"></label><label>Prepared by<input name="prepared" maxlength="90"></label><label>Checked by<input name="checked" maxlength="90"></label><label>Approved by<input name="approved" maxlength="90"></label></fieldset>',
        '<button class="button primary" data-done>Apply</button>');
      const fields=[...d.querySelectorAll('[name]')];
      for(const field of fields)field.value=settings[field.name];
      d.querySelector('[data-done]').onclick=()=>{
        if(fields.some(f=>!f.reportValidity()))return;
        for(const field of fields)settings[field.name]=field.value;
        d.close();if(tab==='client')draw();notice(settings.paper+' · '+settings.orientation+' · '+settings.scale+'%');
      };
      d.onclose=()=>d.remove();d.showModal();return;
    }
    if(k==='slides'){
      const button=e.target.closest('button');button.disabled=true;
      try{await downloadDeck(report,logo);notice('PowerPoint ready');}
      catch{notice('Export failed. Check the logo or try a current browser.');}
      finally{button.disabled=false}
      return;
    }
    if(k==='pdf'){printLayout(panel,settings);return}
    if(k.startsWith('restore')){
      const b=backups[+k.slice(7)];
      if(b&&window.confirm('Restore '+b.model.title+' and replace the active plan?')){
        if(restore(b))dlg.close();else notice('Plan changed. Reopen backups.');
      }
    }
    if(k==='save'){
      const invalid=q('section :invalid');if(invalid){invalid.reportValidity();return}
      let tasks;
      if(site.drafts.size){
        if(apply(site.tasks()))dlg.close();else notice('Schedule changed. Reopen to refresh.');
        return;
      }
      if(tab==='recover'){
        if(!cuts.size||!window.confirm('Apply trial durations to the active plan?'))return;
        tasks=preview.tasks;
      }else{
        const changes=new Map();
        for(const [i,v] of drafts)changes.set(rows[i].task.id,{progress:v===''?null:+v/100});
        for(const [i,v] of actuals){
          if(v.actualFinish!=null&&(v.actualStart==null||v.actualFinish<v.actualStart))return notice('Check actual dates for '+rows[i].wbs);
          changes.set(rows[i].task.id,v.actualFinish!=null?{...v,progress:1}:v);
        }
        for(const [i,v] of supplies){
          if(tab==='drawings'){
            if(v.some(x=>!x.ref))return notice('Enter drawing reference for '+rows[i].wbs);
            changes.set(rows[i].task.id,{drawings:v});
            continue;
          }
          if(v.some(m=>m.ordered&&m.date&&m.ordered>m.date))return notice('Order must precede or match delivery for '+rows[i].wbs);
          if(v.some(m=>!m.item))return notice('Enter an item for '+rows[i].wbs);
          changes.set(rows[i].task.id,{deliveries:v,delivery:null});
        }
        if(!changes.size)return notice('No changes yet.');
        tasks=model.tasks.map(t=>changes.has(t.id)?{...t,...changes.get(t.id)}:t);
      }
      if(apply(tasks))dlg.close();else notice('Schedule changed. Reopen to refresh.');
    }
  };
  dlg.addEventListener('cancel',event=>{
    if((site.drafts.size||actuals.size||drafts.size||cuts.size||supplies.size)&&!window.confirm('Discard unsaved changes?'))event.preventDefault();
  });
  dlg.querySelector('form').onsubmit=event=>{
    if((site.drafts.size||actuals.size||drafts.size||cuts.size||supplies.size)&&!window.confirm('Discard unsaved changes?'))event.preventDefault();
  };
  dlg.onclose=()=>dlg.remove();
  dlg.showModal();draw();
}
