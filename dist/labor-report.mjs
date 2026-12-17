import {day,iso,monday} from './schedule.mjs';
import {esc,planningDialog} from './planning-dialog.mjs';

const quantity=new Intl.NumberFormat('en-GB',{maximumFractionDigits:1});
const money=new Intl.NumberFormat('en-GB',{style:'currency',currency:'THB',maximumFractionDigits:2});
const signed=n=>(n>0?'+':'')+quantity.format(n);
const teamOf=task=>[...new Set((task.owners??[]).map(name=>name.trim()).filter(Boolean))];
const other='Unassigned';

export function laborSummary(model,plan,from,to){
  const groups=new Map();
  const working=plan.calendar.work(from,to);
  const calendars=new Map();
  const resource=name=>{
    if(!groups.has(name)){
      const person=model.resources?.[name];
      groups.set(name,{name,allocated:0,logged:0,cost:0,tasks:[],capacity:name===other?null:working*(person?.hoursPerDay??8)});
    }
    return groups.get(name);
  };
  Object.keys(model.resources??{}).forEach(resource);
  for(const row of plan.rows){
    if(row.summary)continue;
    const owners=teamOf(row.task);
    for(const name of owners){
      resource(name);
      if(!calendars.has(name))calendars.set(name,new Set());
      calendars.get(name).add(row.calendar??plan.calendar);
    }
    if(!row.work||row.end<from||row.start>to||!row.task.estimatedHours)continue;
    const portion=(row.calendar??plan.calendar).work(Math.max(from,row.start),Math.min(to,row.end))/row.work;
    const assigned=owners.length?owners:[other];
    const hours=row.task.estimatedHours*portion/assigned.length;
    if(hours>0)for(const name of assigned){
      const group=resource(name);
      group.allocated+=hours;
      group.tasks.push({id:row.task.id, name:row.wbs+' '+row.task.name,hours});
    }
  }
  for(const [name,set] of calendars){
    const list=[...set];
    if(list.length===1&&list[0]===plan.calendar)continue;
    let days=0;
    if(list.length===1)days=list[0].work(from,to);
    else for(let d=from;d<=to;d++)if(list.some(c=>!c.isOff(d)))days++;
    resource(name).capacity=days*(model.resources?.[name]?.hoursPerDay??8);
  }
  const logs=(model.timeLogs??[]).filter(log=>log.date>=from&&log.date<=to);
  for(const log of logs){
    const result=resource(log.person);
    result.logged+=log.hours;result.cost+=log.hours*log.rate;
  }
  return {groups:[...groups.values()].sort((a,b)=>a.name.localeCompare(b.name)),logs};
}
function csv(data){
  const cell=v=>{
    const value=String(v??''),safe=typeof v==='string'&&/^[=+@\-\t\r]/.test(value)?"'"+value:value;
    return '"'+safe.replaceAll('"','""')+'"';
  };
  return data.map(row=>row.map(cell).join(',')).join('\r\n');
}
export function mountLaborReport({read,save,fmt,today}){
  const dlg=planningDialog('labor-dialog','Time &amp; Cost',
    '<div class="planning-form"><label>From<input id="labor-from" type="date"></label><label>To<input id="labor-to" type="date"></label><button type="button" class="button" id="labor-csv">Export timesheet CSV</button></div>'+
    '<p class="planning-caption">ประมาณชั่วโมงตามวันทำงานในแผนและหารตามจำนวนผู้รับผิดชอบ ชั่วโมงจริงและค่าแรงมาจากรายการที่บันทึก</p>'+
    '<div class="planning-scroll" id="labor-summary"></div>'+
    '<details open><summary>Weekly workload</summary><div id="labor-weeks" class="planning-scroll"></div></details>'+
    '<details><summary>Task estimate</summary><form class="planning-form" id="labor-estimate">'+
    '<label>Task<select name="task" required></select></label><label>Est. Hours<input name="hours" type="number" min="0" max="100000" step=".25" required></label><button class="button">Save estimate</button></form></details>'+
    '<details><summary>Capacity</summary><form class="planning-form" id="labor-capacity">'+
    '<label>Assignee<input name="person" maxlength="140" required list="labor-people"></label>'+
    '<label>Hours per workday<input name="hours" type="number" min="0" max="24" step=".25" value="8" required></label><button class="button">Save capacity</button></form></details>'+
    '<details open><summary>Time log</summary><form class="planning-form" id="labor-entry">'+
    '<label>Task<select name="task" required></select></label><label>Assignee<input name="person" maxlength="140" list="labor-people" required></label>'+
    '<label>Work date<input name="date" type="date" min="1901-01-01" max="2199-12-31" required></label>'+
    '<label>Hours<input name="hours" type="number" min=".25" max="24" step=".25" required></label>'+
    '<label>Rate (THB/h)<input name="rate" type="number" min="0" max="1000000" step=".01" value="0" required></label><button class="button primary">Log time</button></form>'+
    '<div class="planning-scroll" id="labor-logs"></div></details><p role="status" class="planning-caption" id="labor-note"></p><datalist id="labor-people"></datalist>');
  const q=s=>dlg.querySelector(s),estimate=q('#labor-estimate'),capacity=q('#labor-capacity'),entry=q('#labor-entry');
  const from=q('#labor-from'),to=q('#labor-to'),note=q('#labor-note');
  let report;
  function options(){
    const {model,plan}=read();
    const tasks=plan.rows.filter(row=>!row.summary);
    for(const form of [estimate,entry]){
      const picker=form.elements.task,prior=picker.value;
      picker.replaceChildren(...tasks.map(row=>new Option(row.wbs+' · '+row.task.name,row.task.id)));
      if(tasks.some(row=>row.task.id===prior))picker.value=prior;
    }
    const people=new Set([...model.tasks.flatMap(teamOf),...Object.keys(model.resources??{}),...(model.timeLogs??[]).map(log=>log.person)]);
    q('#labor-people').replaceChildren(...[...people].sort().map(name=>new Option(name)));
  }
  function weekly(model,plan,start,end){
    const host=q('#labor-weeks'),weeks=[];
    const shownEnd=Math.min(end,monday(start)+7*13-1);
    for(let week=monday(start);week<=shownEnd;week+=7){
      const from=Math.max(start,week),to=Math.min(end,week+6);
      weeks.push({from,to,groups:new Map(laborSummary(model,plan,from,to).groups.map(group=>[group.name,group]))});
    }
    const names=[...new Set(weeks.flatMap(week=>[...week.groups.keys()]))].sort((a,b)=>a.localeCompare(b));
    if(!names.length){host.textContent='เพิ่มผู้รับผิดชอบและชั่วโมงประมาณการเพื่อดูภาระงาน';return;}
    host.innerHTML=(shownEnd<end?'<p>Showing first 13 weeks. Change the date range to see later weeks.</p>':'')+
      '<table class="weekly-workload"><thead><tr><th>Assignee</th>'+weeks.map(week=>'<th>'+fmt(week.from)+' – '+fmt(week.to)+'</th>').join('')+
      '</tr></thead><tbody>'+names.map(name=>'<tr><th scope="row">'+esc(name)+'</th>'+weeks.map(week=>{
        const group=week.groups.get(name);
        if(!group)return '<td>—</td>';
        const text=quantity.format(group.allocated)+' / '+(group.capacity==null?'—':quantity.format(group.capacity))+' h';
        const overload=group.capacity!=null&&group.allocated>group.capacity+1e-6;
        return '<td'+(overload?' class="workload-over"':'')+'>'+(group.tasks.length?
          '<details><summary>'+text+(overload?' · Over':'')+'</summary><ul>'+group.tasks.map(task=>
            '<li><button type="button" class="task-link" data-act="jump" data-id="'+esc(task.id)+'">'+esc(task.name)+'</button> · '+quantity.format(task.hours)+' h</li>').join('')+'</ul></details>':text)+'</td>';
      }).join('')+'</tr>').join('')+'</tbody></table>';
  }
  function preview(){
    const {model,plan}=read(),start=day(from.value),end=day(to.value);
    if(start==null||end==null||start>end){
      q('#labor-weeks').textContent='';report=null;q('#labor-summary').textContent='เลือก From และ To ให้ถูกต้อง';q('#labor-logs').textContent='';
    }else{
      report=laborSummary(model,plan,start,end);
      weekly(model,plan,start,end);
      q('#labor-summary').innerHTML=report.groups.length?'<table><thead><tr><th>Assignee</th><th>Allocated h</th><th>Capacity h</th><th>Capacity left</th><th>Logged h</th><th>Labor cost</th></tr></thead><tbody>'+
        report.groups.map(row=>{
          const remaining=row.capacity==null?null:row.capacity-row.allocated;
          return '<tr><td>'+esc(row.name)+'</td><td>'+quantity.format(row.allocated)+'</td><td>'+(row.capacity==null?'—':quantity.format(row.capacity))+
            '</td><td'+(remaining<0?' class="negative"':'')+'>'+(remaining==null?'—':signed(remaining))+'</td><td>'+quantity.format(row.logged)+'</td><td>'+money.format(row.cost)+'</td></tr>';
        }).join('')+'</tbody></table>':'<p class="planning-caption">กำหนด Assignee หรือบันทึกเวลาเพื่อดูรายงาน</p>';
      q('#labor-logs').innerHTML=report.logs.length?'<table><thead><tr><th>Date</th><th>Task</th><th>Assignee</th><th>Hours</th><th>Cost</th><th></th></tr></thead><tbody>'+
        [...report.logs].sort((a,b)=>b.date-a.date).map(log=>'<tr><td>'+fmt(log.date)+'</td><td>'+esc(plan.index.get(log.taskId)?.task.name??log.taskName)+'</td><td>'+esc(log.person)+
          '</td><td>'+quantity.format(log.hours)+'</td><td>'+money.format(log.hours*log.rate)+'</td><td><button type="button" class="button" data-remove-log="'+esc(log.id)+'" aria-label="Remove time log">Remove</button></td></tr>').join('')+'</tbody></table>':
        '<p class="planning-caption">ยังไม่มีชั่วโมงที่บันทึกในช่วงนี้</p>';
    }
    q('#labor-csv').disabled=!report?.logs.length;
  }
  from.onchange=to.onchange=preview;
  estimate.elements.task.onchange=()=>{
    estimate.elements.hours.value=read().plan.index.get(estimate.elements.task.value)?.task.estimatedHours??'';
  };
  capacity.elements.person.onchange=()=>{
    const name=capacity.elements.person.value.trim();
    capacity.elements.hours.value=Object.hasOwn(read().model.resources??{},name)?read().model.resources[name].hoursPerDay:8;
  };
  estimate.onsubmit=event=>{
    event.preventDefault();
    const task=read().plan.index.get(estimate.elements.task.value)?.task;
    if(!task)return;
    task.estimatedHours=Number(estimate.elements.hours.value);save();preview();
    note.textContent='บันทึกชั่วโมงประมาณการแล้ว';
  };
  capacity.onsubmit=event=>{
    event.preventDefault();
    const name=capacity.elements.person.value.trim(),{model}=read();
    if(!name)return;
    model.resources={...model.resources,[name]:{hoursPerDay:Number(capacity.elements.hours.value)}};
    save();options();preview();
    note.textContent='บันทึกกำลังคนต่อวันทำงานแล้ว';
  };
  entry.onsubmit=event=>{
    event.preventDefault();
    const f=entry.elements,{model,plan}=read(),row=plan.index.get(f.task.value),person=f.person.value.trim(),date=day(f.date.value);
    if(!row||!person||date==null)return;
    if((model.timeLogs??[]).length>=5000){note.textContent='ครบ 5,000 รายการแล้ว ส่งออก CSV ก่อนจัดการรายการเก่า';return;}
    model.timeLogs=[...model.timeLogs??[],{id:crypto.randomUUID(),taskId:row.task.id,taskName:row.task.name,person,date,hours:+f.hours.value,rate:+f.rate.value}];
    from.value=iso(Math.min(day(from.value)??date,date));to.value=iso(Math.max(day(to.value)??date,date));
    f.hours.value='';save();options();preview();
    note.textContent='บันทึกเวลาและค่าแรงแล้ว';
  };
  dlg.addEventListener('click',event=>{
    if(event.target.closest('[data-act=jump]'))dlg.close();
    const id=event.target.closest('[data-remove-log]')?.dataset.removeLog;
    if(!id)return;
    const {model}=read();
    model.timeLogs=model.timeLogs.filter(log=>log.id!==id);
    save();preview();note.textContent='ลบรายการเวลาแล้ว สามารถ Undo บนบอร์ดได้';
  });
  q('#labor-csv').onclick=()=>{
    if(!report?.logs.length)return;
    const {plan}=read();
    const content=csv([['Date','WBS','Task','Assignee','Hours','THB/h','Cost THB'],...report.logs.map(log=>{
      const row=plan.index.get(log.taskId);
      return [iso(log.date),row?.wbs,row?.task.name??log.taskName,log.person,log.hours,log.rate,Number((log.hours*log.rate).toFixed(2))];
    })]);
    const href=URL.createObjectURL(new Blob(['\uFEFF',content],{type:'text/csv;charset=utf-8'}));
    const download=document.createElement('a');download.href=href;download.download='Project Timesheet.csv';download.click();
    setTimeout(()=>URL.revokeObjectURL(href),1000);
  };
  return selected=>{
    if(dlg.open)return;
    if(!from.value){from.value=iso(today-6);to.value=iso(today);}
    note.textContent='';entry.elements.date.value=iso(today);
    options();
    for(const f of [entry,estimate])if([...f.elements.task.options].some(o=>o.value===selected))f.elements.task.value=selected;
    estimate.elements.task.onchange();
    preview();dlg.showModal();
  };
}
