import {day,iso} from './schedule.mjs';
import {esc,planningDialog} from './planning-dialog.mjs';
import {trackedMaterials} from './purchasing.mjs';
import {deliveries} from './construction.mjs';
import {readiness} from './site-week.mjs';

const types={daily:'Daily report',inspection:'Inspection request',payment:'Payment milestone'};
const cash=c=>(c/100).toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2});
const photoOK=s=>typeof s==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(s);
const image=s=>photoOK(s)?'<img class="site-photo" src="'+s+'" alt="Site photo">':'';
const states=['Requested','Reinspect','Passed'];
const records=t=>Array.isArray(t.siteRecords)?t.siteRecords:[];
export function paymentState(x,now){
  if(x.received===x.amount)return 'Paid';
  if(day(x.date)<now)return 'Overdue';
  return x.received?'Partial':'Pending';
}
export function procurement(rows,now,orders=[]){
  const tracked=trackedMaterials(orders,now);
  return rows.flatMap(r=>[...deliveries(r.task),...(tracked.get(r.task.id)??[])].map(m=>{
    const due=day(m.date),ordered=day(m.ordered);
    const gap=due!=null&&r.start!=null?r.start-due:null;
    const status=m.state==='Received'?'Received':due==null?'No delivery date':due<now?'Overdue':gap<0?'After start':m.tracked&&!m.ordered&&r.start!=null&&r.start-now<=m.lead?'PO due':m.state==='To order'&&ordered!=null&&ordered<=now?'Order due':'Open';
    return {r,m,gap,status,lead:ordered!=null&&due!=null?due-ordered:null};
  })).sort((a,b)=>(day(a.m.date)??Infinity)-(day(b.m.date)??Infinity));
}

async function compress(file){
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>15*1024*1024)throw Error('Choose JPEG, PNG or WebP up to 15 MB.');
  const bitmap=await createImageBitmap(file);
  try{
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    for(const size of [960,720,480]){
      const scale=Math.min(1,size/Math.max(bitmap.width,bitmap.height));
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));
      canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const data=canvas.toDataURL('image/jpeg',.75);
      if(data.length<=180000)return data;
    }
    throw Error('Choose a smaller photo.');
  }finally{bitmap.close();}
}

