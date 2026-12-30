import {claimVariations} from './variations.mjs';
import {esc,planningDialog} from './planning-dialog.mjs';
import {today,iso} from './schedule.mjs';

const money=n=>(n/100).toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2});
const qty=n=>String(n/1000);
const fail=msg=>{throw Error(msg)};
const valid=n=>Number.isSafeInteger(n)&&n>=0;
function rounded(a,b,base){
  if(!valid(a)||!valid(b)||!valid(a*b))fail('Check quantities and rates. Amount is out of range.');
  return Math.round(a*b/base);
}

export function claimSource(model,plan,previous){
  const boq=(model.boq??[]).map(group=>({...group,lines:group.lines.map(l=>({...l,id:l.id||crypto.randomUUID()}))}));
  const prior=new Map((previous?.lines??[]).map(l=>[l.id,l])),rows=[],seen=new Set();
  for(const group of boq){
    const r=plan.index.get(group.task);
    if(!r||r.summary||r.duration===0)continue;
    for(const l of group.lines){
      if(seen.has(l.id))fail('Duplicate BOQ line. Check the schedule.');
      seen.add(l.id);
      const p=prior.get(l.id);
      if(p&&(p.unit!==l.unit||p.name!==l.name||p.task!==group.task))fail('Previously claimed item changed. Restore the original description and unit for '+p.name+'.');
      if(!valid(l.done)||!valid(l.qty)||l.done>l.qty||l.done<(p?.done??0))fail('Installed quantity conflicts with the previous claim for '+l.name+'.');
      rows.push({id:l.id,task:group.task,label:r.wbs+' · '+r.task.name,name:l.name,unit:l.unit,
        installed:l.done,previous:p?.done??0,done:l.done,rate:p?.rate??null});
      prior.delete(l.id);
    }
  }
  // Deleted or unavailable tasks retain earned value, but cannot add new work.
  for(const p of prior.values())rows.push({...p,previous:p.done,installed:p.done,archived:true});
  return {boq,rows};
}

export function calculateClaim(rows,bps,orders=[],cutoff=''){
  if(!valid(bps)||bps>10000)fail('Enter retention between 0 and 100%.');
  let before=0,gross=0;
  const lines=[];
  for(const r of rows){
    if(!valid(r.done)||r.done<r.previous||r.done>r.installed)fail('Check cumulative quantity for '+r.name+'.');
    if(!r.done)continue;
    if(!valid(r.rate)||!r.rate)fail('Enter a positive contract rate for '+r.name+'.');
    const amount=rounded(r.done,r.rate,1000),old=rounded(r.previous,r.rate,1000);
    before+=old;gross+=amount;
    lines.push({...r,amount,period:amount-old});
  }
  const variations=[];
  for(const v of orders){
    const sign=Math.sign(v.amount);
    if(!sign||!valid(sign*v.previous)||!valid(sign*v.done)||Math.abs(v.done)<Math.abs(v.previous)||Math.abs(v.done)>Math.abs(v.amount))
      fail('Check cumulative value for '+v.number+'.');
    if(!v.done)continue;
    if(!v.date||v.date>cutoff)fail(v.number+' was approved after the cutoff.');
    before+=v.previous;gross+=v.done;
    variations.push({...v,period:v.done-v.previous});
  }
  if(gross<0)fail('Deductions exceed cumulative gross. Reduce the deduction or add earned work.');
  const held=rounded(gross,bps,10000),oldHeld=rounded(before,bps,10000);
  return {lines,variations,bps,before,gross,period:gross-before,held,retention:held-oldHeld,net:gross-before-held+oldHeld,cumulative:gross-held};
}

