import {calculate,day,iso,newTask,today,weekday,dependencyTypes} from './schedule.mjs';
import {templates,makeTemplate} from './template-library.mjs';
import {esc} from './planning-dialog.mjs';

const first=day('1901-01-01'),last=day('2199-12-31');
const ref=(map,id)=>{
  if(!map.has(id))throw Error('Check missing predecessors and parent tasks.');
  return map.get(id);
};

// Store row positions instead of IDs, and offsets instead of source dates.
export function captureTemplate(model){
  const {rows}=calculate(model);
  const starts=rows.filter(r=>!r.summary&&Number.isInteger(r.start)).map(r=>r.start);
  if(!starts.length)throw Error('Schedule at least one task before saving a template.');
  const base=Math.min(...starts);
  const ids=new Map(rows.map((r,i)=>[r.task.id,i]));
  const pattern=rows.map(({task:t,start,summary,wbs})=>{
    if(!summary&&(start==null||!Number.isInteger(t.duration)||t.duration<0))
      throw Error('Check start and duration at '+wbs);
    return {
      name:t.name,parent:t.parent==null?null:ref(ids,t.parent),phase:summary,
      duration:summary?1:t.duration,
      offset:!summary&&t.mode==='Manual'?start-base:null,
      priority:/^P[0-4]$/.test(t.priority)?t.priority:null,
      estimatedHours:Number.isFinite(t.estimatedHours)?t.estimatedHours:null,
      deps:t.deps.map(d=>{
        if(d.invalid||d.type&&!dependencyTypes.includes(d.type)||!Number.isInteger(d.lag??0))throw Error('Check links at '+wbs);
        return {row:ref(ids,d.id),lag:d.lag??0,...(d.type?{type:d.type}:{}),...(d.unit==='calendar'?{unit:'calendar'}:{})};
      })
    };
  });
  const seen=new Set(),path=new Set();
  function visit(i){
    if(path.has(i))throw Error('Circular predecessor links. Check '+pattern[i].name);
    if(seen.has(i))return;
    path.add(i);
    for(const d of pattern[i].deps)visit(d.row);
    path.delete(i);seen.add(i);
  }
  pattern.forEach((_,i)=>visit(i));
  return pattern;
}

export function instantiate(pattern,start,week){
  const weekend=week===5?[0,6]:week===6?[0]:[];
  while(weekend.includes(weekday(start)))start++;
  const tasks=pattern.map(t=>newTask(null,t.phase));
  pattern.forEach((t,i)=>{
    const task=tasks[i];
    task.name=t.name;
    task.parent=t.parent==null?null:tasks[t.parent].id;
    task.duration=t.duration;
    task.mode=t.phase||t.offset!=null?'Manual':'Auto';
    task.manual=t.offset==null?null:start+t.offset;
    if(t.priority)task.priority=t.priority;
    if(t.estimatedHours!=null)task.estimatedHours=t.estimatedHours;
    task.deps=t.deps.map(({row,...d})=>({...d,id:tasks[row].id}));
  });
  return {title:'',blank:true,file:'',sheet:'',holidays:[],weekend,start,tasks};
}

export function templateControls({form,dlg,run,model,guard,valid}){
  const q=s=>dlg.querySelector(s),select=form.querySelector('select'),date=q('[data-start-date]'),week=q('[data-week]');
  const box=q('[data-template-preview]'),remove=q('[data-remove-template]'),save=q('[data-save-pattern]');
  const custom=new Map();
  const personal='pattern:';
  function group(title,options){
    if(!options.length)return;
    const g=document.createElement('optgroup');
    g.label=title;
    for(const [k,label] of options)g.append(new Option(label,k));
    select.append(g);
  }
  async function populate(copies){
    const items=await run('readonly',s=>s.getAll(IDBKeyRange.bound(personal,personal+'~')));
    custom.clear();
    for(const item of items)custom.set(item.key,item);
    select.replaceChildren(new Option('Blank schedule',''));
    group('My templates',items.sort((a,b)=>a.name.localeCompare(b.name)).map(t=>[t.key,t.name]));
    group('MEP templates',Object.entries(templates).map(([k,[title]])=>[k,title]));
    group('Full copies · includes project data',copies.map(c=>[c.key,c.name+' · '+c.title]));
    date.value=iso(today());week.value='5';preview();
  }
  function build(){
    const start=day(date.value),days=Number(week.value);
    if(!Number.isInteger(start)||start<first||start>last)throw Error('Choose a valid start date.');
    const key=select.value;
    const result=custom.has(key)?instantiate(custom.get(key).pattern,start,days):makeTemplate(key,start,days);
    const rows=calculate(result).rows;
    if(rows.some(r=>r.cycle||!r.summary&&(r.start==null||r.end==null||r.start<first||r.end>last||r.issues.length)))throw Error('Check template links and dates. Use dates between 1901 and 2199.');
    return {result,rows};
  }
  function preview(){
    const key=select.value,enabled=!!key&&!key.startsWith('library:');
    q('[data-template-dates]').hidden=!enabled;
    remove.hidden=!custom.has(key);
    date.disabled=week.disabled=!enabled;
    const submit=form.querySelector('[type=submit]');
    submit.disabled=false;
    if(!enabled){box.textContent=key?'Full copy keeps original dates, progress and financial records.':'';return}
    try{
      const {result,rows}=build(),leaves=rows.filter(r=>!r.summary);
      const finish=Math.max(...leaves.map(r=>r.end));
      box.innerHTML='<strong>'+iso(result.start)+' → '+iso(finish)+'</strong> · '+leaves.length+' activities · '+leaves.filter(r=>r.duration===0).length+' milestones'+
        (result.start!==day(date.value)?'<p>Start moved to the first working day.</p>':'')+
        '<details><summary style="cursor:pointer">Preview schedule</summary><div style="max-height:25vh;overflow:auto">'+rows.map(r=>
          '<div style="padding:5px 0;overflow-wrap:anywhere;border-bottom:1px solid #94a3b840">'+esc(r.wbs+' · '+r.task.name)+'<small style="display:block">'+iso(r.start)+' → '+iso(r.end)+'</small></div>').join('')+'</div></details>';
    }catch(e){submit.disabled=true;box.textContent=e.message}
  }
  select.onchange=date.oninput=week.onchange=preview;
  q('[data-save-current]').onclick=()=>{
    form.hidden=true;save.hidden=false;
    save.querySelector('input').value=model.title.slice(0,120);
    save.querySelector('input').select();
  };
  q('[data-close-pattern]').onclick=()=>save.hidden=true;
  save.onsubmit=e=>{
    e.preventDefault();
    guard(async()=>{
      const name=save.querySelector('input').value.trim();
      if(!name)throw Error('Enter a template name.');
      const key=personal+name.normalize().toLowerCase();
      const pattern=captureTemplate(model);
      if(!valid())throw Error('Reopen Projects.');
      try{await run('readwrite',s=>s.add({name,key,pattern},key))}
      catch(err){if(err?.name==='ConstraintError')throw Error('This template name already exists. Choose another name.');throw err}
      save.hidden=true;q('[role=status]').textContent='Saved locally · '+name+' · Choose New project to use it.';
    });
  };
  remove.onclick=()=>guard(async()=>{
    const key=select.value;
    if(!custom.has(key)||!window.confirm('Delete template “'+custom.get(key).name+'”? Existing projects will stay unchanged.'))return;
    await run('readwrite',s=>s.delete(key));
    custom.delete(key);select.selectedOptions[0].remove();select.value='';preview();
  });
  return {populate,build};
}
