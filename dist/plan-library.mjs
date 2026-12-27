import {bindBackup} from './project-backup.mjs';
import {planningDialog,esc} from './planning-dialog.mjs';
export function library({get,put,remove,open,current,source,restore}){
  const dlg=planningDialog('plan-library','Project library','<p>Local copies in this browser. Save another copy to keep later edits.</p><form><input aria-label="Copy name" required maxlength="120"><button class="button primary">Save copy</button></form><div class="backup-files"><button class="button" data-portfolio>Portfolio</button><button class="button" data-backup>Download backup</button><label class="button">Restore file<input data-file type="file" accept=".grantt"></label></div><small>Current project + original workbook. Unencrypted. Only restore your own .grantt files. Restore creates a new copy.</small><p role="status"></p><div data-list></div>');
  const q=s=>dlg.querySelector(s),status=q('[role=status]');
  let busy=false;
  const run=async job=>{
    if(busy)return;
    busy=true;
    try{await job()}catch{status.textContent='Storage unavailable. Check free space and export your plan.'}
    finally{busy=false}
  };
  async function refresh(){
    const items=await get();
    q('[data-list]').innerHTML=items.sort((a,b)=>b.at-a.at).map(item=>'<div><span>'+esc(item.name)+'<small>'+esc(item.model.title)+' · '+item.model.tasks.length+' tasks · '+new Date(item.at).toLocaleString('en-GB')+'</small></span><button class="button" data-open="'+item.id+'">Open</button><button class="button" data-remove="'+item.id+'">Delete</button></div>').join('')||'<p>No saved copies yet.</p>';
  }
  q('input').value=current.title.slice(0,120);
  q('.dialog-body form').onsubmit=e=>{
    e.preventDefault();
    const name=q('input').value.trim();
    if(name)run(async()=>{await put(name);status.textContent='Copy saved';await refresh()});
  };
  q('[data-list]').onclick=e=>{
    const {open:id,remove:key}=e.target.dataset;
    if(id&&window.confirm('Replace the active plan with this copy? Save a copy first to keep your current project.'))run(async()=>{
      if(await open(id))dlg.close();else status.textContent='Plan changed. Reopen library.';
    });
    if(key&&window.confirm('Delete this saved copy permanently?'))run(async()=>{await remove(key);await refresh()});
  };
  q('[data-portfolio]').onclick=()=>run(async()=>{
    const [{portfolio},items]=await Promise.all([import('./portfolio.mjs'),get()]);
    if(dlg.open)portfolio(current,items.sort((a,b)=>b.at-a.at).map(({name,model,at})=>({name,model,at})));
  });
  bindBackup(dlg,source,restore,refresh);
  dlg.onclose=()=>dlg.remove();dlg.showModal();run(refresh);
}
