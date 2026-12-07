export const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
export const pct=n=>Number.isFinite(n)?(Math.round(n*1000)/10)+'%':'—';
export const pp=n=>(n>0?'+':'')+(Math.round(n*1000)/10)+' pp';

export function planningDialog(id,title,content,footer=''){
  const dialog=document.createElement('dialog');
  dialog.id=id;dialog.className='planning-dialog';dialog.setAttribute('aria-labelledby',id+'-title');
  dialog.innerHTML='<header class="dialog-head"><h2 id="'+id+'-title">'+title+'</h2><form method="dialog"><button class="button" aria-label="Close">Close</button></form></header>'+
    '<div class="dialog-body">'+content+'</div>'+(footer?'<footer class="planning-footer">'+footer+'</footer>':'');
  document.body.append(dialog);
  return dialog;
}
export function openVariance({plan,path,profile,today,fmt}){
  let dialog=document.querySelector('#variance-dialog');
  if(!dialog)dialog=planningDialog('variance-dialog','Progress variance','<p class="planning-caption"></p><div class="planning-scroll"></div>');
  const gap=profile.actual==null?'ยังไม่มี % จริง':pp(profile.actual-profile.planned(today));
  dialog.querySelector('.planning-caption').textContent='สถานะ '+fmt(today,'full')+' · Variance '+gap+' · เรียง Critical Path ก่อน แล้วตาม Total Float และผลต่อ % โครงการ';
  const behind=plan.rows.filter(row=>!row.summary&&row.duration>0&&row.start!=null&&row.end!=null).flatMap(row=>{
    const planned=Math.min(1,Math.max(0,(today-row.start+1)/row.duration)),actual=row.progress??0;
    if(planned-actual<.0005)return [];
    return [{row,planned,actual,critical:path.tasks.has(row.task.id),slack:path.float.get(row.task.id),weight:(planned-actual)*row.duration/(profile.total||1)}];
  }).sort((a,b)=>Number(b.critical)-Number(a.critical)||(a.slack?.days??Infinity)-(b.slack?.days??Infinity)||b.weight-a.weight);
  dialog.querySelector('.planning-scroll').innerHTML=behind.length?
    '<table><thead><tr><th>Task</th><th>Planned</th><th>Actual</th><th>Gap</th><th>Total Float</th><th>Project impact</th></tr></thead><tbody>'+
    behind.map(({row,planned,actual,critical,slack,weight})=>'<tr><td><button class="task-link" data-act="jump" data-id="'+esc(row.task.id)+'">'+esc(row.wbs+' '+row.task.name)+'</button> <button type="button" class="task-link" data-act="trace-jump" data-id="'+esc(row.task.id)+'">Trace</button>'+
      (critical?'<span class="risk-tag">Critical</span>':'')+'</td><td>'+pct(planned)+'</td><td>'+(row.progress==null?'ยังไม่รายงาน':pct(actual))+
      '</td><td class="negative">'+pp(actual-planned)+'</td><td>'+(slack?slack.work+' wd':'—')+'</td><td class="negative">'+pp(-weight)+'</td></tr>').join('')+
    '</tbody></table><p class="planning-caption">ผลต่อโครงการถ่วงน้ำหนักตาม Cal. Days เช่นเดียวกับ S-Curve งานที่ยังไม่รายงานคิดเป็น 0% ในส่วนต่าง โดยคอลัมน์ Actual จะแสดงสถานะไว้</p>':
    '<p class="planning-caption">ไม่มีงานที่ความคืบหน้าต่ำกว่าแผน ณ วันที่นี้</p>';
  dialog.onclick=event=>{if(event.target.closest('[data-act=jump],[data-act=trace-jump]'))dialog.close();};
  if(!dialog.open)dialog.showModal();
}
