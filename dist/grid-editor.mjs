import {day,iso,depText,parseDeps,durationForWorkDays} from './schedule.mjs';
import {ensureCells} from './sheet-window.mjs';
import {priorities} from './task-tracking.mjs';
import {bindPredecessorPicker} from './predecessor-picker.mjs';
const captions={task:'Task',start:'Start',end:'End',duration:'Cal. Days',work:'Work Days',progress:'% Done',dep:'Predecessor',lead:'Lead',priority:'Priority',owners:'Assignees'};
export function mountGridEditor({grid,read,commit,notify,selectRow,compactMobile}){
  let edit=null;
  grid.addEventListener('focusin',e=>{const row=e.target.closest('[data-row]');if(row)selectRow(row.dataset.row);});
  function move(cell,dx,dy){
    const row=cell.closest('[data-row]'),rows=[...grid.querySelectorAll('[data-row]')];
    const cells=n=>Array.from(ensureCells(n)?.querySelectorAll('[data-field]')??[]);
    const index=rows.indexOf(row),col=cells(row).indexOf(cell),target=rows[index+dy];
    if(!target)return;
    const n=cells(target)[col+dx]??(dx>0?cells(rows[index+1])[0]:dx<0?cells(rows[index-1]).at(-1):null);
    n?.focus();
  }
  function begin(cell,keyStroke,openPicker=false){
    if(edit)return;
    const k=cell.dataset.field;
    const plan=read(k),id=cell.closest('[data-row]').dataset.row,row=plan.index.get(id),t=row.task;
    if(!captions[k]||(k==='work'&&!cell.hasAttribute('data-grid-work'))||(row.summary&&['start','end','duration','dep','progress'].includes(k)))return;
    const initial={task:t.name,start:iso(row.start),end:iso(row.end),duration:t.duration,work:row.work,progress:t.progress==null?'':+(100*t.progress).toFixed(6),dep:depText(t.deps,plan.index),lead:t.lead,priority:t.priority,owners:(t.owners??[]).join(', ')}[k]??'';
    const input=document.createElement(k==='priority'?'select':'input');
    input.setAttribute('aria-label',captions[k]);input.className='cell-input';
    if(k==='priority')input.replaceChildren(...['',...priorities].map(p=>new Option(p||'—',p)));
    else if(k==='start'||k==='end'){
      input.type='date';
      const linkedEnd=k==='end'&&t.duration!==0&&row.start!=null;
      input.min=linkedEnd?iso(row.start):'1901-01-01';
      input.max=linkedEnd?iso(Math.min(day('2199-12-31'),row.start+36499)):'2199-12-31';
      input.required=true;
    }
    else if(k==='duration'||k==='progress'||k==='work'){input.type='number';input.min=0;input.max=k==='progress'?100:36500;input.step=k==='progress'?'any':1;}
    else input.maxLength=({task:180,lead:100,dep:350,owners:400})[k]??180;
    if(k==='work'){input.required=true;input.inputMode='numeric';}
    input.value=keyStroke??initial;
    const old=[...cell.childNodes];edit=input;cell.replaceChildren(input);input.focus();if(keyStroke==null&&input.select)input.select();
    if(k==='dep')bindPredecessorPicker(input,()=>read().rows,id);
    function finish(save,delta=0){
      if(edit!==input)return true;
      if(save&&!input.reportValidity())return false;
      const v=input.value.trim(),patch={};
      if(save&&v!==String(initial)){
        if(k==='task'&&!v){notify('กรุณากรอกชื่องาน',true);return false;}
        if(['start','end'].includes(k)&&(!v||v<'1901-01-01'||v>'2199-12-31')){notify('กรุณาเลือกวันที่ที่ถูกต้อง',true);return false;}
        if(k==='end'&&t.duration!==0&&(row.start==null||day(v)<row.start)){notify('End ต้องอยู่ตั้งแต่ Start เป็นต้นไป',true);return false;}
        if(k==='start'||(k==='end'&&t.duration===0)){patch.manual=day(v);patch.mode='Manual';}
        else if(k==='end')patch.duration=day(v)-row.start+1;
        else if(k==='owners')patch.owners=v.split(',').map(x=>x.trim()).filter(Boolean);
        else if(k==='dep')patch.deps=parseDeps(v,plan.byWbs);
        else if(k==='progress')patch.progress=v===''?null:Number(v)/100;
        else if(k==='duration')patch.duration=v===''?null:Number(v);
        else if(k==='work'){
          patch.duration=durationForWorkDays(row,plan.calendar,Number(v));
          if(patch.duration==null){
            notify('จำนวนวันทำงานนี้ใช้ไม่ได้กับปฏิทินหรือช่วงวันที่ของงาน',true);
            return false;
          }
        }
        else patch[k==='task'?'name':k]=v;
      }
      edit=null;input.onblur=input.onchange=null;cell.replaceChildren(...old);
      if(Object.keys(patch).length)commit(id,patch);
      const current=grid.querySelector('[data-row="'+CSS.escape(id)+'"] [data-field="'+k+'"]');
      if(current){if(delta)move(current,delta,0);else current.focus({preventScroll:true});}
      return true;
    }
    input.onkeydown=e=>{e.stopPropagation();if(['Escape','Enter','Tab'].includes(e.key)){e.preventDefault();finish(e.key!=='Escape',e.key==='Tab'?(e.shiftKey?-1:1):0);}};
    input.onblur=()=>{if(edit===input&&!finish(true))input.focus();};
    if(openPicker&&typeof input.showPicker==='function'){
      try{input.showPicker();input.onchange=()=>finish(true);}catch{}
    }
  }
  grid.addEventListener('dblclick',e=>{const cell=e.target.closest('[data-field]');if(cell&&!e.target.closest('button,input,select')){e.preventDefault();e.stopImmediatePropagation();begin(cell);}},true);
  grid.addEventListener('mousedown',e=>{
    // Selecting the row can move the cell before the click lands.
    if(e.button===0&&!edit&&e.target.closest('[data-grid-work]'))e.preventDefault();
  });
  grid.addEventListener('click',e=>{
    const cell=e.target.closest('[data-field]');
    if(!cell||e.target.closest('button,input,select'))return;
    e.stopPropagation();
    if(cell.hasAttribute('data-grid-work'))begin(cell);
    else if(cell.hasAttribute('data-grid-date'))begin(cell,null,true);
    else if(compactMobile()&&cell.dataset.field==='task')cell.querySelector('.row-edit')?.click();
    else if(compactMobile()&&captions[cell.dataset.field])begin(cell);
    else cell.focus({preventScroll:true});
  },true);
  grid.addEventListener('change',e=>{
    if(!e.target.matches('.milestone-toggle'))return;
    const id=e.target.closest('[data-row]').dataset.row;
    commit(id,{duration:e.target.checked?0:1});
    grid.querySelector('[data-row="'+CSS.escape(id)+'"] .milestone-toggle')?.focus({preventScroll:true});
  });
  grid.addEventListener('keydown',e=>{const cell=e.target;if(!cell.matches('[data-field]'))return;
    if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();move(cell,+(e.key==='ArrowRight')-+(e.key==='ArrowLeft'),+(e.key==='ArrowDown')-+(e.key==='ArrowUp'));return;}
    if(e.key===' '&&cell.dataset.field==='milestone'){
      e.preventDefault();cell.querySelector('.milestone-toggle')?.click();return;
    }
    if(e.key==='F2'||e.key==='Enter'||(e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey)){
      e.preventDefault();
      begin(cell,e.key.length===1?e.key:null,e.key==='Enter'&&['start','end'].includes(cell.dataset.field));
    }
  });
}

