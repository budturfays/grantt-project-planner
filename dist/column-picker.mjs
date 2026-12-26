import {rowForRead} from './sheet-window.mjs';
const definitions=[
 ['wbs','WBS',44],['task','Task',150],['start','Start',84],['end','End',84],
 ['milestone','Milestone',76],['progress','% Done',65],['duration','Cal. Days',80],['work','Work Days',86],
 ['mode','Start Mode',94],['dep','Predecessor',106],['lead','Lead',90],['priority','Priority',64],['owners','Assignees',122],
 ['float','Total Float',96],['estimate','Est. Hours',87],
 ['baseStart','Baseline Start',111],['baseEnd','Baseline Finish',114],['baseDays','Baseline Duration',126],['baseProgress','Baseline % Done',127],
 ['deltaStart','Δ Start',72],['deltaEnd','Δ Finish',76],['deltaDays','Δ Duration',92],['deltaProgress','Δ Progress',100]
];
const storage='newman-columns-v2';
export function mountColumns({button,dialog,render,getView}){
  let preferences={};try{
    const saved=JSON.parse(localStorage.getItem(storage));
    preferences=saved??JSON.parse(localStorage.getItem('newman-columns-v1'))??JSON.parse(localStorage.getItem('newman.schedule.display.v2')||'{}').columns??{};
    if(!saved)for(const k of ['gantt','list'])if(Array.isArray(preferences[k])){
      preferences[k]=preferences[k].map(f=>f==='deps'?'dep':f);
      if(k==='list')preferences[k].push('milestone');
    }
  }catch{}
  const measure=document.createElement('canvas').getContext('2d');
  measure.font='600 14px "Segoe UI",Tahoma,sans-serif';
  const pixels=value=>Math.ceil(measure.measureText(String(value??'')).width);
  function defaults(view){
    if(view==='list')return definitions.map(d=>d[0]).filter(id=>!id.startsWith('base')&&!id.startsWith('delta')&&id!=='estimate');
    return innerWidth<=800?['wbs','task','start','end']:['wbs','task','start','end','progress'];
  }
  function fields(view){
    const saved=preferences[view];
    const keys=Array.isArray(saved)?saved:defaults(view);
    const order=preferences[view+'Order']||[];
    const rank=id=>id==='wbs'?-2:id==='task'?-1:order.includes(id)?order.indexOf(id):100;
    return definitions.filter(([id])=>id==='task'||keys.includes(id)).sort(([a],[b])=>rank(a)-rank(b));
  }
  const freeze=document.createElement('select');
  freeze.setAttribute('aria-label','Freeze columns');
  freeze.innerHTML='<option value="auto">WBS + Task</option><option value="wbs">WBS</option><option value="none">None</option>';
  const label=document.createElement('label');
  label.className='field column-preset';label.append('Freeze in Split ',freeze);
  dialog.querySelector('.field-options').before(label);
  const pin=()=>preferences[getView()+'Freeze']||'auto';
  freeze.onchange=e=>{e.stopPropagation();preferences[getView()+'Freeze']=freeze.value;save();};
  function refresh(){
    freeze.value=pin();
    const view=getView(),active=new Set(fields(view).map(f=>f[0]));
    dialog.querySelector('p').textContent='เลือกคอลัมน์สำหรับ '+(view==='gantt'?'Gantt':'Task List')+' ระบบจะจำมุมมองนี้บนอุปกรณ์ของคุณ';
    dialog.querySelector('.field-options').innerHTML=definitions.map(([id,label])=>'<label><input type="checkbox" value="'+id+'" '+(active.has(id)?'checked ':'')+(id==='task'?'disabled':'')+'>'+label+'</label>').join('');
  }
  const save=()=>{try{localStorage.setItem(storage,JSON.stringify(preferences));}catch{}render();refresh();};
  button.onclick=()=>{refresh();dialog.showModal();};
  dialog.onchange=ev=>{if(!ev.target.matches('.field-options input'))return;preferences[getView()]=[...dialog.querySelectorAll('input:checked')].map(c=>c.value);save();};
  const presets={Planning:['wbs','task','start','end','milestone','duration','dep','float'],Progress:['wbs','task','start','end','milestone','progress','lead'],Compare:['wbs','task','start','end','progress','baseStart','baseEnd','deltaStart','deltaEnd','deltaProgress']};
  dialog.querySelector('[data-presets]').onchange=ev=>{
    const preset=presets[ev.target.value],view=getView();
    if(preset){preferences[view]=view==='list'?preset:preset.filter(key=>key!=='milestone');save();ev.target.value='';}
  };
  dialog.querySelector('[data-reset]').onclick=()=>{
    for(const suffix of ['','Order','Freeze','Fit'])delete preferences[getView()+suffix];
    save();
  };
  function size(rows,view,grid,board,depValue,compactMobile=false){
    const visible=fields(view), widths=new Map(visible.map(([id,,min])=>[id,min]));
    const widest=(fn)=>rows.reduce((max,r)=>Math.max(max,fn(r)),0);
    if(widths.has('wbs'))widths.set('wbs',Math.max(42,widest(r=>pixels(r.wbs)+14)));
    if(widths.has('lead'))widths.set('lead',Math.min(220,Math.max(80,widest(r=>pixels(r.task.lead)+18))));
    if(widths.has('dep'))widths.set('dep',Math.min(220,Math.max(106,widest(r=>pixels(depValue(r))+20))));
    const fixed=[...widths].reduce((sum,[key,width])=>sum+(key==='task'?0:width),0);
    const target=widest(r=>pixels(r.task.name)+Math.min(60,(r.level-1)*12)+61+(r.issues.length?20:0));
    const max=view==='list'?620:Math.max(136,Math.floor(board.clientWidth*(innerWidth<600?.57:.64))-fixed);
    widths.set('task',Math.min(max,Math.max(140,target)));
    if(compactMobile){
      const compactWidths={wbs:Math.max(36,widest(r=>pixels(r.wbs)+9)),start:54,end:54,progress:54,
        duration:68,work:74,dep:90,lead:100,priority:56,milestone:70};
      for(const [key,value] of Object.entries(compactWidths))if(widths.has(key))widths.set(key,value);
      const dates=(widths.get('start')??0)+(widths.get('end')??0);
      const available=board.clientWidth-(widths.get('wbs')??0)-dates-2;
      widths.set('task',Math.max(140,Math.min(available,Math.max(194,target))));
    }
    const fit=preferences[view+'Fit']||{};
    for(const key of widths.keys())if(fit[key])widths.set(key,fit[key]);
    const spec=[...widths.values()],width=spec.reduce((a,b)=>a+b,0);
    grid.style.setProperty('--fields',spec.map(n=>n+'px').join(' '));
    grid.style.setProperty('--list-fields',spec.map(n=>n+'px').join(' '));
    grid.style.setProperty('--left',width+'px');board.classList.toggle('unpin',width>board.clientWidth*.74);
    return width;
  }
  function setFields(view,keys){
    preferences[view]=definitions.filter(([key])=>key==='task'||keys.includes(key)).map(([key])=>key);
    try {localStorage.setItem(storage,JSON.stringify(preferences));}catch{}
  }
  const fittedTask=()=>!!preferences[getView()+'Fit']?.task;
  function bind(grid){
    let source;
    const locked=id=>id==='wbs'||id==='task';
    for(const cell of grid.querySelectorAll('.sheet-head [data-column]')){
      const key=cell.dataset.column;
      cell.title='Double-click to fit width'+(locked(key)?'':' · Drag to reorder');
      const handle=document.createElement('i');
      handle.className='column-edge';handle.draggable=false;
      cell.append(handle);
      handle.onpointerdown=e=>{
        if(e.button!==0)return;
        e.stopPropagation();e.preventDefault();
        handle.setPointerCapture(e.pointerId);
        const x=e.clientX,initial=cell.getBoundingClientRect().width;
        handle.onpointermove=ev=>handle.style.transform='translateX('+(ev.clientX-x)+'px)';
        handle.onpointercancel=()=>{handle.style.transform='';handle.onpointermove=null};
        handle.onpointerup=ev=>{
          handle.onpointercancel();
          if(Math.abs(ev.clientX-x)<4)return;
          const fit=preferences[getView()+'Fit']??={};
          fit[key]=Math.round(Math.max(key==='task'?115:40,Math.min(900,initial+ev.clientX-x)));
          save();
        };
      };
      cell.ondblclick=e=>{
        e.preventDefault();
        const fit=preferences[getView()+'Fit']??={};
        let width=40;
        const elements=[...grid.querySelectorAll('.sheet-row')].map(row=>rowForRead(row).querySelector('[data-field="'+key+'"]')).filter(Boolean);
        for(const el of [cell,...elements]){
          const indent=key==='task'?parseFloat(el.style.getPropertyValue('--indent'))||0:0;
          width=Math.max(width,pixels(el.textContent.trim())+24+(key==='task'?indent+56:0));
        }
        fit[key]=Math.min(900,width);save();
      };
      if(locked(key))continue;
      cell.draggable=true;
      cell.ondragstart=e=>{source=key;e.dataTransfer.effectAllowed='move';};
      cell.ondragend=()=>{source=null;};
      cell.ondragover=e=>{if(source)e.preventDefault();};
      cell.ondrop=e=>{
        if(!source||source===key)return;
        e.preventDefault();
        const ids=fields(getView()).map(([id])=>id);
        const dest=ids.indexOf(key);
        ids.splice(ids.indexOf(source),1);ids.splice(dest,0,source);
        preferences[getView()+'Order']=ids;source=null;save();
      };
    }
  }
  const layout=view=>structuredClone({order:preferences[view+'Order']||[],fit:preferences[view+'Fit']||{},freeze:preferences[view+'Freeze']||'auto'});
  function restoreLayout(view,data){
    preferences[view+'Order']=Array.isArray(data.order)?data.order:[];
    preferences[view+'Fit']=Object.fromEntries(Object.entries(data.fit||{}).filter(([,width])=>Number.isFinite(width)&&width>=40&&width<=900));
    preferences[view+'Freeze']=['auto','wbs','none'].includes(data.freeze)?data.freeze:'auto';
  }
  return {fields,size,setFields,available:()=>definitions,bind,pin,fittedTask,layout,restoreLayout};
}
