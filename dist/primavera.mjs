import {calculate,day,iso,today,newTask,MAX_LEVEL,MAX_TASKS,dependencyTypes} from './schedule.mjs';

function requireValue(ok,msg){if(!ok)throw Error(msg)}
function date(value){
  if(!value)return null;
  const s=value.slice(0,10),d=day(s);
  requireValue(/^\d{4}-\d\d-\d\d(?:[ T](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?)?$/.test(value)&&iso(d)===s,'Invalid XER date: '+value);
  return d;
}
function number(s){
  const n=Number(s||0);
  requireValue(Number.isFinite(n),'Invalid XER number: '+s);
  return n;
}
function tables(text){
  const out=new Map(['PROJECT','PROJWBS','TASK','TASKPRED'].map(k=>[k,[]]));
  const lines=text.replace(/^\uFEFF/,'').split(/\r\n?|\n/);
  requireValue(lines.shift()?.startsWith('ERMHDR\t'),'Expected a Primavera XER header.');
  let table,fields,ended=false;
  for(const line of lines){
    if(!line.trim())continue;
    const [tag,...values]=line.split('\t');
    requireValue(!ended,'Unexpected data after XER end.');
    if(tag==='%E'){ended=true;continue}
    if(tag==='%T'){table=out.get(values[0]);fields=null;continue}
    if(!table)continue;
    if(tag==='%F'){fields=values;continue}
    requireValue(tag==='%R'&&fields&&fields.length===values.length,'Malformed XER record.');
    requireValue(table.length<MAX_TASKS*30,'Too many XER records.');
    table.push(Object.fromEntries(fields.map((k,i)=>[k,values[i].trim()])));
  }
  requireValue(ended,'Incomplete XER file.');
  return Object.fromEntries(out);
}

export function readXer(text){
  const {PROJECT,PROJWBS,TASK,TASKPRED}=tables(text);
  requireValue(PROJECT.length===1&&PROJECT[0].proj_id,'Select a single project in P6.');
  const project=PROJECT[0],pid=project.proj_id;
  requireValue(TASK.length&&TASK.length+PROJWBS.length<=MAX_TASKS+1,'Expected activities and at most '+MAX_TASKS+' rows.');
  const groups=new Map(),activities=new Map(),tasks=[],roots=[];
  const warnings=['Planned dates are fixed to calendar days. Links use 8 hours per day. Review calendars and dates before switching to Auto.'];
  let rounded=false;
  for(const w of PROJWBS){
    requireValue(w.proj_id===pid&&w.wbs_id&&!groups.has(w.wbs_id),'Duplicate or invalid WBS.');
    groups.set(w.wbs_id,{w,children:[],items:[]});
  }
  for(const group of groups.values()){
    const w=group.w,parent=groups.get(w.parent_wbs_id);
    if(parent)parent.children.push(group);
    else{
      requireValue(!w.parent_wbs_id||w.proj_node_flag==='Y','Missing WBS parent.');
      roots.push(group);
    }
  }
  requireValue(roots.length===1,'Expected one WBS root.');
  for(const a of TASK){
    const group=groups.get(a.wbs_id);
    requireValue(group&&a.proj_id===pid&&a.task_id&&!activities.has(a.task_id),'Duplicate activity or invalid project/WBS.');
    const t=newTask(),milestone=['TT_Mile','TT_FinMile'].includes(a.task_type);
    t.name=a.task_name||a.task_code||a.task_id;
    t.actualStart=date(a.act_start_date);t.actualFinish=date(a.act_end_date);
    const from=date(a.target_start_date||a.early_start_date)??t.actualStart;
    const to=date(a.target_end_date||a.early_end_date)??t.actualFinish;
    requireValue(from!=null&&(milestone||to!=null&&to>=from)&&(t.actualFinish==null||t.actualStart!=null&&t.actualFinish>=t.actualStart),'Check dates for '+t.name);
    t.manual=from;t.duration=milestone?0:to-from+1;
    const hours=number(a.target_drtn_hr_cnt);
    t.progress=a.status_code==='TK_Complete'?1:a.status_code==='TK_NotStart'?0:
      a.complete_pct_type==='CP_Drtn'&&hours>0&&a.remain_drtn_hr_cnt?1-number(a.remain_drtn_hr_cnt)/hours:
      a.phys_complete_pct?number(a.phys_complete_pct)/100:null;
    requireValue(t.progress==null||t.progress>=0&&t.progress<=1,'Check progress for '+t.name);
    activities.set(a.task_id,t);group.items.push(t);
  }
  let visited=0;
  function visit({w,children,items},parent=null,level=1){
    visited++;
    requireValue(w.proj_node_flag!=='Y'||level===1&&visited===1,'Nested project node.');
    if(w.proj_node_flag!=='Y'){
      const t=newTask(parent,true);t.name=w.wbs_name||w.wbs_short_name||w.wbs_id;
      tasks.push(t);parent=t.id;level++;
    }
    requireValue(level<=MAX_LEVEL+1&&(!items.length||level<=MAX_LEVEL),'WBS exceeds '+MAX_LEVEL+' levels.');
    for(const child of children.sort((a,b)=>number(a.w.seq_num)-number(b.w.seq_num)))visit(child,parent,level);
    for(const t of items){t.parent=parent;tasks.push(t)}
  }
  visit(roots[0]);
  requireValue(visited===groups.size&&tasks.length<=MAX_TASKS,'Circular WBS or too many rows.');
  for(const p of TASKPRED){
    const t=activities.get(p.task_id),before=activities.get(p.pred_task_id),type=p.pred_type?.replace(/^PR_/,'');
    requireValue(t&&before&&t!==before&&dependencyTypes.includes(type)&&(!p.pred_proj_id||p.pred_proj_id===pid)&&(!p.proj_id||p.proj_id===pid),'Invalid or external activity link.');
    const days=number(p.lag_hr_cnt)/8;
    requireValue(Math.abs(days)<=3650,'Lag exceeds 3650 days.');
    if(!Number.isInteger(days))rounded=true;
    t.deps.push({id:before.id,type,lag:Math.round(days)});
  }
  // Manual start dates can mask cycles in the date calculator.
  const byId=new Map(tasks.map(t=>[t.id,t])),active=new Set(),done=new Set();
  function check(t){
    if(done.has(t))return;
    requireValue(!active.has(t),'Circular activity links.');
    active.add(t);
    for(const d of t.deps)check(byId.get(d.id));
    active.delete(t);done.add(t);
  }
  tasks.forEach(check);
  if(rounded)warnings.push('Fractional lags rounded to whole days.');
  const model={title:roots[0].w.proj_node_flag==='Y'&&roots[0].w.wbs_name||project.proj_short_name||'P6 project',
    start:date(project.plan_start_date)??Math.min(...Array.from(activities.values(),t=>t.manual)),tasks,weekend:[0,6],holidays:[],blank:true,file:'',sheet:''};
  const plan=calculate(model);
  requireValue(!plan.rows.some(r=>r.cycle),'Circular activity links.');
  return {model,plan,warnings};
}

export function writeXer(model){
  const {rows,index}=calculate(model),ids=new Map(rows.map((r,i)=>[r.task.id,100+i]));
  requireValue(!rows.some(r=>r.task.deps.some(d=>d.unit==='calendar')),'Calendar-day lags require Project XML export.');
  const lines=[],line=(...v)=>lines.push(v.map(x=>String(x??'').replace(/[\r\n\t]/g,' ')).join('\t'));
  const table=(name,fields)=>{line('%T',name);line('%F',...fields.split(' '))};
  const time=(n,end=false)=>n==null?'':iso(n)+(end?' 17:00':' 08:00');
  line('ERMHDR','19.12',iso(today()),'Project','Planner','Planner','dbxDatabaseNoName','Project Management','THB');
  table('PROJECT','proj_id proj_short_name plan_start_date');
  line('%R',1,'PLAN',time(model.start));
  table('PROJWBS','wbs_id proj_id parent_wbs_id proj_node_flag wbs_short_name wbs_name seq_num');
  line('%R',1,1,'','Y','PLAN',model.title,0);
  for(const {summary,task:t,wbs} of rows)if(summary){
    requireValue(!t.deps?.length,'Summary links cannot be exported: '+wbs);
    line('%R',ids.get(t.id),1,ids.get(t.parent)??1,'N',wbs,t.name,ids.get(t.id));
  }
  table('TASK','task_id proj_id wbs_id task_code task_name task_type status_code complete_pct_type phys_complete_pct target_drtn_hr_cnt remain_drtn_hr_cnt target_start_date target_end_date act_start_date act_end_date');
  for(const {task:t,summary,start,end,cycle,work,wbs} of rows)if(!summary){
    requireValue(!cycle&&start!=null&&end!=null,'Check dates or links at '+wbs);
    const pct=t.progress==null?0:+(100*t.progress).toFixed(4),hours=t.duration===0?0:(work??t.duration)*8;
    line('%R',ids.get(t.id),1,ids.get(t.parent)??1,'A'+ids.get(t.id),t.name,t.duration===0?'TT_FinMile':'TT_Task',
      t.actualFinish!=null||pct===100?'TK_Complete':t.actualStart!=null||pct>0?'TK_Active':'TK_NotStart','CP_Phys',pct,hours,
      hours*(1-pct/100),time(start),time(end,t.duration!==0),time(t.actualStart),time(t.actualFinish,true));
  }
  table('TASKPRED','task_pred_id task_id pred_task_id proj_id pred_proj_id pred_type lag_hr_cnt');
  let seq=0;
  for(const {task:t,wbs} of rows)for(const d of t.deps){
    requireValue(index.has(d.id)&&!index.get(d.id).summary,'Unsupported predecessor at '+wbs);
    line('%R',++seq,ids.get(t.id),ids.get(d.id),1,1,'PR_'+(d.type||'FS'),8*((d.lag??0)-(d.type?0:1)));
  }
  line('%E');return lines.join('\r\n')+'\r\n';
}
