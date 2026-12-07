const storage='schedule.note.offsets.v1';
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(v,hi));
const svgNS='http://www.w3.org/2000/svg';
export function mountFloatingNotes(board){
  let offsets=new Map(),drag=null,suppressClick=false;
  try{offsets=new Map(Object.entries(JSON.parse(localStorage.getItem(storage)||'{}')));}catch{}
  const connector=new WeakMap();
  const hit=target=>target.closest('.chart-notes .task-note');
  const read=note=>offsets.get(note.dataset.id)??{x:0,y:0};
  function save(note,shift){
    if(shift.x||shift.y)offsets.set(note.dataset.id,shift);
    else offsets.delete(note.dataset.id);
    try{localStorage.setItem(storage,JSON.stringify(Object.fromEntries(offsets)));}catch{}
  }
  function place(note,shift=read(note)){
    const layer=note.parentElement;
    const x=clamp(Number(note.dataset.x)+(Number(shift.x)||0),4,layer.clientWidth-note.offsetWidth-4);
    const y=clamp(Number(note.dataset.y)+(Number(shift.y)||0),2,layer.clientHeight-note.offsetHeight-2);
    note.style.left=x+'px';note.style.top=y+'px';
    const path=connector.get(note);
    if(!path)return;
    const toX=Number(note.dataset.anchorX),toY=Number(note.dataset.anchorY);
    const above=y+note.offsetHeight*.5<toY;
    const right=x+note.offsetWidth*.5<toX;
    const cornerX=x+(right?note.offsetWidth-12:12),cornerY=y+(above?note.offsetHeight+5:-5);
    note.dataset.tail=(above?'bottom':'top')+(right?'-right':'-left');
    path.setAttribute('d','M '+toX+' '+toY+' L '+cornerX+' '+cornerY);
  }
  board.addEventListener('pointerdown',e=>{
    const note=hit(e.target);
    if(!note||e.button!==0||drag)return;
    drag={id:e.pointerId,note,x:e.clientX,y:e.clientY,l:note.parentElement.getBoundingClientRect().left,t:board.scrollTop,left:note.offsetLeft,top:note.offsetTop,moved:false};
  });
  board.addEventListener('pointermove',e=>{
    if(!drag||e.pointerId!==drag.id||!drag.note.isConnected)return;
    const dx=e.clientX-drag.x+drag.l-drag.note.parentElement.getBoundingClientRect().left,dy=e.clientY-drag.y+board.scrollTop-drag.t;
    if(!drag.moved&&Math.hypot(dx,dy)<5)return;
    if(!drag.moved){drag.moved=true;drag.note.setPointerCapture(e.pointerId);drag.note.classList.add('moving');}
    place(drag.note,{x:drag.left+dx-Number(drag.note.dataset.x),y:drag.top+dy-Number(drag.note.dataset.y)});
  });
  function end(e){
    if(!drag||e.pointerId!==drag.id)return;
    const {note,moved}=drag;drag=null;
    if(!moved||!note.isConnected)return;
    note.classList.remove('moving');
    if(e.type==='pointercancel'){place(note);return;}
    save(note,{x:note.offsetLeft-Number(note.dataset.x),y:note.offsetTop-Number(note.dataset.y)});
    suppressClick=true;setTimeout(()=>suppressClick=false,0);
  }
  document.addEventListener('pointerup',end);
  document.addEventListener('pointercancel',end);
  board.addEventListener('click',e=>{
    if(suppressClick&&hit(e.target)){e.preventDefault();e.stopImmediatePropagation();}
  },true);
  board.addEventListener('keydown',e=>{
    const note=hit(e.target);
    if(!note||!e.altKey)return;
    const step=12,deltas={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]};
    if(e.key==='Home'){e.preventDefault();save(note,{x:0,y:0});place(note);return;}
    const delta=deltas[e.key];if(!delta)return;
    e.preventDefault();
    place(note,{x:note.offsetLeft+delta[0]-Number(note.dataset.x),y:note.offsetTop+delta[1]-Number(note.dataset.y)});
    save(note,{x:note.offsetLeft-Number(note.dataset.x),y:note.offsetTop-Number(note.dataset.y)});
  });
  return chart=>{
    const layer=chart?.querySelector('.chart-notes');if(!layer)return;
    const lines=layer.querySelector('svg');
    for(const note of layer.querySelectorAll('.task-note')){
      if(note.dataset.anchorX!==undefined){
        const path=document.createElementNS(svgNS,'path');
        lines.append(path);connector.set(note,path);
      }
      place(note);
    }
  };
}
