import {approvedChange} from './variations.mjs';
import {day,iso,today} from './schedule.mjs';
import {planningDialog,esc} from './planning-dialog.mjs';

const types={budget:'Budget',expense:'Cost incurred',receipt:'Client receipt',payment:'Payment only'};
const categories=['Materials','Labor','Subcontract','Equipment','Other'];
const amount=n=>(n/100).toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2});
const fixed=n=>(n/100).toFixed(2);
const money=n=>'<span class="'+(n<0?'deficit':'')+'">'+amount(n)+'</span>';
const empty=()=>({budget:0,cost:0,inflow:0,outflow:0,dueIn:0,dueOut:0});
const group=(map,key)=>{
  if(!map.has(key))map.set(key,empty());
  return map.get(key);
};

export function summarize(entries,logs,asOf){
  const months=new Map(),tasks=new Map(),cats=new Map(),total=empty();
  let overdue=0,unpriced=0;
  const month=date=>group(months,iso(date).slice(0,7));
  function post(key,value,date,task,category){
    for(const row of [total,month(date),group(tasks,task),group(cats,category)])row[key]+=value;
  }
  for(const log of logs){
    if(log.date>asOf)continue;
    if(!log.rate)unpriced++;
    post('cost',Math.round(log.hours*Math.round(log.rate*100)),log.date,log.taskId,'Labor');
  }
  for(const e of entries){
    const {kind,category,cents,date,paid,task}=e;
    if(kind==='budget'||kind==='expense')post(kind==='budget'?'budget':'cost',cents,date,task,category);
    if(kind==='budget')continue;
    const incoming=kind==='receipt';
    if(paid!=null)post(incoming?'inflow':'outflow',cents,paid,task,category);
    else{
      const due=e.due??date;
      post(incoming?'dueIn':'dueOut',cents,due,task,category);
      if(due<asOf)overdue++;
    }
  }
  let running=0,forecast=0;
  const series=[...months].sort(([a],[b])=>a.localeCompare(b)).map(([date,r])=>{
    const net=r.inflow-r.outflow;
    running+=net;forecast+=net+r.dueIn-r.dueOut;
    return {date,...r,net,running,forecast};
  });
  return {total,series,tasks,cats,overdue,unpriced};
}

