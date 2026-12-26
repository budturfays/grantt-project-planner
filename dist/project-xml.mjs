import {day,iso,calculate,newTask,MAX_TASKS,MAX_LEVEL} from './schedule.mjs';
import {esc,planningDialog} from './planning-dialog.mjs';

const ns='http://schemas.microsoft.com/project';
const types=['FF','FS','SF','SS'];
const fail=message=>{throw Error(message)};
const children=(n,key)=>Array.from(n?.children??[]).filter(c=>c.localName===key&&c.namespaceURI===n.namespaceURI);
const child=(n,key)=>children(n,key)[0];
const get=(n,key)=>child(n,key)?.textContent.trim()??'';
const yes=s=>s==='1'||s==='true';
const stamp=n=>iso(n)||'—';
function date(s){
  if(!s||s==='NA')return null;
  const d=s.slice(0,10);
  if(d<'1901-01-01'||d>'2199-12-31'||iso(day(d))!==d)fail('Invalid or unsupported date: '+d);
  return day(d);
}
function readCalendar(root,warn){
  const calendars=children(child(root,'Calendars'),'Calendar');
  const cal=calendars.find(c=>get(c,'UID')===get(root,'CalendarUID'))??calendars.find(c=>yes(get(c,'IsBaseCalendar')));
  const off=new Set([0,6]),dates=new Map();
  function exception(item){
    const range=child(item,'TimePeriod'),start=date(get(range,'FromDate')),end=date(get(range,'ToDate'))??start;
    if(start==null||end<start||yes(get(item,'DayWorking'))||+get(item,'Occurrences')>1){
      warn('Recurring or working exceptions skipped. Check the work calendar.');return;
    }
    if(end-start>2048||end-start+dates.size>4096)fail('Calendar exceptions exceed the supported range.');
    for(let d=start;d<=end;d++)dates.set(d,{date:d,name:get(item,'Name').slice(0,200)||'Holiday'});
  }
  if(!cal)warn('No project calendar found. Using Monday–Friday.');
  if(child(cal,'WorkWeeks'))warn('Custom work weeks are not imported.');
  for(const w of children(child(cal,'WeekDays'),'WeekDay')){
    const n=+get(w,'DayType')-1;
    if(n===-1)exception(w);
    else if(n>=0&&n<7&&get(w,'DayWorking'))yes(get(w,'DayWorking'))?off.delete(n):off.add(n);
  }
  for(const item of children(child(cal,'Exceptions'),'Exception'))exception(item);
  if(off.size===7||dates.size>2048)fail('Unsupported working calendar.');
  return {weekend:[...off].sort(),holidays:[...dates.values()]};
}
export function readProject(xml){
  if(/<!DOCTYPE|<!ENTITY/i.test(xml))fail('XML document types and entities are not allowed.');
  const doc=new DOMParser().parseFromString(xml,'application/xml'),root=doc.documentElement;
  if(doc.querySelector('parsererror')||root.localName!=='Project'||root.namespaceURI&&root.namespaceURI!==ns)fail('Choose a Microsoft Project XML file.');
  const warnings=new Set(),warn=s=>warnings.add(s);
  const raw=children(child(root,'Tasks'),'Task').filter(t=>get(t,'UID')!=='0'&&!yes(get(t,'IsNull')));
  if(!raw.length||raw.length>MAX_TASKS)fail('Use a project with 1–'+MAX_TASKS+' tasks and summaries.');
  const minutes=Number(get(root,'MinutesPerDay')||480);
  if(!(minutes>0&&minutes<=1440))fail('Invalid minutes per day.');
  const calendar=readCalendar(root,warn),tasks=[],ids=new Map(),stack=[],starts=[];
  for(const [i,n] of raw.entries()){
    const uid=get(n,'UID'),level=Number(get(n,'OutlineLevel')||get(n,'OutlineNumber').split('.').length);
    if(!/^\d+$/.test(uid)||ids.has(uid))fail('Missing or duplicate task UID at row '+(i+1));
    if(!Number.isInteger(level)||level<1||level>MAX_LEVEL||level>stack.length+1)fail('Invalid outline level at UID '+uid);
    const t=newTask(stack[level-2]?.id??null,yes(get(n,'Summary')));
    t.name=(get(n,'Name')||'Task '+uid).slice(0,2000);
    if(level>1)stack[level-2].phase=true;
    stack.length=level-1;stack.push(t);
    ids.set(uid,t);tasks.push(t);
    starts.push(date(get(n,'Start')||get(n,'ManualStart')));
  }
  const start=date(get(root,'StartDate'))??Math.min(...starts.filter(Number.isFinite));
  if(!Number.isFinite(start))fail('Project start date missing.');
  const model={...calendar,start,title:(get(root,'Title')||get(root,'Name')||'Imported project').slice(0,180),tasks,blank:true,file:'',sheet:''};
  for(const [i,n] of raw.entries()){
    const t=tasks[i],a=starts[i],b=date(get(n,'Finish')||get(n,'ManualFinish'));
    if(t.phase){if(child(n,'PredecessorLink'))warn('Links to summary rows need review.');continue}
    if(a!=null&&b!=null&&b<a)fail('Finish before start on '+t.name);
    if(get(n,'CalendarUID')&&!['-1',get(root,'CalendarUID')].includes(get(n,'CalendarUID')))warn('Task calendars use the project calendar here.');
    const duration=get(n,'Duration'),parts=/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?)?$/.exec(duration);
    const work=parts?+parts[1]||0:0;
    const days=parts?work+((+parts[2]||0)*60+(+parts[3]||0)+(+parts[4]||0)/60)/minutes:null;
    t.duration=yes(get(n,'Milestone'))||days===0?0:a!=null&&b!=null?b-a+1:days!=null?Math.ceil(days):null;
    if(t.duration==null||t.duration>1000000)fail('Missing or unsupported duration on '+t.name);
    if((a==null||b==null)&&t.duration)warn('Missing dates estimated from duration and links.');
    const percent=get(n,'PercentComplete');
    if(percent!==''&&!(+percent>=0&&+percent<=100))fail('Invalid progress on '+t.name);
    t.progress=percent===''?null:+percent/100;
    t.actualStart=date(get(n,'ActualStart'));t.actualFinish=date(get(n,'ActualFinish'));
    if(t.actualFinish!=null&&(t.actualStart==null||t.actualFinish<t.actualStart))fail('Check actual dates on '+t.name);
    const links=children(n,'PredecessorLink');
    if(links.length>MAX_TASKS)fail('Too many links on '+t.name);
    for(const link of links){
      const source=ids.get(get(link,'PredecessorUID')),type=types[Number(get(link,'Type')||1)];
      if(!source||source===t||!type||yes(get(link,'CrossProject')))fail('Unresolved or external predecessor on '+t.name);
      const format=Number(get(link,'LagFormat')||7);
      if(![3,4,5,6,7,8,9,10,11,12,35,36,37,38,39,40,41,42,43,44].includes(format)&&+get(link,'LinkLag'))fail('Unsupported percentage lag on '+t.name);
      const elapsed=format%2===0,lag=Number(get(link,'LinkLag'))/(10*(elapsed?1440:minutes));
      if(!Number.isFinite(lag)||Math.abs(lag)>36500)fail('Invalid lag on '+t.name);
      if(!Number.isInteger(lag))warn('Partial-day link lags rounded to whole days.');
      t.deps.push({id:source.id,type,lag:Math.round(lag),...(elapsed?{unit:'calendar'}:{})});
    }
    const constraint=get(n,'ConstraintType');
    if(constraint==='4')t.startFloor=date(get(n,'ConstraintDate'));
    if(constraint&&!['0','2','4'].includes(constraint))warn('Some constraints are represented by scheduled dates only.');
    t.mode=a!=null&&(yes(get(n,'Manual'))||constraint==='2'||!t.deps.length&&a!==start)?'Manual':'Auto';
    t.manual=t.mode==='Manual'?a:null;
  }
  const people=new Map(children(child(root,'Resources'),'Resource').map(n=>[get(n,'UID'),get(n,'Name').slice(0,140)]));
  for(const assignment of children(child(root,'Assignments'),'Assignment')){
    const t=ids.get(get(assignment,'TaskUID')),name=people.get(get(assignment,'ResourceUID'));
    if(t&&name){t.owners??=[];if(!t.owners.includes(name))t.owners.push(name)}
  }
  // Preserve the daily snapshot when the scheduling engines disagree.
  let plan=calculate(model);
  if(plan.rows.some(r=>r.cycle))fail('Circular predecessor links. Resolve them before import.');
  let pinned=0;
  // Re-evaluate after each anchor to keep matching downstream links automatic.
  for(let pass=0;pass<tasks.length;pass++){
    const i=plan.rows.findIndex((r,i)=>!r.summary&&r.task.mode==='Auto'&&starts[i]!=null&&r.start!==starts[i]);
    if(i<0)break;
    tasks[i].mode='Manual';tasks[i].manual=starts[i];pinned++;
    plan=calculate(model);
  }
  if(pinned)warn(pinned+' starts pinned to Manual to preserve XML dates. Links are retained.');
  if(!plan.rows.some(r=>!r.summary))fail('No scheduled tasks found.');
  if(plan.rows.some(r=>!r.summary&&(!Number.isFinite(r.start)||!Number.isFinite(r.end)||r.end>day('2199-12-31')||r.start<day('1901-01-01'))))fail('Unresolved or unsupported dates. Check task links.');
  const issues=plan.rows.filter(r=>r.issues.length);
  if(issues.length)warn('Review schedule issues at WBS '+issues.slice(0,10).map(r=>r.wbs).join(', '));
  return {model,plan,warnings:[...warnings]};
}

