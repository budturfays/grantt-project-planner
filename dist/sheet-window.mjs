// Keep row landmarks for selection, keyboard navigation and scroll position.
// Only the visible range, overscan and the focused row need live cell controls.
const entries=new WeakMap();
export function ensureCells(node){
  const e=entries.get(node);
  if(e&&!node.firstChild)node.innerHTML=e.html;
  return node;
}
export function rowForRead(node){
  const e=entries.get(node);
  if(!e||node.firstChild)return node;
  const temp=document.createElement('div');
  temp.innerHTML=e.html;
  return temp;
}
export function mountSheetWindow(board,grid){
  let body,items=[],cache=new Map(),layout='',active=new Set(),frame=0;
  function update(){
    frame=0;
    if(!items.length||!body?.isConnected)return;
    const y=board.getBoundingClientRect().top-body.getBoundingClientRect().top;
    const pad=Math.max(300,board.clientHeight*.7);
    const next=new Set();
    for(const item of items){
      if(item.top>y+board.clientHeight+pad)break;
      if(item.bottom>=y-pad)next.add(item);
    }
    for(const item of active){
      if(next.has(item))continue;
      if(item.node.contains(document.activeElement)||item.node.querySelector('.cell-input,textarea,select')){
        next.add(item);continue;
      }
      item.node.replaceChildren();
    }
    for(const item of next)ensureCells(item.node);
    active=next;
  }
  function queue(){if(items.length&&!frame)frame=requestAnimationFrame(update)}
  board.addEventListener('scroll',queue,{passive:true});
  new ResizeObserver(queue).observe(board);
  grid.addEventListener('focusin',ev=>{
    const node=ev.target.closest('.sheet-row'),item=entries.get(node);
    if(item){ensureCells(node);active.add(item);queue()}
  },true);
  document.fonts?.addEventListener('loadingdone',()=>cache.clear());
  function start(key){
    cancelAnimationFrame(frame);frame=0;items=[];active.clear();
    if(key!==layout)cache.clear();
    layout=key;
    return (row,markup)=>{
      const id=row.task.id,at=markup.indexOf('>')+1;
      const html=markup.slice(at,-6),old=cache.get(id);
      const hit=old?.markup===markup;
      items.push({id,markup,html,size:hit?old.size:null});
      return hit?markup.slice(0,at)+'</div>':markup;
    };
  }
  function connect(){
    body=grid.querySelector('.sheet-body');
    const nodes=body.querySelectorAll('.sheet-row');
    let top=0;
    cache=new Map();
    items.forEach((item,i)=>{
      const node=nodes[i];item.node=node;
      if(!item.size){
        const full=node.getBoundingClientRect().height;
        const extra=['.row-add-actions','.sheet-note-lane'].reduce((n,k)=>n+(node.querySelector(k)?.getBoundingClientRect().height??0),0);
        item.size={full,task:full-extra};
      }
      if(item.size.full)cache.set(item.id,{markup:item.markup,size:item.size});
      item.top=top;top+=item.size.full;item.bottom=top;
      entries.set(node,item);
      if(node.firstChild)active.add(item);
    });
    for(const item of items)item.node.style.setProperty('--measured-row',item.size.full+'px');
  }
  function selection(old,next){
    if(!items.length)return;
    for(const node of [old,next]){
      const item=entries.get(node);
      if(!item)continue;
      active.add(item);ensureCells(node);
      node.style.contentVisibility='visible';
      node.style.height='auto';
      const full=node.getBoundingClientRect().height;
      const extra=['.row-add-actions','.sheet-note-lane'].reduce((n,k)=>n+(node.querySelector(k)?.getBoundingClientRect().height??0),0);
      item.size={full,task:full-extra};
      node.style.setProperty('--measured-row',full+'px');
      node.style.removeProperty('height');node.style.removeProperty('content-visibility');
    }
    let top=0;
    for(const item of items){item.top=top;top+=item.size.full;item.bottom=top}
    queue();
  }
  return {selection,start,connect,update,sizes:()=>items.length?items.map(item=>item.size):null};
}