export function certificate(c){
  const cells=['Item','Unit','Rate','Previous qty','This qty','Total qty','This THB','Total THB'];
  return '<article style="font:13px/1.45 Arial,sans-serif;color:#162b43;background:white;padding:12px;overflow-wrap:anywhere">'+
    '<h2>Progress claim · Payment certificate</h2><strong>'+esc(c.title)+'</strong><p>Claim '+esc(c.number)+' · Through '+esc(c.date)+' · THB</p>'+
    '<p>Client · '+esc(c.client)+'<br>Contractor · '+esc(c.contractor)+'</p>'+
    '<table style="width:100%;border-collapse:collapse;font-size:12px"><thead><tr>'+cells.map(h=>'<th style="padding:5px;background:#edf2f7">'+h+'</th>').join('')+'</tr></thead><tbody>'+
    c.lines.map(r=>'<tr style="break-inside:avoid">'+[esc(r.label)+'<br>'+esc(r.name),esc(r.unit),money(r.rate),qty(r.previous),qty(r.done-r.previous),qty(r.done),money(r.period),money(r.amount)].map((v,i)=>'<td style="padding:5px;border-bottom:1px solid #ccd5df;'+(i?'text-align:right;white-space:nowrap':'min-width:120px')+'">'+v+'</td>').join('')+'</tr>').join('')+
    '</tbody></table>'+
    (c.variations?.length?'<h3>Approved variation orders · THB</h3><table style="width:100%;text-align:right"><thead><tr><th>VO</th><th>Approved</th><th>Previous</th><th>This period</th><th>Cumulative</th></tr></thead><tbody>'+
      c.variations.map(v=>'<tr><td style="text-align:left">'+esc(v.number)+' · '+esc(v.description)+'</td>'+[v.amount,v.previous,v.period,v.done].map(n=>'<td>'+money(n)+'</td>').join('')+'</tr>').join('')+'</tbody></table>':'')+
    '<div style="break-inside:avoid"><p>Previous gross · '+money(c.before)+'<br>Cumulative gross · '+money(c.gross)+'<br>This period · '+money(c.period)+'<br>Retention ('+c.bps/100+'%) · '+money(c.retention)+'</p>'+
    '<h3>Net this period · '+money(c.net)+' THB</h3><p>Total retained · '+money(c.held)+' · Cumulative net · '+money(c.cumulative)+'</p>'+
    '<p>Excludes tax, advance recovery and other deductions. Subject to client approval.</p>'+
    '<p style="margin-top:50px">Submitted by ____________________ &nbsp; Certified by ____________________ &nbsp; Date ____________</p></div></article>';
}

function printClaim(c){
  const frame=document.createElement('iframe');
  frame.style.cssText='position:fixed;width:1px;height:1px;bottom:0;left:0;border:0';
  frame.title='Print claim';
  frame.onload=()=>{
    const w=frame.contentWindow;
    w.onafterprint=()=>frame.remove();
    w.focus();w.print();
    setTimeout(()=>frame.remove(),60000);
  };
  frame.srcdoc='<html><head><title>Claim '+esc(c.number)+'</title><style>@page{size:A4 landscape;margin:12mm}</style></head><body>'+certificate(c)+'</body></html>';
  document.body.append(frame);
}

