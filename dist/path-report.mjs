import {iso} from './schedule.mjs';

// Trace every driving branch from the scheduled finish. A deadline can reduce
// float without making its task a driver of the final completion date.
export function analyzePaths(rows,path,days=3){
  const scheduled=rows.filter(r=>!r.summary&&path.float.has(r.task.id));
  const finish=scheduled.length?Math.max(...scheduled.map(r=>r.end)):null;
  const near=new Set(),longest=new Set(),drivers=new Map();
  for(const r of scheduled){
    const id=r.task.id,work=path.float.get(id).work;
    if(!path.tasks.has(id)&&work>0&&work<=days)near.add(id);
  }
  const pending=scheduled.filter(r=>r.end===finish);
  function anchors(row,field){
    if(!row.summary)return [row];
    return row.children.filter(c=>c[field]===row[field]).flatMap(c=>anchors(c,field));
  }
  while(pending.length){
    const row=pending.pop(),id=row.task.id;
    if(longest.has(id))continue;
    longest.add(id);
    if(row.task.mode!=='Auto')continue;
    for(const edge of row.edges){
      if(edge.invalid||edge.source.cycle||edge.constraint==null)continue;
      let start=edge.constraint;
      if(row.customCalendar&&row.calendar.isOff(start))start=row.calendar.shift(start,1);
      if(start!==row.start)continue;
      const field=edge.type?.startsWith('S')?'start':'end';
      for(const source of anchors(edge.source,field)){
        const key=source.task.id;
        if(!path.float.has(key))continue;
        if(!drivers.has(key))drivers.set(key,new Set());
        drivers.get(key).add(row.wbs);
        pending.push(source);
      }
    }
  }
  return {finish,scheduled,near,longest,drivers};
}

export function pathSelection(rows,path,days,view){
  const analysis=analyzePaths(rows,path,days);
  const visible=analysis.scheduled.filter(r=>{
    const id=r.task.id;
    if(view==='all')return true;
    if(view==='longest')return analysis.longest.has(id);
    if(view==='near')return analysis.near.has(id);
    return path.tasks.has(id)||(view==='risk'&&analysis.near.has(id));
  });
  return {...analysis,visible};
}

export function pathReport(rows,path,days,view,{table,note,stats,label}){
  const {finish,scheduled,near,longest,drivers,visible}=pathSelection(rows,path,days,view);
  const thai=document.documentElement.dataset.workspaceLanguage==='th';
  const t=(en,th)=>thai?th:en;
  const critical=t('Critical','วิกฤต'),close=t('Near critical','ใกล้วิกฤต');
  const choices=[
    ['risk',t('Critical & near critical','วิกฤตและใกล้วิกฤต')],
    ['longest','Longest Path'],['critical',critical],['near',close],['all',t('All scheduled tasks','ทุกงานที่มีวันที่')]
  ];
  const options=(list,current)=>list.map(([key,title])=>'<option value="'+key+'"'+(key===current?' selected':'')+'>'+title+'</option>').join('');
  visible.sort((a,b)=>view==='longest'?a.start-b.start||a.end-b.end:
    path.float.get(a.task.id).days-path.float.get(b.task.id).days||a.start-b.start);
  const wd=t(' wd',' วันทำงาน');
  const form='<div class="field-form"><label>'+t('Show','แสดง')+' <select data-path-view>'+options(choices,view)+'</select></label>'+
    '<label>'+t('Near critical up to','ใกล้วิกฤตไม่เกิน')+' <select data-near-days>'+options([1,2,3,5,7,10,14].map(n=>[n,n+wd]),days)+'</select></label>'+
    '<button type="button" class="button primary" data-field="show-path" '+(visible.length?'':'disabled')+'>'+t('Show on Gantt','แสดงบน Gantt')+' ('+visible.length+')</button></div>';
  const info=stats([[t('Finish','วันจบ'),iso(finish)||'—'],['Longest Path',longest.size],[critical,path.tasks.size],[close,near.size]]);
  const description=note(t('Longest Path traces all tied driving links back from project finish. Manual starts stop the trace. Finish limits can make other tasks critical.',
    'Longest Path ไล่ย้อนจากวันจบโครงการ รวมทุกสายที่กำหนดวันเริ่มเท่ากัน และหยุดที่งานเริ่มแบบ Manual งานนอกสายนี้อาจวิกฤตจากเส้นตายเฉพาะงาน'));
  const skipped=rows.length-scheduled.length;
  const warning=skipped?note(t('Excluded tasks without valid dates or with dependency cycles','ไม่นับงานที่ไม่มีวันที่สมบูรณ์หรือมีความสัมพันธ์วนซ้ำ')+' · '+skipped):'';
  const body=visible.map(r=>{
    const id=r.task.id,slack=path.float.get(id),bound=path.limiting.get(id);
    const reasons=[];
    if(r.end===finish)reasons.push(t('Sets project finish','กำหนดวันจบโครงการ'));
    if(drivers.has(id))reasons.push(t('Drives WBS ','กำหนดวันเริ่มของ WBS ')+[...drivers.get(id)].join(', '));
    if(bound&&!drivers.get(id)?.has(bound.target.wbs)){
      reasons.push(t('Limited by WBS ','จำกัดโดย WBS ')+bound.target.wbs+
        (['FS','SS','FF','SF'].includes(bound.edge.type)?' ('+bound.edge.type+')':''));
    }
    if(!bound&&r.task.finishLimit!=null&&r.task.finishLimit<=finish)
      reasons.push(t('Finish limit ','เส้นตาย ')+iso(r.task.finishLimit));
    if(!reasons.length)reasons.push(t('Project finish ','วันจบโครงการ ')+iso(finish));
    if(slack.days<0)reasons.push(t('Must start by ','ต้องเริ่มภายใน ')+iso(r.start+slack.days));
    if(slack.days>0&&slack.work===0)reasons.push(t('Only nonworking days remain','เหลือเฉพาะวันหยุด'));
    if(r.task.mode==='Manual')reasons.push(t('Manual start','เริ่มแบบ Manual'));
    const kind=path.tasks.has(id)?'critical':near.has(id)?'near':'other';
    const status='<strong class="path-'+kind+'">'+(kind==='critical'?critical:kind==='near'?close:t('Other','ทั่วไป'))+'</strong>';
    const amount=slack.work+wd+(slack.days!==slack.work?' ('+slack.days+t(' calendar days)',' วันปฏิทิน)'):'');
    return [label(r),iso(r.end),amount,status+(longest.has(id)?' · Longest Path':''),reasons.join(' · ')];
  });
  return '<div class="path-report">'+form+info+description+warning+
    '<h3>'+choices.find(([key])=>key===view)[1]+' · '+body.length+'</h3>'+table([t('Task','งาน'),t('Finish','วันจบ'),'Total Float',t('Status','สถานะ'),t('Reason','เหตุผล')],body)+'</div>';
}
