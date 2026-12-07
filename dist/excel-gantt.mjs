const namespace='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const child=(el,name)=>Array.from(el?.children??[]).find(n=>n.localName===name);
const kids=(el,name)=>Array.from(el?.children??[]).filter(n=>n.localName===name);
const make=(el,name,attrs={})=>{
  const node=el.ownerDocument.createElementNS(namespace,name);
  for(const [k,v] of Object.entries(attrs)) node.setAttribute(k,v);
  return node;
};
const append=(el,name,attrs)=>{const n=make(el,name,attrs);el.append(n);return n;};
const letter=n=>{
  let result='';
  while(n>0){n--;result=String.fromCharCode(65+n%26)+result;n=Math.floor(n/26);}
  return result;
};
const colIndex=cell=>Array.from((cell?.getAttribute('r')??'').replace(/\d+/g,'')).reduce((n,c)=>26*n+c.charCodeAt(0)-64,0);
const addr=(row,col)=>kids(row,'c').find(n=>colIndex(n)===col);
const ensureCell=(row,col)=>{
  const cells=kids(row,'c');
  const existing=cells.find(n=>colIndex(n)===col);
  if(existing) return existing;
  const cell=make(row,'c',{r:letter(col)+row.getAttribute('r')});
  row.insertBefore(cell,cells.find(n=>colIndex(n)>col)??child(row,'extLst')??null);
  return cell;
};
const cache=(cell,value)=>{
  if(typeof value==='string') cell.setAttribute('t','str');else cell.removeAttribute('t');
  (child(cell,'v')??append(cell,'v')).textContent=value;
};
const dayOfWeek=n=>((n+4)%7+7)%7;
const palette={phase:'23465B',done:'147C6D',task:'7AD3C2',milestone:'EEA93D',off:'E5EBEF',background:'FFFFFF'};
function ensureStyle(list,tag,node){
  const matches=kids(list,tag);
  const index=matches.findIndex(item=>item.isEqualNode(node));
  if(index!==-1) return index;
  list.append(node);list.setAttribute('count',matches.length+1);
  return matches.length;
}
function styleList(styleRoot,name,before) {
  let list=child(styleRoot,name);
  if(!list){
    list=make(styleRoot,name,{count:0});
    styleRoot.insertBefore(list,Array.from(styleRoot.children).find(e=>before.includes(e.localName))??null);
  }
  return list;
}
function paletteStyles(styleRoot) {
  const fills=child(styleRoot,'fills'), xfs=child(styleRoot,'cellXfs');
  const dxfs=styleList(styleRoot,'dxfs',['tableStyles','colors','extLst']);
  const styles={};
  for(const [kind,hex] of Object.entries(palette)){
    const color='FF'+hex;
    const fill=make(fills,'fill'),pattern=append(fill,'patternFill',{patternType:'solid'});
    append(pattern,'fgColor',{rgb:color});append(pattern,'bgColor',{indexed:64});
    const fillId=ensureStyle(fills,'fill',fill);
    const xf=make(xfs,'xf',{numFmtId:0,fontId:0,fillId,borderId:0,xfId:0,applyFill:1});
    const dxf=make(dxfs,'dxf');
    append(append(append(dxf,'fill'),'patternFill'),'bgColor',{rgb:color});
    styles[kind]={xf:ensureStyle(xfs,'xf',xf),dxf:ensureStyle(dxfs,'dxf',dxf)};
  }
  const xf=make(xfs,'xf',{numFmtId:14,fontId:0,fillId:0,borderId:0,xfId:0,applyNumberFormat:1});
  styles.date=ensureStyle(xfs,'xf',xf);
  return styles;
}
function setWidths(root,widths) {
  if(!widths.size) return;
  let cols=child(root,'cols');
  if(!cols){cols=make(root,'cols');root.insertBefore(cols,child(root,'sheetData'));}
  const spans=kids(cols,'col');
  for(const s of spans){
    const low=+s.getAttribute('min'),high=+s.getAttribute('max');
    const changed=[...widths.keys()].filter(i=>i>=low&&i<=high).sort((a,b)=>a-b);
    if(!changed.length) continue;
    let left=low;
    const piece=(a,b,width)=>{
      const part=s.cloneNode(false);
      part.setAttribute('min',a);part.setAttribute('max',b);
      if(width!=null){part.setAttribute('width',width);part.setAttribute('customWidth',1);}
      cols.insertBefore(part,s);
    };
    for(const i of changed){
      if(i>left) piece(left,i-1);
      piece(i,i,widths.get(i));widths.delete(i);left=i+1;
    }
    if(left<=high) piece(left,high);
    s.remove();
  }
  for(const [index,width] of widths){
    const n=make(cols,'col',{min:index,max:index,width,customWidth:1});
    cols.insertBefore(n,kids(cols,'col').find(e=>+e.getAttribute('min')>index)??null);
  }
}
export function fitScheduleColumns(book,plan,styleDoc) {
  const {sheet}=book,header=book.rowAt.get(sheet.header),measure=document.createElement('canvas').getContext('2d');
  measure.font='11pt Calibri, Tahoma, sans-serif';
  const digit=measure.measureText('0').width;
  const bounds={wbs:[7,28],name:[18,84],lead:[10,48],dep:[13,54],start:[16,20],end:[16,20],days:[10,14],work:[11,14],progress:[10,13],mode:[13,17]};
  const widths=new Map(),lineCounts=new Map(),wrapCells=new Map();
  const rows=new Map(kids(sheet.data,'row').map(row=>[+row.getAttribute('r'),row]));
  for(const [key,letters] of Object.entries(sheet.columns)){
    if(!letters||!bounds[key]) continue;
    const headerCell=kids(header,'c').find(n=>n.getAttribute('r')===letters+sheet.header);
    const getWidth=text=>measure.measureText(String(text??'')).width/digit;
    let chars=getWidth(book.read(headerCell));
    const [min,max]=bounds[key];
    for(const [i,row] of plan.rows.entries()){
      const val=key==='name'?row.task.name:key==='lead'?row.task.lead:key==='wbs'?row.wbs:key==='dep'?(row.task.deps??[]).map(d=>(plan.index.get(d.id)?.wbs??d.wbs??'')+(d.lag>0?'+'+d.lag:d.lag<0?d.lag:'')).join(', '):'';
      if(val) {
        const indent=key==='name'?3*(row.level-1):0;
        const lines=String(val).split(/\r?\n/),longest=Math.max(...lines.map(getWidth));
        chars=Math.max(chars,longest+indent);
        const available=Math.max(5,max-indent-3);
        const count=lines.reduce((n,line)=>n+Math.max(1,Math.ceil(getWidth(line)/available)),0);
        if(count>1){
          const result=rows.get(sheet.header+1+i),cell=addr(result,colIndex(headerCell));
          if(cell){
            lineCounts.set(result,Math.max(count,lineCounts.get(result)??0));
            wrapCells.set(cell,+cell.getAttribute('s'));
          }
        }
      }
    }
    widths.set(colIndex(headerCell),Math.min(max,Math.max(min,Math.ceil(chars+3))));
  }
  setWidths(sheet.doc.documentElement,widths);
  const xfs=child(styleDoc.documentElement,'cellXfs'),wrapped=new Map(),base=kids(xfs,'xf');
  for(const [cell,id] of wrapCells){
    if(!wrapped.has(id)){
      const xf=(base[id]??base[0]).cloneNode(true);
      let align=child(xf,'alignment');
      if(!align){align=make(xf,'alignment');xf.insertBefore(align,child(xf,'protection')??child(xf,'extLst')??null);}
      align.setAttribute('wrapText','1');xf.setAttribute('applyAlignment','1');
      wrapped.set(id,ensureStyle(xfs,'xf',xf));
    }
    cell.setAttribute('s',wrapped.get(id));
  }
  for(const [row,lines] of lineCounts){
    row.setAttribute('customHeight','1');
    row.setAttribute('ht',Math.min(409,Math.max(+row.getAttribute('ht'),18*lines+3)));
  }
}
function findAxis(book,model,plan,styles) {
  const {sheet,rowAt}=book,{header,doc}=sheet;
  const offset=book.offset,project=model.start??plan.rows.find(row=>row.start!=null)?.start??0;
  const dateRow=rowAt.get(header-1),lastHeaders=rowAt.get(header);
  const found=dateRow&&kids(dateRow,'c').find(c=>/C\$?4-WEEKDAY\(|\$C\$4\+\$E\$4\+0$/i.test(child(c,'f')?.textContent??''));
  const dated=plan.rows.filter(row=>row.start!=null&&row.end!=null);
  if(found){
    const base=colIndex(found),specific=(child(found,'f').textContent).includes('WEEKDAY');
    let end=base;
    while(child(addr(dateRow,end+1),'f')) end++;
    const control=addr(rowAt.get(4),specific?8:5);
    const week=Number(book.read(control))||(specific?1:0);
    const monday=project-dayOfWeek(project)+1;
    let start=specific?monday+7*(week-1):project+week;
    if(control&&dated.length&&!dated.some(row=>row.end>=start&&row.start<=start+end-base)){
      const earliest=Math.min(...dated.map(row=>row.start));
      const step=specific?1+Math.floor((earliest-monday)/7):earliest-project;
      cache(control,step);start=specific?monday+7*(step-1):project+step;
    }
    for(let i=base;i<=end;i++){
      const date=start+i-base;
      cache(addr(dateRow,i),date+offset);
      const lower=addr(lastHeaders,i);
      if(lower&&child(lower,'f')) cache(lower,specific?'SMTWTFS'[dayOfWeek(date)]:date+offset);
    }
    return {base,end,day:start,dateRow:header-1};
  }
  // A mapped task table can have an existing row of literal Excel date serials.
  const maxField=Math.max(...Object.values(sheet.columns).filter(Boolean).map(col=>colIndex({getAttribute:()=>col})));
  for(const row of [dateRow,lastHeaders]){
    const entries=kids(row,'c').filter(c=>colIndex(c)>maxField);
    for(let j=0;j<entries.length-1;j++){
      const first=entries[j],base=colIndex(first),serial=Number(book.read(first));
      if(serial<1000||serial>2958465) continue;
      let k=j+1;
      while(k<entries.length&&colIndex(entries[k])===base+k-j&&Number(book.read(entries[k]))===serial+k-j) k++;
      if(k-j>=3) return {base,end:base+k-j-1,day:serial-offset,dateRow:Number(row.getAttribute('r'))};
    }
  }
  // Add a daily timeline after the last used column for a plain task sheet.
  const dim=child(doc.documentElement,'dimension');
  const lastRef=dim?.getAttribute('ref')?.split(':').pop()?.replaceAll('$','')??'';
  const contentLast=sheet.rows.reduce((max,r)=>Math.max(max,...kids(r,'c').map(colIndex)),maxField);
  const base=Math.max(colIndex({getAttribute:()=>lastRef}),contentLast)+1,end=Math.min(16384,base+90);
  if(base>end) throw new Error('ไม่มีคอลัมน์ว่างสำหรับ Gantt ในชีตนี้');
  const start=dated.length?Math.min(project,...dated.map(r=>r.start)):project;
  const dateWidths=new Map();
  for(let i=base;i<=end;i++){
    const cell=ensureCell(lastHeaders,i);cell.setAttribute('s',styles.date);
    // Cache dates for readers that do not recalculate Excel formulas.
    const formula=book.projectDate?'$C$4'+(start-project>=0?'+':'')+(start-project)+'+'+(i-base):String(start+offset+i-base);
    append(cell,'f').textContent=formula;
    cache(cell,start+i-base+offset);
    dateWidths.set(i,12);
  }
  setWidths(doc.documentElement,dateWidths);
  if(dim) dim.setAttribute('ref',(dim.getAttribute('ref').split(':')[0])+':'+letter(end)+Math.max(header,...sheet.rows.map(r=>+r.getAttribute('r'))));
  return {base,end,day:start,dateRow:header};
}

export function paintExcelGantt(book,model,plan,styleDoc,first){
  const {sheet}=book,root=sheet.doc.documentElement;
  const styles=paletteStyles(styleDoc.documentElement),axis=findAxis(book,model,plan,styles);
  const ref=letter(axis.base)+first+':'+letter(axis.end)+(first+plan.rows.length-1);
  // Remove our prior rules before re-export so priority order remains stable.
  for(const cf of kids(root,'conditionalFormatting')){
    if(kids(cf,'cfRule').some(rule=>child(rule,'formula')?.textContent.includes('"_PSGantt"'))) cf.remove();
  }
  if(!plan.rows.length) return;
  const rowMap=new Map(kids(sheet.data,'row').map(row=>[+row.getAttribute('r'),row]));
  const painted=new Set(Object.values(palette).map((_,i)=>styles[Object.keys(palette)[i]].xf));
  for(const [i,rec] of plan.rows.entries()){
    const row=rowMap.get(first+i),byCol=new Map(kids(row,'c').map(c=>[colIndex(c),c]));
    // Outside an old exported bar, remove only styles owned by this renderer.
    for(const [col,cell] of byCol) if(col>=axis.base&&col<=axis.end&&painted.has(+cell.getAttribute('s'))) cell.removeAttribute('s');
    if(rec.start==null||rec.end==null) continue;
    const complete=rec.start+Math.floor((rec.end-rec.start+1)*(rec.progress??0));
    const from=Math.max(0,rec.start-axis.day),to=Math.min(axis.end-axis.base,rec.end-axis.day);
    for(let j=from;j<=to;j++){
      const col=axis.base+j,cell=byCol.get(col)??ensureCell(row,col);
      const kind=rec.summary?'phase':rec.duration===0?'milestone':axis.day+j<complete?'done':'task';
      cell.setAttribute('s',styles[kind].xf);
    }
  }
  const c=sheet.columns,start='$'+c.start+first,end='$'+c.end+first,date=letter(axis.base)+'$'+axis.dateRow;
  const active='ISNUMBER('+start+'),ISNUMBER('+end+'),'+date+'>='+start+','+date+'<='+end;
  const wbs='$'+c.wbs,level='LEFT('+wbs+(first+1)+',LEN('+wbs+first+')+1)='+wbs+first+'&"."';
  const mask=Array.from({length:7},(_,i)=>model.weekend.includes((i+1)%7)?'1':'0').join('');
  let off='MID("'+mask+'",WEEKDAY('+date+',2),1)="1"';
  if(model.holidays.length) off='OR('+off+',ISNUMBER(MATCH('+date+',_PS_Holidays,0)))';
  const rules=[['phase',active+','+level],['milestone',active+',$'+c.days+first+'=0']];
  if(c.progress) rules.push(['done',active+','+date+'<'+start+'+INT(('+end+'-'+start+'+1)*$'+c.progress+first+')']);
  rules.push(['task',active],['off',off],['background','TRUE']);
  const existing=Array.from(root.getElementsByTagNameNS('*','cfRule')).filter(n=>n.hasAttribute('priority')).sort((a,b)=>+a.getAttribute('priority')-+b.getAttribute('priority'));
  existing.forEach((rule,i)=>rule.setAttribute('priority',rules.length+i+1));
  const cf=make(root,'conditionalFormatting',{sqref:ref});
  root.insertBefore(cf,Array.from(root.children).find(n=>['conditionalFormatting','dataValidations','hyperlinks','printOptions','pageMargins','pageSetup','headerFooter','rowBreaks','colBreaks','customProperties','cellWatches','ignoredErrors','smartTags','drawing','legacyDrawing','legacyDrawingHF','picture','oleObjects','controls','webPublishItems','tableParts','extLst'].includes(n.localName))??null);
  for(const [i,[kind,expr]] of rules.entries()){
    const rule=append(cf,'cfRule',{type:'expression',dxfId:styles[kind].dxf,priority:i+1,stopIfTrue:1});
    append(rule,'formula').textContent='AND(N("_PSGantt")=0,'+expr+')';
  }
}
