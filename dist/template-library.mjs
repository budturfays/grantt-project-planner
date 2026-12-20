import {day,iso,monday,newTask,calculate,weekday} from './schedule.mjs';
import {planningDialog,esc} from './planning-dialog.mjs';

export const constructionTemplates={
  hvac:['HVAC installation',[
    ['Design & coordination',[
      ['Survey plant room and service routes',2],
      ['Coordinate duct and chilled water layouts',4],
      ['Submit equipment and material data',3,'1.1'],
      ['Drawings and materials approved',0,'1.2 1.3']
    ]],
    ['Procurement & fabrication',[
      ['Procure AHUs, fans and accessories',21],
      ['Fabricate ductwork and inspect at factory',7,'1.4'],
      ['Procure piping, fittings and valves',10,'1.4']
    ]],
    ['Site installation',[
      ['Install supports and equipment bases',4,'1.4'],
      ['Install ductwork and dampers',7,'2.2 3.1'],
      ['Install chilled water lines and valves',7,'2.3 3.1'],
      ['Set equipment and complete connections',4,'2.1 3.2 3.3'],
      ['Inspect duct and pipe systems before insulation',2],
      ['Complete insulation and controls integration',4]
    ]],
    ['Commissioning & handover',[
      ['Complete startup and functional checks',2],
      ['Test and balance air and water systems',3],
      ['Close punch list and submit O&M records',2],
      ['Client acceptance',0]
    ]]
  ]],
  plumbing:['Plumbing & drainage',[
    ['Engineering',[
      ['Survey water connections and drainage levels',2],
      ['Coordinate sleeves, risers and fixture locations',3],
      ['Drawings and materials approved',0]
    ]],
    ['Procurement & rough-in',[
      ['Order pipework and fittings',6],
      ['Order fixtures, pumps and equipment',14,'1.3'],
      ['Prepare openings, sleeves and supports',4,'1.3'],
      ['Install sanitary and vent pipework',5,'2.1 2.3'],
      ['Install water supply distribution',6,'2.1 2.3'],
      ['Inspect and test concealed services',2,'2.4 2.5'],
      ['Release for closing walls and ceilings',0]
    ]],
    ['Fit-out & acceptance',[
      ['Fit fixtures, valves and pumps',4,'2.2 2.7'],
      ['Complete flushing and hygiene checks',2],
      ['Witness water supply and drainage performance',2],
      ['Deliver as-built drawings and records',2],
      ['Client acceptance',0]
    ]]
  ]],
  fire:['Fire protection installation',[
    ['Engineering & approvals',[
      ['Survey coverage and service interfaces',2],
      ['Coordinate drawings and hydraulic design review',5],
      ['Review equipment and material submittals',4,'1.1'],
      ['Required approvals received',0,'1.2 1.3']
    ]],
    ['Supply & installation',[
      ['Procure pumps, valves and controls',21],
      ['Fabricate pipework and inspect spools',7,'1.4'],
      ['Install supports and prepare pump bases',4,'1.4'],
      ['Install mains and risers',6,'2.2 2.3'],
      ['Install branches and sprinkler heads',5],
      ['Complete pump and valve installation',4,'2.1 2.4']
    ]],
    ['Testing & closeout',[
      ['Review inspection records and test readiness',2,'2.5 2.6'],
      ['Complete specified pressure tests and flushing',2],
      ['Verify pump operation and alarm interfaces',2],
      ['Witness integrated testing and close findings',3],
      ['Acceptance and handover records signed',0]
    ]]
  ]],
  cleanroom:['Cleanroom fit-out',[
    ['Design release',[
      ['Confirm room criteria and pressure zoning',2],
      ['Coordinate envelope, HVAC and utility drawings',5],
      ['Review commissioning and qualification plan',3,'1.1'],
      ['Design and test plan approved',0,'1.2 1.3']
    ]],
    ['Procurement & construction',[
      ['Procure air units and terminal filters',21],
      ['Procure modular panels, doors and ceilings',12,'1.4'],
      ['Prepare site and install overhead services',8,'1.4'],
      ['Install enclosure and seal penetrations',6,'2.2 2.3'],
      ['Complete air system and control connections',4,'2.1 2.4'],
      ['Complete construction clean and inspection',2],
      ['Install terminal filters',2]
    ]],
    ['Verification & turnover',[
      ['Balance airflows and verify room pressures',3],
      ['Complete filter integrity checks',2],
      ['Complete final clean',1],
      ['Verify specified room conditions and classification',3],
      ['Submit qualification records and close findings',3],
      ['Client release',0]
    ]]
  ]]
};
export const templates={
  ...constructionTemplates,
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

export function makeTemplate(key,start,week=5){
  const [title,phases]=templates[key],tasks=[],byWbs=new Map();
  let previous;
  phases.forEach(([name,items],i)=>{
    const phase={...newTask(null,true),name};
    tasks.push(phase);
    items.forEach(([name,duration,refs],j)=>{
      const ids=refs?refs.split(' ').map(wbs=>byWbs.get(wbs)):previous?[previous]:[];
      if(ids.some(id=>!id))throw Error('Unknown predecessor for '+name);
      const task={...newTask(phase.id),name,duration,mode:'Auto',manual:null,
        deps:ids.map(id=>({id,type:'FS',lag:0}))};
      tasks.push(task);
      previous=task.id;
      byWbs.set((i+1)+'.'+(j+1),task.id);
    });
  });
  return setCalendar({title,tasks,blank:true,holidays:[],file:'',sheet:''},start,week);
}
function setCalendar(model,start,week){
  model.weekend=week===5?[0,6]:week===6?[0]:[];
  model.start=start;
  while(model.weekend.includes(weekday(model.start)))model.start++;
  return model;
}

export function mountTemplates({now,apply}){
  const style=document.createElement('link');style.rel='stylesheet';
  style.href=new URL('./template-library.css',import.meta.url);document.head.append(style);
  const dialog=planningDialog('project-templates','New from template',
    '<form class="planning-form" id="template-form"><label>Template<select name="template">'+
    Object.entries(templates).map(([id,[name]])=>'<option value="'+id+'">'+esc(name)+'</option>').join('')+
    '</select></label><label>Project title<input name="title" required maxlength="180"></label>'+
    '<label>Project start<input name="start" type="date" min="1901-01-01" max="2199-12-31" required></label>'+
    '<label>Working week<select name="week"><option value="5">Mon – Fri</option><option value="6">Mon – Sat</option><option value="7">Every day</option></select></label></form>'+
    '<div class="template-dates" aria-live="polite"></div>'+
    '<p class="planning-caption">Edit estimated calendar days below. Linked work starts on the next working day. Add site holidays after creation.</p>'+
    '<div id="template-summary"></div>',
    '<button type="button" class="button" data-reset>Reset estimates</button><button type="submit" form="template-form" class="button primary">Create schedule</button>');
  const q=s=>dialog.querySelector(s),form=q('#template-form'),f=form.elements,summary=q('#template-summary');
  const create=q('[type=submit]'),dates=q('.template-dates');
  let model,defaultName;
  function refresh(){
    create.disabled=true;
    f.title.setCustomValidity(f.title.value.trim()?'':'Enter a project title');
    const start=day(f.start.value);
    if(!Number.isFinite(start)||!f.start.validity.valid||summary.querySelector(':invalid')){
      dates.textContent='Check the start date and durations (1–3650 days).';return;
    }
    setCalendar(model,start,+f.week.value);
    const plan=calculate(model);
    const finish=Math.max(...plan.rows.map(r=>r.end));
    if(finish>day('2199-12-31')){dates.textContent='Finish date exceeds 2199. Shorten the schedule or start earlier.';return}
    const leaves=plan.rows.filter(r=>!r.summary),milestones=leaves.filter(r=>!r.duration).length;
    dates.innerHTML='<strong>'+iso(model.start)+' → '+iso(finish)+'</strong><span>'+(finish-model.start+1)+' calendar days · '+(leaves.length-milestones)+' tasks · '+milestones+' milestones</span>'+
      (start!==model.start?'<small>Start moved to the first working day.</small>':'');
    plan.rows.forEach((r,i)=>{
      q('[data-period="'+i+'"]').textContent=iso(r.start)+(r.end!==r.start?' → '+iso(r.end):'');
    });
    create.disabled=!f.title.validity.valid;
  }
  function preview(){
    const key=f.template.value;
    model=makeTemplate(key,day(f.start.value)??now,+f.week.value);
    if(!f.title.value.trim()||f.title.value===defaultName)f.title.value=model.title;
    defaultName=model.title;
    const plan=calculate(model);
    summary.innerHTML=plan.rows.map((r,i)=>{
      const title=esc(r.wbs+'  '+r.task.name);
      const range='<small data-period="'+i+'"></small>';
      if(r.summary)return '<div class="tpl-phase"><strong>'+title+'</strong>'+range+'</div>';
      const deps=r.task.deps.map(d=>plan.index.get(d.id).wbs);
      return '<div class="tpl-line"><div>'+title+(deps.length?'<small>After '+deps.join(' + ')+'</small>':'')+'</div>'+
        range+(r.task.duration?'<label><input type="number" required min="1" max="3650" inputmode="numeric" data-index="'+i+'" form="template-form" aria-label="'+title+' calendar days" value="'+r.task.duration+'"> d</label>':'<b>Milestone</b>')+'</div>';
    }).join('');
    refresh();
  }
  f.template.onchange=preview;
  f.title.oninput=f.start.oninput=f.week.onchange=refresh;
  summary.oninput=e=>{
    if(!e.target.matches('[data-index]'))return;
    if(e.target.validity.valid)model.tasks[+e.target.dataset.index].duration=+e.target.value;
    refresh();
  };
  q('[data-reset]').onclick=preview;
  form.onsubmit=e=>{
    e.preventDefault();refresh();if(create.disabled)return;
    model.title=f.title.value.trim();
    dialog.close();apply(model,monday(model.start));
  };
  return ()=>{
    form.reset();f.title.value='';f.start.value=iso(now);preview();
    dialog.showModal();q('.dialog-body').scrollTop=0;
  };
}
