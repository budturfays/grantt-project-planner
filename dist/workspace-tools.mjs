import {planningDialog} from './planning-dialog.mjs';
import {iso} from './schedule.mjs';

export function chartWindow(board,grid,refresh){
  let entries=[],mounted=new Set(),frame=0,body,dragging=false;
  function paint(){
    frame=0;
    if(!entries.length||!body?.isConnected||dragging)return;
    const offset=board.getBoundingClientRect().top-body.getBoundingClientRect().top;
    const pad=Math.max(360,board.clientHeight*.8),next=new Set();
    for(const item of entries){
      if(item.top>offset+board.clientHeight+pad)break;
      if(item.bottom>=offset-pad)next.add(item);
    }
    let dirty=false;
    for(const item of mounted)if(!next.has(item)){
      if(item.node.contains(document.activeElement)){next.add(item);continue;}
      item.node.replaceChildren();dirty=true;
    }
    const marked=new Set([...grid.querySelectorAll('.sheet-row.multi-mark')].map(n=>n.dataset.row));
    for(const item of next)if(!mounted.has(item)){
      item.node.innerHTML=item.html;
      if(marked.has(item.id))item.node.querySelector('.bar')?.classList.add('move-mark');
      dirty=true;
    }
    mounted=next;
    if(dirty)refresh();
  }
  const queue=()=>{if(!frame&&entries.length)frame=requestAnimationFrame(paint)};
  board.addEventListener('scroll',queue,{passive:true});
  grid.addEventListener('pointerdown',e=>{if(e.target.closest('.bar,.bar-control'))dragging=true},true);
  for(const type of ['pointerup','pointercancel','blur'])window.addEventListener(type,()=>{dragging=false;queue()});
  new ResizeObserver(queue).observe(board);
  return data=>{
    cancelAnimationFrame(frame);frame=0;
    mounted.clear();entries=data;dragging=false;
    body=grid.querySelector('.chart-body');
    if(!entries.length)return;
    const nodes=body.querySelectorAll('.chart-row');
    entries.forEach((item,i)=>item.node=nodes[i]);
    paint();
  };
}

export function miniMap(rows,selected,jump){
  const list=rows.filter(r=>r.start!=null&&r.end!=null);
  const thai=document.documentElement.dataset.workspaceLanguage==='th';
  const dlg=planningDialog('plan-map',thai?'แผนที่โครงการ':'Project map',
    '<canvas width="1200" height="480" aria-label="Timeline overview"></canvas><p></p><select aria-label="Task"></select>',
    '<button type="button" class="button primary" data-go>'+(thai?'ไปที่งาน':'Go to task')+'</button>');
  const canvas=dlg.querySelector('canvas'),ctx=canvas.getContext('2d'),picker=dlg.querySelector('select');
  const start=Math.min(...list.map(r=>r.start)),end=Math.max(...list.map(r=>r.end));
  const x=d=>1200*(d-start)/(end-start+1),h=480/list.length;
  for(const r of list)picker.add(new Option(r.wbs+'  '+r.task.name,r.task.id));
  picker.selectedIndex=Math.max(0,list.findIndex(r=>r.task.id===selected));
  function draw(){
    ctx.clearRect(0,0,1200,480);
    const i=picker.selectedIndex;
    ctx.fillStyle='#4c8eff33';ctx.fillRect(0,(i+.5)*h-Math.max(7,h/2),1200,Math.max(14,h));
    list.forEach((r,k)=>{
      ctx.fillStyle=k===i?'#e76e1f':r.summary?'#365886':'#5995de';
      ctx.fillRect(x(r.start),k*h,Math.max(4,x(r.end+1)-x(r.start)),Math.max(1,h*.78));
    });
    const r=list[i];
    dlg.querySelector('p').textContent=r?iso(start)+' — '+iso(end)+'  /  '+(i+1)+' of '+list.length+'  ·  '+iso(r.start)+' → '+iso(r.end):'No dated tasks';
  }
  picker.onchange=draw;
  const pick=e=>{
    const box=canvas.getBoundingClientRect();
    picker.selectedIndex=Math.max(0,Math.min(list.length-1,Math.floor((e.clientY-box.top)*list.length/box.height)));
    draw();
  };
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);pick(e)};
  canvas.onpointermove=e=>{if(canvas.hasPointerCapture(e.pointerId))pick(e)};
  dlg.querySelector('[data-go]').disabled=!list.length;
  dlg.querySelector('[data-go]').onclick=()=>{dlg.close();jump(picker.value)};
  dlg.onclose=()=>dlg.remove();draw();dlg.showModal();
}

