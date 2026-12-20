import {planningDialog} from './planning-dialog.mjs';

const savedKey='schedule.savedViews.v1';
const presets=[
  {id:'planning',name:'Planning',view:'gantt',density:'standard',boardFilter:'all',
    fields:['wbs','task','start','end','duration','dep','float']},
  {id:'site',name:'Site meeting',view:'gantt',density:'compact',boardFilter:'14',
    fields:['wbs','task','start','end','progress','owners']},
  {id:'client',name:'Client review',view:'gantt',density:'comfortable',boardFilter:'milestones',
    fields:['wbs','task','end','progress'],fit:true}
];

export function mountSavedViews({read,apply}) {
  let saved=[];
  try { const entries=JSON.parse(localStorage.getItem(savedKey)); if(Array.isArray(entries)) saved=entries; } catch {}
  const dialog=planningDialog('saved-views','Saved views',
    '<p class="planning-caption">บันทึกคอลัมน์ ตัวกรอง ช่วงเวลา และเฟสที่พับไว้บนเบราว์เซอร์นี้</p>'+
    '<div class="planning-form"><label>View<select id="saved-view-list"></select></label>'+
    '<button id="apply-view" class="button primary">Apply view</button><button id="remove-view" class="button">Remove saved view</button></div>'+
    '<label class="field">Row density<select id="row-density"><option value="compact">Compact</option><option value="standard">Standard</option><option value="comfortable">Comfortable</option></select></label>'+
    '<form class="planning-form" id="save-view-form"><label>Save current as<input name="title" maxlength="50" required></label>'+
    '<button class="button">Save view</button></form><p id="view-message" role="status"></p>');
  const select=dialog.querySelector('select'),density=dialog.querySelector('#row-density');
  const remove=dialog.querySelector('#remove-view'),message=dialog.querySelector('#view-message');
  const choices=()=>[...presets,...saved];
  const sync=()=>{remove.disabled=!saved.some(item=>item.id===select.value);};
  function options(id=select.value) {
    select.replaceChildren(...choices().map(item=>new Option(item.name,item.id)));
    if(choices().some(item=>item.id===id))select.value=id;
    sync();
  }
  function persist() {
    try {localStorage.setItem(savedKey,JSON.stringify(saved));return true;}
    catch {message.textContent='ไม่สามารถบันทึกมุมมองในเบราว์เซอร์นี้';return false;}
  }
  select.onchange=sync;
  density.onchange=()=>apply({density:density.value});
  dialog.querySelector('#apply-view').onclick=()=>{
    const item=choices().find(entry=>entry.id===select.value);
    if(item){apply(item);dialog.close();}
  };
  remove.onclick=()=>{
    saved=saved.filter(item=>item.id!==select.value);
    if(persist())message.textContent='Removed saved view';
    options();
  };
  dialog.querySelector('#save-view-form').onsubmit=event=>{
    event.preventDefault();
    const input=event.target.elements.title,name=input.value.trim();
    if(!name)return;
    const existing=saved.find(item=>item.name.toLowerCase()===name.toLowerCase());
    const item={...read(),id:existing?.id??crypto.randomUUID(),name};
    saved=[...saved.filter(view=>view.id!==item.id),item];
    if(persist()){message.textContent='Saved '+name;input.value='';}
    options(item.id);
  };
  return ()=>{options();density.value=read().density;message.textContent='';dialog.showModal();};
}

export {mountTemplates} from './template-library.mjs';
