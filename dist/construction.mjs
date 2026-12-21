import {calculate,day,iso} from './schedule.mjs';
import {esc} from './planning-dialog.mjs';

export function construction(model,plan,baseline,now){
  const base=new Map((baseline?.rows??[]).map(r=>[r.id,r]));
  const budgets=new Map();
  let ac=0,bac=0,pv=0,ev=0,excluded=0,missing=0;
  for(const e of model.cashEntries??[]){
    if(e.kind==='expense'&&e.date<=now)ac+=e.cents;
    if(e.kind==='budget')budgets.set(e.task,(budgets.get(e.task)||0)+e.cents);
  }
  for(const l of model.timeLogs??[])if(l.date<=now){
    if(!l.rate)missing++;
    ac+=Math.round(l.hours*Math.round((l.rate||0)*100));
  }
  const tasks=model.tasks.map(t=>{
    const r=plan.index.get(t.id);
    if(r.summary)return t;
    const b=baseline?base.get(t.id):r,cost=budgets.get(t.id)||0;
    budgets.delete(t.id);
    if(b?.start==null||b?.end==null)excluded+=cost;
    else{
      bac+=cost;
      pv+=cost*Math.max(0,Math.min(1,(now-b.start+1)/(b.end-b.start+1)));
      ev+=cost*(t.progress??0);
    }
    if(t.actualFinish!=null&&t.progress===1)return {...t,mode:'Manual',manual:t.actualStart??t.actualFinish,duration:t.actualFinish-(t.actualStart??t.actualFinish)+1};
    if(t.progress===1||r.duration==null)return t;
    if(t.actualStart!=null||t.progress>0&&r.start!=null&&r.start<=now){
      const start=t.actualStart??r.start;
      const elapsed=now-start+1;
      const left=t.progress>0?Math.ceil(elapsed*(1-t.progress)/t.progress-1e-8):Math.max(1,r.duration-elapsed);
      return {...t,mode:'Manual',manual:start,duration:left>1000000?null:elapsed+Math.max(1,left)};
    }
    if(t.mode==='Manual')return t.manual==null?t:{...t,manual:Math.max(now+1,t.manual)};
    return {...t,startFloor:Math.max(now+1,t.startFloor??-Infinity)};
  });
  for(const v of budgets.values())excluded+=v;
  const forecast=calculate({...model,tasks});
  for(const r of forecast.rows){
    if(!r.summary&&r.task.actualFinish!=null&&r.progress!==1)r.issues.push('Verify actual finish against progress');
    if(!r.summary&&r.end==null)r.issues.push('Forecast unavailable');
  }
  return {forecast,bac,pv,ev,ac,excluded,missing,spi:pv?ev/pv:null,cpi:ac&&!excluded&&!missing?ev/ac:null};
}
export const deliveries=t=>t.deliveries??(t.delivery?[t.delivery]:[]);
export function itemLine(m={},r,now){
  const risk=m.date&&m.state!=='Received'&&(day(m.date)<now||r.start!=null&&day(m.date)>r.start);
  return '<div class="supply-line" style="display:flex;flex-wrap:wrap"><input aria-label="Material" placeholder="Item / PO" maxlength="140" value="'+esc(m.item)+'"><select aria-label="Order status">'+['To order','Ordered','In transit','Received'].map(s=>'<option '+(m.state===s?'selected':'')+'>'+s+'</option>').join('')+'</select><label>Order <input type="date" aria-label="Order date" value="'+esc(m.ordered)+'"></label><label>Delivery <input aria-label="Delivery date" class="'+(risk?'risk':'')+'" type="date" value="'+esc(m.date)+'"></label><button type="button" aria-label="Remove item" data-remove>×</button></div>';
}
export function suppliesMarkup(rows,now){
  return rows.map((r,i)=>{
    const items=deliveries(r.task);
    return '<div class="supply-group" data-row="'+i+'"><strong>'+esc(r.wbs+' '+r.task.name)+' · '+(iso(r.start)||'—')+'</strong>'+
      (items.length?items:[{}]).map(m=>itemLine(m,r,now)).join('')+'<button class="task-link" data-add>+ Material</button></div>';
  }).join('');
}
export function readItems(box,r,now){
  return [...box.querySelectorAll('.supply-line')].map(line=>{
    const [item,state,ordered,date]=line.querySelectorAll('input,select');
    date.classList.toggle('risk',!!date.value&&state.value!=='Received'&&(day(date.value)<now||r.start!=null&&day(date.value)>r.start));
    return {item:item.value.trim(),state:state.value,ordered:ordered.value,date:date.value};
  }).filter(m=>m.item||m.ordered||m.date||m.state!=='To order');
}
export function printLayout(panel,settings){
  const report=panel.cloneNode(true);report.id='desk-print';
  report.querySelectorAll('.field-form,.field-links').forEach(el=>el.remove());
  report.style.zoom=settings.scale/100;
  const header=document.createElement('div');header.className='sheet-title-block';
  header.textContent=settings.title;
  if(settings.title)report.prepend(header);
  const style=document.createElement('style');
  style.textContent='@page {size: '+settings.paper+' '+settings.orientation+'; margin: 12mm 12mm 16mm; @bottom-right {content: "Page " counter(page) " / " counter(pages); font: 9pt sans-serif; color: #40556d}}';
  document.head.append(style);document.body.append(report);
  try{window.print()}finally{report.remove();style.remove()}
}
