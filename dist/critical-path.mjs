import {linkedStart} from './schedule.mjs';
export function criticalPath(rows,calendar){
  const tasks=new Set(),summaries=new Set(),links=new Set(),float=new Map();
  const scheduled=rows.filter(row=>!row.summary&&!row.cycle&&Number.isFinite(row.end));
  const limiting=new Map();
  if(!scheduled.length)return {tasks,summaries,links,float,limiting};
  const finish=Math.max(...scheduled.map(row=>row.end));
  function allowed(row,date){
    return row.customCalendar&&row.task.mode==='Auto'&&row.calendar.isOff(date)?row.calendar.shift(date,-1):date;
  }
  const latest=new Map(scheduled.map(row=>[row,allowed(row,Math.min(finish,row.task.finishLimit??finish)-(row.end-row.start))]));
  const outgoing=new Map(scheduled.map(row=>[row,0])),incoming=new Map(scheduled.map(row=>[row,[]]));
  function anchors(row,fromStart){
    if(!row.summary)return latest.has(row)?[row]:[];
    const children=row.children.filter(child=>!fromStart||child.start===row.start);
    return children.flatMap(child=>anchors(child,fromStart));
  }
  for(const target of scheduled){
    if(target.task.mode!=='Auto')continue;
    for(const edge of target.edges){
      if(edge.invalid||edge.source.cycle)continue;
      for(const source of anchors(edge.source,edge.type?.startsWith('S'))){
        incoming.get(target).push({edge,source});
        outgoing.set(source,outgoing.get(source)+1);
      }
    }
  }
  const ready=scheduled.filter(row=>outgoing.get(row)===0);
  while(ready.length){
    const target=ready.pop(),bound=latest.get(target);
    for(const {edge,source} of incoming.get(target)){
      let high=latest.get(source),low=Math.min(source.start,high);
      const cal=target.calendar??calendar;
      const fits=start=>{
        const required=linkedStart(edge,{start,end:source.end+start-source.start},target.duration,cal);
        return required!=null&&required<=bound;
      };
      if(bound<target.start){
        let step=1;
        while(!fits(low)&&step<=1048576){low-=step;step*=2;}
      }
      while(low<high){
        const trial=Math.ceil((low+high)/2);
        if(fits(trial))low=trial;
        else high=trial-1;
      }
      const next=allowed(source,low);
      if(next<latest.get(source))limiting.set(source.task.id,{target,edge});
      latest.set(source,next);
      outgoing.set(source,outgoing.get(source)-1);
      if(!outgoing.get(source))ready.push(source);
    }
  }
  for(const row of scheduled){
    const slack=latest.get(row)-row.start;
    const cal=row.calendar??calendar;
    const workingSlack=!cal?slack:slack<0?-cal.work(row.start+slack+1,row.start):cal.work(row.start+1,row.start+slack);
    float.set(row.task.id,{days:slack,work:workingSlack});
    if(slack>0&&!(cal?.hasWorkingDays&&workingSlack===0))continue;
    tasks.add(row.task.id);
    for(let parent=row.parent;parent;parent=parent.parent)summaries.add(parent.task.id);
  }
  for(const row of scheduled){
    if(!tasks.has(row.task.id))continue;
    for(const {edge,source} of incoming.get(row)){
      const required=edge.constraint??linkedStart(edge,edge.source,row.duration,row.calendar??calendar);
      if(required===row.start&&tasks.has(source.task.id))links.add(edge);
    }
  }
  return {tasks,summaries,links,float,limiting};
}
