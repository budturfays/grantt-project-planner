const pc=x=>Number.isFinite(x)?(x*100).toFixed(1)+'%':'—';
const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));
export function overlaySVG({profile,series,origin,span,width,height,baseProfile}){
  if(!profile.total||height<40)return '';
  const top=18,bottom=height-18,w=span*width;
  const scaleX=w-8;
  const levels=[0,.5,1];
  const x=d=>(d-origin+.5)*width,y=f=>top+(1-clamp(f,0,1))*(bottom-top);
  const samples=Math.min(span+1,900);
  const pathFor=prof=>Array.from({length:samples+1},(_,i)=>{
    const d=origin-1+Math.round(i*(span+1)/samples);
    return (i?'L':'M')+x(d).toFixed(1)+' '+y(prof.planned(d)).toFixed(1);
  }).join('');
  // Keep one measurement beyond each viewport edge so the observed trend clips at the right dates.
  const points=series.points, inside=points.filter(p=>p.date>=origin&&p.date<origin+span);
  const prior=points.filter(p=>p.date<origin).at(-1),after=points.find(p=>p.date>=origin+span);
  const observed=[...(prior?[prior]:[]),...inside,...(after?[after]:[])];
  const actual=observed.map((p,i)=>(i?'L':'M')+x(p.date).toFixed(1)+' '+y(p.value).toFixed(1)).join('');
  const base=baseProfile?.total?'<path class="baseline-curve" d="'+pathFor(baseProfile)+'"/>':'';
  return '<svg class="schedule-curve" width="'+w+'" height="'+height+'" viewBox="0 0 '+w+' '+height+'" aria-hidden="true">'+
    levels.map(v=>'<line class="curve-rule" x2="'+w+'" y1="'+y(v)+'" y2="'+y(v)+'"/>').join('')+
    base+'<path class="curve-shadow" d="'+pathFor(profile)+'"/><path class="planned-trace" d="'+pathFor(profile)+'"/>'+
    (actual?'<path class="actual-trace" d="'+actual+'"/>':'')+
    inside.map(p=>'<circle class="actual-pin" cx="'+x(p.date)+'" cy="'+y(p.value)+'" r="4.5"/>').join('')+
    '<g class="curve-scale-labels" data-export-x="'+scaleX+'" transform="translate('+scaleX+' 0)">'+
    levels.map(v=>'<text text-anchor="end" y="'+(y(v)+(v===1?12:-4))+'">'+v*100+'%</text>').join('')+'</g>'+
    '</svg>';
}
export function bindOverlay({board,grid,origin,span,profile,series,fmt}){
  const svg=grid.querySelector('.schedule-curve'),out=document.querySelector('#overlay-inspect');
  const dateInput=document.querySelector('#overlay-date');dateInput.hidden=!svg;
  if(!svg){out.hidden=true;board.onpointermove=null;board.onscroll=null;return;}
  const chart=svg.closest('.chart-body'),width=svg.width.baseVal.value/span;
  const scaleLabels=svg.querySelector('.curve-scale-labels'),scaleX=Number(scaleLabels.dataset.exportX);
  const cursor=document.createElement('span');
  cursor.className='inspect-cursor';cursor.hidden=true;cursor.setAttribute('aria-hidden','true');
  chart.append(cursor);
  const points=new Map(series.points.map(p=>[p.date,p.value]));
  const iso=d=>new Date(d*86400000).toISOString().slice(0,10);
  dateInput.min=iso(origin);dateInput.max=iso(origin+span-1);
  const report=(day,show=false)=>{
    dateInput.value=iso(day);
    out.textContent=fmt(day)+'  ·  Plan '+pc(profile.planned(day))+'  ·  Actual '+pc(points.get(day));
    if(show){
      dateInput.dataset.inspected='true';
      cursor.style.left=((day-origin+.5)*width)+'px';cursor.hidden=false;
    }
  };
  const follow=()=>{
    svg.style.top=clamp(board.scrollTop,0,Math.max(0,chart.offsetHeight-svg.height.baseVal.value))+'px';
    const visibleRight=board.getBoundingClientRect().left+board.clientLeft+board.clientWidth;
    const labelX=clamp(visibleRight-chart.getBoundingClientRect().left-8,0,scaleX);
    scaleLabels.setAttribute('transform','translate('+labelX+' 0)');
  };
  const previous=dateInput.dataset.inspected&&dateInput.valueAsNumber/86400000;
  out.hidden=false;
  const within=Number.isFinite(previous)&&previous>=origin&&previous<origin+span;
  report(within?previous:clamp(series.points.at(-1)?.date??origin,origin,origin+span-1),within);
  if(!within)delete dateInput.dataset.inspected;
  follow();board.onscroll=follow;
  dateInput.onchange=()=>{
    if(Number.isFinite(dateInput.valueAsNumber))report(clamp(dateInput.valueAsNumber/86400000,origin,origin+span-1),true);
  };
  board.onpointermove=event=>{
    if(!event.target.closest('.chart-body,.chart-head'))return;
    const i=clamp(Math.floor((event.clientX-chart.getBoundingClientRect().left)/width),0,span-1);
    report(origin+i,true);
  };
}
