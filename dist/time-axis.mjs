const dayMs=86400000;
const labels=new Intl.DateTimeFormat('en-GB',{month:'short',timeZone:'UTC'});
export const ranges={Hours:2,Days:21,Weeks:84,Months:365,Quarters:730,Years:2191};
const units={Hours:1/24,Days:1,Weeks:7,Months:30.44,Quarters:91.31,Years:365.24};
export function dayWidth(scale,zoom,available,span,base){
  return Math.max(available/span,(scale==='Days'?base:scale==='Hours'?34:74)/units[scale])*zoom/100;
}
export function timeAxis(scale,origin,span,width,plan,today,fmt,holidays){
  const cells=[],groups=[],daily=scale==='Days',hourly=scale==='Hours';
  const todayX=today!=null&&today>=origin&&today<origin+span?(today-origin+.5)*width:null;
  const badge=todayX==null?'':'<span class="today-tag" style="left:'+Math.max(20,Math.min(span*width-20,todayX))+'px" title="'+fmt(today,'full')+'">Today</span>';
  for(let i=0;i<span*(hourly?24:1);i++){
    const offset=hourly?i/24:i,n=origin+Math.floor(offset),d=new Date(n*dayMs),year=d.getUTCFullYear(),month=d.getUTCMonth();
    const monthEnd=(daily||hourly)&&new Date((n+1)*dayMs).getUTCDate()===1;
    const weekDay=(d.getUTCDay()+6)%7,thursday=new Date((n+3-weekDay)*dayMs);
    const isoYear=thursday.getUTCFullYear(),week=1+Math.floor((+thursday-Date.UTC(isoYear,0,1))/(7*dayMs));
    let key,label,group;
    if(hourly){key=i;label=i%24;group=fmt(n,'full');}
    else if(scale==='Days'){key=n;label=d.getUTCDate();group=fmt(n,'month');}
    else if(scale==='Weeks'){key=n-weekDay;label='W'+week;group=String(isoYear);}
    else if(scale==='Months'){key=year*12+month;label=labels.format(d);group=String(year);}
    else if(scale==='Quarters'){key=year*4+Math.floor(month/3);label='Q'+(1+Math.floor(month/3));group=String(year);}
    else{key=year;label=year;group='Years';}
    const step=hourly?1/24:1,last=cells.at(-1);
    if(last?.key===key){last.length+=step;last.today||=n===today;}
    else cells.push({key,label,initial:daily?'SMTWTFS'[d.getUTCDay()]:'',length:step,n,today:n===today,off:(daily||hourly)&&plan.isOff(n),monthEnd:daily&&monthEnd});
    const g=groups.at(-1);if(g?.label===group)g.length+=step;else groups.push({label:group,length:step,monthEnd:hourly&&monthEnd});
  }
  const band=(c,cls,label)=>'<span class="'+cls+(c.off?' off':'')+(c.today?' today':'')+(c.monthEnd&&cls!=='column'?' month-end':'')+'" style="width:'+c.length*width+'px" title="'+(c.n==null?c.label:fmt(c.n,daily?'label':'full')+(holidays.get(c.n)?' · '+String(holidays.get(c.n)).replace(/[&<>"']/g,' '):''))+'">'+label+'</span>';
  const dayLabel=c=>daily?'<span class="day-number">'+c.label+'</span><span class="day-initial">'+c.initial+'</span>':c.label;
  return {header:'<div class="chart-head'+(daily?' with-weekdays':'')+'"><div class="months">'+groups.map(g=>band(g,'month',g.label)).join('')+'</div><div class="days">'+cells.map(c=>band(c,'day',dayLabel(c))).join('')+'</div>'+badge+'</div>',todayX,
    backdrop:'<div class="columns">'+cells.map(c=>band(c,'column','')).join('')+'</div>'};
}
export function mountDivider(board,handle,redraw){
  let saved=null,current=0,drag=null;
  try{const n=Number(localStorage.getItem('schedule.split.width'));if(n>0)saved=n;}catch{}
  const limit=n=>Math.round(Math.max(72,Math.min(n,board.clientWidth-80)));
  function set(value){saved=value;redraw();}
  function persist(){try{if(saved==null)localStorage.removeItem('schedule.split.width');else localStorage.setItem('schedule.split.width',String(saved));}catch{}}
  handle.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();handle.focus();drag={x:e.clientX,width:current};handle.setPointerCapture(e.pointerId);};
  handle.onpointermove=e=>{if(drag)set(limit(drag.width+e.clientX-drag.x));};
  handle.onlostpointercapture=()=>{drag=null;persist();};
  handle.ondblclick=()=>{set(null);persist();};
  handle.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight','Home','End','Enter'].includes(e.key))return;
    e.preventDefault();const step=e.shiftKey?50:10;
    set(e.key==='Enter'?null:limit(e.key==='Home'?0:e.key==='End'?board.clientWidth:current+(e.key==='ArrowRight'?step:-step)));persist();
  };
  return (natural,layout)=>{
    handle.hidden=layout!=='gantt';
    if(handle.hidden)return layout==='timeline'?0:natural;
    current=limit(saved??natural);
    handle.style.left=current+'px';handle.setAttribute('aria-valuenow',current);
    handle.setAttribute('aria-valuemin',72);handle.setAttribute('aria-valuemax',Math.max(72,board.clientWidth-80));
    return current;
  };
}

