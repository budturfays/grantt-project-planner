import {day,iso,today} from './schedule.mjs';
import {deliveries} from './construction.mjs';
import {esc,planningDialog} from './planning-dialog.mjs';

const fail=message=>{throw Error(message)};
const quantity=n=>String(n/1000);
const key=s=>s.trim().toLowerCase();
const validDate=s=>s&&day(s)>=day('1901-01-01')&&day(s)<=day('2199-12-31')&&iso(day(s))===s;
export function supplyStatus(order,start,now){
  const received=order.receipts.reduce((n,r)=>n+r.qty,0),balance=order.qty-received;
  const state=!balance?'Received':received?'Partial receipt':order.shipped?'In transit':order.po?'Ordered':order.pr?'PR raised':'Requested';
  const eta=day(order.date);
  const gap=start==null||eta==null?null:start-eta;
  const issues=[];
  if(balance){
    if(eta==null)issues.push('No delivery date');
    else{
      if(eta<now)issues.push((now-eta)+' d overdue');
      if(gap<0)issues.push(-gap+' d after start');
    }
    if(start!=null&&start<=now)issues.push('Start reached');
    if(!order.po&&start!=null&&start-now<=order.lead)issues.push('PO due');
  }
  return {state,received,balance,gap,issues};
}

export function trackedMaterials(orders=[],now=today()){
  const map=new Map();
  for(const o of orders){
    const {state,balance}=supplyStatus(o,null,now);
    const item=o.item+' · '+quantity(balance)+' '+o.unit+' remaining';
    if(!map.has(o.task))map.set(o.task,[]);
    map.get(o.task).push({item,state,ordered:o.ordered,date:o.date,lead:o.lead,tracked:true,owner:o.owner});
  }
  return map;
}

export function recordOrder(model,plan,data,receipt,now=today(),legacy=null){
  const orders=model.purchaseOrders??[],old=orders.find(o=>o.id===data.id);
  const row=plan.index.get(data.task);
  if(!row||row.summary)fail('Select a current task.');
  if(!data.item||!data.unit||!data.mr||!Number.isSafeInteger(data.qty)||data.qty<1)fail('Enter item, unit, quantity and MR.');
  if(!Number.isInteger(data.lead)||data.lead<0||data.lead>3650)fail('Check lead time.');
  if(orders.some(o=>o.id!==data.id&&o.task===data.task&&key(o.mr)===key(data.mr)&&key(o.item)===key(data.item)&&key(o.po)===key(data.po)))fail('This task already has the same MR, item and PO.');
  if(!validDate(data.requested)||day(data.requested)>now)fail('Check the material request date.');
  if(!!data.pr!==!!data.raised||!!data.po!==!!data.ordered)fail('Enter both the reference and date for each PR and PO.');
  if(data.po&&(!data.pr||!data.vendor))fail('Enter a PR and supplier before recording the PO.');
  if(data.shipped&&!data.po)fail('Enter the PO before dispatch.');
  let prior=data.requested;
  for(const date of [data.raised,data.ordered,data.shipped].filter(Boolean)){
    if(!validDate(date)||date<prior||day(date)>now)fail('Use chronological MR, PR, PO and dispatch dates through today.');
    prior=date;
  }
  if(data.date&&(!validDate(data.date)||data.date<prior))fail('Expected delivery cannot precede the latest recorded stage.');
  const receipts=[...(old?.receipts??[])];
  if(receipts.length&&['task','unit','po','ordered','item','vendor','mr','requested','pr','raised'].some(k=>old[k]!==data[k]))fail('Order details are locked after receipt.');
  if(receipts.length&&data.shipped&&data.shipped>receipts[0].date)fail('Dispatch cannot follow receipt.');
  if(receipt){
    if(!data.po||!receipt.ref||!Number.isSafeInteger(receipt.qty)||receipt.qty<=0||!validDate(receipt.date)||receipt.date<prior||day(receipt.date)>now||receipt.date<receipts.at(-1)?.date)
      fail('Check the PO, receipt reference, date and quantity.');
    if(receipts.some(r=>key(r.ref)===key(receipt.ref)))fail('Duplicate receipt for this item.');
    receipts.push(receipt);
  }
  const order={...data,id:old?.id??crypto.randomUUID(),taskName:row.task.name,receipts};
  if(supplyStatus(order,row.start,now).balance<0)fail('Receipts exceed requested quantity.');
  const purchaseOrders=old?orders.map(o=>o===old?order:o):[...orders,order];
  let tasks=model.tasks;
  if(legacy){
    if(legacy.task!==data.task||deliveries(row.task)[legacy.index]!==legacy.source||legacy.source.state==='Received')fail('Reopen the original material.');
    tasks=tasks.map(t=>t===row.task?{...t,delivery:null,deliveries:deliveries(t).filter((_,i)=>i!==legacy.index)}:t);
  }
  return {purchaseOrders,tasks};
}

