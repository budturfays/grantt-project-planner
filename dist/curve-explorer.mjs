export function phaseProfiles(rows,makeProfile) {
  const groups=new Map();
  for(const row of rows){
    let root=row;
    while(root.parent)root=root.parent;
    if(!root.summary)continue;
    if(!groups.has(root.task.id))groups.set(root.task.id,{root,rows:[]});
    groups.get(root.task.id).rows.push(row);
  }
  for(const group of groups.values())group.profile=makeProfile(group.rows);
  return groups;
}
export function taskBreakdown(rows,profile,date,esc,phaseColor){
  const tasks=rows.filter(r=>!r.summary&&r.start!=null&&r.end!=null&&r.duration>0);
  if(!tasks.length)return '<p class="analysis-note">ยังไม่มีงานย่อยที่มีระยะเวลาสำหรับคำนวณน้ำหนัก</p>';
  const pct=n=>Number.isFinite(n)?(100*n).toFixed(1)+'%':'—';
  const tr=tasks.map(r=>{
    const planned=Math.min(1,Math.max(0,(date-r.start+1)/r.duration));
    return '<tr class="breakdown-row" style="--phase-color:'+phaseColor(r)+'"><td>'+esc(r.wbs)+'</td><th scope="row">'+esc(r.task.name)+'</th><td>'+r.duration+'</td><td>'+pct(r.duration/profile.total)+'</td><td>'+pct(planned)+'</td><td>'+pct(r.progress)+'</td></tr>';
  }).join('');
  return '<table><thead><tr>'+['WBS','Task','Cal. Days','Weight','Planned','Current % Done'].map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+tr+'</tbody></table>';
}
export function bindInspector(profile,series,status,fmt,setStatus){
  const panel=document.querySelector('#curve-inspector'),svg=document.querySelector('#curve-details .curve-graphic');
  panel.hidden=!svg;if(!svg)return;
  const slider=panel.querySelector('#inspect-date'),label=panel.querySelector('#inspect-label'),readout=panel.querySelector('#inspect-values');
  const dates=series.points.map(p=>p.date);
  const begin=Math.min(profile.start,...dates),end=Math.max(profile.end,...dates);
  const points=new Map(series.points.map(p=>[p.date,p]));
  const box=svg.viewBox.baseVal,left=34,right=box.width-12,top=9,bottom=box.height-24;
  const make=name=>document.createElementNS(svg.namespaceURI,name);
  const cursor=make('g'),line=make('line'),dot=make('circle');
  cursor.setAttribute('class','inspect-cross');line.setAttribute('y1',top);line.setAttribute('y2',bottom);
  dot.setAttribute('r',4);cursor.append(line,dot);svg.append(cursor);
  slider.min=begin;slider.max=end;
  const percent=n=>(n*100).toFixed(1)+'%';
  function inspect(input){
    const date=Math.round(Math.max(begin,Math.min(end,input))),plan=profile.planned(date),point=points.get(date);
    const x=left+(right-left)*(date-begin)/Math.max(1,end-begin);
    line.setAttribute('x1',x);line.setAttribute('x2',x);dot.setAttribute('cx',x);dot.setAttribute('cy',bottom-(bottom-top)*plan);
    slider.value=date;slider.setAttribute('aria-valuetext',fmt(date,'full'));label.textContent=fmt(date,'full');
    const variance=point?(point.value-plan)*100:null;
    const daily=plan-profile.planned(date-1);
    const entries=[['Planned',percent(plan)],['Daily Plan','+'+(daily*100).toFixed(1)+' pp'],['Actual',point?percent(point.value):'ยังไม่มีผลรายวัน'],['Variance',variance==null?'—':(variance>0?'+':'')+variance.toFixed(1)+' pp']];
    readout.innerHTML=entries.map(([key,value])=>'<div><span>'+key+'</span><strong>'+value+'</strong></div>').join('');
  }
  function dateAt(event){
    const matrix=svg.getScreenCTM();
    if(!matrix)return;
    const local=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
    inspect(begin+(end-begin)*(local.x-left)/(right-left));
  }
  svg.onpointermove=e=>{if(e.pointerType!=='touch'||e.buttons)dateAt(e);};
  svg.onpointerdown=dateAt;
  slider.oninput=()=>inspect(Number(slider.value));
  panel.querySelector('#apply-inspect').onclick=()=>setStatus(Number(slider.value));
  inspect(status);
}