export function fillHandle(grid,read,submit,notify){
  const grip=document.createElement('button');
  grip.type='button';grip.id='fill-grip';grip.title='Drag up or down to copy this value';
  grip.setAttribute('aria-label',grip.title);grip.hidden=true;
  grid.closest('.board-frame').append(grip);
  let cell,drag;
  function hide(){if(!drag)grip.hidden=true;}
  function show(target){
    if(drag)return;
    hide();
    cell=target.closest('[data-field]');
    if(!cell?.closest('.sheet-row')||cell.querySelector('input,select,textarea')||grid.inert)return;
    const key=cell.dataset.field,r=read().plan.index.get(cell.closest('.sheet-row').dataset.row);
    if(!r||r.summary||!['duration','progress','priority','owners','lead','estimate'].includes(key))return;
    const rect=cell.getBoundingClientRect(),frame=grip.parentElement.getBoundingClientRect();
    if(rect.left<frame.left||rect.right>frame.right||rect.top<frame.top||rect.bottom>frame.bottom||rect.width<20)return;
    if(!cell.contains(document.elementFromPoint(rect.right-4,rect.bottom-4)))return;
    grip.hidden=false;grip.style.left=(rect.right-frame.left)+'px';grip.style.top=(rect.bottom-frame.top)+'px';
  }
  grid.addEventListener('focusin',e=>show(e.target));
  grid.addEventListener('click',e=>{if(!e.shiftKey&&!e.ctrlKey&&!e.metaKey&&e.target.isConnected)show(e.target);else hide()});
  document.addEventListener('pointerdown',e=>{if(e.target!==grip)hide()},true);
  let pending;
  function reposition(){
    if(drag||!cell?.isConnected)return;
    hide();cancelAnimationFrame(pending);
    pending=requestAnimationFrame(()=>{if(cell?.isConnected&&cell===document.activeElement)show(cell)});
  }
  document.addEventListener('scroll',reposition,true);window.addEventListener('resize',reposition);
  new MutationObserver(hide).observe(grid,{childList:true,attributes:true,attributeFilter:['inert']});
  grip.onpointerdown=e=>{
    if(!cell?.isConnected||e.button!==0)return;
    e.preventDefault();e.stopPropagation();grip.setPointerCapture(e.pointerId);
    const state=read(),rows=[...grid.querySelectorAll('.sheet-row')],start=rows.indexOf(cell.closest('.sheet-row'));
    const key=cell.dataset.field,t=state.plan.index.get(rows[start].dataset.row).task;
    const value={duration:t.duration,progress:t.progress==null?'':Number((100*t.progress).toFixed(6)),priority:t.priority,owners:t.owners?.join(', '),lead:t.lead,estimate:t.estimatedHours}[key];
    drag={state,rows,key,value,start,end:start};
  };
  function clear(){grid.querySelectorAll('.fill-target').forEach(n=>n.classList.remove('fill-target'))}
  grip.onpointermove=e=>{
    if(!drag)return;
    const {rows,start,key}=drag;
    const end=rows.indexOf(document.elementFromPoint(cell.getBoundingClientRect().left+12,e.clientY)?.closest('.sheet-row'));
    if(end<0||drag.end===end)return;
    clear();drag.end=end;
    for(const r of rows.slice(Math.min(start,end),Math.max(start,end)+1))r.querySelector('[data-field="'+key+'"]')?.classList.add('fill-target');
  };
  function cancel(){drag=null;clear();hide()}
  grip.onpointercancel=grip.onlostpointercapture=cancel;
  document.addEventListener('keydown',e=>{if(drag&&e.key==='Escape'){e.stopImmediatePropagation();cancel()}},true);
  grip.onpointerup=()=>{
    if(!drag)return;
    const {state,rows,start,end,key,value}=drag;cancel();
    if(start===end||!cell.isConnected)return;
    const ids=rows.slice(Math.min(start,end),Math.max(start,end)+1).filter(n=>n!==rows[start]).map(n=>n.dataset.row);
    try{
      if(ids.some(id=>state.plan.index.get(id)?.summary))throw Error('Fill individual tasks within a phase.');
      if(key==='duration'&&value==null)throw Error('Enter a duration first.');
      submit(ids,[key],ids.map(()=>[String(value??'')]),state);
    }catch(err){notify(err.message,true)}
  };
}
