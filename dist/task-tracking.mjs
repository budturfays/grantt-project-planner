const q=s=>document.querySelector(s);
export const escapeText=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const esc=escapeText;
export const priorities=['P0','P1','P2','P3','P4'];
export const extraKeys=['owners','priority','description','comments','attachments'];
const actorKey='schedule.editor.name';
let actor;
try{actor=localStorage.getItem(actorKey);}catch{}
if(!actor){actor='Editor '+crypto.randomUUID().slice(0,4);try{localStorage.setItem(actorKey,actor);}catch{}}
let editorId=crypto.randomUUID(),legacyAuthor=actor;
try{
  const existing=localStorage.getItem('schedule.editor.id');
  if(existing){editorId=existing;legacyAuthor=localStorage.getItem('schedule.editor.legacyName');}
  else{
    localStorage.setItem('schedule.editor.id',editorId);
    localStorage.setItem('schedule.editor.legacyName',actor);
  }
}catch{}
const ownComment=c=>c.editorId?c.editorId===editorId:c.author===legacyAuthor;
export function commentNote(task,style=''){
  const notes=task.comments??[];
  if(!notes.length)return '';
  const {text}=notes.at(-1);
  return '<button class="task-note" type="button" data-act="comments" data-id="'+esc(task.id)+'" '+style+
    ' aria-label="'+esc('Comments for '+task.name)+'" title="'+esc(text)+'"><span class="task-note-icon" aria-hidden="true"></span>'+
    '<span class="task-note-preview">'+esc(text)+'</span>'+(notes.length>1?'<span class="task-note-count">'+notes.length+'</span>':'')+'</button>';
}
const watch=new WeakMap();
const labels={name:'Task',manual:'Start',duration:'Duration',progress:'Progress',parent:'Parent task',mode:'Start mode',lead:'Lead',deps:'Predecessor',priority:'Priority',owners:'Assignees',description:'Description',comments:'Comments',attachments:'Files'};
function values(t){
  const out={};
  for(const k of Object.keys(labels)){
    const v=t[k];
    out[k]=k==='manual'&&v!=null?new Date(v*86400000).toISOString().slice(0,10):k==='progress'&&v!=null?Math.round(v*100)+'%':
      k==='attachments'?(v??[]).map(f=>f.name).join(', '):k==='comments'?(v??[]).map(m=>m.author+' · '+m.text).join(' / '):k==='deps'?(v??[]).map(d=>(d.wbs||d.id||d.token)+(d.lag?' ('+d.lag+')':'')).join(', '):Array.isArray(v)?v.join(', '):String(v??'');
  }return out;
}
const snapshot=model=>new Map(model.tasks.map(t=>[t.id,values(t)]));
export function trackModel(model){if(!watch.has(model)){model.activity??={};watch.set(model,snapshot(model));}}
export function recordChanges(model){
  const before=watch.get(model);trackModel(model);if(!before)return;
  const after=snapshot(model);
  for(const id of new Set([...before.keys(),...after.keys()])){
    const a=before.get(id),b=after.get(id);
    const changes=!a||!b?[{field:'Task',from:a?.name??'',to:b?.name??''}]:Object.keys(labels).filter(k=>a[k]!==b[k]).map(k=>({field:labels[k],from:a[k].slice(-240),to:b[k].slice(-240)}));
    if(changes.length)model.activity[crypto.randomUUID()]={id,name:(b??a).name,actor,at:new Date().toISOString(),changes};
  }
  watch.set(model,after);
}
export function openActivity(model){
  const dialog=q('#activity-dialog'),items=Object.values(model.activity??{}).sort((a,b)=>b.at.localeCompare(a.at));
  const task=q('#activity-task'),who=q('#activity-actor');
  const opts=(select,entries,all)=>select.replaceChildren(new Option(all,''),...Array.from(entries,([v,l])=>new Option(l,v)));
  opts(task,new Map(items.map(e=>[e.id,e.name])),'All tasks');opts(who,new Map(items.map(e=>[e.actor,e.actor])),'All editors');
  q('#editor-name').value=actor;
  q('#editor-name').onchange=e=>{actor=e.target.value.trim().slice(0,60)||actor;e.target.value=actor;try{localStorage.setItem(actorKey,actor);}catch{}};
  const paint=()=>{const list=items.filter(e=>(!task.value||e.id===task.value)&&(!who.value||who.value===e.actor));
    q('#activity-items').innerHTML=list.map(e=>'<article><strong>'+esc(e.name)+'</strong><small>'+esc(e.actor)+' · '+esc(new Date(e.at).toLocaleString('en-GB'))+'</small>'+e.changes.map(c=>'<p>'+esc(c.field)+' · '+esc(c.from||'—')+' → '+esc(c.to||'—')+'</p>').join('')+'</article>').join('')||'<p>ยังไม่มีประวัติที่ตรงกับตัวกรอง</p>';};
  task.onchange=who.onchange=paint;paint();dialog.showModal();
}
export function priorityOptions(value){return [''].concat(priorities).map(p=>'<option value="'+p+'" '+(p===value?'selected':'')+'>'+(p||'—')+'</option>').join('');}
export function details(){
  return '<section class="inspector-section task-discussion"><h3>Files &amp; comments</h3><div id="task-files"></div>'+
    '<input aria-label="Attach file" type="file" id="task-upload"><small>ไฟล์ละไม่เกิน 512 KB รวมทั้งแผน 1.5 MB</small>'+
    '<h4 id="comments-heading" tabindex="-1">Comments</h4><div id="task-comments"></div>'+
    '<textarea id="task-comment" rows="2" maxlength="1500" placeholder="เขียนความคิดเห็น"></textarea>'+
    '<button type="button" class="button small" id="add-comment">Add comment</button></section>';
}
export function bindDetails(t,model,notify,changeComments){
  const comments=q('#task-comments'),input=q('#task-comment');
  let rendered,shown=[];
  function refreshComments(items){
    const key=JSON.stringify(items);
    if(key===rendered)return;
    rendered=key;shown=items;
    comments.innerHTML=items.map((c,i)=>'<article class="comment-card"><header><strong>'+esc(c.author)+'</strong>'+
      (ownComment(c)?'<button type="button" class="comment-delete" data-comment-index="'+i+'" aria-label="Delete own comment">Delete</button>':'')+
      '</header><p>'+esc(c.text)+'</p></article>').join('');
  }
  comments.onclick=e=>{
    const button=e.target.closest('[data-comment-index]');
    if(!button)return;
    const item=shown[Number(button.dataset.commentIndex)];
    if(!item||!ownComment(item))return;
    const same=c=>item.id?item.id===c.id:c.author===item.author&&c.at===item.at&&c.text===item.text;
    changeComments(current=>{
      const i=current.findIndex(c=>same(c)&&ownComment(c));
      if(i<0)return current;
      return [...current.slice(0,i),...current.slice(i+1)];
    });
  };
  const paint=()=>{
    const el=q('#task-files');el.replaceChildren();
    for(const f of t.attachments??[]){const a=document.createElement('button');a.type='button';a.textContent=f.name;a.className='file-download';a.onclick=()=>{
      const bytes=Uint8Array.from(atob(f.bytes),c=>c.charCodeAt(0)),url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));
      const link=document.createElement('a');link.href=url;link.download=f.name;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);};el.append(a);}
  };
  q('#add-comment').onclick=()=>{
    const text=input.value.trim();if(!text)return;
    const item={id:crypto.randomUUID(),editorId,author:actor,text,at:new Date().toISOString()};
    if(changeComments(current=>[...current,item]))input.value='';
  };
  q('#task-upload').onchange=async e=>{const file=e.target.files[0];e.target.value='';if(!file)return;
    const used=[...model.tasks.filter(x=>x.id!==t.id),t].flatMap(x=>x.attachments??[]).reduce((sum,f)=>sum+f.bytes.length*.75,0);
    if(file.size>524288||used+file.size>1572864){notify('ไฟล์เกินขนาดที่กำหนด',true);return;}
    const form=q('#task-form'),save=form.querySelector('[value=save]');save.disabled=true;
    try{const buf=new Uint8Array(await file.arrayBuffer());let data='';for(let i=0;i<buf.length;i+=8192)data+=String.fromCharCode(...buf.subarray(i,i+8192));
      (t.attachments??=[]).push({name:file.name,bytes:btoa(data)});if(form.closest('dialog').open)paint();
    }catch{notify('อ่านไฟล์ไม่สำเร็จ',true);}finally{save.disabled=false;}
  };paint();refreshComments(t.comments??[]);return refreshComments;
}

