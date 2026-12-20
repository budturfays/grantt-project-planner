import {calculate,iso} from './schedule.mjs';
import {esc,pct,planningDialog} from './planning-dialog.mjs';

const actions={create:'Created room',save:'Updated schedule',submit:'Submitted for review',approve:'Approved',return:'Requested changes',rotate:'Replaced link'};
export function auditMarkup(data){
  if(!data.audit)return '';
  return '<details class="team-audit"><summary>Audit log · '+data.audit.length+'</summary><ol>'+
    data.audit.slice().reverse().map(e=>`<li><strong>${actions[e.action]}${e.changed!=null?' · '+e.changed+' tasks':''} ${esc(e.target)}</strong>
    <small>v${e.version} · ${esc(e.role)} · ${new Date(e.at).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short'})}</small>
    ${e.note?'<p>'+esc(e.note)+'</p>':''}</li>`).join('')+'</ol><small>Latest 100 events. Roles identify the link used.</small></details>';
}
export function badge(data){
  return '<div class="room-state"><strong class="review-state" data-state="'+esc(data.status)+'">'+esc(data.status)+'</strong><span>v'+data.version+' · '+esc(data.role)+'</span></div>';
}
export function reviewRoom(initial,send){
  let data=initial,working=false;
  const dlg=planningDialog('review-room','Schedule review','<div data-review></div>',
    '<span role="status"></span><button class="button" data-refresh>Refresh</button>');
  const panel=dlg.querySelector('[data-review]'),message=dlg.querySelector('[role=status]');
  function render(){
    const rows=calculate(data.schedule).rows;
    const canReview=data.role==='reviewer'&&data.status==='In review';
    panel.innerHTML=badge(data)+'<h3>'+esc(data.schedule.title)+'</h3>'+
      '<div class="planning-scroll"><table><thead><tr><th>WBS</th><th>Task</th><th>Start</th><th>Finish</th><th>Done</th></tr></thead><tbody>'+
      rows.map(r=>`<tr style="font-weight:${r.summary?700:400}"><td>${r.wbs}</td><td>${esc(r.task.name)}${r.issues.length?'<br><small>'+esc(r.issues.join(' · '))+'</small>':''}</td><td>${iso(r.start)||'—'}</td><td>${iso(r.end)||'—'}</td><td>${pct(r.progress)}</td></tr>`).join('')+'</tbody></table></div>'+
      (canReview?'<label class="review-note">Review note<textarea rows="2" maxlength="400" placeholder="Required when requesting changes"></textarea></label><div class="team-actions"><button class="button primary" data-decision="approve">Approve version '+data.version+'</button><button class="button" data-decision="return">Request changes</button></div>':'')+auditMarkup(data);
  }
  dlg.onclick=async event=>{
    const btn=event.target.closest('[data-decision],[data-refresh]');
    if(!btn||working)return;
    const action=btn.dataset.decision,note=panel.querySelector('textarea')?.value.trim();
    if(action==='return'&&!note){message.textContent='Enter a review note.';return;}
    working=true;btn.disabled=true;message.textContent='Updating…';
    try{
      const reply=await send(action?{action,note,version:data.version}:null);
      data=reply;render();
      message.textContent=reply.error?'Version changed. Review the latest schedule.':action?'Decision saved':'Updated';
    }catch(e){message.textContent=e.message}
    finally{working=false;btn.disabled=false}
  };
  dlg.onclose=()=>dlg.remove();
  render();dlg.showModal();
}
