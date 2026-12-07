import {reportHistory} from './client-report.mjs';
import { calculate, depText, today } from './schedule.mjs';

const idFormat=/^[a-zA-Z0-9_-]{1,90}$/;
const finite=n=>Number.isFinite(n)?n:null;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const calendarDate=new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'});
const capturedDate=new Intl.DateTimeFormat('en-GB',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Bangkok'});
const date=n=>Number.isFinite(n)?calendarDate.format(n*86400000):'—';
const pct=n=>Number.isFinite(n)?Number((100*n).toFixed(1))+'%':'—';
const signed=n=>(n>0?'+':'')+n;
const rounded=n=>Math.round(n*1000000)/1000000;

export function snapshotRows(plan){
  return plan.rows.map(r=>{
    const t=r.task,deps=t.deps??[];
    return {
      id:t.id,wbs:r.wbs,name:t.name,parent:t.parent??null,lead:t.lead??'',mode:r.summary?'':t.mode,
      summary:r.summary,start:finite(r.start),end:finite(r.end),duration:finite(r.duration),work:finite(r.work),progress:finite(r.progress),
      predecessor:depText(deps,plan.index),
      links:deps.map(d=>JSON.stringify(d.invalid?['invalid',d.token]:d.type?[d.id??d.wbs,d.lag??0,d.type,d.unit??'work']:[d.id??d.wbs,d.lag??0])).sort().join('|')
    };
  });
}
function calendarOf(model){
  return {start:model.start??null,weekend:[...model.weekend].sort(),holidays:model.holidays.map(h=>[h.date,h.name??'']).sort((a,b)=>a[0]-b[0])};
}
export function upgradeRevisions(model){
  for(const pin of model.revisions??[]){
    if(Array.isArray(pin.rows)||!pin.schedule?.tasks)continue;
    pin.rows=snapshotRows(calculate(pin.schedule));pin.createdAt=pin.created;pin.calendar=calendarOf(pin.schedule);
    delete pin.schedule;delete pin.created;
  }
}
export function createRevision(model,plan,name,note){
  const cleanName=name.trim(), cleanNote=note.trim();
  if(!cleanName)throw Error('กรอกชื่อ Revision');
  if(!cleanNote)throw Error('กรอกเหตุผลหรือรายละเอียดของ Revision');
  if((model.revisions??[]).some(r=>r.name.toLocaleLowerCase()===cleanName.toLocaleLowerCase()))throw Error('ชื่อนี้ถูกใช้แล้ว กรุณาตั้งชื่อใหม่');
  const pin={id:crypto.randomUUID(),name:cleanName,note:cleanNote,createdAt:new Date().toISOString(),calendar:calendarOf(model),rows:snapshotRows(plan)};
  pin.reportDate=today();
  pin.projectTitle=model.title;
  pin.reportHistory=reportHistory(model.history??[],pin.reportDate);
  model.revisions=[...(model.revisions??[]),pin];
  return pin;
}
const fields=[
  ['start','Start',date],['end','Finish',date],['work','Work Days',v=>v==null?'—':v+' d'],['duration','Duration',v=>v==null?'—':v+' d'],['progress','Progress',pct],
  ['name','Task',String],['wbs','WBS',String],['lead','Lead',v=>v||'—'],['mode','Start Mode',v=>v||'—'],
  ['summary','Task Type',v=>v?'Phase':'Task'],['links','Predecessor',(_,r)=>r.predecessor||'—']
];
function changes(a,b){
  return fields.flatMap(([k,label,format])=>{
    const old=a[k]??null,now=b[k]??null;
    if(old===now||(k==='progress'&&old!=null&&now!=null&&rounded(old)===rounded(now)))return [];
    const diff=Number.isFinite(old)&&Number.isFinite(now)?rounded((now-old)*(k==='progress'?100:1)):null;
    const delta=diff==null?'':k==='progress'?signed(Number(diff.toFixed(1)))+' pp':signed(diff)+' d';
    return [{label,from:format(old,a),to:format(now,b),delta}];
  });
}
export function compareRows(before,after){
  const old=new Map(before.map(r=>[r.id,r])),current=new Set(after.map(r=>r.id)),results=[];
  for(const row of after){
    const ref=old.get(row.id);
    if(!ref){results.push({kind:'Added',row,fields:[]});continue;}
    const fields=changes(ref,row);
    if(fields.length)results.push({kind:'Changed',row,fields});
  }
  for(const row of before)if(!current.has(row.id))results.push({kind:'Removed',row,fields:[]});
  return results;
}
export function validRevision(r){
  if(!r||!idFormat.test(r.id)||typeof r.name!=='string'||!r.name||typeof r.note!=='string'||!Number.isFinite(Date.parse(r.createdAt))||!Array.isArray(r.rows))return false;
  const ids=new Set();
  return r.rows.every(row=>{
    if(!row||typeof row.id!=='string'||!idFormat.test(row.id)||ids.has(row.id)||typeof row.name!=='string'||typeof row.wbs!=='string')return false;
    ids.add(row.id);
    return [row.start,row.end].every(n=>n===null||Number.isInteger(n)&&Math.abs(n)<=5000000)&&
      [row.duration,row.progress].every(n=>n==null||Number.isFinite(n));
  });
}
export function mountRevisions({getModel,getPlan,save,redraw}){
  const dlg=document.createElement('dialog');
  dlg.className='revision-dialog';dlg.setAttribute('aria-labelledby','revision-heading');
  dlg.innerHTML='<header class="dialog-head"><div><h2 id="revision-heading">Revisions</h2><p>เก็บแผนแต่ละฉบับพร้อมเหตุผล และเลือกฉบับอ้างอิงเพื่อเทียบกำหนดงาน</p></div><button class="square" data-rev-close aria-label="ปิด">✕</button></header>'+
  '<div class="dialog-body"><details class="rev-new"><summary>Save Revision</summary><form class="rev-form"><label>Revision Name<input name="title" maxlength="90" placeholder="เช่น Rev 01 · Approved schedule" required></label><label>Revision Note<textarea name="note" rows="2" maxlength="1500" placeholder="ระบุสิ่งที่เปลี่ยนและเหตุผล" required></textarea></label><p class="rev-error" role="status"></p><button class="button primary" type="submit">Save Revision</button></form></details>'+
  '<div class="rev-comparison"><div class="rev-pickers"><label>Baseline<select data-from></select></label><label>Compare To<select data-to></select></label></div><div data-notes></div><div data-results></div></div><p data-empty></p></div>';
  document.body.append(dlg);
  const q=s=>dlg.querySelector(s),form=q('.rev-form'),from=q('[data-from]'),to=q('[data-to]');
  let chosen=null,target='',contextKey='',noBaseline=false,filter='All';
  function list(){return getModel().revisions??[];}
  function baseline(){
    const revisions=list(),key=revisions[0]?.id??'';
    if(key!==contextKey){contextKey=key;noBaseline=getModel().baselineId==='';chosen=getModel().baselineId??null;target='';}
    if(noBaseline)return null;
    return revisions.find(item=>item.id===chosen)??revisions.at(-1)??null;
  }
  function trace(pin,label){
    return '<div class="rev-note"><strong>'+esc(label)+' · '+esc(pin.name)+'</strong><time>'+esc(capturedDate.format(new Date(pin.createdAt)))+' ICT</time><p>'+esc(pin.note)+'</p></div>';
  }
  function refresh(){
    if(!dlg.open)return;
    const revisions=list(),reference=baseline(),comparison=revisions.find(item=>item.id===target&&item.id!==reference?.id);
    if(!comparison)target='';
    const options=revisions.slice().reverse();
    from.replaceChildren(new Option('Off',''),...options.map(pin=>new Option(pin.name,pin.id)));
    from.value=reference?.id??'';
    to.replaceChildren(new Option('Current schedule',''),...options.filter(pin=>pin.id!==reference?.id).map(pin=>new Option(pin.name,pin.id)));
    to.value=target;
    q('.rev-comparison').hidden=!revisions.length;
    q('[data-empty]').textContent=revisions.length?'':'ยังไม่มี Revision เปิด Save Revision เพื่อเก็บแผนฉบับแรก';
    if(!reference){q('[data-notes]').replaceChildren();q('[data-results]').textContent='เลือก Baseline เพื่อเปรียบเทียบและแสดงแถบอ้างอิงบน Gantt';return;}
    q('[data-notes]').innerHTML=trace(reference,'Baseline')+(comparison?trace(comparison,'Compare To'):'');
    const calendar=comparison?.calendar??(!comparison?calendarOf(getModel()):null);
    if(calendar&&reference.calendar&&JSON.stringify(reference.calendar)!==JSON.stringify(calendar))
      q('[data-notes]').insertAdjacentHTML('beforeend','<p class="rev-note">Project Calendar ต่างกันระหว่างสองฉบับ</p>');
    const rows=compareRows(reference.rows,comparison?.rows??snapshotRows(getPlan()));
    const groups=['All','Changed','Added','Removed'];
    const counts=Object.fromEntries(groups.map(g=>[g,g==='All'?rows.length:rows.filter(r=>r.kind===g).length]));
    const filtered=filter==='All'?rows:rows.filter(r=>r.kind===filter);
    const buttons=groups.map(g=>'<button data-filter="'+g+'" aria-pressed="'+(g===filter)+'">'+g+' <b>'+counts[g]+'</b></button>').join('');
    const table=filtered.map(({kind,row,fields})=>{
      const detail=fields.length?fields.map(f=>'<li><b>'+f.label+'</b> '+esc(f.from)+' → '+esc(f.to)+(f.delta?' <em>'+esc(f.delta)+'</em>':'')+'</li>').join(''):
        '<li>'+esc(date(row.start)+' – '+date(row.end))+' · '+esc(pct(row.progress))+'</li>';
      return '<tr><td><small>'+esc(row.wbs)+'</small> '+esc(row.name)+'</td><td><span class="rev-kind '+kind.toLowerCase()+'">'+kind+'</span></td><td><ul>'+detail+'</ul></td></tr>';
    }).join('');
    q('[data-results]').innerHTML='<div class="rev-filters">'+buttons+'</div>'+(table?'<div class="rev-scroll"><table><thead><tr><th>Task</th><th>Status</th><th>Difference</th></tr></thead><tbody>'+table+'</tbody></table></div>':'<p class="rev-none">'+(rows.length?'ไม่มีรายการในกลุ่มที่เลือก':'กำหนดงานและข้อมูล Task ตรงกันทั้งสองฉบับ')+'</p>');
  }
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    try{
      const pin=createRevision(getModel(),getPlan(),form.elements.title.value,form.elements.note.value);
      contextKey=list()[0].id;noBaseline=false;chosen=pin.id;getModel().baselineId=pin.id;target='';filter='All';
      form.reset();q('.rev-error').textContent='';q('.rev-new').open=false;redraw();refresh();await save();
    }catch(error){q('.rev-error').textContent=error.message;}
  });
  from.addEventListener('change',()=>{noBaseline=!from.value;chosen=from.value;getModel().baselineId=chosen;redraw();refresh();save();});
  to.addEventListener('change',()=>{target=to.value;refresh();});
  dlg.addEventListener('click',e=>{
    if(e.target.closest('[data-rev-close]'))dlg.close();
    const btn=e.target.closest('[data-filter]');if(btn){filter=btn.dataset.filter;refresh();}
  });
  return {baseline,selectedName:()=>baseline()?.name??'',refresh,open(){
    if(dlg.open)return;
    dlg.showModal();q('.rev-new').open=!list().length;q('.rev-error').textContent='';refresh();
  }};
}
