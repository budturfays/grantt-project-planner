import {esc,pct,planningDialog} from './planning-dialog.mjs';
import {today} from './schedule.mjs';

const amount=n=>(n/100).toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2});
const fail=message=>{throw Error(message)};
const limit=999999999999;

// Quantities use thousandths of a unit. Unit rates and totals use satang.
export function estimate(lines){
  let material=0,labor=0,earned=0;
  const totals=lines.map((l,i)=>{
    const invalid=()=>fail('Check quantities and rates on line '+(i+1)+'.');
    if(![l.qty,l.done,l.material,l.labor].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=limit)||
       !l.qty||l.done>l.qty)invalid();
    const extended=rate=>{
      const value=l.qty*rate;
      if(!Number.isSafeInteger(value))invalid();
      return Math.round(value/1000);
    };
    const m=extended(l.material),w=extended(l.labor);
    material+=m;labor+=w;
    earned+=(m+w)*(l.done/l.qty);
    return m+w;
  });
  const total=material+labor;
  if(total>limit)fail('Task total exceeds 9,999,999,999.99 THB.');
  const same=new Set(lines.map(l=>l.unit.trim().toLowerCase())).size===1;
  const byQty=!total&&same;
  const sum=k=>lines.reduce((a,l)=>a+l[k],0);
  const progress=byQty?sum('done')/sum('qty'):total&&totals.every(v=>v>0)?earned/total:null;
  return {material,labor,total,totals,progress,byQty};
}

export function updateBOQ(model,task,lines,{budget,progress}){
  if(lines.some(l=>!l.name.trim()||!l.unit.trim()))fail('Enter an item and unit for every line.');
  const prior=model.claims?.at(-1)?.lines??[];
  for(const row of prior)if(row.task===task.id&&!row.archived){
    const line=lines.find(l=>l.id===row.id);
    if(!line||line.name!==row.name||line.unit!==row.unit||line.done<row.done)
      fail('Keep the previously claimed item, unit and minimum installed quantity for '+row.name+'. Add new work on a separate line.');
  }
  const x=estimate(lines),entries=model.cashEntries??[];
  if(progress&&(x.progress==null||task.actualFinish!=null&&x.progress<1))fail('Check rates or actual finish before updating progress.');
  if(budget&&entries.some(e=>e.task===task.id&&e.kind==='budget'&&!e.fromBOQ))fail('This task already has a manual budget.');
  const previous=entries.filter(e=>e.task===task.id&&e.kind==='budget'&&e.fromBOQ);
  const cashEntries=entries.filter(e=>!previous.includes(e));
  if(budget)for(const [category,cents] of [['Materials',x.material],['Labor',x.labor]]){
    const old=previous.find(e=>e.category===category);
    if(cents)cashEntries.push({id:old?.id??crypto.randomUUID(),date:old?.date??today(),task:task.id,taskName:task.name,
      kind:'budget',fromBOQ:true,cents,category,note:'BOQ',paid:null,due:null});
  }
  const boq=(model.boq??[]).filter(r=>r.task!==task.id);
  if(lines.length)boq.push({task:task.id,name:task.name,lines});
  return {boq,cashEntries,tasks:progress?model.tasks.map(t=>t.id===task.id?{...t,progress:x.progress}:t):model.tasks};
}

const fields=[['name','Item',180],['unit','Unit',60],['qty','BOQ qty',95],['done','Installed',95],['material','Material / unit',114],['labor','Labor / unit',105]];
function lineHTML(line){
  return '<tr data-line-id="'+esc(line?.id||crypto.randomUUID())+'">'+fields.map(([k,title,width],i)=>{
    const factor=i<2?1:i<4?1000:100;
    const value=line?(i<2?line[k]:line[k]/factor):i>2?0:'';
    return '<td><input aria-label="'+title+'" required style="width:100%;min-width:'+width+'px" name="'+k+'" value="'+esc(value)+'" '+
      (i<2?'maxlength="'+(i?20:180)+'"':'type="number" inputmode="decimal" min="'+(i===2?.001:0)+'" max="'+limit/factor+'" step="'+1/factor+'"')+'></td>';
  }).join('')+'<td data-line>—</td><td><button type="button" class="button" data-remove aria-label="Remove line">×</button></td></tr>';
}

