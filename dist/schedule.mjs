const DAY = 86400000;
export const day = value => value ? Math.floor(Date.parse(value + 'T00:00:00Z') / DAY) : null;
export const iso = value => Number.isFinite(value) ? new Date(value * DAY).toISOString().slice(0,10) : '';
const bangkokDate=new Intl.DateTimeFormat('en-CA',{
  timeZone:'Asia/Bangkok',calendar:'gregory',numberingSystem:'latn',year:'numeric',month:'2-digit',day:'2-digit'
});
export function today(){
  const {year,month,day:date}=Object.fromEntries(bangkokDate.formatToParts(new Date()).map(({type,value})=>[type,value]));
  return day(year+'-'+month+'-'+date);
}
export const weekday = n => ((n+4)%7+7)%7;
export const monday = n => n - (weekday(n)+6)%7;
export const MAX_LEVEL = 8;
export const MAX_TASKS = 700;
export const dependencyTypes=['FS','SS','FF','SF'];
export const newTask = (parent=null, phase=false) => ({
  id:crypto.randomUUID(), parent, phase, name:phase?'New phase':'New task', lead:'',
  mode:parent?'Auto':'Manual', manual:null, duration:1, progress:null, deps:[]
});
export function outline(tasks) {
  const rows=[], index=new Map(), byWbs=new Map(), counts=new Map();
  for(const task of tasks) {
    const parent=index.get(task.parent);
    const count=(counts.get(task.parent)??0)+1;
    counts.set(task.parent,count);
    const row={task,parent,wbs:parent?parent.wbs+'.'+count:String(count),level:(parent?.level??0)+1,children:[]};
    parent?.children.push(row);
    rows.push(row); index.set(task.id,row); byWbs.set(row.wbs,row);
  }
  return {rows,index,byWbs};
}
export function parseDeps(input,byWbs) {
  return input.trim()?input.split(/[,;]/).map(raw=>{
    const token=raw.trim();
    const match=/^(\d+(?:\.\d+)*)(?:\s*(FS|SS|FF|SF))?(?:\s*([+\-−])\s*(\d+)\s*(wd|cd)?)?$/i.exec(token);
    if(!match||Number(match[4]??0)>36500) return {invalid:true,token};
    const [,wbs,type,sign,amount,unit]=match;
    const lag=Number(amount??0)*(sign&&sign!=='+'?-1:1);
    const link={id:byWbs.get(wbs)?.task.id??null,wbs,lag};
    if(type||unit)link.type=type?.toUpperCase()??'FS';
    if(unit?.toLowerCase()==='cd')link.unit='calendar';
    return link;
  }):[];
}
export function depText(deps,index) {
  return deps.map(link=>{
    if(link.invalid)return link.token;
    const wbs=index.get(link.id)?.wbs??link.wbs;
    const lag=link.lag>0?'+'+link.lag:link.lag||'';
    const unit=link.unit==='calendar'?(link.lag?'cd':'+0cd'):'';
    return wbs+(link.type??'')+lag+unit;
  }).join(', ');
}
function projectCalendar(model){
  const holidays=new Set(model.holidays.map(item=>item.date));
  const isOff=n=>model.weekend.includes(weekday(n))||holidays.has(n);
  const work=(start,end)=>{
    if(start==null||end==null) return null;
    if(end<start)return 0;
    const weeks=Math.floor((end-start+1)/7);
    let total=weeks*(7-model.weekend.length);
    for(let n=start+weeks*7;n<=end;n++) if(!model.weekend.includes(weekday(n))) total++;
    for(const n of holidays) if(n>=start&&n<=end&&!model.weekend.includes(weekday(n))) total--;
    return total;
  };
  function shift(date,days){
    if(!days)return date;
    if(model.weekend.length>=7)return null;
    const direction=Math.sign(days),wanted=Math.abs(days);
    let lo=1,hi=(wanted+holidays.size)*7;
    const count=steps=>direction>0?work(date+1,date+steps):work(date-steps,date-1);
    while(lo<hi){
      const middle=Math.floor((lo+hi)/2);
      if(count(middle)>=wanted)hi=middle;
      else lo=middle+1;
    }
    return date+direction*lo;
  }
  return {isOff,work,shift,hasWorkingDays:model.weekend.length<7};
}
export function linkedStart(link,source,targetDuration,calendar){
  const type=link.type;
  const anchor=type?.startsWith('S')?source.start:source.end;
  if(anchor==null)return null;
  // Untyped XLSM links use the original inclusive-finish convention.
  if(!type)return anchor+link.lag;
  const working=link.unit!=='calendar';
  const first=type==='FS'?(working?calendar.shift(anchor,1):anchor+1):
    working&&calendar.isOff(anchor)?calendar.shift(anchor,1):anchor;
  if(first==null)return null;
  const date=working?calendar.shift(first,link.lag):first+link.lag;
  return date==null?null:date-(type.endsWith('F')?Math.max(1,targetDuration??1)-1:0);
}
export function calculate(model) {
  const tree=outline(model.tasks),calendar=projectCalendar(model);
  const defaultCalendar=calendar;
  const {isOff}=calendar;
  const calendars=new Map((model.calendars??[]).map(c=>[c.id,projectCalendar({
    weekend:c.weekend,holidays:[...(c.inherit===false?[]:model.holidays),...c.dates.map(date=>({date}))]
  })]));
  const trail=new Set();
  const calc=row=>{
    if(row.done) return row;
    if(trail.has(row)) {row.cycle=true;return row;}
    trail.add(row);
    const {task,children}=row;
    const custom=calendars.get(task.calendarId);
    const calendar=row.calendar=custom??defaultCalendar;
    row.customCalendar=!!custom;
    Object.assign(row,{summary:task.phase||children.length>0,issues:[],edges:[],start:null,end:null,duration:null,progress:null});
    if(row.summary) {
      const dates=children.map(calc);
      const scheduled=dates.filter(item=>item.start!=null);
      if(scheduled.length) {
        row.start=Math.min(...scheduled.map(item=>item.start));
        row.end=Math.max(...scheduled.map(item=>item.end??item.start));
        row.duration=row.end-row.start+1;
      }
      const reported=dates.filter(item=>item.progress!=null);
      if(reported.length) {
        const weight=dates.reduce((n,item)=>n+(item.duration??0),0);
        row.progress=weight?dates.reduce((n,item)=>n+(item.progress??0)*(item.duration??0),0)/weight
          :reported.reduce((n,item)=>n+item.progress,0)/reported.length;
      }
      row.cycle ||= dates.some(item=>item.cycle);
    } else {
      let start=null;
      row.duration=task.duration;row.progress=task.progress;
      for(const link of task.deps) {
        if(link.invalid) {row.issues.push('รูปแบบ Predecessor ไม่ถูกต้อง: '+link.token);continue;}
        const before=tree.index.get(link.id);
        if(!before) {row.issues.push('ไม่พบ WBS '+link.wbs);continue;}
        const edge={...link,source:before,invalid:before===row};row.edges.push(edge);
        if(before===row) {row.issues.push('Task นี้อ้างถึง WBS ของตัวเอง');continue;}
        if(task.mode==='Manual') continue;
        const parent=calc(before);
        if(parent.cycle) {row.cycle=true;edge.invalid=true;continue;}
        edge.constraint=linkedStart(edge,parent,row.duration,calendar);
        if(edge.constraint==null) {row.issues.push('WBS '+before.wbs+' ยังไม่มีวันที่อ้างอิงหรือวันทำงาน');edge.invalid=true;continue;}
        start=Math.max(start??-Infinity,edge.constraint);
      }
      row.start=task.mode==='Manual'?task.manual:!task.deps.length?model.start:row.issues.length||row.cycle?null:start;
      if(task.mode==='Auto'&&row.start!=null&&Number.isInteger(task.levelStart)){
        row.start=Math.max(row.start,task.levelStart);
      }
      if(task.calendarId&&!custom)row.issues.push('Assigned calendar missing. Using project calendar.');
      if(row.start!=null){
        if(task.mode==='Auto'){
          if(Number.isInteger(task.startFloor))row.start=Math.max(row.start,task.startFloor);
          if(custom&&calendar.isOff(row.start))row.start=calendar.shift(row.start,1);
        }else{
          if(Number.isInteger(task.startFloor)&&row.start<task.startFloor)row.issues.push('Manual start before '+iso(task.startFloor));
          if(custom&&calendar.isOff(row.start))row.issues.push('Manual start on a non-working day');
        }
      }
      if(row.start!=null&&row.duration!=null)row.end=row.start+Math.max(1,row.duration)-1;
      if(row.end!=null&&Number.isInteger(task.finishLimit)&&row.end>task.finishLimit)
        row.issues.push('Finish exceeds '+iso(task.finishLimit)+' by '+(row.end-task.finishLimit)+' calendar day'+(row.end-task.finishLimit===1?'':'s'));
    }
    if(row.cycle) row.issues.push('พบการอ้างอิงวนซ้ำ');
    row.work=calendar.work(row.start,row.end);row.done=true;trail.delete(row);return row;
  };
  tree.rows.forEach(calc);
  for(const row of tree.rows) if(!row.summary&&row.task.mode==='Manual') for(const edge of row.edges) {
    if(edge.invalid) continue;
    edge.constraint=linkedStart(edge,edge.source,row.duration,row.calendar);
    if(edge.constraint==null||row.start!=null&&row.start<edge.constraint) {
      edge.invalid=true;
      row.issues.push(edge.constraint==null?'WBS '+edge.source.wbs+' ยังไม่มีวันที่อ้างอิงหรือวันทำงาน':'Manual Start เร็วกว่ากำหนดจาก WBS '+edge.source.wbs);
    }
  }
  return {...tree,isOff,calendar};
}
export function durationForWorkDays(row,calendar,wanted) {
  if(row.summary||row.start==null||row.duration===0||!Number.isInteger(wanted)||wanted<0||wanted>36500)return null;

  calendar=row.calendar??calendar;
  let startBound=row.start,finishBound=-Infinity;
  const finishLinks=row.edges.filter(edge=>edge.type?.endsWith('F')&&!edge.invalid);
  if(row.task.mode!=='Manual'&&finishLinks.length){
    // Auto scheduling can move the start when a link constrains the finish.
    const offset=Math.max(1,row.duration??1)-1;
    finishBound=Math.max(...finishLinks.map(edge=>edge.constraint+offset));
    startBound=Math.max(row.task.startFloor??-Infinity,row.task.levelStart??-Infinity,...row.edges.filter(edge=>!edge.invalid&&!edge.type?.endsWith('F')).map(edge=>edge.constraint));
  }
  const dates=duration=>{
    let start=Math.max(startBound,finishBound-duration+1);
    if(row.customCalendar&&calendar.isOff(start))start=calendar.shift(start,1);
    return [start,start+duration-1];
  };
  // Each extra calendar day extends the interval at one end, so work days never decrease.
  let low=1,high=36500;
  while(low<high){
    const candidate=Math.floor((low+high)/2);
    if(calendar.work(...dates(candidate))>=wanted)high=candidate;
    else low=candidate+1;
  }
  const [start,end]=dates(low);
  return start>=day('1901-01-01')&&end<=day('2199-12-31')&&calendar.work(start,end)===wanted?low:null;
}
export function subtreeEnd(tasks,start) {
  const subtree=new Set([tasks[start].id]);let end=start+1;
  while(end<tasks.length&&subtree.has(tasks[end].parent)) subtree.add(tasks[end++].id);
  return end;
}
export function changeLevel(tasks,id,direction) {
  const position=tasks.findIndex(t=>t.id===id);
  if(position<0) return false;
  const task=tasks[position], end=subtreeEnd(tasks,position);
  if(direction>0) {
    const index=outline(tasks).index;
    let sibling=position-1;
    while(sibling>=0&&tasks[sibling].parent!==task.parent) sibling--;
    if(sibling<0||tasks.slice(position,end).some(t=>index.get(t.id).level>=MAX_LEVEL)) return false;
    task.parent=tasks[sibling].id;
    return true;
  }
  if(task.parent==null) return false;
  const parent=tasks.findIndex(t=>t.id===task.parent);
  const after=subtreeEnd(tasks,parent);
  task.parent=tasks[parent].parent;
  const block=tasks.splice(position,end-position);
  tasks.splice(after-block.length,0,...block);
  return true;
}