export function siteDesk({model,rows,now,table,stats,label,note,btn,draw,notice}){
  const drafts=new Map();
  const read=r=>drafts.get(r.task.id)??records(r.task);
  const all=type=>rows.flatMap((r,i)=>read(r).map((x,j)=>({x,r,i,j}))).filter(a=>a.x.type===type).sort((a,b)=>a.x.date.localeCompare(b.x.date));
  const tasks=()=>model.tasks.map(t=>drafts.has(t.id)?{...t,siteRecords:drafts.get(t.id)}:t);
  let filter='';
  function replace(i,j,value){
    const r=rows[i],next=[...read(r)];
    if(value)next.splice(j,1,value);else next.splice(j,1);
    drafts.set(r.task.id,next);draw();notice('Unsaved · Select Save changes to keep these entries.');
  }
  function edit(type,i,j){
    const x=i==null?{}:read(rows[i])[j];
    if(!x||x.type&&x.type!==type)return;
    const input=(key,title,attrs='',value=x[key])=>'<label>'+title+'<input name="'+key+'" '+attrs+' value="'+esc(value)+'"></label>';
    const field=(name,title,value='')=>'<label>'+title+'<textarea name="'+name+'" maxlength="1500" rows="3">'+esc(value)+'</textarea></label>';
    const opts=rows.map((r,k)=>'<option value="'+k+'" '+(k===i?'selected':'')+'>'+label(r)+'</option>').join('');
    const form='<p class="field-note">Keep entry adds a draft. Select Save changes in Project desk to save it to the plan.</p><div class="site-fields"><label>Task<select name="task" required '+(i==null?'':'disabled')+'><option value="">Select task</option>'+opts+'</select></label>'+
      input('date',type==='payment'?'Due date':type==='inspection'?'Inspection date':'Report date','type="date" required '+(type==='daily'?'max="'+iso(now)+'"':''),x.date||(type==='daily'&&filter)||iso(now))+
      input('ref',type==='daily'?'Work performed':type==='inspection'?'Request no. / scope':'Milestone / invoice','required maxlength="180"')+
      input('owner',type==='inspection'?'Inspector':'Responsible','maxlength="100"')+
      (type==='payment'?input('amount','Amount (THB)','type="number" step=".01" min=".01" max="999999999.99" required',x.amount==null?'':x.amount/100)+
        input('received','Received (THB)','type="number" step=".01" min="0" required',(x.received??0)/100):
      type==='inspection'?'<label>Result<select name="state">'+states.map(s=>'<option '+(x.state===s?'selected':'')+'>'+s+'</option>').join('')+'</select></label>'+
        field('points','QC checklist · one check per line',(x.checks||[]).map(v=>v.text).join('\n'))+'<div data-checks></div>':
        input('crew','Workers','type="number" min="0" max="9999" step="1" required',x.crew??0)+
        '<label>Photo · compressed and included in shared plans<input data-picture type="file" accept="image/png,image/jpeg,image/webp"></label><div data-preview></div>')+
      field('note',type==='daily'?'Issues / next action':'Notes',x.note)+'</div>';
    const dlg=planningDialog('site-entry',types[type],form,'<span role="status"></span><button class="button primary" data-stage>Keep entry</button>');
    const q=s=>dlg.querySelector(s),el=k=>q('[name="'+k+'"]'),get=k=>el(k).value.trim(),error=s=>q('[role=status]').textContent=s;
    const button=q('[data-stage]');
    let photo=x.photo||'',dirty=false;
    dlg.oninput=()=>{dirty=true;};
    const guard=e=>{if(dirty&&!confirm('Discard this entry?'))e.preventDefault();};
    dlg.oncancel=guard;q('form').onsubmit=guard;
    if(type==='daily'){
      function preview(){
        q('[data-preview]').innerHTML=image(photo)+(photo?'<button type="button" class="button" data-clear-photo>Remove photo</button>':'');
        if(photo)q('[data-clear-photo]').onclick=()=>{dirty=true;photo='';preview();};
      }
      preview();
      const picker=q('[data-picture]');
      picker.onchange=async()=>{
        if(!picker.files[0])return;
        picker.disabled=button.disabled=true;error('Preparing photo…');
        try{const data=await compress(picker.files[0]);photo=data;preview();error('');}
        catch(err){error(err.message);}
        finally{picker.value='';picker.disabled=button.disabled=false;}
      };
    }
    const checks=()=>[...dlg.querySelectorAll('[data-point]')].map(c=>({text:c.value,done:c.checked}));
    if(type==='inspection'){
      function refresh(old){
        const lines=[...new Set(get('points').split('\n').map(s=>s.trim()).filter(Boolean))];
        q('[data-checks]').innerHTML=lines.map(s=>'<label><input type="checkbox" data-point value="'+esc(s)+'" '+(old.some(v=>v.text===s&&v.done)?'checked':'')+'>'+esc(s)+'</label>').join('');
      }
      refresh(x.checks||[]);
      el('points').oninput=()=>refresh(checks());
    }
    button.onclick=()=>{
      const invalid=q(':invalid');if(invalid)return invalid.reportValidity();
      const index=+get('task'),pos=j??read(rows[index]).length;
      const entry={type,date:get('date'),ref:get('ref'),owner:get('owner'),note:get('note')};
      if(!entry.ref)return error('Enter a description.');
      if(type==='payment'){
        entry.amount=Math.round(+get('amount')*100);entry.received=Math.round(+get('received')*100);
        if(entry.received>entry.amount)return error('Received exceeds the milestone amount.');
      }else if(type==='inspection'){
        entry.state=get('state');entry.checks=checks();
        if(entry.state==='Passed'&&(!entry.checks.length||entry.checks.some(c=>!c.done)))return error('Complete all QC checks first.');
      }else{
        entry.crew=+get('crew');entry.photo=photo;
        if(photo){
          const updated=tasks().map(t=>t.id===rows[index].task.id?{...t,siteRecords:[...records(t).filter((_,k)=>k!==pos),entry]}:t);
          if(new Blob([JSON.stringify({...model,tasks:updated})]).size>3000000)return error('Plan exceeds the photo allowance. Remove a photo first.');
        }
        if(filter)filter=entry.date;
      }
      dlg.close();replace(index,pos,entry);
    };
    dlg.onclose=()=>dlg.remove();dlg.showModal();
  }
  function render(tab){
    if(tab==='procurement'){
      const items=procurement(rows,now,model.purchaseOrders);
      return '<div class="field-links">'+btn('materials','Edit materials')+'</div>'+note('Use Tools → Procurement tracker for requests and receipts. Sorted by delivery date. Lead and buffer use calendar days. Negative buffer means delivery after planned start.')+
        table(['Task','Material / PO','Order','Delivery','Lead (d)','Start','Buffer (d)','State','Review'],items.map(({r,m,lead,gap,status})=>[label(r),esc(m.item),esc(m.ordered||'—'),esc(m.date||'—'),lead??'—',iso(r.start)||'—',gap??'—',esc(m.state),status]));
    }
    if(tab==='meeting'){
      const risks=readiness(rows,now,model.documentLog,model.purchaseOrders).filter(x=>x.issues.length||x.date!=null&&x.date<=now+7);
      const open=all('inspection').filter(({x})=>x.state!=='Passed');
      const recent=all('daily').filter(({x})=>day(x.date)>=now-6&&day(x.date)<=now);
      const late=rows.filter(r=>r.progress!==1&&r.task.actualFinish==null&&r.end!=null&&r.end<now);
      return stats([['Overdue tasks',late.length],['Open inspections',open.length],['Supply / drawing review',risks.length],['Site entries · 7 days',recent.length]])+
        '<h3>Overdue tasks</h3>'+table(['Task','Due','Days late','Lead'],late.map(r=>[label(r),iso(r.end),now-r.end,esc(r.task.lead)]))+
        '<h3>Inspections to close</h3>'+table(['Date','Task','Request','Result','Inspector'],open.map(({x,r})=>[esc(x.date),label(r),esc(x.ref),esc(x.state),esc(x.owner)]))+
        '<h3>Delivery & approvals · risks and next 7 days</h3>'+table(['Task','Item','Due','Review','Owner'],risks.map(v=>[label(v.r),esc(v.name),iso(v.date)||'—',v.issues.join(' · ')||'Upcoming',esc(v.owner)]))+
        '<h3>Site notes · last 7 days</h3>'+table(['Date','Task','Work','Issues / next action','Owner'],recent.map(({x,r})=>[esc(x.date),label(r),esc(x.ref),esc(x.note),esc(x.owner)]));
    }
    if(!Object.hasOwn(types,tab))return '';
    const items=all(tab).filter(({x})=>tab!=='daily'||!filter||x.date===filter);
    const controls=rows.length?(tab==='payment'?'<div class="field-form">Payment details are stored in this plan. People with the full shared plan may see them.</div>':'')+'<div class="field-links">'+btn('site-add','+ '+types[tab])+(tab==='daily'?'<label>Report date <input type="date" data-day-filter value="'+esc(filter)+'"></label>'+btn('site-all','All dates'):'')+'</div>':note('Add a task to begin.');
    const actions=({i,j})=>'<div class="field-links">'+btn('site-edit-'+i+'-'+j,'Edit')+btn('site-delete-'+i+'-'+j,'Delete')+'</div>';
    const common=({x,r,i,j})=>[esc(x.date),label(r),esc(x.ref)+actions({i,j}),esc(x.owner||'—')];
    if(tab==='payment'){
      const sum=k=>items.reduce((s,{x})=>s+x[k],0);
      return controls+stats([['Total THB',cash(sum('amount'))],['Received',cash(sum('received'))],['Outstanding',cash(sum('amount')-sum('received'))],['Overdue',items.filter(({x})=>paymentState(x,now)==='Overdue').length]])+
        table(['Due','Task','Milestone','Owner','Amount','Received','Balance','Status','Notes'],items.map(a=>[...common(a),cash(a.x.amount),cash(a.x.received),cash(a.x.amount-a.x.received),paymentState(a.x,now),esc(a.x.note)]));
    }
    if(tab==='inspection')return controls+table(['Date','Task','Request','Inspector','QC checks','Result','Notes'],items.map(a=>[...common(a),a.x.checks.map(c=>(c.done?'✓ ':'□ ')+esc(c.text)).join('<br>'),esc(a.x.state),esc(a.x.note)]));
    return controls+'<h3>Daily site report · '+esc(filter||'All dates')+'</h3>'+table(['Date','Task','Work','Owner','Workers','Issues / next action','Photo'],items.reverse().map(a=>[...common(a),esc(a.x.crew),esc(a.x.note),image(a.x.photo)]));
  }
  return {render,drafts,tasks,
    date(value){filter=value;draw();},
    action(tab,k){
      if(k==='site-all'){filter='';draw();return}
      if(k==='site-add')return edit(tab);
      const [,,i,j]=k.split('-');
      if(k.startsWith('site-edit'))edit(tab,+i,+j);
      if(k.startsWith('site-delete')&&confirm('Remove this entry from the draft?'))replace(+i,+j,null);
    }};
}
