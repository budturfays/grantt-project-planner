export function progressProfile(rows) {
  const leaves=rows.filter(row=>!row.summary);
  const scheduled=leaves.filter(row=>Number.isFinite(row.start)&&Number.isFinite(row.end)&&row.duration>0);
  const total=scheduled.reduce((sum,row)=>sum+row.duration,0);
  const reported=scheduled.filter(row=>Number.isFinite(row.progress));
  const actual=reported.length?reported.reduce((sum,row)=>sum+row.duration*row.progress,0)/total:null;
  const start=total?Math.min(...scheduled.map(row=>row.start))-1:null;
  const end=total?Math.max(...scheduled.map(row=>row.end)):null;
  const planned=date=>total?scheduled.reduce((sum,row)=>sum+Math.max(0,Math.min(row.duration,date-row.start+1)),0)/total:null;
  const breakpoints=[...new Set(scheduled.flatMap(row=>[row.start-1,row.end]))].sort((a,b)=>a-b);
  return {total,actual,reported:reported.length,count:scheduled.length,start,end,planned,breakpoints};
}
export function seriesFor(profile,history,status,today) {
  const isLive=status===today&&profile.actual!==null;
  const saved=history.filter(item=>Number.isFinite(item.date)&&Number.isFinite(item.value)).sort((a,b)=>a.date-b.date);
  const exact=saved.find(item=>item.date===status);
  const actual=isLive?profile.actual:exact?.value??null;
  const points=saved.map(item=>({...item}));
  if(isLive){
    const i=points.findIndex(item=>item.date===status);
    if(i>=0) points.splice(i,1);
    points.push({date:status,value:actual,live:true});
    points.sort((a,b)=>a.date-b.date);
  }
  return {points,actual,saved,live:isLive};
}
const svg=(name,attrs,content='')=>'<'+name+' '+Object.entries(attrs).map(([key,value])=>key+'="'+value+'"').join(' ')+'>'+content+'</'+name+'>';
export function curveGraphic(profile,series,status,fmt,compact=false) {
  if(!profile.total)return '<p class="curve-empty">เพิ่มงานที่มี Start และ Cal. Days เพื่อดูกราฟสะสม</p>';
  const start=Math.min(profile.start,...series.points.map(p=>p.date)),end=Math.max(profile.end,...series.points.map(p=>p.date));
  const W=compact?520:760,H=compact?144:234,left=34,right=W-12,top=9,bottom=H-24;
  const x=n=>+(left+(right-left)*(n-start)/Math.max(1,end-start)).toFixed(2);
  const y=v=>+(bottom-(bottom-top)*v).toFixed(2);
  const days=[...new Set([start,...profile.breakpoints,end])].sort((a,b)=>a-b);
  const coordinates=days.map(d=>[x(d),y(profile.planned(d))]);
  const path=coordinates.map(([a,b],i)=>(i?'L':'M')+a+' '+b).join('');
  let content=svg('title',{},'Planned and actual cumulative progress');
  for(const value of (compact?[0,.5,1]:[0,.25,.5,.75,1])){
    content+=svg('line',{x1:left,x2:right,y1:y(value),y2:y(value),class:'curve-gridline'});
    content+=svg('text',{x:left-5,y:y(value)+3,'text-anchor':'end'},value*100+'%');
  }
  content+=svg('path',{d:path+' L'+right+' '+bottom+' H'+left+' Z',class:'planned-area'});
  content+=svg('path',{d:path,class:'planned-line'});
  if(status>=start&&status<=end){
    const px=x(status);
    content+=svg('line',{x1:px,x2:px,y1:top,y2:bottom,class:'status-marker'});
    content+=svg('circle',{cx:px,cy:y(profile.planned(status)),r:3.4,class:'plan-dot'});
  }
  if(series.points.length>1)content+=svg('polyline',{points:series.points.map(p=>x(p.date)+','+y(p.value)).join(' '),class:'actual-line'});
  for(const p of series.points)content+=svg('circle',{cx:x(p.date),cy:y(p.value),r:p.date===status?4.5:3,class:'actual-dot'},svg('title',{},fmt(p.date)+' · '+Math.round(p.value*100)+'%'));
  content+=svg('text',{x:left,y:H-3},fmt(start));
  content+=svg('text',{x:(left+right)/2,y:H-3,'text-anchor':'middle'},fmt(Math.round((start+end)/2)));
  content+=svg('text',{x:right,y:H-3,'text-anchor':'end'},fmt(end));
  return svg('svg',{viewBox:'0 0 '+W+' '+H,class:'curve-graphic',role:'img','aria-label':'กราฟความคืบหน้าสะสมตามแผนและผลที่รายงาน'},content);
}
