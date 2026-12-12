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
    return definitions.filter(([id])=>id==='task'||keys.includes(id));
  }
  function refresh(){
    const view=getView(),active=new Set(fields(view).map(f=>f[0]));
    dialog.querySelector('p').textContent='เลือกคอลัมน์สำหรับ '+(view==='gantt'?'Gantt':'Task List')+' ระบบจะจำมุมมองนี้บนอุปกรณ์ของคุณ';
    dialog.querySelector('.field-options').innerHTML=definitions.map(([id,label])=>'<label><input type="checkbox" value="'+id+'" '+(active.has(id)?'checked ':'')+(id==='task'?'disabled':'')+'>'+label+'</label>').join('');
  }
  const save=()=>{try{localStorage.setItem(storage,JSON.stringify(preferences));}catch{}render();refresh();};
  button.onclick=()=>{refresh();dialog.showModal();};
  dialog.onchange=()=>{preferences[getView()]=[...dialog.querySelectorAll('input:checked')].map(c=>c.value);save();};
  const presets={Planning:['wbs','task','start','end','milestone','duration','dep','float'],Progress:['wbs','task','start','end','milestone','progress','lead'],Compare:['wbs','task','start','end','progress','baseStart','baseEnd','deltaStart','deltaEnd','deltaProgress']};
  dialog.querySelector('[data-presets]').onchange=ev=>{
    const preset=presets[ev.target.value],view=getView();
    if(preset){preferences[view]=view==='list'?preset:preset.filter(key=>key!=='milestone');save();ev.target.value='';}
  };
  dialog.querySelector('[data-reset]').onclick=()=>{delete preferences[getView()];save();};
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
  return {fields,size,setFields,available:()=>definitions};
}
