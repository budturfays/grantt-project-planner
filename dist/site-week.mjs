import {day,iso} from './schedule.mjs';
import {esc,pct} from './planning-dialog.mjs';
import {trackedMaterials} from './purchasing.mjs';
import {deliveries} from './construction.mjs';

const states=['Draft','Submitted','Revise','Approved'];
export function drawingLine(x={}){
  const input=(key,label,type='text')=>'<label>'+label+'<input type="'+type+'" name="'+key+'" maxlength="140" value="'+esc(x[key])+'"></label>';
  return '<div class="supply-line drawing-line" style="display:flex;flex-wrap:wrap;align-items:end">'+
    input('ref','Drawing no. / title')+input('rev','Revision')+
    '<label>Status<select name="state">'+states.map(s=>'<option '+(x.state===s?'selected':'')+'>'+s+'</option>').join('')+'</select></label>'+
    input('owner','Responsible')+input('submitted','Submitted on','date')+input('date','Approval due','date')+
    '<button type="button" aria-label="Remove drawing" data-remove>×</button></div>';
}
export function drawingRegister(rows){
  return rows.map((r,i)=>'<div class="supply-group" data-row="'+i+'"><strong>'+esc(r.wbs+' '+r.task.name)+' · '+(iso(r.start)||'—')+'</strong>'+
    (r.task.drawings||[]).map(drawingLine).join('')+'<button class="task-link" data-add>+ Drawing</button></div>').join('');
}
export function readDrawings(group){
  return [...group.querySelectorAll('.drawing-line')].map(line=>Object.fromEntries(
    [...line.querySelectorAll('[name]')].map(el=>[el.name,el.value.trim()])));
}
export function readiness(rows,now,log=[],orders=[]){
  const tracked=trackedMaterials(orders,now);
  const docs=new Map();
  for(const x of new Map(log.map(x=>[x.id,x])).values()){
    if(!docs.has(x.task))docs.set(x.task,[]);
    docs.get(x.task).push(x);
  }
  const items=[];
  for(const r of rows){
    if(r.progress===1||r.task.actualFinish!=null)continue;
    for(const [type,records,done] of [['Material',[...deliveries(r.task),...(tracked.get(r.task.id)??[])],'Received'],['Drawing',r.task.drawings||[],'Approved'],['Document',docs.get(r.task.id)||[],'Approved']]){
      for(const m of records){
        if(m.state===done)continue;
        const date=day(m.date),issues=[];
        if(date==null)issues.push('No due date');
        if(date!=null&&date<now)issues.push((now-date)+' d overdue');
        if(r.start!=null&&date!=null&&date>r.start)issues.push((date-r.start)+' d after start');
        if(r.start!=null&&r.start<=now)issues.push('Start reached');
        if(type==='Document'&&m.state==='Rejected')issues.push('Rejected');
        if(m.tracked&&['Requested','PR raised'].includes(m.state)){
          if(r.start!=null&&r.start-now<=m.lead)issues.push('PO due');
        }
        if(m.state==='Revise')issues.push('Revision required');
        items.push({r,type,name:type==='Document'?[m.type,m.ref,m.rev,m.title].join(' · '):m.item||[m.ref,m.rev].filter(Boolean).join(' · '),owner:m.owner||r.task.lead,
          state:m.state,date,issues});
      }
    }
  }
  return items.sort((a,b)=>Number(!!b.issues.length)-Number(!!a.issues.length)||(a.date??Infinity)-(b.date??Infinity));
}
export function weekly(rows,now,{table,stats,label,stamp,note,critical,log,orders}){
  const from=now-6,until=now+7,within=n=>n!=null&&n>=from&&n<=now;
  const recent=rows.filter(r=>within(r.task.actualStart)||within(r.task.actualFinish));
  const open=rows.filter(r=>r.progress!==1&&r.task.actualFinish==null);
  const late=open.filter(r=>r.end!=null&&r.end<now).sort((a,b)=>a.end-b.end);
  const upcoming=open.filter(r=>r.start!=null&&r.start<=until&&r.end!=null&&r.end>now).sort((a,b)=>a.start-b.start);
  const risks=readiness(rows,now,log,orders).filter(x=>x.issues.length||x.date<=until||x.r.start!=null&&x.r.start<=until);
  return note('Reporting period · '+iso(from)+' – '+iso(now)+' · Actual dates recorded on tasks. Progress is the current snapshot.')+
    stats([['Started',recent.filter(r=>within(r.task.actualStart)).length],['Finished',recent.filter(r=>within(r.task.actualFinish)).length],
      ['Overdue',late.length],['Open items to review',risks.length]])+
    '<h3>Actual activity</h3>'+table(['Task','Actual start','Actual finish','Done'],recent.map(r=>[label(r),stamp(r.task.actualStart),stamp(r.task.actualFinish),pct(r.progress)]))+
    '<h3>Overdue work</h3>'+table(['Task','Finish','Late','Path'],late.map(r=>[label(r),stamp(r.end),(now-r.end)+' d',critical(r)?'Critical':'—']))+
    '<h3>Materials & drawings · risks and upcoming items</h3>'+table(['Task','Type','Reference','State','Due','Responsible','Review'],risks.map(x=>[
      label(x.r),x.type,esc(x.name),esc(x.state),stamp(x.date),esc(x.owner||'—'),x.issues.join(' · ')||'Upcoming']))+
    '<h3>Next 7 days · '+iso(now+1)+' – '+iso(until)+'</h3>'+table(['Task','Start','Finish','Done'],upcoming.map(r=>[label(r),stamp(r.start),stamp(r.end),pct(r.progress)]))+
    note('Open tasks without complete schedule dates · '+open.filter(r=>r.start==null||r.end==null).length);
}

export const eligible=(r,now)=>!r.summary&&!r.progress&&r.task.actualStart==null&&r.task.actualFinish==null&&r.duration>1&&r.start!=null&&r.start>=now&&!r.issues.length;
export function suggestCuts(model,candidates,target,simulate){
  const cuts=new Map();
  let trial=simulate(model,cuts),tested=0;
  const valid=p=>p.end!=null&&!p.plan.rows.some(r=>!r.summary&&(r.end==null||r.issues.length));
  if(target==null||!valid(trial))return {cuts,tested};
  for(const r of candidates){
    if(trial.end<=target||tested>=24)break;
    const id=r.task.id;
    let lo=1,hi=r.duration-1,best=trial,n=0;
    let goal=null;
    while(lo<=hi&&tested<24){
      const days=goal==null?hi:Math.floor((lo+hi)/2);
      const result=simulate(model,new Map([...cuts,[id,days]]));
      tested++;
      if(!valid(result)){hi=days-1;continue;}
      if(goal==null){
        if(result.end>=trial.end)break;
        goal=Math.max(target,result.end);
      }
      if(Math.max(target,result.end)<Math.max(target,best.end)||Math.max(target,result.end)===Math.max(target,best.end)&&days<n){best=result;n=days;}
      if(result.end<=goal)hi=days-1;else lo=days+1;
    }
    if(n){cuts.set(id,n);trial=best;}
  }
  return {cuts,tested};
}
