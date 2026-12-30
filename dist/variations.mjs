import {day,iso,today} from './schedule.mjs';
import {esc,planningDialog} from './planning-dialog.mjs';

const money=n=>(n/100).toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2});
const fail=msg=>{throw Error(msg)};
const states=['Draft','Submitted','Approved','Rejected'];

export function approvedChange(model){
  return (model.variations??[]).reduce((sum,v)=>sum+(v.status==='Approved'&&!v.included?v.amount:0),0);
}
export function revisedForecast(model){
  const base=model.cashForecast;
  return base?{...base,contract:base.contract+approvedChange(model)}:null;
}
export function recordVariation(model,v){
  const list=model.variations??[],old=list.find(x=>x.id===v.id);
  if(old?.status==='Approved')fail('Approved orders are locked. Record a separate adjustment.');
  if(!v.number.trim()||!v.description.trim()||!states.includes(v.status))fail('Check the reference, description and status.');
  if(list.some(x=>x.id!==v.id&&x.number.trim().toLowerCase()===v.number.trim().toLowerCase()))fail('VO reference already used.');
  if(!Number.isSafeInteger(v.amount)||!v.amount||Math.abs(v.amount)>999999999999)fail('Enter a positive amount and choose addition or deduction.');
  if(v.status==='Approved'&&(!v.reference.trim()||!v.date||iso(day(v.date))!==v.date||v.date>iso(today())))fail('Enter a valid approval date and approval reference.');
  const change={...v,number:v.number.trim(),description:v.description.trim(),at:Date.now()};
  const next=old?list.map(x=>x===old?change:x):[...list,change];
  const forecast=revisedForecast({...model,variations:next});
  if(forecast&&(!Number.isSafeInteger(forecast.contract)||forecast.contract<0))fail('Revised contract must be zero or greater.');
  return next;
}

export function claimVariations(model,last){
  const previous=new Map((last?.variations??[]).map(x=>[x.id,x.done]));
  const rows=[];
  for(const v of model.variations??[])if(v.status==='Approved'){
    const prior=previous.get(v.id)??0;
    rows.push({id:v.id,number:v.number,description:v.description,date:v.date,amount:v.amount,previous:prior,done:prior});
    previous.delete(v.id);
  }
  if(previous.size)fail('A previously claimed VO is missing. Restore the original order.');
  return rows;
}