export function openPurchasing(model,plan,selected,save){
  const now=today(),tasks=plan.rows.filter(r=>!r.summary),orders=model.purchaseOrders??[];
  const legacy=tasks.flatMap(r=>deliveries(r.task).map((source,index)=>({task:r.task.id,index,source}))).filter(l=>l.source.state!=='Received');
  const name=id=>{const r=plan.index.get(id);return r?r.wbs+' · '+r.task.name:'Task removed'};
  const field=(title,k,attrs='')=>'<label style="display:grid;gap:4px;min-width:0">'+title+'<input name="'+k+'" maxlength="140" style="min-width:0;width:100%" '+attrs+'></label>';
  const date='type="date" min="1901-01-01" max="'+iso(now)+'"',qty='type="number" step=".001" min=".001" max="999999999"';
  const dlg=planningDialog('purchasing','Procurement tracker',`
    <div data-list>
      <p class="planning-caption">Local records only. No orders are sent. Item names and delivery risks appear in project reports.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><input type="search" aria-label="Search purchases" placeholder="Item, task, supplier, MR, PR or PO" style="flex:1 1 190px;min-width:0">
      <select aria-label="Order filter"><option>All</option><option>At risk</option><option>Outstanding</option><option>Received</option></select>
      <button class="button primary" data-new>+ Request</button></div>
      <p data-count></p><div data-grid class="planning-scroll" style="max-height:42vh;overflow:auto"></div>
      <details data-existing><summary style="cursor:pointer">Track existing materials (${legacy.length})</summary><p class="planning-caption">Saving moves this item from Materials into this tracker. Verify dates and references.</p></details>
    </div>
    <form id="purchase-form" hidden>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(190px,100%),1fr));gap:10px">
      <label style="display:grid;min-width:0">Installation task<select required style="min-width:0;width:100%" name="task"></select></label>
      ${field('Item','item','required')}${field('Unit','unit','required')}${field('Requested quantity','qty',qty+' required')}
      ${field('Responsible','owner')}${field('Lead time (calendar days)','lead','type="number" required min="0" max="3650"')}
      ${field('Material request (MR)','mr','required')}${field('Requested on','requested',date+' required')}
      ${field('Purchase requisition (PR)','pr')}${field('PR date','raised',date)}
      ${field('Supplier','vendor')}${field('Purchase order (PO)','po')}${field('PO date','ordered',date)}
      ${field('Dispatched on','shipped',date)}${field('Expected delivery','date','type="date" min="1901-01-01" max="2199-12-31"')}
      </div>
      <p data-risk></p><h3>Site receipts</h3><div data-receipts></div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(170px,100%),1fr));gap:8px">
      ${field('Receipt / delivery note','ref')}${field('Received on','received',date)}${field('This delivery','receivedQty',qty)}</div>
      <p class="planning-caption">Enter only the new delivery. Saved receipts lock the task, item and order references.</p>
    </form><p role="alert" style="color:#bb4023"></p>`,
    '<button class="button" data-back>Back</button><button form="purchase-form" class="button primary" data-save>Save record</button>');
  const q=s=>dlg.querySelector(s),form=q('form#purchase-form'),f=form.elements,search=q('[type=search]'),filter=q('[aria-label="Order filter"]'),error=q('[role=alert]');
  for(const r of tasks)f.task.add(new Option(name(r.task.id),r.task.id));
  let current,original,dirty=false;
  const discard=()=>!dirty||window.confirm('Discard unsaved procurement changes?');
  function toggle(open){
    q('[data-list]').hidden=open;form.hidden=!open;q('[data-save]').hidden=q('[data-back]').hidden=!open;
    dirty=false;error.textContent='';q('.dialog-body').scrollTop=0;
  }
  function draw(){
    const list=orders.map((o,i)=>({o,i,...supplyStatus(o,plan.index.get(o.task)?.start,now)}))
      .filter(({o,balance,issues})=>key([name(o.task),o.item,o.vendor,o.mr,o.pr,o.po,o.owner].join(' ')).includes(key(search.value))&&
        (filter.value==='All'||(filter.value==='At risk'?issues.length:filter.value==='Received'?!balance:balance)))
      .sort((a,b)=>Number(!!b.issues.length)-Number(!!a.issues.length)||(a.o.date||'9999').localeCompare(b.o.date||'9999'));
    q('[data-count]').textContent=list.length+' items · '+list.filter(x=>x.issues.length).length+' at risk';
    q('[data-grid]').innerHTML=list.length?'<table style="width:100%"><thead><tr><th>Item / task</th><th>Status</th><th>Received / requested</th><th>Delivery</th><th>Review</th></tr></thead><tbody>'+
      list.map(({o,i,state,received,issues})=>'<tr><td style="white-space:normal;min-width:155px;overflow-wrap:anywhere"><button class="button" data-index="'+i+'">'+esc(o.po||o.pr||o.mr)+'</button><br>'+esc(o.item)+'<br>'+esc(name(o.task))+'</td><td>'+state+'</td><td>'+quantity(received)+' / '+quantity(o.qty)+' '+esc(o.unit)+'</td><td>'+esc(o.date||'—')+'</td><td style="color:#ba4921">'+(issues.join(' · ')||'—')+'</td></tr>').join('')+'</tbody></table>':'<p>No matching requests.</p>';
  }
  function preview(){
    const start=plan.index.get(f.task.value)?.start;
    const incoming=Math.round(f.receivedQty.valueAsNumber*1000)||0;
    const x=supplyStatus({qty:Math.round(f.qty.valueAsNumber*1000)||0,receipts:[...(current?.receipts??[]),{qty:incoming}],po:f.po.value,lead:+f.lead.value,date:f.date.value},start,now);
    q('[data-risk]').textContent='Install '+(iso(start)||'—')+' · Order by '+(start==null?'—':iso(start-Math.min(3650,Math.max(0,Number(f.lead.value)||0))))+(incoming?' · Remaining after delivery ':' · Remaining ')+quantity(x.balance)+' '+f.unit.value+' · '+x.issues.join(' · ');
  }
  function edit(o,source){
    if(!tasks.length){error.textContent='Add an installation task first.';return}
    current=o;original=source;form.reset();toggle(true);
    const values=o??{task:source?.task??(tasks.some(r=>r.task.id===selected)?selected:tasks[0].task.id),requested:source?.source.ordered&&day(source.source.ordered)<=now?source.source.ordered:iso(now),lead:0,item:source?.source.item,date:source?.source.date,ordered:source?.source.state!=='To order'?source?.source.ordered:''};
    for(const el of f){
      el.disabled=false;
      el.value=el.name==='qty'&&o?quantity(o.qty):values[el.name]??'';
    }
    if(source)f.task.disabled=true;
    if(o?.receipts.length)for(const k of ['task','unit','po','ordered','item','vendor','mr','requested','pr','raised'])f.namedItem(k).disabled=true;
    q('[data-receipts]').innerHTML=(o?.receipts??[]).map(r=>'<p>'+esc(r.date)+' · '+esc(r.ref)+' · '+quantity(r.qty)+' '+esc(o.unit)+'</p>').join('');
    preview();
  }
  legacy.forEach(l=>{
    const b=document.createElement('button');b.className='button';b.textContent=name(l.task)+' · '+l.source.item;b.onclick=()=>edit(null,l);
    q('[data-existing]').append(b);
  });
  q('[data-existing]').hidden=!legacy.length;
  q('[data-new]').onclick=()=>edit(null,null);
  q('[data-grid]').onclick=e=>{const b=e.target.closest('[data-index]');if(b)edit(orders[+b.dataset.index],null)};
  search.oninput=filter.onchange=draw;
  form.oninput=()=>{dirty=true;preview()};
  form.onsubmit=e=>{
    e.preventDefault();
    try{
      const data={id:current?.id};
      for(const k of ['task','item','unit','owner','mr','requested','pr','raised','vendor','po','ordered','shipped','date'])data[k]=f.namedItem(k).value.trim();
      data.qty=Math.round(f.qty.valueAsNumber*1000);data.lead=f.lead.valueAsNumber;
      const receipt=f.ref.value||f.received.value||f.receivedQty.value?{ref:f.ref.value.trim(),date:f.received.value,qty:Math.round(f.receivedQty.valueAsNumber*1000)}:null;
      const result=recordOrder(model,plan,data,receipt,now,original);
      if(!save(result))fail('Plan changed. Reopen Procurement tracker.');
      dlg.close();
    }catch(err){error.textContent=err.message}
  };
  q('[data-back]').onclick=()=>{if(discard())toggle(false)};
  q('header form').onsubmit=e=>{if(!discard())e.preventDefault()};
  dlg.oncancel=e=>{if(!discard())e.preventDefault()};
  dlg.onclose=()=>dlg.remove();toggle(false);draw();dlg.showModal();
}
