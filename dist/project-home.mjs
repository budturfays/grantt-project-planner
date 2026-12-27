import {planningDialog,esc} from './planning-dialog.mjs';
import {templateControls} from './project-templates.mjs';
import {today} from './schedule.mjs';

const range=prefix=>IDBKeyRange.bound(prefix,prefix+'~');
const clean=s=>s.trim().normalize().toLowerCase();

// Read only the fields needed for the list. Do not retain workbook buffers.
async function catalog(run,prefix){
  const items=[];
  await run('readonly',store=>{
    const request=store.openCursor(range(prefix));
    request.onsuccess=()=>{
      const cursor=request.result;
      if(!cursor)return;
      const {model,name,at}=cursor.value;
      if(model?.tasks)items.push({key:cursor.key,title:model.title,name,at,count:model.tasks.length});
      cursor.continue();
    };
    return request;
  });
  return items;
}

export async function projectHome({run,current,model,valid,create=false}){
  const [projects,preferences]=await Promise.all([
    catalog(run,'project:'),run('readonly',s=>s.getAll(range('project-meta:')))
  ]);
  if(!valid()||document.querySelector('dialog:modal'))return;
  const main=current==='active'?model:(await run('readonly',s=>s.get('active')))?.model;
  if(main)projects.push({key:'active',title:main.title,count:main.tasks.length});
  const meta=new Map(preferences.map(x=>[x.key,x]));
  const dlg=planningDialog('project-home','Projects',`
    <p class="planning-caption">Saved in this browser · Each project has its own autosave and history.</p>
    <div style="display:flex;flex-wrap:wrap;gap:8px;margin:12px 0">
      <input type="search" placeholder="Search projects" aria-label="Search projects" style="flex:2 1 180px;min-width:0">
      <select aria-label="Category filter" style="flex:1 1 125px;min-width:0"></select>
      <button type="button" class="button" data-compare>Portfolio</button>
      <button type="button" class="button" data-save-current>Save as template</button>
      <button type="button" class="button primary" data-new>+ New project</button>
    </div>
    <form hidden data-save-pattern>
      <p class="planning-caption">Keep task names, hierarchy, durations, manual offsets, links, priorities and estimated hours. Review names for client details. People, actuals, costs, files, holidays and custom calendars are excluded.</p>
      <div style="display:flex;flex-wrap:wrap;gap:8px">
        <input required maxlength="120" aria-label="Template name" placeholder="Template name" style="flex:1 1 180px;min-width:0">
        <button type="submit" class="button primary">Save template</button>
        <button type="button" class="button" data-close-pattern>Cancel</button>
      </div>
    </form>
    <form hidden data-create>
      <div style="display:grid;grid-template-columns:minmax(0,1fr);gap:8px;margin:12px 0">
        <input required maxlength="120" aria-label="Project name" placeholder="Project name">
        <select aria-label="Start from" style="min-width:0;width:100%"><option value="">Blank schedule</option></select>
        <div hidden data-template-dates>
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <label>Project start <input data-start-date type="date" required min="1901-01-01" max="2199-12-31"></label>
            <label>Working week <select data-week><option value="5">Mon – Fri</option><option value="6">Mon – Sat</option><option value="7">Every day</option></select></label>
          </div>
        </div>
        <div data-template-preview aria-live="polite"></div>
        <div><button type="submit" class="button primary">Create &amp; open</button> <button type="button" class="button" data-cancel>Cancel</button> <button type="button" class="button" data-remove-template hidden>Delete template</button></div>
      </div>
    </form>
    <p role="status"></p><div data-projects></div>`,
    '<label style="display:flex;align-items:center;gap:6px"><input type="checkbox" style="width:17px;height:17px;min-height:0" data-startup> Show at startup</label><button class="button" data-continue>Continue current plan</button>');
  const q=s=>dlg.querySelector(s),list=q('[data-projects]'),filter=q('select'),search=q('[type=search]'),form=q('[data-create]'),status=q('[role=status]');
  const pref=key=>meta.get(key)??{key,category:'',pinned:false};
  let busy=false;
  function categories(){
    const old=filter.value;
    const labels=[...new Set(projects.map(p=>pref(p.key).category).filter(Boolean))].sort();
    filter.replaceChildren(new Option('All categories',''),...labels.map(t=>new Option(t,t)));
    if(labels.includes(old))filter.value=old;
  }
  function render(){
    const visible=projects.filter(p=>{
      const {category}=pref(p.key);
      return (!filter.value||category===filter.value)&&clean(p.title+' '+category).includes(clean(search.value));
    }).sort((a,b)=>Number(pref(b.key).pinned)-Number(pref(a.key).pinned)||
      Number(b.key===current)-Number(a.key===current)||(b.at||0)-(a.at||0)||a.title.localeCompare(b.title));
    list.innerHTML=visible.map(p=>{
      const {category,pinned}=pref(p.key);
      return '<div data-key="'+esc(p.key)+'" style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:12px 0;border-top:1px solid #94a3b84d">'+
        '<div style="flex:2 1 210px;min-width:0;overflow-wrap:anywhere"><strong>'+esc(p.title)+'</strong><small style="display:block">'+
        (p.key===current?'Current · ':'')+p.count+' rows'+(p.at?' · '+new Date(p.at).toLocaleString('en-GB'):'')+'</small></div>'+
        '<input aria-label="Category for '+esc(p.title)+'" maxlength="48" placeholder="Category" style="flex:1 1 98px;min-width:0;width:100px" value="'+esc(category)+'">'+
        '<button class="button" data-pin aria-pressed="'+pinned+'">'+(pinned?'★ Pinned':'☆ Pin')+'</button>'+
        '<button class="button" data-open>'+(p.key===current?'Continue':'Open')+'</button></div>';
    }).join('')||'<p>No matching projects.</p>';
  }
  const read=key=>run('readonly',s=>s.get(key));
  async function guard(job){
    if(busy)return;
    busy=true;status.textContent='';
    try{
      if(!valid())throw Error('Finish saving, then reopen Projects.');
      await job();
    }catch(e){status.textContent=e.message||'Unable to access browser storage.'}
    finally{busy=false}
  }
  function navigate(key){
    if(key===current)return dlg.close();
    const url=new URL(location.pathname,location.origin);
    url.searchParams.set('project',key==='active'?'active':key.slice(8));
    location.assign(url);
  }
  // Serialize metadata updates so a blur immediately followed by Pin or Open is safe.
  let pending=Promise.resolve();
  function update(key,change){
    const next={...pref(key),...change};
    meta.set(key,next);
    pending=pending.then(()=>run('readwrite',s=>s.put(next,'project-meta:'+key))).catch(()=>{
      status.textContent='Could not save category or pin. Reopen Projects.';
    });
  }
  list.onchange=e=>{
    if(!e.target.matches('input'))return;
    update(e.target.closest('[data-key]').dataset.key,{category:e.target.value.trim()});
    categories();
  };
  list.onclick=e=>{
    const b=e.target.closest('button');if(!b)return;
    const key=b.closest('[data-key]').dataset.key;
    if(b.hasAttribute('data-pin')){update(key,{pinned:!pref(key).pinned});render();return}
    guard(async()=>{await pending;navigate(key)});
  };
  q('[data-new]').onclick=()=>guard(async()=>{
    q('[data-save-pattern]').hidden=true;
    form.hidden=true;
    const copies=await catalog(run,'library:');
    await picker.populate(copies.sort((a,b)=>b.at-a.at));
    form.hidden=false;form.querySelector('input').focus();
  });
  q('[data-cancel]').onclick=()=>form.hidden=true;
  const picker=templateControls({form,dlg,run,model,guard,valid});
  form.onsubmit=e=>{
    e.preventDefault();
    guard(async()=>{
      const title=form.querySelector('input').value.trim(),source=form.querySelector('select').value;
      if(!title||projects.some(p=>clean(p.title)===clean(title)))throw Error('Choose a unique project name.');
      const data=source.startsWith('library:')?await read(source):source?{model:picker.build().result,archive:null}:{model:{file:'',sheet:'',blank:true,start:today(),weekend:[0,6],holidays:[],tasks:[]},archive:null};
      if(!data?.model||!valid())throw Error('Source unavailable. Reopen Projects.');
      const key='project:'+crypto.randomUUID();
      await pending;
      await run('readwrite',s=>{
        if(current==='active'){
          const original=s.get('active');
          original.onsuccess=()=>{if(!original.result)s.add({model,archive:null,at:Date.now()},'active')};
        }
        return s.add({model:{...data.model,title},archive:data.archive,at:Date.now()},key);
      });
      navigate(key);
    });
  };
  q('[data-compare]').onclick=()=>guard(async()=>{
    const {portfolio}=await import('./portfolio.mjs'),copies=[];
    for(const p of projects)if(p.key!==current){
      const saved=await read(p.key);
      if(saved?.model)copies.push({name:pref(p.key).category||'Project',at:saved.at,model:saved.model});
    }
    if(dlg.open&&valid())portfolio(model,copies);
  });
  const startup=q('[data-startup]');
  startup.checked=await run('readonly',s=>s.get('home-startup'))!==false;
  startup.onchange=()=>guard(()=>run('readwrite',s=>s.put(startup.checked,'home-startup')));
  q('[data-continue]').onclick=()=>dlg.close();
  filter.onchange=search.oninput=render;
  categories();render();
  dlg.onclose=()=>dlg.remove();
  if(valid()&&!document.querySelector('dialog:modal')){
    dlg.showModal();
    if(create)q('[data-new]').click();
  }else dlg.remove();
}
