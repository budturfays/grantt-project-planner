const copy=value=>structuredClone(value);
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const roomKey=/^[A-Za-z0-9_-]{16,128}$/;
const missing=Symbol('missing');

// Merge independently edited fields against their last shared version. Task order
// encodes hierarchy, so a concurrent reorder is a conflict, not an array union.
function mergeValue(base,mine,theirs,path,conflicts){
  if(equal(mine,theirs))return mine;
  if(equal(base,mine))return theirs;
  if(equal(base,theirs))return mine;
  if(path==='tasks'&&[base,mine,theirs].every(Array.isArray)){
    const ids=list=>list.map(t=>t.id);
    const order=mergeValue(ids(base),ids(mine),ids(theirs),'Task order',conflicts);
    const maps=[base,mine,theirs].map(rows=>new Map(rows.map(r=>[r.id,r])));
    const result=new Map();
    for(const id of new Set([...maps[0].keys(),...maps[1].keys(),...maps[2].keys()])){
      const values=maps.map(m=>m.has(id)?m.get(id):missing);
      const value=mergeValue(...values,values.find(x=>x!==missing)?.name||id,conflicts);
      if(value!==missing)result.set(id,value);
    }
    const rows=order.flatMap(id=>result.has(id)?[result.get(id)]:[]);
    const ancestors=[];
    for(const row of rows){
      if(row.parent==null)ancestors.length=0;
      else{
        const parentIndex=ancestors.indexOf(row.parent);
        if(parentIndex<0){conflicts.push('Task hierarchy');break;}
        ancestors.length=parentIndex+1;
      }
      ancestors.push(row.id);
    }
    return rows;
  }
  if([base,mine,theirs].every(x=>x!==missing&&x!==null&&typeof x==='object'&&!Array.isArray(x))){
    const entries=[];
    for(const k of new Set([...Object.keys(base),...Object.keys(mine),...Object.keys(theirs)])){
      const value=mergeValue(...[base,mine,theirs].map(o=>Object.hasOwn(o,k)?o[k]:missing),path?path+' / '+k:k,conflicts);
      if(value!==missing)entries.push([k,value]);
    }
    return Object.fromEntries(entries);
  }
  conflicts.push(path||'Project');
  return mine;
}
function sharedModel(input){
  const next=copy(input);
  next.file='';next.sheet='';
  for(const task of next.tasks)delete task.sourceRow;
  return next;
}
function keyFrom(text){
  const key=text.trim();
  if(roomKey.test(key))return key;
  try{
    const url=new URL(key,location.href);
    const id=new URLSearchParams(url.hash.slice(1)).get('team')||'';
    return url.origin===location.origin&&roomKey.test(id)?id:'';
  }catch{return '';}
}
function invite(id,keepDraft=false){
  const url=new URL(location.href);
  if(!keepDraft)url.searchParams.delete('aiDraft');
  url.hash=new URLSearchParams({team:id});return url.href;
}
const issue=(status)=>{
  switch(status){
    case 401:return 'ลงชื่อเข้าใช้ Site ด้วยบัญชีที่ได้รับสิทธิ์ แล้วลองอีกครั้ง';
    case 403:return 'บัญชีนี้ยังไม่มีสิทธิ์ใช้แผนร่วม';
    case 404:return 'ไม่พบห้องจากลิงก์นี้';
    case 413:return 'แผนมีขนาดเกินขีดจำกัดการซิงก์ของห้อง';
    case 400:case 422:return 'ข้อมูลแผนบางส่วนไม่รองรับการซิงก์';
    case 429:return 'ส่งข้อมูลถี่เกินไป ระบบจะลองอีกครั้ง';
    default:return 'ยังติดต่อห้องทีมไม่ได้ กรุณาตรวจการเชื่อมต่อ';
  }
};
async function request(method,path,payload){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),14000);
  try{
    const response=await fetch('/api/rooms'+path,{method,cache:'no-store',credentials:'same-origin',signal:controller.signal,
      headers:payload?{'Content-Type':'application/json'}:{},body:payload?JSON.stringify(payload):undefined});
    if(response.status===204)return null;
    if(!response.ok&&response.status!==409)throw Error(issue(response.status));
    if(!response.headers.get('content-type')?.includes('application/json'))throw Error('การซิงก์ทีมยังไม่พร้อมใน Site นี้');
    return await response.json();
  }catch(err){
    if(err.name==='AbortError'||err instanceof TypeError)throw Error(issue(0));
    throw err;
  }finally{clearTimeout(timer);}
}
function pendingKey(id){return 'schedule-team-draft:'+id;}
function loadDraft(id){try{return JSON.parse(sessionStorage.getItem(pendingKey(id)));}catch{return null;}}
function clearDraft(id){try{sessionStorage.removeItem(pendingKey(id));}catch{}}

