import {iso} from './schedule.mjs';
import {progressProfile,seriesFor} from './progress.mjs';
import {construction} from './construction.mjs';
import {esc,pct} from './planning-dialog.mjs';
import {readiness} from './site-week.mjs';
import {downloadDeck} from './meeting-deck.mjs';

const date=d=>iso(d)||'—';
const finish=rows=>rows.length&&rows.every(r=>r.end!=null)?Math.max(...rows.map(r=>r.end)):null;
export function executive(model,plan,baseline,now,horizon){
  const leaves=plan.rows.filter(r=>!r.summary);
  const rows=leaves.filter(r=>r.start!=null&&r.end!=null&&r.duration>0);
  const profile=progressProfile(rows);
  const actual=profile.actual,planned=profile.planned(now);
  const points=seriesFor(profile,model.history??[],now,now).points.filter(p=>p.date<=now);
  const {forecast}=construction(model,plan,baseline,now);
  const scheduled=finish(leaves),expected=finish(forecast.rows.filter(r=>!r.summary));
  const work=rows.filter(r=>r.progress!==1).map(r=>{
    const f=forecast.index.get(r.task.id);
    return {start:Math.max(now+1,f.start),end:f.end,weight:r.duration*(1-(r.progress??0))};
  });
  const available=actual!=null&&expected!=null&&work.every(r=>r.end!=null&&r.end>=r.start);
  const project=d=>available?Math.min(1,actual+work.reduce((n,w)=>n+w.weight*Math.min(1,Math.max(0,(d-w.start+1)/(w.end-w.start+1))),0)/profile.total):null;
  const open=leaves.filter(r=>r.progress!==1&&r.task.actualFinish==null);
  const late=open.filter(r=>r.end!=null&&r.end<now).sort((a,b)=>a.end-b.end);
  const next=open.filter(r=>r.start!=null&&r.start<=now+horizon&&r.end>now).sort((a,b)=>a.end-b.end);
  const recent=leaves.filter(r=>[r.task.actualStart,r.task.actualFinish].some(d=>d!=null&&d>=now-6&&d<=now));
  const risks=readiness(leaves,now,model.documentLog,model.purchaseOrders).filter(x=>x.issues.length);
  const name=r=>r.wbs+'  '+r.task.name;
  const sections=[
    ['Actual activity · last 7 days',['Task','Actual start','Actual finish'],recent.map(r=>[name(r),date(r.task.actualStart),date(r.task.actualFinish)])],
    ['Overdue work',['Task','Due','Days late'],late.map(r=>[name(r),date(r.end),String(now-r.end)])],
    ['Supply and approval risks',['Task / item','Due','Issue'],risks.map(x=>[name(x.r)+' · '+x.name,date(x.date),x.issues.join(', ')])],
    ['Next '+horizon+' days · '+date(now+1)+' – '+date(now+horizon),['Task','Finish','Done'],next.map(r=>[name(r),date(r.end),pct(r.progress)])]
  ];
  const gap=actual==null?null:(actual-planned)*100;
  const metrics=[['Planned',pct(planned)],['Actual',pct(actual)],['Variance',gap==null?'—':(gap>0?'+':'')+gap.toFixed(1)+' pp'],['Overdue',String(late.length)]];
  const detail='Scheduled finish '+date(scheduled)+'   /   Forecast finish '+date(expected)+'   /   '+profile.reported+' of '+profile.count+' weighted tasks reported';
  const method='Current plan weighted by duration. Unreported work counts as zero once reporting starts. '+(available?'Forecast spreads remaining work over projected dates.':actual==null?'Report progress to show the forecast curve.':'Check missing or inconsistent forecast dates.');
  const curve=profile.total?chart(profile,points,now,available&&work.length?expected:null,project):'';
  return {title:model.title,now,horizon,metrics,detail,method,curve,sections,expected,project,points};
}

function chart(profile,points,now,expected,project){
  const a=Math.min(profile.start,now,points[0]?.date??now),b=Math.max(profile.end,now+1,expected??now);
  const x=d=>68+880*(d-a)/(b-a),y=v=>259-210*v;
  const line=(pairs,color,dash='')=>'<polyline fill="none" stroke="'+color+'" stroke-width="3.5" stroke-linejoin="round" stroke-dasharray="'+(dash||'none')+'" points="'+pairs.map(([d,v])=>x(d)+','+y(v)).join(' ')+'"/>';
  const text=(u,v,t,c='#465872',anchor='start')=>'<text x="'+u+'" y="'+v+'" text-anchor="'+anchor+'" fill="'+c+'">'+t+'</text>';
  const blue='#1c59bf',amber='#b94d0b',green='#077861';
  let svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 980 310" width="980" height="310" font-family="Arial,sans-serif" font-size="17" role="img" aria-label="Cumulative progress"><rect width="980" height="310" fill="white"/>';
  for(const [i,[label,c]] of [['Planned',blue],...(points.length?[['Actual',amber]]:[]),...(expected>now?[['Forecast',green]]:[])].entries()){
    const u=68+i*170;
    svg+='<rect x="'+u+'" y="10" width="22" height="5" fill="'+c+'"/>'+text(u+30,19,label,c);
  }
  svg+=text(948,19,'As of '+iso(now),'#465872','end');
  for(const p of [0,25,50,75,100])svg+='<path stroke="#dce3ed" d="M68 '+y(p/100)+'h880"/>'+text(58,y(p/100)+5,p+'%','#465872','end');
  svg+='<path d="M'+x(now)+' 43v216" stroke="#788aa1" stroke-dasharray="4 4"/>';
  const sample=(start,end,fn)=>Array.from({length:Math.min(240,end-start)+1},(_,i)=>{
    const d=start+Math.round(i*(end-start)/Math.max(1,Math.min(240,end-start)));return [d,fn(d)];
  });
  svg+=line(sample(profile.start,profile.end,profile.planned),blue);
  if(expected!=null&&expected>now)svg+=line(sample(now,expected,project),green,'10 5');
  if(points.length){
    svg+=line(points.map(p=>[p.date,p.value]),amber);
    for(const p of points)svg+='<circle cx="'+x(p.date)+'" cy="'+y(p.value)+'" r="4" fill="'+amber+'"/>';
  }
  for(const d of new Set([a,Math.round((a+b)/2),b]))svg+=text(x(d),292,iso(d),'#465872',d===a?'start':d===b?'end':'middle');
  return svg+'</svg>';
}

export function summary(report,{table,stats,note,highlights=''}){
  const {horizon,metrics,detail,curve,sections,method}=report;
  return '<div class="field-form"><label>Lookahead <select data-horizon>'+[14,28].map(n=>'<option value="'+n+'" '+(n===horizon?'selected':'')+'>'+n/7+' weeks</option>').join('')+'</select></label></div>'+
    stats(metrics)+note(detail)+highlights+(curve?'<div style="break-inside:avoid"><div style="overflow:auto">'+curve.replace('width="980" height="310"','style="width:100%;height:auto;min-width:480px;display:block"')+'</div>'+note(method)+'</div>':note('Schedule tasks with durations to show cumulative progress.'))+
    sections.map(([name,heads,data])=>'<h3>'+name+' ('+data.length+')</h3>'+table(heads,data.map(row=>row.map(esc)))).join('');
}
export {downloadDeck};