export function pasteRows(text){
  const rows=text.replace(/\r\n?/g,'\n').split('\n').filter(l=>l.trim());
  if(!rows.length||rows.length>500)fail('Paste 1 to 500 rows without headers.');
  return rows.map((raw,i)=>{
    const cols=raw.split('\t').map(v=>v.trim());
    const bad=()=>fail('Check Excel row '+(i+1)+'. Use six columns with numeric values.');
    const number=(v,n)=>{
      if(!v)return 0;
      if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(v)||(v.split('.')[1]?.length??0)>n)bad();
      return Math.round(Number(v.replaceAll(',',''))*10**n);
    };
    if(cols.length!==6||!cols[0]||!cols[1]||cols[0].length>180||cols[1].length>20)bad();
    const [name,unit,qty,done,material,labor]=cols;
    const line={name,unit,qty:number(qty,3),done:number(done,3),material:number(material,2),labor:number(labor,2)};
    try{estimate([line])}catch{bad()}
    return line;
  });
}

export function openBOQ(model,plan,selected,save){
  const tasks=plan.rows.filter(r=>!r.summary&&r.duration!==0);
  const items=model.boq??[];
  const choices=new Map(tasks.map(r=>[r.task.id,{task:r.task,label:r.wbs+' · '+r.task.name}]));
  for(const r of items)if(!choices.has(r.task))choices.set(r.task,{task:{id:r.task,name:r.name},label:'Unavailable · '+r.name,missing:true});
  if(!choices.size)fail('Add a task with duration before entering BOQ items.');
  const dlg=planningDialog('boq','Bill of quantities',`
    <label>Gantt task<select style="display:block;width:100%;min-width:0;margin-top:5px" data-task></select></label>
    <p class="planning-caption">THB per unit · Enter cumulative installed quantities. Save each task separately.</p>
    <details data-excel><summary style="cursor:pointer">Paste from Excel</summary>
      <p class="planning-caption">Copy six columns without headers · Item / Unit / BOQ qty / Installed / Material per unit / Labor per unit. Use a dot for decimals.</p>
      <textarea rows="3" style="width:100%;box-sizing:border-box" aria-label="Excel rows"></textarea>
      <button type="button" class="button" data-append>Append rows</button>
      <span role="status"></span>
    </details>
    <form id="boq-lines"><div class="planning-scroll" style="overflow:auto;max-height:38vh">
    <table style="width:100%;white-space:nowrap;font-variant-numeric:tabular-nums"><thead><tr>${fields.map(f=>'<th>'+f[1]+'</th>').join('')}<th>Amount</th><th></th></tr></thead><tbody></tbody></table>
    </div><button class="button" type="button" data-add>+ Item</button>
    <div data-total aria-live="polite" style="margin:14px 0;line-height:1.7"></div>
    <label style="display:block"><input type="checkbox" data-budget> Use BOQ as this task’s budget in Cost &amp; Cash Flow</label>
    <label style="display:block;margin-top:8px"><input type="checkbox" data-progress> Update Gantt progress on save</label>
    <p class="planning-caption" data-info></p><p role="alert" style="color:#bc4322"></p></form>`,
    '<button type="button" class="button" data-cancel>Cancel</button><button class="button primary" type="submit" form="boq-lines">Save BOQ</button>');
  const q=s=>dlg.querySelector(s),form=q('form#boq-lines'),body=q('tbody'),select=q('[data-task]'),
    budget=q('[data-budget]'),progress=q('[data-progress]'),error=q('[role=alert]'),total=q('[data-total]');
  for(const [id,c] of choices)select.add(new Option(c.label,id));
  if(choices.has(selected))select.value=selected;
  let active,dirty=false,linked,manual;
  function read(){
    return [...body.rows].map(tr=>Object.fromEntries([...tr.querySelectorAll('input')].map((el,i)=>
      [el.name,i<2?el.value.trim():Math.round(el.valueAsNumber*(i<4?1000:100))])));
  }
  function preview(){
    const {task,missing}=choices.get(active);
    error.textContent='';total.textContent='';q('[data-info]').textContent='';
    for(const cell of body.querySelectorAll('[data-line]'))cell.textContent='—';
    try{
      const x=estimate(read());
      x.totals.forEach((v,i)=>body.rows[i].querySelector('[data-line]').textContent=amount(v));
      total.innerHTML='Material '+amount(x.material)+' · Labor '+amount(x.labor)+' · <strong>Total '+amount(x.total)+' THB</strong><br>Gantt '+pct(task.progress)+' → BOQ '+pct(x.progress);
      progress.disabled=!!missing||x.progress==null||task.actualFinish!=null&&x.progress<1;
      if(progress.disabled)progress.checked=false;
      budget.disabled=!!missing||manual||!x.total;
      const notes=[x.byQty?'Weighted by quantity.':x.progress==null?'Price every line or use one unit with all rates zero to calculate progress.':'Weighted by line amount.'];
      if(missing)notes.push('Task removed, milestone or phase. Reassign items manually before clearing.');
      if(manual)notes.push('Existing manual task budget. BOQ posting disabled.');
      if(linked&&(budget.disabled||!budget.checked))notes.push('Saving will remove the previous BOQ budget.');
      if(task.actualFinish!=null&&x.progress<1)notes.push('A finished task cannot be reduced here.');
      notes.push('Budget entries do not record expenses or payments.');
      q('[data-info]').textContent=notes.join(' ');
    }catch(e){error.textContent=e.message}
  }
  function load(){
    q('[data-excel]').open=false;q('textarea').value='';q('[role=status]').textContent='';
    active=select.value;
    const data=items.find(r=>r.task===active);
    body.innerHTML=data?data.lines.map(lineHTML).join(''):lineHTML();
    const budgets=(model.cashEntries??[]).filter(e=>e.task===active&&e.kind==='budget');
    linked=budgets.some(e=>e.fromBOQ);manual=budgets.some(e=>!e.fromBOQ);
    budget.checked=linked;progress.checked=false;dirty=false;preview();
  }
  q('[data-append]').onclick=()=>{
    const area=q('textarea'),notice=q('[role=status]');
    try{
      const lines=pasteRows(area.value);
      if(body.rows.length===1&&[...body.querySelectorAll('input')].every(el=>!el.value||el.value==='0'))body.replaceChildren();
      body.insertAdjacentHTML('beforeend',lines.map(lineHTML).join(''));
      area.value='';notice.textContent=lines.length+' rows added. Review before saving.';
      dirty=true;preview();
    }catch(e){notice.textContent=e.message}
  };
  const discard=()=>!dirty&&!q('textarea').value.trim()||window.confirm('Discard unsaved BOQ edits?');
  select.onchange=()=>{if(discard())load();else select.value=active};
  form.oninput=()=>{dirty=true;preview()};
  q('[data-add]').onclick=()=>{body.insertAdjacentHTML('beforeend',lineHTML());body.lastElementChild.querySelector('input').focus();dirty=true;preview()};
  body.onclick=e=>{const b=e.target.closest('[data-remove]');if(b){b.closest('tr').remove();dirty=true;preview()}};
  form.onsubmit=e=>{
    e.preventDefault();
    try{
      if(q('textarea').value.trim())fail('Append or clear the Excel rows before saving.');
      const lines=read().map((l,i)=>({...l,id:body.rows[i].dataset.lineId})),opts={budget:budget.checked&&!budget.disabled,progress:progress.checked&&!progress.disabled};
      const change=updateBOQ(model,choices.get(active).task,lines,opts);
      if(linked&&!opts.budget&&!window.confirm('Remove this task’s BOQ budget from Cost & Cash Flow?'))return;
      if(!save(change))fail('Plan changed. Reopen BOQ.');
      dlg.close();
    }catch(err){error.textContent=err.message}
  };
  q('header form').onsubmit=e=>{if(!discard())e.preventDefault()};
  dlg.oncancel=e=>{if(!discard())e.preventDefault()};
  q('[data-cancel]').onclick=()=>{if(discard())dlg.close()};
  dlg.onclose=()=>dlg.remove();load();dlg.showModal();
}