export function openVariations(model,plan,save){
  const orders=model.variations??[],forecast=revisedForecast(model);
  const tasks=plan.rows.filter(r=>!r.summary);
  const claimed=new Map((model.claims?.at(-1)?.variations??[]).map(v=>[v.id,v.done]));
  const field=(label,html)=>'<label style="display:grid;gap:4px;min-width:0">'+label+html+'</label>';
  const input=(name,attrs='')=>'<input style="min-width:0;width:100%" name="'+name+'" '+attrs+'>';
  const dlg=planningDialog('variations','Variation orders',
    '<p class="planning-caption">THB · Only approved changes adjust the forecast. Record actual approval details here. Use Progress claims to bill work separately from BOQ.</p>'+
    '<p>Base contract <b>'+(forecast?money(model.cashForecast.contract):'Set in Forecast')+'</b> · Approved adjustment <b>'+money(approvedChange(model))+'</b> · Revised contract <b>'+(forecast?money(forecast.contract):'—')+'</b></p>'+
    '<div class="planning-scroll" style="max-height:32vh;overflow:auto"><table style="width:100%"><thead><tr><th>VO / work</th><th>Status</th><th>Amount</th><th>Claimed</th><th>Balance</th></tr></thead><tbody>'+
    orders.map((v,i)=>{
      const done=claimed.get(v.id)??0;
      return '<tr><td style="white-space:normal;min-width:160px;overflow-wrap:anywhere"><button class="button" data-edit="'+i+'">'+esc(v.number)+'</button><br>'+esc(v.description)+'</td><td>'+esc(v.status)+(v.included&&v.status==='Approved'?' · in base':'')+'</td><td>'+money(v.amount)+'</td><td>'+money(done)+'</td><td>'+(v.status==='Approved'?money(v.amount-done):'—')+'</td></tr>';
    }).join('')+'</tbody></table></div>'+
    '<button class="button" data-new>+ New VO</button><form id="vo-form"><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(190px,100%),1fr));gap:10px;margin:12px 0">'+
    field('VO number',input('number','required maxlength="60"'))+field('Scope of work',input('description','required maxlength="240"'))+
    field('Gantt task','<select name="task" style="min-width:0"><option value="">Project</option>'+tasks.map(r=>'<option value="'+esc(r.task.id)+'">'+esc(r.wbs+' '+r.task.name)+'</option>').join('')+'</select>')+
    field('Change','<select name="sign"><option value="1">Addition</option><option value="-1">Deduction</option></select>')+
    field('Amount (THB)',input('amount','type="number" required min=".01" step=".01" max="9999999999.99"'))+
    field('Status','<select name="status">'+states.map(s=>'<option>'+s+'</option>').join('')+'</select>')+
    field('Approval date',input('date','type="date" max="'+iso(today())+'"'))+
    field('Approval reference',input('reference','maxlength="120"'))+'</div>'+
    '<label><input type="checkbox" name="included"> Already included in the base contract · skip forecast adjustment</label>'+
    '<p data-impact></p><p role="alert" style="color:#ad331c"></p></form>',
    '<button type="submit" form="vo-form" class="button primary" data-save>Save VO</button>');
  const q=s=>dlg.querySelector(s),form=q('#vo-form'),f=form.elements;
  let editing=null,dirty=false;
  const discard=()=>!dirty||window.confirm('Discard unsaved VO changes?');
  function show(){
    const approved=f.status.value==='Approved';
    f.date.required=f.reference.required=approved;
    const delta=approved&&!f.included.checked?Math.round(f.amount.valueAsNumber*100)*Number(f.sign.value):0;
    q('[data-impact]').textContent=editing?.status==='Approved'?'Approved · Locked. Use a new VO for corrections.':
      forecast&&Number.isFinite(delta)?'Revised contract after saving · '+money(forecast.contract+delta)+' THB':'Set the base contract in Cost & Cash Flow → Forecast.';
  }
  function edit(v){
    if(!discard())return;
    editing=v;dirty=false;form.reset();q('[role=alert]').textContent='';
    const locked=v?.status==='Approved';
    for(const el of f)el.disabled=locked;
    q('[data-save]').disabled=locked;
    if(v){
      for(const k of ['number','description','date','reference','task','status'])f[k].value=v[k]??'';
      f.sign.value=v.amount<0?'-1':'1';f.amount.value=Math.abs(v.amount)/100;f.included.checked=v.included;
    }
    show();
  }
  q('[data-new]').onclick=()=>edit(null);
  dlg.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>edit(orders[+b.dataset.edit]));
  form.oninput=()=>{dirty=true;show()};
  form.onsubmit=e=>{
    e.preventDefault();
    try{
      const v={id:editing?.id??crypto.randomUUID(),number:f.number.value,description:f.description.value,task:f.task.value,
        status:f.status.value,reference:f.reference.value.trim(),date:f.date.value,included:f.included.checked,
        amount:Math.round(f.amount.valueAsNumber*100)*Number(f.sign.value)};
      const next=recordVariation(model,v);
      if(v.status==='Approved'&&!window.confirm('Record approval of '+v.number+' for '+money(v.amount)+' THB? This locks the VO.'))return;
      if(!save(next))fail('Plan changed. Reopen Variation orders.');
      dlg.close();
    }catch(err){q('[role=alert]').textContent=err.message}
  };
  q('header form').onsubmit=e=>{if(!discard())e.preventDefault()};
  dlg.oncancel=e=>{if(!discard())e.preventDefault()};
  dlg.onclose=()=>dlg.remove();edit(null);dlg.showModal();
}
