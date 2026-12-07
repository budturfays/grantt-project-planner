import {positionPopover} from './popover-layout.mjs';

export function bindPredecessorPicker(input,rows,taskId){
  if(!input)return;
  const list=document.createElement('div');
  list.className='predecessor-options';list.popover='manual';
  list.setAttribute('role','listbox');
  list.setAttribute('aria-label','Predecessor suggestions');
  list.id='predecessor-'+crypto.randomUUID();
  input.setAttribute('aria-controls',list.id);
  input.setAttribute('role','combobox');
  input.setAttribute('aria-autocomplete','list');
  input.setAttribute('aria-expanded','false');
  input.after(list);
  let matches=[],active=-1,tracking;
  function place(){
    if(!positionPopover(list,input,{maxWidth:350,minWidth:220,maxHeight:225}))close();
  }
  function close(){
    tracking?.abort();tracking=null;
    if(list.matches(':popover-open'))list.hidePopover();
    input.setAttribute('aria-expanded','false');
    input.removeAttribute('aria-activedescendant');active=-1;
  }
  function select(index){
    const row=matches[index];
    if(!row)return;
    const comma=Math.max(input.value.lastIndexOf(','),input.value.lastIndexOf(';'));
    const tail=input.value.slice(comma+1).trim();
    const suffix=tail.match(/(?:FS|SS|FF|SF)(?:\s*[+−-]\s*\d*\s*(?:wd|cd)?)?$|[+−-]\s*\d+$/i)?.[0]??'';
    input.value=input.value.slice(0,comma+1)+(comma<0?'':' ')+row.wbs+suffix.toUpperCase();
    close();input.dispatchEvent(new Event('input',{bubbles:true}));
  }
  function highlight(index){
    active=index;
    [...list.children].forEach((node,i)=>node.setAttribute('aria-selected',String(i===active)));
    const option=list.children[active];
    if(option){
      input.setAttribute('aria-activedescendant',option.id);
      option.scrollIntoView({block:'nearest'});
    }
  }
  function suggest(){
    const tail=input.value.split(/[,;]/).at(-1).trim();
    if(/^\d+(?:\.\d+)*(?:\s*(?:FS|SS|FF|SF)|\s*[+−-]\s*\d)/i.test(tail)){close();return;}
    const query=tail.toLocaleLowerCase();
    if(!query){close();return;}
    matches=rows().filter(row=>row.task.id!==taskId&&(row.wbs.startsWith(query)||row.task.name.toLocaleLowerCase().includes(query))).slice(0,8);
    if(!matches.length){close();return;}
    list.replaceChildren(...matches.map((row,index)=>{
      const option=document.createElement('button'),wbs=document.createElement('strong');
      option.type='button';option.id=list.id+'-'+index;option.tabIndex=-1;
      option.setAttribute('role','option');option.setAttribute('aria-selected','false');
      wbs.textContent=row.wbs;
      option.append(wbs,document.createTextNode(row.task.name));
      option.addEventListener('pointerdown',event=>event.preventDefault());
      option.onclick=event=>{event.stopPropagation();select(index);};
      return option;
    }));
    if(!list.matches(':popover-open'))list.showPopover();
    input.setAttribute('aria-expanded','true');active=-1;
    if(!tracking){
      tracking=new AbortController();
      const {signal}=tracking;
      window.addEventListener('resize',place,{signal});
      window.addEventListener('scroll',event=>{if(event.target!==list)place();},{capture:true,signal});
      window.visualViewport?.addEventListener('resize',place,{signal});
      window.visualViewport?.addEventListener('scroll',place,{signal});
      input.closest('dialog')?.addEventListener('close',close,{signal});
    }
    place();
  }
  let choosing=false;
  input.addEventListener('input',()=>{
    if(choosing){choosing=false;return;}
    suggest();
  });
  input.addEventListener('blur',close);
  list.addEventListener('toggle',event=>{if(event.newState==='closed')close();});
  input.addEventListener('keydown',event=>{
    if(!list.matches(':popover-open'))return;
    if(event.key==='Escape'||['ArrowDown','ArrowUp'].includes(event.key)||(event.key==='Enter'&&active>=0)){
      event.preventDefault();event.stopImmediatePropagation();
      if(event.key==='Escape')close();
      else if(event.key==='Enter'){choosing=true;select(active);}
      else highlight(active<0?(event.key==='ArrowDown'?0:matches.length-1):(active+matches.length+(event.key==='ArrowDown'?1:-1))%matches.length);
    }
  });
  list.addEventListener('click',()=>{choosing=true;},{capture:true});
}
