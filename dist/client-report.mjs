import {planningDialog,esc,pct,pp} from './planning-dialog.mjs';
import {progressProfile,seriesFor,curveGraphic} from './progress.mjs';
import {today} from './schedule.mjs';

const dateFormat=new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'});
const date=n=>Number.isFinite(n)?dateFormat.format(n*86400000):'—';
const snapshotRow=row=>({wbs:row.wbs,name:String(row.name??row.task?.name??'').slice(0,2000),end:row.end,progress:row.progress});
export function reportHistory(history,cutoff){
  const recorded=(Array.isArray(history)?history:[]).filter(p=>Number.isInteger(p?.date)&&p.date<=cutoff&&Number.isFinite(p.value))
    .sort((a,b)=>a.date-b.date);
  const samples=Math.min(1000,recorded.length);
  return Array.from({length:samples},(_,i)=>{
    const point=recorded[Math.round(i*(recorded.length-1)/Math.max(1,samples-1))];
    return {date:point.date,value:point.value};
  });
}
export function makeReport(model,plan,revision=null,status=today()) {
  const rows=revision?.rows??plan.rows;
  const history=revision?.reportHistory??(revision?[]:model.history??[]);
  const actualDate=revision?(Number.isInteger(revision.reportDate)?revision.reportDate:todayInBangkok(revision.createdAt)):status;
  const profile=progressProfile(rows);
  const series=seriesFor(profile,reportHistory(history,actualDate),actualDate,actualDate);
  const scheduled=rows.filter(row=>!row.summary&&Number.isFinite(row.end));
  const upcoming=scheduled.filter(row=>row.end>=actualDate&&row.end<actualDate+14)
    .sort((a,b)=>a.end-b.end||a.wbs.localeCompare(b.wbs,undefined,{numeric:true}));
  const chartDays=[...new Set([...profile.breakpoints,...series.points.map(p=>p.date),actualDate])].sort((a,b)=>a-b);
  return {
    title:typeof revision?.projectTitle==='string'?revision.projectTitle:model.title,
    revision:revision?.name??'Current schedule',
    date:actualDate,
    planned:profile.planned(actualDate),actual:series.actual,
    milestones:scheduled.filter(row=>row.duration===0).sort((a,b)=>a.end-b.end).map(snapshotRow),
    lookahead:upcoming.map(snapshotRow),
    curve:profile.total?chartDays.map(day=>[day,profile.planned(day)]):[],
    recorded:series.points.map(p=>[p.date,p.value])
  };
}
function todayInBangkok(iso) {
  return Math.floor((Date.parse(iso)+7*3600000)/86400000);
}
function reportTable(rows,empty){
  return rows.length?'<div class="report-table"><table><thead><tr><th>WBS</th><th>Task</th><th>Finish</th><th>Progress</th></tr></thead><tbody>'+
    rows.map(row=>'<tr><td>'+esc(row.wbs)+'</td><th scope="row">'+esc(row.name)+'</th><td>'+date(row.end)+
      '</td><td>'+pct(row.progress)+'</td></tr>').join('')+'</tbody></table></div>':'<p>'+empty+'</p>';
}
export function reportContent(report){
  const gap=report.actual==null||report.planned==null?'—':pp(report.actual-report.planned);
  const values=new Map(report.curve);
  const profile={total:values.size,start:report.curve[0]?.[0],end:report.curve.at(-1)?.[0],
    breakpoints:[...values.keys()],planned:day=>values.get(day)??0};
  const series={points:report.recorded.map(([date,value])=>({date,value}))};
  return '<header class="report-head"><p>Project schedule · Read only</p><h1>'+esc(report.title)+'</h1><p>'+
    esc(report.revision)+' · '+date(report.date)+'</p></header>'+
    '<dl class="report-metrics"><div><dt>Planned</dt><dd>'+pct(report.planned)+'</dd></div>'+
    '<div><dt>Actual</dt><dd>'+pct(report.actual)+'</dd></div><div><dt>Variance</dt><dd>'+gap+'</dd></div></dl>'+
    '<section><h2>S-Curve</h2>'+curveGraphic(profile,series,report.date,date)+
    '<p class="report-legend"><span>Planned</span><span>Actual</span></p></section>'+
    '<section><h2>Milestones</h2>'+reportTable(report.milestones,'No scheduled milestones')+'</section>'+
    '<section><h2>14-day lookahead</h2>'+reportTable(report.lookahead,'No tasks due in this window')+'</section>';
}
const reportStyles=`
*{box-sizing:border-box}body{background:#f2f6fa;margin:0;color:#1a2c43;font:15px/1.5 system-ui,sans-serif}
main{max-width:860px;margin:32px auto;padding:20px clamp(14px,4vw,32px);background:white;border-top:4px solid #285b98}
h1{font-size:clamp(24px,5vw,39px);line-height:1.16;overflow-wrap:anywhere;margin:7px 0}h2{font-size:19px;margin:0 0 10px}
.report-head p,.report-legend{color:#4d6280;margin:.2em 0}.report-metrics{display:flex;gap:clamp(15px,5vw,45px);padding:12px 0;border-block:1px solid #dce6f1}
.report-metrics dd{margin:0;font-weight:700;font-size:21px}section{padding:12px 0;border-bottom:1px solid #dce6f1}
.report-table{overflow-x:auto}table{width:100%;border-collapse:collapse;text-align:left}th,td{border-bottom:1px solid #e3ebf4;padding:6px;vertical-align:top}td{white-space:nowrap}
.curve-graphic{width:100%;height:auto;overflow:visible}.curve-graphic text{font:11px system-ui;fill:#394c63}.curve-gridline{stroke:#d5dfea;stroke-dasharray:4 4}
.planned-area{fill:#eef5fd}.planned-line,.actual-line,.status-marker{fill:none;stroke:#244f85;stroke-width:2}.status-marker{stroke:#899bb3;stroke-dasharray:4 4;stroke-width:1}
.actual-line{stroke:#b45113}.actual-dot{fill:#b45113}.plan-dot{fill:#244f85}
.report-legend{display:flex;gap:18px;font-size:13px}.report-legend span:before{content:'';display:inline-block;width:14px;border-top:2px solid #244f85;vertical-align:middle;margin-right:5px}
.report-legend span+span:before{border-color:#b45113}
`;
export function reportDocument(report) {
  return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'">'+
    '<title>'+esc(report.title)+'</title><style>'+reportStyles+'</style><body><main>'+reportContent(report)+'</main></body></html>';
}
export function mountPublisher({read}) {
  const dialog=planningDialog('publish-report','Share report',
    '<div class="planning-form"><label>Schedule version<select id="report-revision"></select></label>'+
    '<button type="button" class="button primary" id="report-publish">Create read-only link</button>'+
    '<button type="button" class="button" id="report-download">Download HTML</button></div>'+
    '<p class="planning-caption">ลิงก์เปิดได้สำหรับผู้มีสิทธิ์เข้าเว็บไซต์ ส่วนไฟล์ HTML เปิดอ่านได้จากเครื่องผู้รับ</p>'+
    '<label class="field" id="report-link-field" hidden>Read-only link<input id="report-link" readonly></label>'+
    '<button type="button" class="button" id="report-copy" hidden>Copy link</button>'+
    '<p role="status" id="report-message"></p><div id="report-preview" class="report-preview"></div>');
  const q=s=>dialog.querySelector(s),select=q('#report-revision'),publish=q('#report-publish');
  let snapshot;
  function preview(){
    const {model,plan}=read();
    snapshot=makeReport(model,plan,(model.revisions??[]).find(r=>r.id===select.value));
    q('#report-preview').innerHTML=reportContent(snapshot);
    q('#report-link-field').hidden=q('#report-copy').hidden=true;
    q('#report-message').textContent='';
  }
  select.onchange=preview;
  publish.onclick=async()=>{
    const current=snapshot;
    publish.disabled=select.disabled=true;
    q('#report-message').textContent='Creating link…';
    try{
      const res=await fetch('/api/reports',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(current)});
      if(!res.ok)throw Error('Report storage is unavailable');
      const {id}=await res.json();
      const url=new URL('./report.html',location.href);url.hash=id;
      if(current!==snapshot)return;
      q('#report-link').value=url.href;
      q('#report-link-field').hidden=q('#report-copy').hidden=false;
      q('#report-message').textContent='Read-only snapshot created';
    }catch{q('#report-message').textContent='สร้างลิงก์ไม่สำเร็จ กรุณาลองใหม่ หรือดาวน์โหลด HTML';}
    finally{publish.disabled=select.disabled=false;}
  };
  q('#report-copy').onclick=async()=>{
    const input=q('#report-link');
    try{await navigator.clipboard.writeText(input.value);q('#report-message').textContent='Link copied';}
    catch{input.focus();input.select();}
  };
  q('#report-download').onclick=()=>{
    const href=URL.createObjectURL(new Blob([reportDocument(snapshot)],{type:'text/html;charset=utf-8'}));
    const link=document.createElement('a');link.href=href;link.download='Project Schedule Report.html';link.click();
    setTimeout(()=>URL.revokeObjectURL(href),30000);
  };
  return ()=>{
    const {model}=read();
    select.replaceChildren(new Option('Current schedule',''),...(model.revisions??[]).map(r=>new Option(r.name,r.id)));
    preview();dialog.showModal();
  };
}
export async function loadSharedReport(host,id) {
  if(!/^[0-9a-f-]{36}$/i.test(id)){host.textContent='Invalid report link';return;}
  try{
    const response=await fetch('/api/reports/'+id,{cache:'no-store'});
    if(!response.ok)throw Error();
    const report=await response.json();
    document.title=report.title;
    host.innerHTML=reportContent(report);
    const css=document.createElement('style');css.textContent=reportStyles;document.head.append(css);
  }catch{host.textContent='Report unavailable. Check the link and sign in with an account that has access.';}
}
