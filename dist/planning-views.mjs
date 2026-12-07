import {day, iso, monday, newTask} from './schedule.mjs';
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

const templates={
  duct:['Ductwork installation',[
    ['Engineering & approval',[['Site survey and coordination',2],['Shop drawing submission',3],['Shop drawing approval',3]]],
    ['Fabrication & installation',[['Fabricate ductwork',6],['Factory QC release',0],['Deliver ductwork to site',1],['Install supports and ductwork',8]]],
    ['Testing & handover',[['Duct leakage test',2],['Air balancing (TAB)',3],['Inspection and handover',0]]]
  ]],
  piping:['Piping installation',[
    ['Engineering & procurement',[['Verify routes and tie-ins',2],['Approve drawings and materials',4],['Procure pipes and fittings',7]]],
    ['Fabrication & installation',[['Prefabricate pipe spools',5],['Install supports and mains',5],['Install branches and valves',4]]],
    ['Testing & handover',[['Pressure test',2],['Flushing and commissioning',2],['System handover',0]]]
  ]],
  commissioning:['Testing & commissioning',[
    ['Readiness',[['Confirm approved test procedures',2],['Pre-commissioning inspection',2],['Release for testing',0]]],
    ['Testing',[['Functional tests',4],['Measure and balance',3],['Close punch list',3]]],
    ['Handover',[['Submit test records and O&M manuals',2],['Client witness and acceptance',0]]]
  ]]
};
export function mountTemplates({now,apply}) {
  const dialog=planningDialog('project-templates','New from template',
    '<form class="planning-form" id="template-form"><label>Template<select name="template">'+
    Object.entries(templates).map(([id,[label]])=>'<option value="'+id+'">'+label+'</option>').join('')+
    '</select></label><label>Project title<input name="title" maxlength="180" required></label>'+
    '<label>Project start<input name="start" type="date" min="1901-01-01" max="2199-12-31" required></label>'+
    '</form><div id="template-summary"></div>'+
    '<p class="planning-caption">ระยะเวลาในแม่แบบเป็นวันปฏิทิน งานถัดไปเริ่มตามความสัมพันธ์ FS และปฏิทินทำงาน</p>',
    '<button type="submit" form="template-form" class="button primary">Create schedule</button>');
  const form=dialog.querySelector('form#template-form'),input=form.elements;
  const preview=()=>{
    const [title,phases]=templates[input.template.value];
    input.title.value=title;
    dialog.querySelector('#template-summary').innerHTML=phases.map(([phase,items])=>
      '<section><h3>'+phase+'</h3><ol>'+items.map(([name,days])=>
        '<li>'+name+' <small>· '+(days?days+' d':'Milestone')+'</small></li>').join('')+'</ol></section>').join('');
  };
  input.template.onchange=preview;
  form.onsubmit=event=>{
    event.preventDefault();
    const start=day(input.start.value),title=input.title.value.trim();
    if(!title||start==null)return;
    const tasks=[];
    let previous=null;
    for(const [name,items] of templates[input.template.value][1]) {
      const phase={...newTask(null,true),name};
      tasks.push(phase);
      for(const [name,duration] of items) {
        const task={...newTask(phase.id),name,duration,mode:'Auto',manual:null,
          deps:previous?[{id:previous.id,type:'FS',lag:0}]:[]};
        tasks.push(task);
        previous=task;
      }
    }
    dialog.close();
    apply({title,start,weekend:[0,6],holidays:[],tasks,blank:true,file:'',sheet:''},monday(start));
  };
  return ()=>{input.start.value=iso(now);preview();dialog.showModal();};
}
