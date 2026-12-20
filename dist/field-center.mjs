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
const tabs={overview:'Dashboard',delay:'Delay & baseline',recover:'Recovery plan',crew:'Manpower',ahead:'Lookahead',update:'Progress',materials:'Materials',backup:'Backups',keys:'Shortcuts'};
const states=['To order','Ordered','In transit','Received'];
export function manpower(model,plan,start,count,hours){
  return Array.from({length:count},(_,i)=>{
    const date=start+i,{groups}=laborSummary(model,plan,date,date);
    const demand=groups.reduce((s,g)=>s+g.allocated,0);
    return {date,demand,people:demand/hours,over:groups.filter(g=>g.capacity!=null&&g.allocated>g.capacity+1e-6)};
  });
}
export function simulate(model,cuts){
  const tasks=model.tasks.map(t=>cuts.has(t.id)?{...t,duration:t.duration-cuts.get(t.id)}:t);
  const plan=calculate({...model,tasks});
  return {tasks,plan,end:finish(leaf(plan))};
}
export function openField({model,plan,path,baseline,tab,apply,history,restore}){
  const rows=leaf(plan),now=today(),end=finish(rows),base=new Map((baseline?.rows||[]).map(r=>[r.id,r]));
  const remaining=rows.filter(r=>r.progress!==1);
  const late=remaining.filter(r=>r.end!=null&&r.end<now);
  const critical=r=>path.tasks.has(r.task.id);
  const gap=r=>base.get(r.task.id)?.end!=null&&r.end!=null?r.end-base.get(r.task.id).end:null;
  const dlg=planningDialog('field-center','Project desk',
    '<select class="desk-nav" aria-label="Project tool">'+Object.entries(tabs).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select>'+
    '<nav aria-label="Project tools">'+Object.entries(tabs).map(([k,v])=>btn(k,v)).join('')+'</nav><section></section>',
    '<span role="status"></span><div data-buttons></div>');
  const q=s=>dlg.querySelector(s),panel=q('section'),status=q('[role=status]'),buttons=q('[data-buttons]');
  const drafts=new Map(),cuts=new Map(),supplies=new Map();
  let start=now,count=14,shift=8,target=finish(baseline?.rows||[])??end,preview,logo='',backups=[];
  const notice=t=>status.textContent=t;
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
  function draw(){
    notice('');
    q('.desk-nav').value=tab;
    for(const b of dlg.querySelectorAll('nav button'))b.setAttribute('aria-pressed',String(b.dataset.field===tab));
    const editable=['update','recover','materials'].includes(tab);
    buttons.innerHTML=editable?btn('save',tab==='recover'?'Apply plan':'Save changes',true):
      ['keys','backup'].includes(tab)?'':'<label class="field-logo">Logo<input type="file" accept="image/png,image/jpeg" data-logo></label>'+btn('pdf','Print / PDF');
    let html='<div class="field-title"><img alt="" '+(logo?'src="'+logo+'"':'hidden')+'><div><strong>'+esc(model.title)+'</strong><small>'+tabs[tab]+' · '+iso(now)+'</small></div></div>';
    if(tab==='overview'){
      const profile=progressProfile(plan.rows),pending=remaining.filter(critical);
      html+=stats([['Finish',stamp(end)],['Planned',pct(profile.planned(now))],['Actual',pct(profile.actual)],['Complete',rows.length-remaining.length+' / '+rows.length]])+
        '<div class="field-links">'+btn('delay',late.length+' overdue')+btn('recover',pending.length+' critical open')+btn('update','Update progress')+'</div>'+
        '<h3>Attention required</h3>'+table(['Task','Finish','Done','Reason'],remaining.filter(r=>r.issues.length||late.includes(r)||critical(r)||r.end==null).sort((a,b)=>(a.end??Infinity)-(b.end??Infinity)).map(r=>[label(r),stamp(r.end),pct(r.progress),esc(r.issues.join(', '))|| (r.end==null?'Missing dates':late.includes(r)?span((now-r.end)+' d overdue','risk'):'Critical')]));
    }
    if(tab==='delay'){
      html+=note(baseline?'Baseline · '+esc(baseline.name)+' · Positive values mean a later finish.':'Select a baseline under Tools → Revisions to compare finish dates. Overdue days use today.')+
        stats([['Baseline finish',stamp(finish(baseline?.rows||[]))],['Current finish',stamp(end)],['Late vs baseline',rows.filter(r=>gap(r)>0).length],['Overdue',late.length]])+
        table(['Task','Baseline','Current','Shift','Overdue','Path / float'],[...rows].sort((a,b)=>(gap(b)??0)-(gap(a)??0)).map(r=>[label(r),stamp(base.get(r.task.id)?.end),stamp(r.end),diff(gap(r)),late.includes(r)?span((now-r.end)+' d','risk'):'—',critical(r)?'Critical':path.float.has(r.task.id)?path.float.get(r.task.id).work+' wd':'—']))+
        note('Task delays overlap. Compare project finish dates for the net change.');
    }
    if(tab==='ahead'){
      const list=remaining.filter(r=>r.start!=null&&r.end!=null&&r.start<start+count&&r.end>=start).sort((a,b)=>a.start-b.start);
      html+=period()+note(iso(start)+' → '+iso(start+count-1)+' · '+list.length+' unfinished tasks in this window')+
        table(['Task','Start','Finish','Assigned','Done'],list.map(r=>[label(r),stamp(r.start),stamp(r.end),esc(r.task.owners?.join(', ')||r.task.lead||'—'),pct(r.progress)]));
    }
    if(tab==='crew'){
      const days=manpower(model,plan,start,count,shift),max=Math.max(1,...days.map(d=>d.people));
      const missing=rows.filter(r=>r.duration>0&&(!r.task.estimatedHours||!r.work));
      html+=period()+note(iso(start)+' → '+iso(start+count-1)+' · Planned hours ÷ '+shift+' h per person. '+missing.length+' tasks in the project lack hours or working days.')+
        '<div class="field-bars">'+days.map(d=>'<div title="'+iso(d.date)+'"><b>'+num(d.people)+'</b><i class="'+(d.over.length?'hot':'')+'" style="height:'+100*d.people/max+'px"></i>'+iso(d.date).slice(8)+'</div>').join('')+'</div>'+
        '<h3>Daily demand & overload</h3>'+table(['Date','Hours','People equiv.','Over capacity'],days.map(d=>[iso(d.date),num(d.demand),num(d.people),d.over.map(g=>span(esc(g.name)+' +'+num(g.allocated-g.capacity)+' h','risk')).join(', ')||'—']))+
        (missing.length?note('Check estimates · '+missing.map(r=>esc(r.wbs)).join(', ')):'');
    }
    if(tab==='recover'){
      html+='<label class="field-form">Target finish <input type="date" data-target value="'+stamp(target)+'"></label><div data-impact></div>'+
        note('Reduce calendar days for unstarted tasks. Dependencies recalculate. Check crew capacity before applying.')+
        table(['Task','Days','Cut days','Trial finish'],remaining.filter(r=>!r.progress&&r.duration>1&&r.start>=now).sort((a,b)=>Number(critical(b))-Number(critical(a))).map(r=>[label(r)+(critical(r)?' · Critical':''),r.duration,'<input aria-label="Cut days '+r.wbs+'" type="number" min="0" max="'+(r.duration-1)+'" data-cut="'+esc(r.task.id)+'" value="'+(cuts.get(r.task.id)||0)+'">','<span data-trial="'+esc(r.task.id)+'"></span>']));
    }
    if(tab==='update'){
      html+=note('Enter 0–100%. Clear a value to mark it unreported.')+rows.map((r,i)=>'<label class="field-progress"><span>'+label(r)+'<small>'+stamp(r.end)+'</small></span><input type="number" inputmode="decimal" step="any" min="0" max="100" data-progress="'+i+'" value="'+(drafts.get(i)??(r.progress==null?'':num(r.progress*100)))+'">%</label>').join('');
    }
    if(tab==='materials'){
      html+=note('Track one delivery per task. Clear the item name to remove a delivery. Red dates fall after the task starts or are overdue.')+rows.map((r,i)=>{
        const m=supplies.get(i)??r.task.delivery??{};
        const risk=m.date&&m.state!=='Received'&&(day(m.date)<now||r.start!=null&&day(m.date)>r.start);
        return '<div class="field-mat" data-row="'+i+'"><strong>'+label(r)+'<small>Needed '+stamp(r.start)+'</small></strong><input aria-label="Material" placeholder="Item / PO" maxlength="140" value="'+esc(m.item)+'"><select aria-label="Order status">'+states.map(s=>'<option '+(m.state===s?'selected':'')+'>'+s+'</option>').join('')+'</select><input aria-label="Delivery date" class="'+(risk?'risk':'')+'" type="date" value="'+esc(m.date)+'"></div>';
      }).join('');
    }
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
    const box=el.closest('[data-row]');
    if(box){
      const [,item,state,date]=box.children;
      const i=+box.dataset.row;
      supplies.set(i,{item:item.value,state:state.value,date:date.value});
      date.classList.toggle('risk',!!date.value&&state.value!=='Received'&&(day(date.value)<now||rows[i].start!=null&&day(date.value)>rows[i].start));
    }
  };
  dlg.onchange=e=>{
    const el=e.target,d=el.dataset;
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
    if('target' in d){target=day(el.value);recovery();return}
    if('start' in d&&el.value)start=day(el.value);
    else if('count' in d)count=+el.value;
    else if('shift' in d&&+el.value)shift=+el.value;
    else return;
    draw();
  };
  dlg.onclick=async e=>{
    const k=e.target.closest('[data-field]')?.dataset.field;
    if(!k)return;
    if(k in tabs){
      if(k===tab)return;
      if((drafts.size||cuts.size||supplies.size)&&!window.confirm('Discard unsaved changes?'))return;
      drafts.clear();cuts.clear();supplies.clear();tab=k;draw();return;
    }
    if(k==='pdf'){
      const report=panel.cloneNode(true);report.id='desk-print';
      report.querySelectorAll('.field-form,.field-links').forEach(el=>el.remove());
      document.body.append(report);
      try{window.print()}finally{report.remove()}return;
    }
    if(k.startsWith('restore')){
      const b=backups[+k.slice(7)];
      if(b&&window.confirm('Restore '+b.model.title+' and replace the active plan?')){
        if(restore(b))dlg.close();else notice('Plan changed. Reopen backups.');
      }
    }
    if(k==='save'){
      const invalid=q('section :invalid');if(invalid){invalid.reportValidity();return}
      let tasks;
      if(tab==='recover'){
        if(!cuts.size||!window.confirm('Apply trial durations to the active plan?'))return;
        tasks=preview.tasks;
      }else{
        const changes=new Map();
        for(const [i,v] of drafts)changes.set(rows[i].task.id,{progress:v===''?null:+v/100});
        for(const [i,v] of supplies){
          if(!v.item.trim()&&!rows[i].task.delivery)return notice('Enter an item for '+rows[i].wbs);
          changes.set(rows[i].task.id,{delivery:v.item.trim()?v:null});
        }
        if(!changes.size)return notice('No changes yet.');
        tasks=model.tasks.map(t=>changes.has(t.id)?{...t,...changes.get(t.id)}:t);
      }
      if(apply(tasks))dlg.close();else notice('Schedule changed. Reopen to refresh.');
    }
  };
  dlg.addEventListener('cancel',event=>{
    if((drafts.size||cuts.size||supplies.size)&&!window.confirm('Discard unsaved changes?'))event.preventDefault();
  });
  dlg.querySelector('form').onsubmit=event=>{
    if((drafts.size||cuts.size||supplies.size)&&!window.confirm('Discard unsaved changes?'))event.preventDefault();
  };
  dlg.onclose=()=>dlg.remove();
  dlg.showModal();draw();
}
