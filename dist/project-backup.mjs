import {calculate,MAX_TASKS,MAX_LEVEL} from './schedule.mjs';
import {openWorkbook} from './workbook.mjs';

const encoder=new TextEncoder(),magic='GRANTT01',limit=128*1024*1024;
const bad=()=>{throw Error('Invalid or damaged backup. Your active project has not changed.')};
const safeId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(id);
function check(model){
  if(!model||typeof model.title!=='string'||!Array.isArray(model.tasks)||model.tasks.length>MAX_TASKS||
     !Array.isArray(model.weekend)||!Array.isArray(model.holidays))bad();
  const levels=new Map();
  for(const t of model.tasks){
    const level=t.parent==null?1:1+levels.get(t.parent);
    if(!safeId(t.id)||levels.has(t.id)||!Number.isInteger(level)||level>MAX_LEVEL||
       typeof t.name!=='string'||!Array.isArray(t.deps)||t.deps.some(d=>d.id!=null&&!safeId(d.id))||
       !['Auto','Manual'].includes(t.mode)||t.progress!=null&&!(Number.isFinite(t.progress)&&t.progress>=0&&t.progress<=1))bad();
    levels.set(t.id,level);
  }
  for(const key of ['timeLogs','cashEntries','history','calendars','revisions'])if(model[key]!=null&&!Array.isArray(model[key]))bad();
  calculate(model);
}
export async function packProject(model,archive){
  check(model);
  const data=encoder.encode(JSON.stringify(model));
  const payload=new Uint8Array(4+data.length+(archive?.byteLength||0));
  if(payload.length+40>limit)throw Error('Project exceeds the 128 MB backup limit.');
  new DataView(payload.buffer).setUint32(0,data.length);
  payload.set(data,4);
  if(archive)payload.set(new Uint8Array(archive),4+data.length);
  const digest=await crypto.subtle.digest('SHA-256',payload);
  return new Blob([magic,digest,payload],{type:'application/octet-stream'});
}
export async function unpackProject(file){
  if(file.size>limit||file.size<46)bad();
  const bytes=new Uint8Array(await file.arrayBuffer()),decoder=new TextDecoder('utf-8',{fatal:true});
  if(decoder.decode(bytes.subarray(0,8))!==magic)bad();
  const payload=bytes.subarray(40);
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',payload));
  if(!digest.every((v,i)=>bytes[8+i]===v))bad();
  const end=4+new DataView(bytes.buffer).getUint32(40);
  if(end>payload.byteLength)bad();
  try{
    const model=JSON.parse(decoder.decode(payload.subarray(4,end)),(key,value)=>{
      if(key==='__proto__'||key==='constructor'||key==='prototype')bad();
      return value;
    });
    check(model);
    const archive=end===payload.byteLength?null:payload.slice(end).buffer;
    if(archive)await openWorkbook(archive,model.file||'schedule.xlsx');
    return {model,archive};
  }catch{bad()}
}
export function bindBackup(dialog,source,restore,refresh){
  const q=s=>dialog.querySelector(s),status=q('[role=status]'),file=q('[data-file]'),save=q('[data-backup]');
  const setBusy=value=>{file.disabled=save.disabled=value};
  save.onclick=async()=>{
    setBusy(true);
    try{
      const {model,archive}=source();
      const blob=await packProject(model,archive);
      const link=document.createElement('a');link.href=URL.createObjectURL(blob);
      link.download=(model.title.replace(/[^\p{L}\p{M}\p{N} _-]/gu,'').trim().slice(0,75)||'schedule')+'-'+new Date().toISOString().slice(0,10)+'.grantt';
      link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
      status.textContent='Backup prepared. Keep this file private.';
    }catch(err){status.textContent=err.message}
    finally{setBusy(false)}
  };
  file.onchange=async()=>{
    const input=file.files[0];if(!input)return;
    setBusy(true);status.textContent='Checking backup…';
    try{
      const data=await unpackProject(input);
      if(!dialog.open)return;
      await restore(data);await refresh();
      status.textContent='Restored as a separate copy. Choose Open to use it.';
    }catch(err){status.textContent=err.message||'Unable to restore backup.'}
    finally{file.value='';setBusy(false)}
  };
}