export function openClaims(model,plan,save){
  const history=model.claims??[],last=history.at(-1),now=iso(today());
  const dlg=planningDialog('claims','Progress claims',
    '<label>Claim <select data-history><option value="">New claim</option></select></label><div data-content></div><p role="alert" style="color:#b33121"></p>',
    '<button class="button" data-print>Print / PDF</button><button class="button primary" data-save>Save claim</button>');
  const q=s=>dlg.querySelector(s),view=q('[data-content]'),list=q('[data-history]'),error=q('[role=alert]'),commit=q('[data-save]'),print=q('[data-print]');
  history.forEach((c,i)=>list.add(new Option(c.number+' · '+c.date+' · '+money(c.net)+' THB',String(i))));
  let draft,dirty=false,previousView='';
  function draw(){
    dirty=false;previousView=list.value;error.textContent='';draft=null;
    const saved=list.value!==''?history[+list.value]:null;
    commit.hidden=!!saved;commit.disabled=print.disabled=true;
    if(saved){
      view.innerHTML='<div style="overflow:auto">'+certificate(saved)+'</div>';
      print.disabled=false;print.onclick=()=>printClaim(saved);
      return;
    }
    view.textContent='';
    let source;
    try{source=claimSource(model,plan,last)}catch(e){error.textContent=e.message;return}
    const {rows,boq}=source;
    let orders;
    try{orders=claimVariations(model,last)}catch(e){error.textContent=e.message;return}
    if(!rows.length&&!orders.length){view.textContent='Add task quantities in Bill of quantities (BOQ) first.';return}
    const field=(k,label,value,attrs='')=>'<label style="display:grid;gap:4px;min-width:0">'+label+'<input style="min-width:0;width:100%" required maxlength="120" name="'+k+'" value="'+esc(value)+'" '+attrs+'></label>';
    view.innerHTML='<form><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(175px,100%),1fr));gap:10px;margin:12px 0">'+
      field('number','Claim number',String(history.length+1).padStart(3,'0'))+field('date','Through',now,'type="date" min="'+esc(last?.date??'1901-01-01')+'" max="'+now+'"')+
      field('client','Client',last?.client??'')+field('contractor','Contractor',last?.contractor??'')+
      field('retention','Retention %',last?last.bps/100:'','type="number" min="0" max="100" step="0.01" '+(last?'readonly':''))+'</div>'+
      '<p class="planning-caption">Enter contract rates in THB, not internal costs. Check quantities against the cutoff date. Rates and retention lock after the first claim. No cash receipt is recorded.</p>'+
      '<div class="planning-scroll" style="overflow:auto;max-height:40vh"><table style="width:100%"><thead><tr><th>BOQ item</th><th>Previous</th><th>Installed</th><th>Cumulative qty</th><th>Contract rate</th></tr></thead><tbody>'+
      rows.map((r,i)=>'<tr><td style="min-width:150px;white-space:normal;overflow-wrap:anywhere">'+esc(r.label)+'<br>'+esc(r.name)+' ('+esc(r.unit)+')'+(r.archived?' · Carried forward':'')+'</td><td>'+qty(r.previous)+'</td><td>'+qty(r.installed)+'</td>'+
        '<td><input aria-label="Cumulative quantity" style="width:115px" type="number" required step="0.001" min="'+qty(r.previous)+'" max="'+qty(r.installed)+'" name="q'+i+'" value="'+qty(r.done)+'"></td>'+
        '<td><input aria-label="Contract rate" style="width:115px" type="number" step=".01" min=".01" name="r'+i+'" '+(r.rate?'readonly value="'+fixedRate(r.rate)+'"':'')+'></td></tr>').join('')+
      '</tbody></table></div>'+
      (orders.length?'<h3>Approved variations</h3><p class="planning-caption">Enter cumulative amounts as positive numbers. Deductions are subtracted automatically. Exclude work already billed in BOQ.</p><div class="planning-scroll" style="overflow:auto"><table style="width:100%"><thead><tr><th>VO</th><th>Approved</th><th>Previous</th><th>Cumulative THB</th></tr></thead><tbody>'+
        orders.map((v,i)=>'<tr><td style="min-width:140px;white-space:normal;overflow-wrap:anywhere">'+esc(v.number)+' · '+esc(v.description)+'</td><td>'+money(v.amount)+'</td><td>'+money(v.previous)+'</td><td><input type="number" required style="width:125px" aria-label="'+esc(v.number)+' cumulative" name="vo'+i+'" step=".01" min="'+Math.abs(v.previous)/100+'" max="'+Math.abs(v.amount)/100+'" value="'+Math.abs(v.previous)/100+'"></td></tr>').join('')+'</tbody></table></div>':'')+
      '<p data-summary></p><details><summary style="cursor:pointer">Preview certificate</summary><div style="overflow:auto" data-preview></div></details></form>';
    const form=view.querySelector('form'),f=form.elements;
    function fixedRate(n){return (n/100).toFixed(2)}
    function update(){
      draft=null;error.textContent='';commit.disabled=print.disabled=true;
      q('[data-preview]').replaceChildren();q('[data-summary]').textContent='';
      try{
        if(!f.retention.value)return;
        const result=calculateClaim(rows.map((r,i)=>({...r,done:Math.round(f['q'+i].valueAsNumber*1000),rate:Math.round(f['r'+i].valueAsNumber*100)})),Math.round(f.retention.valueAsNumber*100),
          orders.map((v,i)=>({...v,done:Math.sign(v.amount)*Math.round(f['vo'+i].valueAsNumber*100)})),f.date.value);
        q('[data-summary]').textContent='Gross this period '+money(result.period)+' · Retention '+money(result.retention)+' · Net '+money(result.net)+' THB';
        if(!result.period&&!result.variations.some(v=>v.period))fail('No new work to claim.');
        if(!form.checkValidity())return;
        const number=f.number.value.trim(),client=f.client.value.trim(),contractor=f.contractor.value.trim();
        if(!number||!client||!contractor)return;
        if(history.some(c=>c.number.toLowerCase()===number.toLowerCase()))fail('Claim number already used.');
        draft={...result,number,client,contractor,title:model.title,date:f.date.value};
        q('[data-preview]').innerHTML=certificate(draft);
        commit.disabled=print.disabled=false;
      }catch(e){error.textContent=e.message}
    }
    form.oninput=()=>{dirty=true;update()};
    form.onsubmit=e=>e.preventDefault();
    print.onclick=()=>{if(draft)printClaim(draft)};
    commit.onclick=()=>{
      update();if(!draft)return;
      if(!window.confirm('Save claim '+draft.number+' for '+money(draft.net)+' THB net? Future claims deduct this work.'))return;
      if(!save({boq,claims:[...history,draft]})){error.textContent='Plan changed. Reopen Progress claims.';return}
      dlg.close();
    };
    update();
  }
  const discard=()=>!dirty||window.confirm('Discard unsaved claim changes?');
  list.onchange=()=>{if(discard())draw();else list.value=previousView};
  q('header form').onsubmit=e=>{if(!discard())e.preventDefault()};
  dlg.oncancel=e=>{if(!discard())e.preventDefault()};
  dlg.onclose=()=>dlg.remove();draw();dlg.showModal();
}
