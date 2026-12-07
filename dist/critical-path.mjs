import {linkedStart} from './schedule.mjs';
export function criticalPath(rows,calendar){
  const tasks=new Set(),summaries=new Set(),links=new Set(),float=new Map();
  const scheduled=rows.filter(row=>!row.summary&&!row.cycle&&Number.isFinite(row.end));
  if(!scheduled.length)return {tasks,summaries,links,float};
  const finish=Math.max(...scheduled.map(row=>row.end));
  const latest=new Map(scheduled.map(row=>[row,finish-(row.end-row.start)]));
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
      let low=source.start,high=latest.get(source);
      while(low<high){
        const trial=Math.ceil((low+high)/2),delta=trial-source.start;
        const required=linkedStart(edge,{start:trial,end:source.end+delta},target.duration,calendar);
        if(required!=null&&required<=bound)low=trial;
        else high=trial-1;
      }
      latest.set(source,low);
      outgoing.set(source,outgoing.get(source)-1);
      if(!outgoing.get(source))ready.push(source);
    }
  }
  for(const row of scheduled){
    const slack=latest.get(row)-row.start;
    const workingSlack=calendar?calendar.work(row.start+1,row.start+slack):slack;
    float.set(row.task.id,{days:slack,work:workingSlack});
    if(slack!==0&&!(calendar?.hasWorkingDays&&workingSlack===0))continue;
    tasks.add(row.task.id);
    for(let parent=row.parent;parent;parent=parent.parent)summaries.add(parent.task.id);
  }
  for(const row of scheduled){
    if(!tasks.has(row.task.id))continue;
    for(const {edge,source} of incoming.get(row)){
      const required=edge.constraint??linkedStart(edge,edge.source,row.duration,calendar);
      if(required===row.start&&tasks.has(source.task.id))links.add(edge);
    }
  }
  return {tasks,summaries,links,float};
}
