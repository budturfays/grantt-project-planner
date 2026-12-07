import { Zip } from './zip.mjs';
const daysToExcel=n=>n+25569;
export async function curveReport(title,profile,series,status,fmt) {
  const response=await fetch('./curve-report.xlsx');
  if(!response.ok)throw Error('เปิดต้นแบบรายงานไม่ได้ กรุณาลองอีกครั้ง');
  const zip=new Zip(await response.arrayBuffer());
  const parse=async file=>new DOMParser().parseFromString(await zip.text(file),'application/xml');
  const sheetPath='xl/worksheets/sheet1.xml',chartPath='xl/charts/chart1.xml';
  const [sheet,chart]=await Promise.all([parse(sheetPath),parse(chartPath)]);
  const elements=(node,name)=>Array.from(node.getElementsByTagNameNS('*',name));
  const make=(parent,name)=>parent.appendChild(parent.ownerDocument.createElementNS(parent.namespaceURI,name));
  const rows=elements(sheet,'row'), seed=rows.at(-1),table=seed.parentNode;
  rows[0].getElementsByTagNameNS('*','t')[0].textContent=title+' · S-Curve';
  rows[1].getElementsByTagNameNS('*','t')[0].textContent='Status Date '+fmt(status,'full')+'  |  Planned ถ่วงน้ำหนักด้วย Cal. Days ของงานย่อยที่มีวันเริ่มและจบ · Actual จากวันที่รายงาน';
  const start=Math.min(profile.start,...series.points.map(p=>p.date)),end=Math.max(profile.end,...series.points.map(p=>p.date));
  const dates=[...new Set([start,...profile.breakpoints,...series.points.map(p=>p.date),end,...(status>=start&&status<=end?[status]:[])])].sort((a,b)=>a-b);
  const planned=dates.map(d=>[daysToExcel(d),profile.planned(d)]), actual=series.points.map(p=>[daysToExcel(p.date),p.value]);
  for(let i=0;i<Math.max(planned.length,actual.length);i++){
    const row=seed.cloneNode(true),n=5+i;row.setAttribute('r',n);
    const values=[...(planned[i]??[null,null]),...(actual[i]??[null,null])];
    elements(row,'c').forEach((cell,j)=>{
      cell.setAttribute('r','ABCD'[j]+n);
      if(values[j]===null) cell.remove();else elements(cell,'v')[0].textContent=String(values[j]);
    });
    table.append(row);
  }
  seed.remove();elements(sheet,'dimension')[0].setAttribute('ref','A1:D'+(planned.length+4));
  const axis=elements(chart,'valAx')[0];
  elements(axis,'min')[0].setAttribute('val',daysToExcel(start));
  elements(axis,'max')[0].setAttribute('val',daysToExcel(Math.max(start+1,end)));
  elements(chart,'ser').forEach((item,i)=>{
    const data=i?actual:planned;
    if(!data.length){item.remove();return;}
    elements(item,'numRef').forEach((ref,k)=>{
      const col='ABCD'[i*2+k];
      elements(ref,'f')[0].textContent="'S-Curve'!$"+col+"$5:$"+col+"$"+(data.length+4);
      elements(ref,'numCache').forEach(old=>old.remove());
      const cache=make(ref,'numCache');make(cache,'formatCode').textContent=k?'0%':'dd mmm yyyy';
      make(cache,'ptCount').setAttribute('val',data.length);
      data.forEach((pair,j)=>{const pt=make(cache,'pt');pt.setAttribute('idx',j);make(pt,'v').textContent=String(pair[k]);});
    });
  });
  const xml=new XMLSerializer();zip.set(sheetPath,xml.serializeToString(sheet));zip.set(chartPath,xml.serializeToString(chart));
  return zip.build(false);
}