const value=(name,text)=>text==null?'':'<'+name+'>'+esc(String(text).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,''))+'</'+name+'>';
const time=(n,finish=false)=>n==null?null:iso(n)+(finish?'T17:00:00':'T08:00:00');
function calendarXml(model){
  const hours='<WorkingTimes><WorkingTime><FromTime>08:00:00</FromTime><ToTime>12:00:00</ToTime></WorkingTime><WorkingTime><FromTime>13:00:00</FromTime><ToTime>17:00:00</ToTime></WorkingTime></WorkingTimes>';
  const week=Array.from({length:7},(_,i)=>{
    const on=!model.weekend.includes(i);
    return '<WeekDay>'+value('DayType',i+1)+value('DayWorking',+on)+(on?hours:'')+'</WeekDay>';
  });
  const holidays=model.holidays.map(h=>'<Exception><TimePeriod>'+value('FromDate',iso(h.date)+'T00:00:00')+value('ToDate',iso(h.date)+'T23:59:00')+'</TimePeriod>'+value('Name',h.name||'Holiday')+'<Type>9</Type><DayWorking>0</DayWorking></Exception>');
  return '<Calendars><Calendar><UID>1</UID><Name>Project calendar</Name><IsBaseCalendar>1</IsBaseCalendar><BaseCalendarUID>-1</BaseCalendarUID><WeekDays>'+week.join('')+'</WeekDays>'+(holidays.length?'<Exceptions>'+holidays.join('')+'</Exceptions>':'')+'</Calendar></Calendars>';
}
export function writeProject(model,people=false){
  const {rows,calendar}=calculate(model);
  if(!rows.length)fail('Create a task before exporting.');
  const ids=new Map(rows.map((r,i)=>[r.task.id,i+1])),resources=new Map(),assignments=[];
  const tasks=rows.map((r,i)=>{
    const t=r.task,uid=i+1,milestone=!r.summary&&r.duration===0;
    if(r.cycle||r.start==null||r.end==null)fail('Check missing dates or circular links at WBS '+r.wbs);
    const hours=milestone?0:Math.max(1,calendar.work(r.start,r.end))*8;
    if(people&&!r.summary)for(const name of new Set(t.owners??[])){
      if(!name)continue;
      if(!resources.has(name))resources.set(name,resources.size+1);
      assignments.push('<Assignment>'+value('UID',assignments.length+1)+value('TaskUID',uid)+value('ResourceUID',resources.get(name))+value('Units',1)+'</Assignment>');
    }
    const links=r.summary?'':t.deps.map(d=>{
      if(!ids.has(d.id)||d.invalid)fail('Check predecessor at WBS '+r.wbs);
      const elapsed=d.unit==='calendar'||!d.type;
      const lag=(d.lag??0)-(d.type?0:1);
      return '<PredecessorLink>'+value('PredecessorUID',ids.get(d.id))+value('Type',types.indexOf(d.type||'FS'))+value('LinkLag',lag*(elapsed?14400:4800))+value('LagFormat',elapsed?8:7)+'</PredecessorLink>';
    }).join('');
    const pin=t.mode==='Manual'?r.start:t.startFloor;
    return '<Task>'+value('UID',uid)+value('ID',uid)+value('Name',t.name)+value('Type',1)+value('WBS',r.wbs)+value('OutlineNumber',r.wbs)+value('OutlineLevel',r.level)+
      value('Start',time(r.start))+value('Finish',time(r.end,!milestone))+value('Duration','PT'+hours+'H0M0S')+value('DurationFormat',7)+
      value('Milestone',+milestone)+value('Summary',+r.summary)+value('PercentComplete',r.progress==null?null:Math.round(r.progress*100))+
      (r.summary?'':value('ActualStart',time(t.actualStart))+value('ActualFinish',time(t.actualFinish,!milestone))+
        (pin==null?'':value('ConstraintType',t.mode==='Manual'?2:4)+value('ConstraintDate',time(pin))))+
      links+'</Task>';
  });
  const start=model.start??Math.min(...rows.map(r=>r.start));
  return '<?xml version="1.0" encoding="UTF-8"?>\n<Project xmlns="'+ns+'"><SaveVersion>12</SaveVersion>'+
    value('Name',model.title)+value('Title',model.title)+value('ScheduleFromStart',1)+value('StartDate',time(start))+
    value('FinishDate',time(Math.max(...rows.map(r=>r.end)),true))+value('CalendarUID',1)+value('DefaultStartTime','08:00:00')+value('DefaultFinishTime','17:00:00')+
    value('MinutesPerDay',480)+value('MinutesPerWeek',(7-model.weekend.length)*480)+calendarXml(model)+
    '<Tasks>'+tasks.join('')+'</Tasks>'+(resources.size?'<Resources>'+[...resources].map(([name,id])=>'<Resource>'+value('UID',id)+value('ID',id)+value('Name',name)+value('Type',1)+'</Resource>').join('')+'</Resources><Assignments>'+assignments.join('')+'</Assignments>':'')+'</Project>';
}
function decode(bytes){
  const data=new Uint8Array(bytes);
  const charset=data[0]===255||data[1]===0?'utf-16le':data[0]===254||data[0]===0?'utf-16be':'utf-8';
  return new TextDecoder(charset,{fatal:true}).decode(data);
}
import {readXer,writeXer} from './primavera.mjs';
import {comparison} from './import-review.mjs';
export function projectDialog(model,replace,format='XML'){
  const xer=format==='XER',ext=xer?'.xer':'.xml';
  const importing=!!replace;
  const dlg=planningDialog('project-xml',(importing?'Import ':'Export ')+(xer?'Primavera XER':'Project XML'),
    (xer?'<p class="planning-caption">Experimental · Single project, UTF-8. WBS groups appear before activities. Calendars, resources, costs and baselines are excluded. Keep a full backup.</p>':
    '<p class="planning-caption">Microsoft Project XML (.xml) · Daily schedule, outline, milestones, links and progress. Calendars and times are simplified. Costs, baselines and attachments are excluded.</p>')+
    (importing?'<label>Choose a trusted '+format+' file (up to 12 MB)<input type="file" accept="'+ext+'" style="display:block;width:100%;margin:12px 0"></label>':xer?'<input type="hidden">':
    '<label><input type="checkbox"> Include assignee names</label><p class="planning-caption">8-hour workdays. Microsoft Project may recalculate dates. Use a .grantt backup for a full copy.</p>')+
    '<div data-preview></div><p role="alert" style="color:#a43d20;overflow-wrap:anywhere"></p>',
    '<button class="button primary" data-go disabled>'+(importing?'Replace current plan':'Download '+format)+'</button>');
  const input=dlg.querySelector('input'),preview=dlg.querySelector('[data-preview]'),go=dlg.querySelector('[data-go]'),error=dlg.querySelector('[role=alert]');
  let parsed,xml;
  async function check(){
    go.disabled=true;preview.replaceChildren();error.textContent='';
    try{
      if(importing){
        const file=input.files[0];if(!file)return;
        if(file.size>12*1024*1024)fail('File exceeds 12 MB.');
        input.disabled=true;
        const data=await file.arrayBuffer();
        parsed=xer?readXer(new TextDecoder('utf-8',{fatal:true}).decode(data)):readProject(decode(data));
      }else{
        xml=xer?writeXer(model):writeProject(model,input.checked);
        parsed=xer?readXer(xml):readProject(xml);
      }
      const {plan:{rows},warnings}=parsed;
      preview.innerHTML='<h3 style="overflow-wrap:anywhere">'+esc(parsed.model.title)+'</h3><p>'+rows.length+' rows · '+stamp(Math.min(...rows.map(r=>r.start??Infinity)))+' → '+stamp(Math.max(...rows.map(r=>r.end??-Infinity)))+'</p>'+
        warnings.map(w=>'<p style="color:#944510">'+esc(w)+'</p>').join('')+
        (importing?comparison(model,parsed.plan):'')+
        '<div class="planning-scroll"><table><thead><tr><th>WBS</th><th>Task</th><th>Start</th><th>Finish</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+r.wbs+'</td><td style="white-space:normal;min-width:150px;overflow-wrap:anywhere">'+esc(r.task.name)+'</td><td>'+stamp(r.start)+'</td><td>'+stamp(r.end)+'</td></tr>').join('')+'</tbody></table></div>'+
        (importing?'<p>The current plan will be saved separately in Project library before replacement.</p>':'');
      go.disabled=false;
    }catch(e){error.textContent=e.message}
    finally{input.disabled=false}
  }
  input.onchange=check;
  go.onclick=async()=>{
    go.disabled=input.disabled=true;
    try{
      if(importing)await replace(parsed.model);
      else{
        const a=document.createElement('a');
        a.download=(model.title.replace(/[^\p{L}\p{M}\p{N} ._-]/gu,'').trim().slice(0,110)||'Schedule')+ext;
        a.href=URL.createObjectURL(new Blob([xml],{type:xer?'text/plain;charset=utf-8':'application/xml;charset=utf-8'}));
        a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
      }
      dlg.close();
    }catch(e){error.textContent=e.message;go.disabled=input.disabled=false}
  };
  dlg.onclose=()=>dlg.remove();dlg.showModal();if(!importing)check();
}
