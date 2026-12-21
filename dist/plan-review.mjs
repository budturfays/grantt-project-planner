import {esc} from './planning-dialog.mjs';
import {iso} from './schedule.mjs';

export function quality(rows,now){
  const rules=[
    ['Schedule',r=>r.start==null||r.end==null?'Set dates':r.issues.join(' · ')],
    ['Assignment',r=>r.progress===1||r.duration===0?null:r.task.owners?.some(x=>x.trim())?'':'Assign a person or team'],
    ['Effort',r=>r.duration>0&&r.progress!==1?r.task.estimatedHours>0?'':'Estimate hours':null],
    ['Progress',r=>r.start!=null&&r.start<=now?r.progress==null?'Report progress':'':null],
    ['Actual dates',r=>{
      const a=r.task.actualStart,b=r.task.actualFinish;
      if(a==null&&b==null&&!(r.progress>0))return null;
      if(b!=null&&a!=null&&b<a)return 'Finish precedes start';
      if(a!=null&&a>now||b!=null&&b>now)return 'Check future actual date';
      if(b!=null&&r.progress!==1)return 'Check completion status';
      if(a==null)return 'Record actual start';
      if(r.progress===1&&b==null)return 'Record actual finish';
      return '';
    }]
  ];
  const checks=rules.map(([name,test])=>{
    const problems=[];
    let total=0;
    for(const r of rows){
      const reason=test(r);
      if(reason==null)continue;
      total++;
      if(reason)problems.push({r,reason});
    }
    return {name,total,problems};
  });
  const total=checks.reduce((n,c)=>n+c.total,0);
  const failed=checks.reduce((n,c)=>n+c.problems.length,0);
  return {checks,total,failed,score:total?Math.floor(100*(total-failed)/total):null};
}

export function healthReport(result,{table,note,stats,label}){
  const {checks,total,failed,score}=result;
  const issues=checks.flatMap(c=>c.problems.map(({r,reason})=>({r,reason,category:c.name})));
  return stats([['Data quality',score==null?'—':score+'%'],['Checks passed',total-failed],['Checks failed',failed],['Tasks to review',new Set(issues.map(x=>x.r.task.id)).size]])+
    note('Percentage of applicable checks passed across non-summary tasks, rounded down. Measures data completeness and consistency. Overdue work is reported separately.')+
    table(['Check','Applicable','Passed','Failed'],checks.map(c=>[c.name,c.total,c.total-c.problems.length,c.problems.length]))+
    '<h3>Review by task</h3>'+(failed?table(['Task','Check','Action'],issues.map(x=>[label(x.r),x.category,esc(x.reason)])):note(total?'All applicable checks passed.':'Add tasks to run checks.'));
}

export function compareFinishes(rows,pins){
  const current=new Map(rows.map(r=>[r.task.id,{name:r.wbs+' '+r.task.name,end:r.end}]));
  const saved=pins.map(p=>new Map(p.rows.filter(r=>!r.summary).map(r=>[r.id,r])));
  const ids=new Set(current.keys());
  for(const m of saved)for(const id of m.keys())ids.add(id);
  const items=[...ids].map(id=>{
    const live=current.get(id),past=saved.map(m=>m.get(id)),first=past[0];
    const previous=past.find(Boolean);
    const delta=live?.end!=null&&first?.end!=null?live.end-first.end:null;
    return {name:live?.name??(previous.wbs+' '+previous.name),past,live,delta,
      status:!live?'Removed':!first?'Added':delta==null?'Undated':delta===0?'Unchanged':delta>0?'Later':'Earlier'};
  });
  return items.sort((a,b)=>(b.delta??0)-(a.delta??0));
}

export function baselineReport(rows,list,selected,changed,{table,note,stats,diff}){
  if(!list.length)return note('Save a revision in Schedule settings → Revisions to compare finish dates.');
  const pins=selected.map(i=>list[i]).filter(Boolean);
  const form='<div class="field-form">'+['Reference','Compare 1','Compare 2'].map((name,i)=>
    '<label>'+name+'<select data-pin="'+i+'">'+(i?'<option value="-1">—</option>':'')+
    list.map((p,j)=>'<option value="'+j+'" '+(selected[i]===j?'selected':i>0&&!(selected[i]>=0)&&j===selected[0]?'disabled':'')+'>'+esc(p.name)+'</option>').join('')+'</select></label>').join('')+
    '<label><input type="checkbox" data-changes '+(changed?'checked':'')+'> Changes only</label></div>';
  const items=compareFinishes(rows,pins);
  const count=status=>items.filter(x=>x.status===status).length;
  const date=r=>r?iso(r.end)||'Undated':'—';
  const visible=items.filter(x=>!changed||x.status!=='Unchanged'||x.past.some(p=>p?.end!==x.live?.end));
  return form+note('Finish dates · Calendar days versus '+esc(pins[0].name)+'. Tasks match by ID. Selections here do not change the active baseline.')+
    stats(['Later','Earlier','Added','Removed'].map(s=>[s,count(s)]))+
    table(['Task',...pins.map(p=>esc(p.name)),'Current','Shift','Status'],visible.map(x=>[esc(x.name),...x.past.map(date),date(x.live),diff(x.delta),x.status]));
}
