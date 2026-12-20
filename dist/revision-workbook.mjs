import { validRevision } from './revisions.mjs';

const taskKey=/^_PS_Task_([A-Fa-f0-9]{32})$/;
const sliceKey=/^_PS_Revs_(\d+)$/;
const namespace='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
function uuid(hex){return hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);}
function children(el,name){return Array.from(el?.children??[]).filter(n=>n.localName===name);}
function error(){return new Error('อ่านประวัติ Revision ใน Excel ไม่สำเร็จ กรุณาเปิดไฟล์ที่ส่งออกอีกครั้ง');}
export async function readRevisionMetadata(labels,sheet){
  const rowIds=new Map(),chunks=[];
  const prefix="'"+sheet.name.replaceAll("'","''")+"'!";
  for(const [key,value] of labels){
    const match=taskKey.exec(key);
    if(match){
      const target=value.startsWith(prefix)?value.slice(prefix.length):value.startsWith(sheet.name+'!')?value.slice(sheet.name.length+1):'';
      const rx=/^\$?([A-Z]{1,3})\$?(\d+)$/i.exec(target);
      if(rx&&rx[1].toUpperCase()===sheet.columns.wbs)rowIds.set(Number(rx[2]),uuid(match[1].toLowerCase()));
      continue;
    }
    const i=sliceKey.exec(key);
    if(i)chunks.push([Number(i[1]),value]);
  }
  if(!chunks.length)return {rowIds,revisions:[]};
  try{
    chunks.sort((a,b)=>a[0]-b[0]);
    if(chunks.some(([i,data],j)=>j!==i||!/^"[A-Za-z0-9+/=]+"$/.test(data)))throw error();
    const packed=atob(chunks.map(([,data])=>data.slice(1,-1)).join(''));
    const bytes=Uint8Array.from(packed,c=>c.charCodeAt(0));
    const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const blocks=[];let length=0;
    while(true){
      const {done,value}=await reader.read();if(done)break;
      length+=value.byteLength;
      if(length>24*1024*1024){await reader.cancel();throw error();}
      blocks.push(value);
    }
    const payload=JSON.parse(await new Blob(blocks).text());
    const revisions=Array.isArray(payload)?payload:payload.revisions;
    const extras=payload.extras??{},activity=payload.activity??{},resources=payload.resources??{},timeLogs=payload.timeLogs??[];
    if(!resources||typeof resources!=='object'||Array.isArray(resources)||
      !Object.entries(resources).every(([name,item])=>name.length>0&&name.length<=140&&Number.isFinite(item?.hoursPerDay)&&item.hoursPerDay>=0&&item.hoursPerDay<=24)||
      !Array.isArray(timeLogs)||timeLogs.length>5000||!timeLogs.every(item=>item&&typeof item.id==='string'&&typeof item.taskId==='string'&&
        typeof item.taskName==='string'&&typeof item.person==='string'&&Number.isInteger(item.date)&&Math.abs(item.date)<3000000&&
        Number.isFinite(item.hours)&&item.hours>0&&item.hours<=24&&Number.isFinite(item.rate)&&item.rate>=0&&item.rate<=1000000))throw error();
    for(const entry of Object.values(activity)){
      if(!entry||typeof entry.at!=='string'||typeof entry.id!=='string'||typeof entry.actor!=='string'||typeof entry.name!=='string'||!Array.isArray(entry.changes)||!entry.changes.every(c=>c&&['field','from','to'].every(k=>typeof c[k]==='string')))throw error();
    }
    for(const t of Object.values(extras)){
      if(!t||!['priority','description'].every(k=>t[k]==null||typeof t[k]==='string')||
        !(t.estimatedHours==null||Number.isFinite(t.estimatedHours)&&t.estimatedHours>=0&&t.estimatedHours<=100000)||
        !['actualStart','actualFinish'].every(k=>t[k]==null||Number.isInteger(t[k])&&Math.abs(t[k])<3000000)||
        (t.actualFinish!=null&&(t.actualStart==null||t.actualFinish<t.actualStart))||
        !(t.owners??[]).every(v=>typeof v==='string')||
        !(t.comments??[]).every(v=>typeof v.text==='string'&&typeof v.author==='string')||
        !(t.attachments??[]).every(v=>typeof v.name==='string'&&typeof v.bytes==='string'&&/^[a-z0-9+/]*={0,2}$/i.test(v.bytes)))throw error();
    }
    if(!Array.isArray(revisions)||!revisions.every(validRevision))throw error();
    return {rowIds,revisions,extras,activity,resources,timeLogs};
  }catch{throw error();}
}
export async function writeRevisionMetadata(wb,model,plan,number,sheet,includeLabor){
  const root=wb.documentElement,old=children(root,'definedNames')[0];
  const existing=children(old,'definedName').filter(node=>taskKey.test(node.getAttribute('name'))||sliceKey.test(node.getAttribute('name')));
  const extras={};
  for(const t of model.tasks){
    const entries=['priority','description','owners','comments','attachments'].filter(k=>t[k]?.length).map(k=>[k,t[k]]);
    for(const k of ['actualStart','actualFinish'])if(t[k]!=null)entries.push([k,t[k]]);
    if(includeLabor&&t.estimatedHours!=null)entries.push(['estimatedHours',t.estimatedHours]);
    if(entries.length)extras[t.id]=Object.fromEntries(entries);
  }
  const activity=model.activity??{},resources=includeLabor?model.resources??{}:{},timeLogs=includeLabor?model.timeLogs??[]:[];
  if(!model.revisions?.length&&!Object.keys(extras).length&&!Object.keys(activity).length&&!Object.keys(resources).length&&!timeLogs.length){for(const node of existing)node.remove();return;}
  const plain=new Blob([JSON.stringify({revisions:model.revisions??[],extras,activity,resources,timeLogs})]);
  if(plain.size>24*1024*1024)throw new Error('ประวัติ Revision เกินขนาดที่รองรับในไฟล์ Excel (24 MB)');
  const compressed=new Uint8Array(await new Response(plain.stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  let binary='';
  for(let i=0;i<compressed.length;i+=8192)binary+=String.fromCharCode(...compressed.subarray(i,i+8192));
  const b64=btoa(binary);
  let names=old;
  if(!names){
    names=wb.createElementNS(namespace,'definedNames');
    root.insertBefore(names,Array.from(root.children).find(n=>['calcPr','oleSize','customWorkbookViews','pivotCaches','extLst'].includes(n.localName))??null);
  }
  for(const node of existing)node.remove();
  const write=(key,val)=>{
    const node=wb.createElementNS(namespace,'definedName');node.setAttribute('name',key);node.setAttribute('hidden','1');node.textContent=val;names.append(node);
  };
  for(let i=0,j=0;i<b64.length;i+=240,j++)write('_PS_Revs_'+j,'"'+b64.slice(i,i+240)+'"');
  const prefix="'"+sheet.name.replaceAll("'","''")+"'!$"+sheet.columns.wbs+'$';
  for(const row of plan.rows){
    const hex=row.task.id.replaceAll('-','');
    if(/^[A-Fa-f0-9]{32}$/.test(hex))write('_PS_Task_'+hex,prefix+number.get(row.task.id));
  }
}
