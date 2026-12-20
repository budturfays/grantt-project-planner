const buttonFor=(el,sel)=>el instanceof Element?el.closest(sel):null;

export function mountGanttGestures({grid,board,lookup,group,applyDates,connect,describe,notify}){
  let gesture=null,source=null,ignoreClick=false;
  function choose(id){
    source=id;
    board.classList.toggle('linking-bars',!!source);
  }
  function linkTo(id){
    if(!source){notify('เลือกจุด Finish ของงานต้นทางก่อน',true);return;}
    if(connect(source,id))choose(null);
  }
  function begin(event){
    if(event.button!==0||gesture)return;
    if(event.pointerType==='touch'&&!board.classList.contains('touch-edit'))return;
    const hit=buttonFor(event.target,'[data-bar-control],.bar[data-id]');
    if(!hit)return;
    const row=lookup(hit.dataset.id);
    if(!row||row.summary)return;
    const chart=hit.closest('.chart-body'),bar=hit.closest('.chart-row').querySelector('.bar');
    const kind=hit.dataset.barControl||'move';
    if(kind==='link-start')return;
    gesture={id:row.task.id,kind,chart,bar,row,x:event.clientX,y:event.clientY,pointer:event.pointerId,scroll:board.scrollLeft,delta:0,moved:false};
  }
  let frame=0,pending;
  function queue(event){
    if(!gesture||event.pointerId!==gesture.pointer)return;
    if(event.cancelable&&Math.hypot(event.clientX-gesture.x,event.clientY-gesture.y)>=5)event.preventDefault();
    pending=event;
    if(!frame)frame=requestAnimationFrame(()=>{frame=0;const latest=pending;pending=null;preview(latest)});
  }
  function preview(event){
    const g=gesture;
    if(!g||g.pointer!==event.pointerId||!g.chart.isConnected)return;
    const dx=event.clientX-g.x+board.scrollLeft-g.scroll;
    if(!g.moved&&Math.hypot(dx,event.clientY-g.y)<5)return;
    g.moved=true;
    if(!g.ghost){
      const el=document.createElement('div');el.className='bar-gesture-preview';
      el.style.cssText='top:0;left:0;will-change:transform';
      el.setAttribute('aria-hidden','true');document.body.append(el);g.ghost=el;
      board.classList.add('dragging-bar');
    }
    const x=Math.max(8,Math.min(innerWidth-(g.ghostWidth||155),event.clientX+12));
    g.ghost.style.transform='translate3d('+x+'px,'+Math.max(5,event.clientY-48)+'px,0)';
    if(g.kind==='link-end'){
      choose(g.id);g.ghost.textContent='Finish → Start';return;
    }
    const dayPixels=parseFloat(grid.style.getPropertyValue('--day'));
    let delta=Math.round(dx/dayPixels);
    if(g.kind==='resize-start')delta=Math.max((g.row.duration??1)-36500,Math.min(delta,g.row.end-g.row.start));
    if(g.kind==='resize-end')delta=Math.min(36500-(g.row.duration??1),Math.max(delta,g.row.start-g.row.end));
    if(g.kind==='move'&&!g.peers){
      const ids=new Set(group(g.id));
      g.peers=ids.size?[...g.chart.querySelectorAll('.bar[data-id]')].filter(el=>el!==g.bar&&ids.has(el.dataset.id)).map(el=>[el,el.style.translate]):[];
    }
    const changed=g.delta!==delta;
    if(changed)for(const [el] of g.peers??[])el.style.translate=delta*dayPixels+'px 0';
    g.delta=delta;
    const startShift=g.kind==='resize-end'?0:delta,endShift=g.kind==='resize-start'?0:delta;
    if(!g.original){
      g.original={translate:g.bar.style.translate,willChange:g.bar.style.willChange,left:g.bar.style.left,width:g.bar.style.width};
      if(g.kind==='move')g.bar.style.willChange='translate';
      g.bar.closest('.chart-row').classList.add('bar-under-edit');
    }
    if(!changed&&g.ghost.textContent)return;
    if(g.kind==='move')g.bar.style.translate=delta*dayPixels+'px 0';
    else {
    g.bar.style.left=(parseFloat(g.original.left)+startShift*dayPixels)+'px';
    g.bar.style.width=Math.max(2,parseFloat(g.original.width)+(endShift-startShift)*dayPixels)+'px';
    }
    if(changed||!g.ghost.textContent)g.ghost.textContent=describe(g.row.start+startShift,g.row.end+endShift,g.row,g.kind,delta);
    g.ghostWidth=g.ghost.offsetWidth+8;

  }
  function finish(event){
    const g=gesture;
    if(!g||event&&g.pointer!==event.pointerId)return;
    if(frame){cancelAnimationFrame(frame);frame=0}
    if(event?.type==='pointerup'&&(pending||g.moved))preview(event);
    pending=null;
    gesture=null;board.classList.remove('dragging-bar');g.ghost?.remove();
    for(const [el,old] of g.peers??[])el.style.translate=old;
    if(g.original){Object.assign(g.bar.style,g.original);g.bar.closest('.chart-row')?.classList.remove('bar-under-edit');}
    if(!event||event.type!=='pointerup'||!g.moved||!g.chart.isConnected)return;
    ignoreClick=true;setTimeout(()=>ignoreClick=false,0);
    if(g.kind==='link-end'){
      const hit=document.elementFromPoint(event.clientX,event.clientY);
      const dest=buttonFor(hit,'[data-bar-control="link-start"],.bar[data-id]');
      if(dest)linkTo(dest.dataset.id);
    }else if(g.delta)applyDates(g.id,g.kind,g.delta);
  }
  grid.addEventListener('pointerdown',begin);
  document.addEventListener('pointermove',queue,{passive:false});
  document.addEventListener('pointerup',finish);
  document.addEventListener('pointercancel',finish);
  grid.addEventListener('click',event=>{
    if(ignoreClick){event.preventDefault();event.stopImmediatePropagation();return;}
    const hit=buttonFor(event.target,'[data-bar-control],.bar[data-id]');
    if(!hit)return;
    const kind=hit.dataset.barControl;
    if(!kind&&!source)return;
    event.preventDefault();event.stopImmediatePropagation();
    if(kind==='link-end'){
      const same=source===hit.dataset.id;choose(same?null:hit.dataset.id);
      if(!same)notify('เลือกจุด Start หรือคลิกแถบของงานถัดไป');
    }else if(kind==='link-start'||!kind)linkTo(hit.dataset.id);
  },true);
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&(source||gesture)){finish();choose(null);event.preventDefault();event.stopImmediatePropagation();}
  },true);
}
