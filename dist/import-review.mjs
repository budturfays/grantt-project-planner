import {calculate,iso} from './schedule.mjs';
import {esc,planningDialog} from './planning-dialog.mjs';

function describe(plan){
  return new Map(plan.rows.map(r=>{
    const t=r.task;
    return [r.wbs,[r.summary?'Phase':t.duration===0?'Milestone':'Task',t.name,iso(r.start),iso(r.end),
      r.progress==null?'':+(r.progress*100).toFixed(2)+'%',iso(t.actualStart),iso(t.actualFinish),
      t.deps.map(d=>[plan.index.get(d.id)?.wbs??'?',d.type||'legacy',d.lag??0].join(' ')).sort().join(', ')]];
  }));
}
export function comparison(current,plan){
  if(plan.rows.some(r=>r.cycle))throw Error('Circular links. Correct the file before importing.');
  const a=describe(calculate(current)),b=describe(plan);
  const fields=['Type','Name','Start','Finish','Progress','Actual start','Actual finish','Links'];
  let added=0,removed=0,changed=0,same=0,body='';
  for(const key of new Set([...b.keys(),...a.keys()])){
    const old=a.get(key),next=b.get(key);
    let status,detail;
    if(!old){added++;status='Added';detail=esc(next[1])}
    else if(!next){removed++;status='Removed';detail=esc(old[1])}
    else{
      detail=fields.flatMap((f,i)=>old[i]===next[i]?[]:[f+' · '+esc(old[i]||'—')+' → '+esc(next[i]||'—')]).join('<br>');
      if(!detail){same++;continue}
      changed++;status='Changed';
      if(old[1]===next[1])detail=esc(next[1])+'<br>'+detail;
    }
    body+='<tr><td>'+esc(key)+'</td><td>'+status+'</td><td style="white-space:normal;overflow-wrap:anywhere">'+detail+'</td></tr>';
  }
  const issues=plan.rows.filter(r=>r.issues.length||!r.summary&&r.start==null);
  return '<h3>Schedule changes by WBS</h3><p>Added '+added+' · Changed '+changed+' · Removed '+removed+' · Unchanged '+same+'</p>'+
    '<p class="planning-caption">Compared by row number, including names, dates, progress and links. Reordering can change matches. This replaces the entire plan, including fields outside this comparison.</p>'+
    (issues.length?'<details><summary>Check '+issues.length+' rows with warnings</summary>'+issues.map(r=>'<p>'+esc(r.wbs+' '+r.task.name+' · '+(r.issues.join(', ')||'Missing date'))+'</p>').join('')+'</details>':'')+
    (body?'<div class="planning-scroll" style="max-height:30vh"><table><thead><tr><th>WBS</th><th>Status</th><th>Details</th></tr></thead><tbody>'+body+'</tbody></table></div>':'');
}
export function confirmWorkbook(current,next){
  const plan=calculate(next);
  if(!plan.rows.length)throw Error('No schedule rows found.');
  const dlg=planningDialog('workbook-review','Import Excel',
    '<p style="overflow-wrap:anywhere">'+esc(next.file)+' · '+esc(next.sheet)+' · '+plan.rows.length+' rows</p>'+
    comparison(current,plan)+'<p>Your current plan and original workbook will be saved in the local Project library.</p>',
    '<button class="button primary" data-go>Replace current plan</button>');
  return new Promise(resolve=>{
    dlg.onclose=()=>{resolve(dlg.returnValue==='replace');dlg.remove()};
    dlg.querySelector('[data-go]').onclick=()=>dlg.close('replace');
    dlg.showModal();
  });
}
