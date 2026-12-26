import {day,iso,calculate,parseDeps,depText} from './schedule.mjs';
import {rowForRead} from './sheet-window.mjs';
import {fillHandle} from './workspace-tools.mjs';
import {planningDialog,esc} from './planning-dialog.mjs';

const fail=s=>{throw Error(s)};
const date=s=>{
  const parts=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if(parts)s=parts[3]+'-'+parts[2].padStart(2,'0')+'-'+parts[1].padStart(2,'0');
  return s>='1901-01-01'&&s<='2199-12-31'&&iso(day(s))===s?day(s):fail('Use YYYY-MM-DD or DD/MM/YYYY');
};
const numeric=(s,max,whole=false)=>/^\d+(\.\d+)?$/.test(s)&&+s<=max&&(!whole||Number.isInteger(+s))?+s:fail('Expected 0–'+max);
export function editRows(model,plan,ids,fields,matrix){
  if(!ids.length||matrix.length>ids.length)fail('Too many rows for this selection');
  const patches=new Map();
  matrix.forEach((cells,i)=>{
    const row=plan.index.get(ids[i]);
    if(!row||cells.length>fields.length)fail('Paste exceeds visible columns');
    const t={...row.task};
    let finish,explicit;
    for(let j=0;j<cells.length;j++){
      const key=fields[j],v=cells[j].trim();
      if(row.summary&&!['task','owners','lead','priority'].includes(key))fail('Select individual tasks for '+key);
      switch(key){
        case 'task':if(!v||v.length>180)fail('Enter a task name up to 180 characters');t.name=v;break;
        case 'start':t.mode='Manual';t.manual=date(v);break;
        case 'end':finish=date(v);break;
        case 'duration':explicit=t.duration=numeric(v,36500,true);break;
        case 'owners':if(v.length>400)fail('Assignment too long');t.owners=v.split(',').map(s=>s.trim()).filter(Boolean);break;
        case 'progress':t.progress=v===''?null:numeric(v.replace(/%$/,''),100)/100;break;
        case 'estimate':t.estimatedHours=v===''?null:numeric(v,100000);break;
        case 'lead':if(v.length>140)fail('Name too long');t.lead=v;break;
        case 'priority':if(v&&!/^P[0-4]$/i.test(v))fail('Use P0–P4');t.priority=v.toUpperCase();break;
        case 'dep':t.deps=parseDeps(v,plan.byWbs);if(t.deps.some(d=>!d.id||d.id===t.id))fail('Check predecessor WBS');break;
        default:fail('Read-only column · '+key);
      }
    }
    if(finish!=null){
      const start=t.mode==='Manual'?t.manual:row.start;
      if(start==null||finish<start)fail('Finish must be on or after start');
      const n=finish-start+1;
      if(explicit!=null&&explicit!==n&&!(explicit===0&&n===1))fail('Duration conflicts with dates');
      t.duration=t.duration===0&&n===1?0:n;
    }
    patches.set(t.id,t);
  });
  const tasks=model.tasks.map(t=>patches.get(t.id)??t);
  const after=calculate({...model,tasks});
  if(after.rows.some(r=>r.cycle&&!plan.index.get(r.task.id)?.cycle))fail('Circular dependency');
  return tasks;
}
const controls=(items)=>items.map(([id,label])=>'<button type="button" data-op="'+id+'">'+label+'</button>').join('');
export function mountSheetTools({grid,anchor,read,apply,move,edit,insert,notify}){
  const menu=document.createElement('div'),button=document.createElement('button');
  menu.id='sheet-tools';menu.popover='auto';document.body.append(menu);
  button.id='multi-tools';button.type='button';button.title='Select rows and bulk edit';button.setAttribute('aria-label',button.title);
  button.innerHTML='<svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="2" y="2" width="16" height="16" rx="2"/><path d="m5 10 3 3 7-7"/></svg><span></span>';
  const small=matchMedia('(max-width:640px), (pointer:coarse) and (max-height:500px)');
  function place(){if(small.matches)document.querySelector('.mobile-row-actions').after(button);else anchor.after(button)}
  small.addEventListener('change',place);place();
  const marked=new Set();
  let pivot,field='task',focusId,multi=false;
  const nodes=()=>[...grid.querySelectorAll('.sheet-row[data-row]')];
  const ids=()=>nodes().map(n=>n.dataset.row);
  const chosen=()=>ids().filter(id=>marked.has(id));
  const paint=()=>{
    for(const n of nodes())n.classList.toggle('multi-mark',marked.has(n.dataset.row));
    for(const bar of grid.querySelectorAll('.bar[data-id]'))bar.classList.toggle('move-mark',marked.has(bar.dataset.id));
    button.lastChild.textContent=marked.size||'';
    button.setAttribute('aria-pressed',String(multi||marked.size>0));
  };
  function reset(){
    const dirty=marked.size||multi;
    marked.clear();multi=false;pivot=focusId=null;field='task';if(dirty)paint();
    if(menu.matches(':popover-open'))menu.hidePopover();
  }
  const fields=()=>[...grid.querySelectorAll('.sheet-head [data-column]')].map(n=>n.dataset.column);
  function select(e){
    const bar=e.target.closest('.bar[data-id]');
    if(bar&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey&&!multi)return;
    const n=bar?nodes().find(node=>node.dataset.row===bar.dataset.id):e.target.closest('.sheet-row'),id=n?.dataset.row;
    if(!id||e.target.closest('input,textarea,select'))return;
    const mod=e.shiftKey||e.ctrlKey||e.metaKey||multi;
    if(mod){e.preventDefault();e.stopImmediatePropagation()}
    if(e.type!=='click')return;
    field=e.target.closest('[data-field]')?.dataset.field||'task';focusId=id;
    if(!mod){if(marked.size){marked.clear();paint()}pivot=id;return}
    const all=ids();
    if(e.shiftKey&&all.includes(pivot)){
      const a=all.indexOf(pivot),b=all.indexOf(id);
      if(!e.ctrlKey&&!e.metaKey)marked.clear();
      all.slice(Math.min(a,b),Math.max(a,b)+1).forEach(k=>marked.add(k));
    }else{
      if((e.ctrlKey||e.metaKey)&&!marked.size&&pivot&&pivot!==id&&all.includes(pivot))marked.add(pivot);
      if(marked.has(id))marked.delete(id);else marked.add(id);
      pivot=id;
    }
    n.focus({preventScroll:true});paint();
  }
  for(const type of ['mousedown','click'])grid.addEventListener(type,select,true);
  function show(x,y){
    const list=chosen(),one=list.length===1;
    menu.innerHTML='<strong>'+list.length+' selected</strong>'+controls([
      ...(one?[['edit','Task details'],['below','Add task below'],['child','Add subtask']]:[]),
      ...(list.length?[['move','Move dates…'],['bulk','Bulk edit'],['copy','Copy rows']]:[]),
      ['multi',multi?'Stop selecting':'Select rows'],['all','Select visible tasks'],['clear','Clear selection']]);
    if(!menu.matches(':popover-open'))menu.showPopover();
    menu.style.left=Math.max(4,Math.min(x,innerWidth-menu.offsetWidth-6))+'px';
    menu.style.top=Math.max(4,Math.min(y,innerHeight-menu.offsetHeight-6))+'px';
  }
  button.onclick=()=>{const r=button.getBoundingClientRect();show(r.left,r.bottom+4)};
  grid.addEventListener('contextmenu',e=>{
    const n=e.target.closest('.sheet-row');if(!n||e.target.closest('input,textarea'))return;
    e.preventDefault();
    if(!marked.has(n.dataset.row)){marked.clear();marked.add(n.dataset.row)}
    pivot=focusId=n.dataset.row;field=e.target.closest('[data-field]')?.dataset.field||'task';paint();show(e.clientX,e.clientY);
  });
  function copy(list){
    const {plan}=read();
    const byId=new Map(nodes().map(n=>[n.dataset.row,n]));
    return list.map(id=>{
      const r=plan.index.get(id),t=r.task;
      const data={wbs:r.wbs,task:t.name,start:iso(r.start),end:iso(r.end),duration:r.duration,work:r.work,progress:r.progress==null?'':Number((100*r.progress).toFixed(6))+'%',estimate:t.estimatedHours,lead:t.lead,dep:depText(t.deps,plan.index),owners:t.owners?.join(', '),priority:t.priority,mode:t.mode};
      let source;
      const text=k=>{
        source??=rowForRead(byId.get(id));
        return source.querySelector('[data-field="'+k+'"]')?.textContent;
      };
      return fields().map(k=>String(data[k]??text(k)??'').replace(/[\r\n\t]/g,' ').replace(/^([=+@-])/,"'$1")).join('\t');
    }).join('\r\n');
  }
  const usable=e=>!document.querySelector('dialog:modal')&&!e.target.closest('input,textarea,select,[contenteditable]')&&(grid.contains(e.target)||e.target===document.body||e.target===button);
  document.addEventListener('copy',e=>{
    if(!usable(e)||!chosen().length||window.getSelection()?.toString())return;
    e.clipboardData.setData('text/plain',copy(chosen()));e.preventDefault();
  });
  function run(list,keys,data,state){
    const tasks=editRows(state.model,state.plan,list,keys,data);
    if(!apply(tasks,state))fail('Plan changed or What-if active. Reopen the selection.');
    reset();
  }
  fillHandle(grid,read,run,notify);
  document.addEventListener('paste',e=>{
    if(!usable(e)||!focusId||!ids().includes(focusId))return;
    const raw=e.clipboardData.getData('text/plain');if(!raw)return;
    e.preventDefault();
    const data=raw.replace(/\r\n?/g,'\n').replace(/\n$/,'').split('\n').map(s=>s.split('\t'));
    const keys=fields(),at=keys.indexOf(field),list=chosen().length>1?chosen():ids().slice(ids().indexOf(focusId));
    try{
      if(at<0||data.some(r=>r.length!==data[0].length))fail('Select a cell and paste a rectangular range');
      const state=read(),columns=keys.slice(at,at+data[0].length);
      const tasks=editRows(state.model,state.plan,list,columns,data);
      if(window.confirm('Paste '+data.length+' row(s) into '+columns.join(', ')+' starting at WBS '+state.plan.index.get(list[0]).wbs+'?')){
        if(!apply(tasks,state))fail('Plan changed or What-if active');reset();
      }
    }catch(err){notify(err.message,true)}
  });
  menu.onclick=async e=>{
    const op=e.target.closest('button')?.dataset.op;if(!op)return;
    menu.hidePopover();const list=chosen(),state=read();
    if(op==='clear')return reset();
    if(op==='multi'){multi=!multi;paint();return}
    if(op==='all'){marked.clear();ids().filter(id=>!state.plan.index.get(id).summary).forEach(id=>marked.add(id));paint();return}
    if(op==='copy'){
      try{await navigator.clipboard.writeText(copy(list));notify('Rows copied')}catch{notify('Press Ctrl+C to copy selected rows',true)}
      return;
    }
    if(!list.length)return;
    if(op==='move'){move(list);return}
    if(op==='bulk'){
      const dlg=planningDialog('sheet-bulk','Edit '+list.length+' rows',
        '<label>Field<select><option value="progress">Progress (%)</option><option value="priority">Priority (P0–P4)</option><option value="owners">Assignees (comma separated)</option><option value="duration">Calendar days</option><option value="estimate">Estimated hours</option></select></label><label>New value<input required></label><p role="alert"></p>',
        '<button class="button primary" data-apply>Apply to selection</button>');
      dlg.querySelector('[data-apply]').onclick=()=>{
        const input=dlg.querySelector('input');if(!input.reportValidity())return;
        try{run(list,[dlg.querySelector('select').value],list.map(()=>[input.value]),state);dlg.close()}
        catch(err){dlg.querySelector('p').textContent=err.message}
      };
      dlg.onclose=()=>dlg.remove();dlg.showModal();return;
    }
    reset();if(op==='edit')edit(list[0]);else insert(op,list[0]);
  };
  reset.group=id=>marked.size>1&&marked.has(id)?[...marked]:[];
  return reset;
}
