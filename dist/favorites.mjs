import {positionPopover} from './popover-layout.mjs';

const storageKey='grantt.tools.favorites.v1';

export function mountFavorites({menu,header,search,recent,groups,deskTabs,showDesk,thai,
  favoriteKeys,keywords,saveInfo,reset}){
  const tools=new Map();
  for(const {entries} of groups){
    for(const {node,original,alias} of entries){
      if(node===saveInfo||!node.matches('button'))continue;
      const key=favoriteKeys.get(node)||node.dataset.act||node.id||node.dataset.favoriteKey||'chart-colors';
      tools.set(key,{node,label:()=>node.textContent.trim(),terms:[original,alias].join(' '),run:()=>node.click()});
    }
  }
  for(const [key,name] of Object.entries(deskTabs)){
    if(key!=='overview')tools.set('page-'+key,{label:()=>name,terms:keywords[key],run:()=>showDesk(key)});
  }

  function button(text,action){
    const b=document.createElement('button');
    b.type='button';
    b.textContent=text;
    b.onclick=e=>{e.stopPropagation();action()};
    return b;
  }
  const toggle=button('',()=>editing()?close():edit());
  toggle.className='favorite-toggle';
  header.append(toggle);
  const strip=document.createElement('div');
  strip.className='favorite-strip';
  recent.before(strip);
  const editor=document.createElement('div');
  editor.className='favorite-editor';
  header.after(editor);
  const editing=()=>menu.classList.contains('editing-favorites');
  const tr=(en,th)=>thai()?th:en;
  let pins=[],available=[],temporary=false;

  function readPins(){
    if(!temporary){
      try{
        const data=JSON.parse(localStorage.getItem(storageKey));
        pins=Array.isArray(data)?[...new Set(data.filter(k=>tools.has(k)))]:[];
      }catch{pins=[]}
    }
  }

  const trigger=document.createElement('button');
  trigger.type='button';
  trigger.id='quick-favorites';
  trigger.className='button';
  trigger.innerHTML='<svg width="17" height="17" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" fill="currentColor" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.5l3 6.1 6.8 1-4.9 4.8 1.2 6.8-6.1-3.2-6.1 3.2 1.2-6.8-4.9-4.8 6.8-1z"/></svg>';
  document.querySelector('#schedule-options').before(trigger);
  const quick=document.createElement('div');
  quick.id='favorite-shortcuts';
  quick.popover='auto';
  quick.setAttribute('role','group');
  document.body.append(quick);
  trigger.popoverTargetElement=quick;
  trigger.setAttribute('aria-controls',quick.id);
  function visiblePins(){
    return pins.filter(key=>{
      const el=tools.get(key).node;
      return !el?.hidden&&!(el?.classList.contains('touch-edit-toggle')&&matchMedia('(pointer:fine) and (min-width:641px)').matches);
    });
  }
  function refresh(){
    readPins();
    trigger.hidden=!visiblePins().length;
    trigger.title=tr('Favorites','รายการโปรด');
    trigger.setAttribute('aria-label',trigger.title);
    quick.setAttribute('aria-label',trigger.title);
    if(quick.matches(':popover-open'))quick.hidePopover();
  }
  function place(){
    if(quick.matches(':popover-open')&&!positionPopover(quick,trigger,{minWidth:246,maxWidth:246,maxHeight:380}))quick.hidePopover();
  }
  quick.addEventListener('beforetoggle',event=>{
    if(event.newState!=='open')return;
    readPins();
    quick.replaceChildren();
    for(const key of visiblePins()){
      const item=tools.get(key);
      const b=button(item.label(),()=>{
        quick.hidePopover();
        item.run();
      });
      b.dataset.shortcut=key;
      b.disabled=!!item.node?.disabled;
      const pressed=item.node?.getAttribute('aria-pressed');
      if(pressed!=null)b.setAttribute('aria-pressed',pressed);
      quick.append(b);
    }
  });
  quick.addEventListener('toggle',place);
  trigger.closest('.commandbar').addEventListener('scroll',place,{passive:true});
  window.addEventListener('scroll',place,{passive:true});
  window.addEventListener('resize',refresh);
  window.addEventListener('storage',e=>{if(!e.key||e.key===storageKey)refresh()});
  new MutationObserver(refresh).observe(document.documentElement,{attributes:true,attributeFilter:['data-workspace-language']});
  menu.addEventListener('toggle',()=>{if(!menu.matches(':popover-open'))refresh()});
  refresh();

  function open(){
    readPins();
    available=[...tools.keys()].filter(key=>{
      const {node}=tools.get(key);
      return !node||(!node.hidden&&node.getClientRects().length);
    });
    editor.replaceChildren();
    toggle.setAttribute('aria-expanded','false');
    toggle.title=tr('Manage favorites','จัดการรายการโปรด');
    toggle.setAttribute('aria-label',toggle.title);
    toggle.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.5l3 6.1 6.8 1-4.9 4.8 1.2 6.8-6.1-3.2-6.1 3.2 1.2-6.8-4.9-4.8 6.8-1z"/></svg>';
    strip.replaceChildren();
    for(const key of pins){
      if(!available.includes(key))continue;
      const item=tools.get(key);
      const b=button(item.label(),()=>{
        if(item.node)item.run();
        else{menu.hidePopover();item.run()}
      });
      b.dataset.favorite=key;
      b.disabled=!!item.node?.disabled;
      const pressed=item.node?.getAttribute('aria-pressed');
      if(pressed!=null)b.setAttribute('aria-pressed',pressed);
      strip.append(b);
    }
    strip.hidden=!strip.childElementCount;
    if(!strip.hidden){
      const title=document.createElement('strong');
      title.textContent=tr('Favorites','รายการโปรด');
      strip.prepend(title);
    }
  }

  function edit(){
    reset();
    menu.classList.add('editing-favorites');
    toggle.setAttribute('aria-expanded','true');
    toggle.textContent=tr('Done','เสร็จ');
    toggle.title=toggle.textContent;
    toggle.setAttribute('aria-label',toggle.title);
    draw();
  }
  function close(){
    menu.classList.remove('editing-favorites');
    reset();
    open();
    toggle.focus({preventScroll:true});
  }
  function change(key,offset){
    const index=pins.indexOf(key);
    if(index<0)pins.push(key);
    else{
      pins.splice(index,1);
      if(offset){
        const visible=pins.filter(k=>available.includes(k));
        const position=pins.slice(0,index).filter(k=>available.includes(k)).length;
        const neighbor=visible[position+(offset<0?-1:0)];
        pins.splice(pins.indexOf(neighbor)+(offset>0?1:0),0,key);
      }
    }
    try{
      localStorage.setItem(storageKey,JSON.stringify(pins));
      temporary=false;
    }catch{temporary=true}
    refresh();
    draw();
    const row=[...editor.querySelectorAll('[data-pin]')].find(b=>b.dataset.pin===key);
    if(row){
      const move=offset&&row.parentNode.querySelector(offset<0?'.move-up':'.move-down');
      (move&&!move.disabled?move:row).focus({preventScroll:true});
      if(offset)row.scrollIntoView({block:'nearest'});
    }else search.focus({preventScroll:true});
  }
  function draw(){
    editor.replaceChildren();
    const words=search.value.trim().toLowerCase().split(/\s+/);
    const chosen=pins.filter(k=>available.includes(k));
    function heading(text){
      const h=document.createElement('div');
      h.className='tool-title';
      h.textContent=text;
      editor.append(h);
    }
    if(temporary)heading(tr('Storage unavailable. Changes last until reload.','บันทึกไม่ได้ รายการจะอยู่ถึงตอนรีเฟรช'));
    const sections=[
      [tr('Favorites','รายการโปรด'),chosen],
      [tr('Tools','เครื่องมือ'),available.filter(k=>!pins.includes(k)&&!k.startsWith('page-'))],
      [tr('Project desk','หน้าในโครงการ'),available.filter(k=>!pins.includes(k)&&k.startsWith('page-'))]
    ];
    for(const [title,keys] of sections){
      const box=document.createElement('div');
      box.className='pin-list';
      for(const key of keys){
        const item=tools.get(key),name=item.label();
        const label=(name+' '+(item.terms||'')).toLowerCase();
        if(!words.every(w=>label.includes(w)))continue;
        const row=document.createElement('div');
        const index=chosen.indexOf(key);
        const pin=button(name,()=>change(key,0));
        pin.dataset.pin=key;
        pin.setAttribute('aria-pressed',String(index>=0));
        pin.title=index>=0?tr('Remove from favorites','เอาออกจากรายการโปรด'):tr('Add to favorites','เพิ่มในรายการโปรด');
        row.append(pin);
        if(index>=0&&!words[0]){
          for(const offset of [-1,1]){
            const up=offset<0;
            const move=button(up?'↑':'↓',()=>change(key,offset));
            move.className=up?'move-up':'move-down';
            move.disabled=up?index===0:index===chosen.length-1;
            move.setAttribute('aria-label',(up?tr('Move up','เลื่อนขึ้น'):tr('Move down','เลื่อนลง'))+' '+name);
            row.append(move);
          }
        }
        box.append(row);
      }
      if(box.childElementCount){
        heading(title);
        if(keys===chosen)box.classList.add('pinned');
        editor.append(box);
      }
    }
    if(!editor.querySelector('[data-pin]'))heading(tr('No matching tools','ไม่พบเครื่องมือ'));
  }
  return {open,close,strip,editing,draw};
}