export function mountTeam({button,readModel,applyModel,restoreLocal,backupLocal,canApply}){
  if(!button)throw Error('Team Sync button is missing');
  const dialog=document.createElement('dialog');
  dialog.id='team-dialog';dialog.setAttribute('aria-labelledby','team-title');
  dialog.innerHTML='<header class="dialog-head"><div><h2 id="team-title">Team Sync</h2><p data-team="title"></p></div><button type="button" class="square" data-team="close" aria-label="ปิด">×</button></header>'+
    '<div class="dialog-body"><div class="team-intro" data-team="local"><p>สร้างห้องเพื่อแก้แผนพร้อมกับทีม หรือเข้าห้องด้วยลิงก์ที่ได้รับ ผู้ร่วมงานต้องมีสิทธิ์เปิด Site นี้</p><button class="button primary" data-team="create">Create shared plan</button>'+
    '<label class="team-field">Room link<input data-team="address" type="text" autocomplete="off" placeholder="วางลิงก์ห้องที่นี่"></label><button class="button" data-team="join">Join room</button></div>'+
    '<div data-team="active" hidden><label class="team-field">Room link<input data-team="link" readonly></label><div class="team-actions"><button class="button" data-team="copy">Copy link</button><button class="button" data-team="leave">Leave room</button></div></div>'+
    '<div class="team-conflict" data-team="conflict" hidden><strong>Conflicting edits</strong><p data-team="differences"></p>'+
    '<p>บันทึกร่างของคุณเป็นห้องแยกเพื่อเก็บทั้งสองฉบับ หรือใช้ฉบับล่าสุดของทีมเพื่อแทนที่ร่างในแท็บนี้</p><div class="team-actions"><button class="button primary" data-team="fork">Save mine as separate room</button><button class="button" data-team="remote">Use team version</button></div></div>'+
    '<p role="status" aria-live="polite" class="team-status" data-team="status"></p><p class="team-hint">ห้องแชร์ข้อมูลงาน ความคืบหน้า และ Revision ไฟล์ต้นฉบับกับ Macro เก็บบนเครื่อง ผู้เข้าร่วมส่งออกแผนเป็น .xlsx ได้ กด Leave room เพื่อกลับไปยังแผนส่วนตัว</p></div>';
  document.body.appendChild(dialog);
  const find=key=>dialog.querySelector('[data-team="'+key+'"]');
  let room=null,version=0,base=null,conflict=null,timer,working=false,errors=0,detail='',draftStored=false;
  const share=()=>sharedModel(readModel());
  const dirty=()=>Boolean(room&&!equal(base,share()));
  const allowed=()=>!canApply||canApply();
  const state=(label,message)=>{
    button.dataset.sync=room?label:'local';
    button.textContent=room?label:'Team Sync';
    button.setAttribute('aria-label',room?'Team Sync · '+label:'Team Sync');
    find('title').textContent=room?readModel().title||'Shared plan':'แชร์แผนงานที่เปิดอยู่';
    find('local').hidden=Boolean(room);find('active').hidden=!room;find('conflict').hidden=!conflict;
    if(room)find('link').value=invite(room);
    find('status').textContent=message??detail;
    for(const k of ['create','join','fork','remote','leave'])find(k).disabled=working;
    const save=document.querySelector('#saved');
    if(save&&room)save.textContent=message??detail;
  };
  function schedule(ms=2200){
    clearTimeout(timer);
    if(room)timer=setTimeout(sync,ms);
  }
  function stash(){
    draftStored=false;
    if(!room)return;
    if(!dirty()){clearDraft(room);return;}
    try{sessionStorage.setItem(pendingKey(room),JSON.stringify({version,base,model:share()}));draftStored=true;}catch{}
  }
  function show(){
    if(!dialog.open)dialog.showModal();
  }
  function install(data){
    const now=share(),failures=[];
    const merged=mergeValue(base,now,data.model,'',failures);
    if(failures.length){
      conflict={remote:data,fields:[...new Set(failures)]};stash();
      find('differences').textContent='มีการแก้พร้อมกันที่ '+conflict.fields.slice(0,4).join(', ');
      detail='รอเลือกฉบับที่ต้องการเก็บ';state('Review edits');return false;
    }
    version=data.version;base=copy(data.model);
    if(!equal(now,merged))applyModel(copy(merged));
    stash();return true;
  }
  function info(data){
    const stamp=new Date(data.updatedAt);
    const time=Number.isFinite(+stamp)?' · '+stamp.toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit'}):'';
    detail='ซิงก์แล้ว · v'+version+(data.updatedBy?' · '+data.updatedBy:'')+time;
  }
  let deferred=null;
  async function sync(){
    if(!room||working||conflict)return;
    if(!allowed()){schedule(750);return;}
    working=true;
    const id=room;
    try{
      if(deferred){
        const data=deferred;deferred=null;
        if(!install(data))return;
        info(data);
      }
      const sent=share();
      if(!equal(sent,base)){
        state('Syncing…','กำลังบันทึกการแก้ไขไปยังห้อง');
        const data=await request('PUT','/'+id,{version,model:sent});
        if(data.error==='conflict'){
          if(!allowed()){deferred=data;return;}
          if(!install(data))return;
        }else{version=data.version;base=sent;stash();}
        info(data);
      }else{
        const data=await request('GET','/'+id+'?since='+version);
        if(data){
          if(!allowed()){deferred=data;return;}
          if(!install(data))return;
          info(data);
        }
      }
      errors=0;state(dirty()?'Syncing…':'Team live');
    }catch(err){errors++;stash();detail=err.message;state('Reconnect',detail);}
    finally{
      working=false;
      if(!conflict)schedule(errors?Math.min(30000,3000*errors):dirty()?200:document.hidden?8000:2200);
      for(const k of ['create','join','fork','remote','leave'])find(k).disabled=false;
    }
  }
  function open(){
    if(!room){
      const supplied=keyFrom(location.href);
      if(supplied)find('address').value=invite(supplied);
      state('Team Sync',supplied?'มีลิงก์เชิญ กด Join room เพื่อเปิดแผนร่วม':'');
    }
    show();
  }
  function enter(data,model,created=false){
    if(!room)backupLocal?.();
    room=data.room;version=data.version;base=copy(model);conflict=null;deferred=null;errors=0;
    applyModel(copy(model),{created,room});
    history.replaceState(history.state,'',invite(room,true));info(data);
    const draft=loadDraft(room);
    if(draft?.model&&draft?.base){
      applyModel(draft.model);base=draft.base;version=draft.version;
      install({...data,model});
    }
    state(conflict?'Review edits':'Team live');schedule(150);
  }
  async function command(name){
    if(name==='close'){dialog.close();return;}
    if(name==='copy'){
      const link=find('link');link.focus();link.select();
      try{await navigator.clipboard.writeText(link.value);find('status').textContent='คัดลอกลิงก์ห้องแล้ว';}
      catch{find('status').textContent='เลือกลิงก์แล้ว ใช้คำสั่งคัดลอกของเบราว์เซอร์';}
      return;
    }
    if(working)return;
    if(name==='leave'){
      if(dirty()||conflict){
        stash();
        if(!draftStored){state('Review edits','กรุณาซิงก์หรือส่งออก Excel เพื่อเก็บร่างก่อนออก');return;}
        if(!window.confirm('ยังมีการแก้ไขที่ทีมไม่ได้รับ เก็บร่างในแท็บนี้และกลับแผนส่วนตัวหรือไม่?'))return;
      }
      clearTimeout(timer);room=null;base=null;conflict=null;deferred=null;detail='';
      const url=new URL(location.href);url.hash='';history.replaceState(history.state,'',url);
      await restoreLocal();state('Team Sync','กลับมาใช้แผนส่วนตัวแล้ว');dialog.close();return;
    }
    if(name==='remote'&&conflict){
      if(!window.confirm('แทนที่การแก้ไขในแท็บนี้ด้วยแผนฉบับล่าสุดของทีม?'))return;
      const data=conflict.remote;conflict=null;version=data.version;base=copy(data.model);
      applyModel(copy(base));clearDraft(room);info(data);state('Team live');schedule(100);return;
    }
    if(!['create','fork','join'].includes(name))return;
    if(name==='join'&&!keyFrom(find('address').value)){find('status').textContent='กรุณาวางลิงก์ห้องจาก Site นี้';return;}
    const previousRoom=room;
    working=true;state(room?'Team live':'Team Sync','กำลังเปิดห้อง…');
    try{
      if(name==='join'){
        const id=keyFrom(find('address').value);
        const data=await request('GET','/'+id);
        enter(data,data.model);
      }else{
        const snapshot=share(),data=await request('POST','',{model:snapshot});
        const current=share();
        enter(data,snapshot,name==='create'&&!previousRoom);
        if(!equal(snapshot,current)){applyModel(current);stash();}
        if(previousRoom)clearDraft(previousRoom);
      }
    }catch(err){detail=err.message;state(room?'Review edits':'Team Sync',err.message);}
    finally{working=false;for(const k of ['create','join','fork','remote','leave'])find(k).disabled=false;}
  }
  dialog.addEventListener('click',e=>{const el=e.target.closest('button[data-team]');if(el)void command(el.dataset.team);});
  button.addEventListener('click',open);
  window.addEventListener('online',()=>schedule(50));
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule(100);});
  window.addEventListener('beforeunload',e=>{if(dirty()){stash();e.preventDefault();e.returnValue='';}});
  if(keyFrom(location.href))open();
  return {open,active:()=>Boolean(room),changed(){
    if(!room)return;
    stash();state(conflict?'Review edits':'Syncing…',conflict?'รอเลือกฉบับที่ต้องการเก็บ':'รอส่งการแก้ไขไปยังห้อง');
    if(!working&&!conflict)schedule(250);
  }};
}