const headers=['Month','Received','Paid','Net','Cumulative','Open in','Open out','Projected cumulative'];
const values=r=>[r.inflow,r.outflow,r.net,r.running,r.dueIn,r.dueOut,r.forecast];
function csv(filename,rows){
  const cell=v=>{const s=String(v??'');return '"'+(typeof v==='string'&&/^[\s]*[=+@-]/.test(s)&&!/^-[0-9]+\.\d{2}$/.test(s)?"'":'')+s.replaceAll('"','""')+'"'};
  const url=URL.createObjectURL(new Blob(['\ufeff',rows.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=filename+'.csv';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
const options=items=>items.map(v=>'<option>'+esc(v)+'</option>').join('');
const table=(head,rows)=>'<div class="cash-scroll"><table><thead><tr>'+head.map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
const currency=nums=>nums.map(v=>'<td>'+money(v)+'</td>').join('');
const dateField='type="date" min="1901-01-01" max="2199-12-31"';

export function projectForecast(report,asOf,contract,remaining){
  if(![contract,remaining].every(n=>Number.isSafeInteger(n)&&n>=0))throw Error('Enter both amounts in THB.');
  const {cost,budget,inflow,outflow}=report.total;
  const estimate=cost+remaining,profit=contract-estimate;
  const current=iso(asOf).slice(0,7),monthly=new Map([[current,{incoming:0,outgoing:0}]]);
  for(const row of report.series){
    if(!row.dueIn&&!row.dueOut)continue;
    const month=row.date<current?current:row.date;
    if(!monthly.has(month))monthly.set(month,{incoming:0,outgoing:0});
    const v=monthly.get(month);
    v.incoming+=row.dueIn;v.outgoing+=row.dueOut;
  }
  let balance=inflow-outflow,low=balance,when=balance<0?'Today':'';
  const flow=Array.from(monthly,([month,{incoming,outgoing}])=>{
    balance+=incoming-outgoing;
    if(balance<low){low=balance;when=month}
    return {month,incoming,outgoing,balance};
  });
  return {estimate,profit,margin:contract?profit/contract*100:null,variance:budget?budget-estimate:null,
    gap:Math.max(0,-low),when,flow};
}

function forecastPanel(body,report,now,stored,commit,preview,delta){
  const input=(key,label)=>'<label style="display:grid;gap:5px;min-width:0">'+label+
    '<input style="min-width:0;width:100%;box-sizing:border-box" name="'+key+'" type="number" required min="0" max="9999999999.99" step="0.01" inputmode="decimal" value="'+
    (Number.isSafeInteger(stored?.[key])?fixed(stored[key]):'')+'"></label>';
  body.innerHTML='<form data-forecast><div class="planning-form">'+input('contract','Base contract (THB)')+input('remaining','Cost to complete (THB)')+
    '<button class="button primary" type="submit">Save forecast</button></div>'+
    '<p class="planning-caption" data-stamp></p><p class="planning-caption">Approved VO adjustment · '+amount(delta)+' THB. Exclude changes added separately in Variation orders. Enter only costs still to incur, excluding unpaid costs already recorded. Enter 0 when complete.</p>'+
    '<div data-profit aria-live="polite"></div><button type="button" class="button" data-export>Forecast CSV</button></form>';
  const form=body.querySelector('form'),result=form.querySelector('[data-profit]'),download=form.querySelector('[data-export]'),stamp=form.querySelector('[data-stamp]');
  const read=()=>({contract:Math.round(form.elements.contract.valueAsNumber*100),remaining:Math.round(form.elements.remaining.valueAsNumber*100),date:now});
  let rows;
  function update(dirty){
    stamp.textContent=dirty?'Preview only · Save to keep these amounts.':stored?'Last estimate · '+iso(stored.date)+' · Actual costs update with the ledger.':'';
    const {contract:base,remaining}=read(),contract=base+delta;
    form.elements.contract.setCustomValidity(contract<0?'Revised contract cannot be negative.':'');
    const valid=form.checkValidity();
    download.disabled=!valid;
    const f=projectForecast(report,now,valid?contract:0,valid?remaining:0);
    const stats=[['Revised contract',contract],['Cost at completion',f.estimate],['Forecast profit',f.profit],['Budget variance',f.variance]];
    const margin=f.margin==null?'—':f.margin.toFixed(2)+'%';
    const head=['Month','Open receipts','Open payments','Closing cash'];
    result.innerHTML=(valid?'<div class="cash-stats">'+stats.map(([k,v])=>'<div>'+k+'<strong>'+(v==null?'—':money(v))+'</strong></div>').join('')+
      '<div>Profit margin<strong>'+margin+'</strong></div></div><p class="planning-caption">Actual cost + cost to complete = forecast cost. Negative budget variance means over budget.</p>':'<p>Enter both amounts to preview profit and margin.</p>')+
      '<h3>Cash outlook</h3><p>'+(f.gap?'Largest shortfall · '+esc(f.when)+' · <b>'+money(-f.gap)+' THB</b>':'No projected deficit in recorded payments and receipts.')+'</p>'+
      table(head,f.flow.map(r=>'<tr><td>'+r.month+'</td>'+currency([r.incoming,r.outgoing,r.balance])+'</tr>'))+
      '<p class="planning-caption">Starts with net cash to date. Overdue items are assumed settled this month. Only open entries affect future cash. Contract and cost estimates do not create payments.</p>';
    rows=[['As of',iso(now)],['Base THB',fixed(base)],['Approved VO adjustment',fixed(delta)],['Actual cost',fixed(report.total.cost)],['Cost to complete',fixed(remaining)],
      ...stats.map(([k,v])=>[k,v==null?'':fixed(v)]),['Profit margin',margin],['Funding gap',fixed(f.gap),f.when],[],head,...f.flow.map(r=>[r.month,...[r.incoming,r.outgoing,r.balance].map(fixed)])];
  }
  form.oninput=()=>update(true);
  form.onsubmit=e=>{
    e.preventDefault();
    const next=read();
    stamp.textContent=commit(next)?(preview?'Sample preview updated':'Forecast updated · '+iso(now)):'Plan changed. Reopen Cost & Cash Flow.';
  };
  download.onclick=()=>csv('Forecast-'+iso(now),rows);
  update(false);
}

export function openCash(model,plan,selected,preview,save){
  const now=today(),logs=(model.timeLogs??[]).filter(l=>l.date<=now);
  let entries=model.cashEntries??[],editing=null;
  const title=id=>{
    if(!id)return 'Project';
    const row=plan.index.get(id);
    return row?row.wbs+' · '+row.task.name:'Removed · '+(entries.find(e=>e.task===id)?.taskName??logs.find(l=>l.taskId===id)?.taskName??'Task');
  };
  const choices=[...new Set([...plan.rows.filter(r=>!r.summary).map(r=>r.task.id),...entries.map(e=>e.task).filter(Boolean)])];
  const dlg=planningDialog('cash-flow','Cost &amp; Cash Flow',`
    <div class="cash-intro"><strong>${esc(model.title)}</strong> · THB · ${iso(now)}</div>
    <p class="planning-caption">${preview?'Sample preview · Changes disappear on reload.':'New entries stay in this browser’s personal plan. Export CSV before replacing the plan. They are excluded from Team Sync, shared reports and Excel.'}</p>
    <div data-totals></div>
    <details data-editor><summary class="button primary">+ Add entry</summary>
      <form id="cash-form">
        <label>Entry<select name="kind">${Object.entries(types).map(([v,t])=>'<option value="'+v+'">'+t+'</option>').join('')}</select></label>
        <label>Task<select name="task"><option value="">Project overhead</option>${choices.map(id=>'<option value="'+esc(id)+'">'+esc(title(id))+'</option>').join('')}</select></label>
        <label>Category<select name="category">${options(categories)}</select></label>
        <label>Amount (THB)<input name="amount" inputmode="decimal" type="number" step="0.01" min="0.01" max="9999999999.99" required></label>
        <label><span data-date-label>Budget date</span><input name="date" ${dateField} required></label>
        <label>Payment due<input name="due" ${dateField}></label>
        <label><span data-paid-label>Paid on</span><input name="paid" ${dateField}></label>
        <label>Reference / note<input name="note" maxlength="150" placeholder="PO, invoice or description"></label>
        <div class="cash-span planning-caption" data-hint></div>
        <div class="cash-span"><button class="button primary" type="submit">Save entry</button> <button type="button" class="button" data-cancel>Cancel</button></div>
      </form>
    </details>
    <div role="status" data-status></div>
    <div class="cash-tabs" style="flex-wrap:wrap">${['Monthly','Costs','Entries','Forecast'].map((t,i)=>'<button class="button" data-tab="'+i+'">'+t+'</button>').join('')}</div>
    <section data-body></section>
  `,'<button class="button" data-months>Monthly CSV</button><button class="button" data-ledger>Entries CSV</button>');
  const q=s=>dlg.querySelector(s),form=q('#cash-form'),f=form.elements,editor=q('[data-editor]');
  let tab=0,report;
  const flag=(input,visible)=>{input.parentElement.hidden=!visible;input.disabled=!visible};
  function fields(){
    const k=f.kind.value,budget=k==='budget',cost=k==='expense',receipt=k==='receipt';
    flag(f.category,!receipt);flag(f.due,cost);flag(f.paid,!budget);
    f.date.max=cost?iso(now):'2199-12-31';f.paid.max=iso(now);
    q('[data-date-label]').textContent=budget?'Budget date':cost?'Incurred on':receipt?'Receipt due':'Payment due';
    q('[data-paid-label]').textContent=receipt?'Received on':'Paid on';
    q('[data-hint]').textContent=budget?'Adds to the planned budget. No cash movement.':
      cost?'Records cost once. Due defaults to incurred date. Leave Paid on blank for unpaid costs. For hours already in Time & Cost, use Payment only.':
      receipt?'Leave Received on blank until the client pays. Split partial receipts into separate entries.':
      'Cash out only, such as payroll already logged in Time & Cost. Leave Paid on blank for expected payments.';
  }
  function edit(e){
    editing=e?.id??null;form.reset();f.task.value=e?.task??(choices.includes(selected)?selected:'');
    f.kind.value=e?.kind??'budget';f.category.value=categories.includes(e?.category)?e.category:'Materials';
    f.amount.value=e?fixed(e.cents):'';f.date.value=iso(e?.date??now);
    f.due.value=iso(e?.due);f.paid.value=iso(e?.paid);f.note.value=e?.note??'';
    editor.querySelector('summary').textContent=e?'Edit entry':'+ Add entry';
    fields();editor.open=!!e;
    if(e)editor.scrollIntoView({block:'nearest'});
  }
  function render(){
    report=summarize(entries,logs,now);
    const {total:t,series,overdue,unpriced}=report;
    q('[data-totals]').innerHTML='<div class="cash-stats">'+[['Budget',t.budget],['Actual cost',t.cost],['Budget left',t.budget-t.cost],['Net cash',t.inflow-t.outflow]].map(([label,n])=>`<div>${label}<strong>${money(n)}</strong></div>`).join('')+'</div>'+
      '<p class="planning-caption">Open receipts '+amount(t.dueIn)+' · Open payments '+amount(t.dueOut)+' · '+overdue+' overdue'+(unpriced?' · '+unpriced+' zero-rate time logs':'')+'</p>';
    dlg.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('primary',+b.dataset.tab===tab);b.setAttribute('aria-pressed',String(+b.dataset.tab===tab))});
    const body=q('[data-body]');
    if(tab===3){
      forecastPanel(body,report,now,model.cashForecast,next=>save(entries,entries,next),preview,approvedChange(model));
    }else if(tab===0){
      if(!series.length){body.innerHTML='<p>Add a budget, purchase, payment or client receipt to start tracking this project.</p>';return}
      const peak=Math.max(1,...series.map(r=>Math.max(r.inflow,r.outflow)));
      body.innerHTML='<p class="planning-caption"><b style="color:#087b63">Received</b> / <b style="color:#265dc1">Paid</b> · Actual cash by month</p><div class="cash-chart">'+series.map(r=>`<div title="Received ${amount(r.inflow)} · Paid ${amount(r.outflow)}"><div><i style="height:${80*r.inflow/peak}px"></i><i style="height:${80*r.outflow/peak}px"></i></div>${r.date}</div>`).join('')+'</div>'+
        table(headers,series.map(r=>'<tr><td>'+r.date+'</td>'+currency(values(r))+'</tr>'))+
        '<p class="planning-caption">Cumulative starts at zero. Projection includes outstanding entries in their due month, including overdue items. Months without entries are omitted.</p>';
    }else if(tab===1){
      const breakdown=(heading,map,label)=>table([heading,'Budget','Cost','Remaining'],[...map].filter(([,r])=>r.budget||r.cost).map(([id,r])=>'<tr><td>'+esc(label(id))+'</td>'+currency([r.budget,r.cost,r.budget-r.cost])+'</tr>'));
      body.innerHTML='<p class="planning-caption">Actual cost includes incurred entries and labor from Time &amp; Cost through today. Payment-only entries do not increase costs.</p>'+breakdown('Category',report.cats,x=>x)+breakdown('Task',report.tasks,title);
    }else{
      body.innerHTML=entries.length?table(['Entry','Amount','Date','Cash date','Task','Reference','Actions'],entries.slice().reverse().map(e=>`<tr><td>${types[e.kind]} · ${esc(e.category)}</td><td>${amount(e.cents)}</td><td>${iso(e.date)}</td><td>${e.kind==='budget'?'—':iso(e.paid)||'Due '+iso(e.due??e.date)}</td><td>${esc(title(e.task))}</td><td>${esc(e.note)}</td><td>${e.fromBOQ?'Edit in BOQ':`<button class="button" data-edit="${esc(e.id)}">Edit</button> <button class="button" data-remove="${esc(e.id)}">Delete</button>`}</td></tr>`)):'<p>No manual entries yet.</p>';
    }
  }
  function commit(next){
    if(!save(entries,next)){q('[data-status]').textContent='Plan changed. Reopen Cost & Cash Flow.';return}
    entries=next;editing=null;edit(null);tab=2;render();q('[data-status]').textContent=preview?'Preview updated':'Entries updated';
    q('.dialog-body').scrollTop=0;
  }
  form.onsubmit=event=>{
    event.preventDefault();
    const task=f.task.value,kind=f.kind.value;
    const e={id:editing??crypto.randomUUID(),kind,task,taskName:plan.index.get(task)?.task.name??title(task),
      cents:Math.round(f.amount.valueAsNumber*100),category:kind==='receipt'?'Client':f.category.value,
      date:day(f.date.value),due:kind==='expense'?day(f.due.value):null,paid:kind==='budget'?null:day(f.paid.value),note:f.note.value.trim()};
    commit(editing?entries.map(x=>x.id===editing?e:x):[...entries,e]);
  };
  f.kind.onchange=fields;q('[data-cancel]').onclick=()=>edit(null);
  dlg.onclick=event=>{
    const b=event.target.closest('button');if(!b)return;
    if(b.hasAttribute('data-tab')){tab=+b.dataset.tab;render()}
    if(b.dataset.edit)edit(entries.find(e=>e.id===b.dataset.edit));
    if(b.dataset.remove&&window.confirm('Delete this entry?'))commit(entries.filter(e=>e.id!==b.dataset.remove));
  };
  q('[data-months]').onclick=()=>csv('Cash-flow-'+iso(now),[headers,...report.series.map(r=>[r.date,...values(r).map(fixed)])]);
  q('[data-ledger]').onclick=()=>csv('Project-costs-'+iso(now),[['Type','Category','Task','Amount THB','Entry date','Due','Settled','Note'],
    ...entries.map(e=>[types[e.kind],e.category,title(e.task),fixed(e.cents),iso(e.date),e.kind==='budget'?'':iso(e.due??e.date),iso(e.paid),e.note]),
    ...logs.map(l=>['Time log','Labor',title(l.taskId),fixed(Math.round(l.hours*Math.round(l.rate*100))),iso(l.date),'','',l.person])]);
  dlg.onclose=()=>dlg.remove();
  edit(null);render();dlg.showModal();
}
