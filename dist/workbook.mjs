import { readRevisionMetadata, writeRevisionMetadata } from './revision-workbook.mjs';
import { Zip } from './zip.mjs';
import { fitScheduleColumns, paintExcelGantt } from './excel-gantt.mjs';
import { writeWebView } from './excel-web-view.mjs';
import { calculate, depText, outline, parseDeps, MAX_LEVEL, MAX_TASKS } from './schedule.mjs';

const SS='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const RID='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const MIME='application/vnd.ms-excel.sheet.macroEnabled.main+xml';
const children=(node,name)=>Array.from(node?.children??[]).filter(el=>el.localName===name);
const one=(node,name)=>children(node,name)[0];
const all=(node,name)=>Array.from(node.getElementsByTagNameNS('*',name));
const get=(node,name)=>node?.getAttribute(name)??'';
const trim=value=>String(value??'').trim();
const column=cell=>get(cell,'r').replace(/\d+$/,'');
const rn=row=>Number(get(row,'r'));
const cells=row=>new Map(children(row,'c').map(cell=>[column(cell),cell]));
const norm=text=>trim(text).toUpperCase().replace(/[^A-Z0-9]/g,'');
const num=value=>value!==''&&value!=null&&Number.isFinite(Number(value))?Number(value):null;
const colNum=name=>Array.from(name).reduce((n,c)=>n*26+c.charCodeAt(0)-64,0);
const xmlText=doc=>new XMLSerializer().serializeToString(doc);
const named=doc=>new Map(all(doc,'definedName').map(el=>[get(el,'name'),el.textContent]));
const marker=/^\s*(?:\.\s*)*\[\s*Level \d+ Task/i;
const fields={
  wbs:['WBS'],name:['TASK','TASKNAME','ACTIVITY'],lead:['LEAD','OWNER','ASSIGNEE'],
  dep:['PREDECESSOR','PREDECESSORS'],start:['START','STARTDATE'],end:['END','ENDDATE','FINISH'],
  days:['CALDAYS','CALENDARDAYS','DURATION'],progress:['DONE','PROGRESS','PERCENTDONE'],
  work:['WORKDAYS','WORKINGDAYS'],mode:['STARTMODE']
};
const required=['wbs','name','dep','start','end','days'];
async function parse(zip,path) {
  const source=await zip.text(path);
  if(/<!DOCTYPE/i.test(source)) throw new Error('ไฟล์มีโครงสร้าง XML ที่ไม่รองรับ');
  const xml=new DOMParser().parseFromString(source,'application/xml');
  if(xml.getElementsByTagName('parsererror').length) throw new Error('อ่านโครงสร้าง Excel ไม่ได้: '+path);
  return xml;
}
function resolve(target) {
  const parts=(target.startsWith('/')?target.slice(1):'xl/'+target).split('/');
  const path=[];
  for(const item of parts) {
    if(item==='..') path.pop();
    else if(item!=='.') path.push(item);
  }
  return path.join('/');
}
function element(parent,name,value) {
  const node=parent.ownerDocument.createElementNS(parent.namespaceURI||SS,name);
  if(value!=null) node.textContent=String(value);
  return node;
}
function add(parent,name,value) {
  const node=element(parent,name,value);parent.append(node);return node;
}
function setCell(cell,value,formula=null,asString=false) {
  for(const node of Array.from(cell.children)) if(['f','is','v'].includes(node.localName)) node.remove();
  cell.removeAttribute('t');
  if(formula) {
    add(cell,'f',formula);
    if(value==null||asString) cell.setAttribute('t','str');
    add(cell,'v',value??'');
  } else if(typeof value==='string'&&value!=='') {
    cell.setAttribute('t','inlineStr');
    add(add(cell,'is'),'t',value).setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space','preserve');
  } else if(value!=null&&value!=='') add(cell,'v',value);
}

export async function openWorkbook(buffer,name) {
  const zip=new Zip(buffer);
  if([...zip.entries.keys()].some(path=>path.startsWith('_xmlsignatures/'))) throw new Error('ไฟล์ที่ลงลายเซ็นทั้งสมุดงานต้องแก้ไขใน Excel');
  const [wb,rels,types]=await Promise.all(['xl/workbook.xml','xl/_rels/workbook.xml.rels','[Content_Types].xml'].map(path=>parse(zip,path)));
  const workbookType=all(types,'Override').find(item=>get(item,'PartName')==='/xl/workbook.xml')?.getAttribute('ContentType');
  const macroEnabled=workbookType===MIME;
  if(!macroEnabled&&workbookType!=='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml')
    throw new Error('กรุณาเลือกสมุดงาน Excel .xlsx หรือ .xlsm');
  const links=all(rels,'Relationship').filter(item=>get(item,'TargetMode')!=='External');
  const pathFor=type=>{
    const link=links.find(item=>get(item,'Type').endsWith('/'+type));
    return link?resolve(get(link,'Target')):null;
  };
  const macro=pathFor('vbaProject'), styles=pathFor('styles'), stringsPath=pathFor('sharedStrings');
  if((macroEnabled&&(!macro||!zip.entries.has(macro)))||!styles) throw new Error('ไฟล์นี้ไม่มี VBA Project หรือ Styles ที่ใช้งานได้');
  const strings=stringsPath?all(await parse(zip,stringsPath),'si').map(item=>all(item,'t').map(t=>t.textContent).join('')):[];
  const read=cell=>{
    const cached=one(cell,'v')?.textContent??'';
    switch(get(cell,'t')) {
      case 's':return strings[Number(cached)]??'';
      case 'inlineStr':return all(cell,'t').map(t=>t.textContent).join('');
      case 'e':return '';
      default:return cached;
    }
  };
  const sheets=all(wb,'sheet');
  const candidates=sheets.map((s,i)=>({s,i})).sort((a,b)=>Number(/gantt|schedule/i.test(get(b.s,'name')))-Number(/gantt|schedule/i.test(get(a.s,'name'))));
  let sheet;
  for(const {s,i} of candidates) {
    const link=links.find(item=>get(item,'Id')===s.getAttributeNS(RID,'id')&&get(item,'Type').endsWith('/worksheet'));
    if(!link) continue;
    const path=resolve(get(link,'Target')),doc=await parse(zip,path);
    const data=one(doc.documentElement,'sheetData'), rows=children(data,'row');
    for(const row of rows.slice(0,30)) {
      const headings=[...cells(row)].map(([col,cell])=>[col,norm(read(cell))]);
      const columns=Object.fromEntries(Object.entries(fields).map(([key,aliases])=>[key,headings.find(([,label])=>aliases.includes(label))?.[0]]));
      if(required.every(key=>columns[key])) {
        sheet={path,doc,data,rows,columns,header:rn(row),name:get(s,'name'),index:i,id:get(s,'sheetId')};
        break;
      }
    }
    if(sheet) break;
  }
  if(!sheet) throw new Error('ไม่พบชีตที่มี WBS, Task, Predecessor, Start, End และ Cal. Days');
  const offset=['1','true'].includes(get(one(wb.documentElement,'workbookPr'),'date1904'))?24107:25569;
  const toDay=value=>num(value)==null?null:Math.trunc(Number(value))-offset;
  const {rows,header,columns}=sheet;
  const rowAt=new Map(rows.map(row=>[rn(row),row]));
  const labels=named(wb);
  const {rowIds,revisions,extras={},activity={},resources={},timeLogs=[]}=await readRevisionMetadata(labels,sheet);
  const reports=new Map();
  for(const [key,stored] of labels){
    const match=/^_PS_Progress_(\d+)$/.exec(key),value=num(stored);
    if(!match||value==null||value<0||value>1) continue;
    const serial=Number(match[1]),date=serial-offset;
    if(serial>=(offset===24107?0:1)&&date<=2932896) reports.set(date,value);
  }
  const history=[...reports].sort((a,b)=>a[0]-b[0]).map(([date,value])=>({date,value}));
  const mask=/^"([01]{7})"$/.exec(labels.get('_PS_Workweek')??'')?.[1]??'0000011';
  const weekend=Array.from(mask).flatMap((bit,i)=>bit==='1'?[(i+1)%7]:[]);
  const holidays=(labels.get('_PS_Holidays')?.match(/\d+/g)??[]).map(value=>({
    date:Number(value)-offset,name:(labels.get('_PS_Holiday_'+value)??'').replace(/^"|"$/g,'').replaceAll('""','"')
  }));
  const savedManual=new Set([...labels].flatMap(([key,value])=>
    /^_PS_Manual_\d+$/.test(key)?value.match(/\d+(?:\.\d+)*/g)??[]:[]));
  const tasks=[],stack=[],oldWbs=new Map(),oldDates=new Map();
  let last=header;
  for(const row of rows.filter(item=>rn(item)>header)) {
    const lookup=cells(row);
    const value=key=>read(lookup.get(columns[key]));
    const wbs=trim(value('wbs')), taskName=trim(value('name'));
    if(/^TEMPLATE ROWS$/i.test(wbs)||marker.test(taskName)) break;
    if(!taskName||!/^\d+(?:\.\d+)*$/.test(wbs)) continue;
    const level=wbs.split('.').length,parent=stack[level-2];
    if(level>MAX_LEVEL||oldWbs.has(wbs)||(level>1&&(!parent||!wbs.startsWith(parent.wbs+'.')))) throw new Error('ตรวจลำดับและ WBS ซ้ำใน Excel ที่ '+wbs);
    const manual=toDay(value('start')),duration=num(value('days'));
    const cachedEnd=toDay(value('end'))??(manual!=null&&duration!=null?manual+Math.max(1,duration)-1:null);
    const mode=trim(value('mode')).toLowerCase();
    const startFormula=one(lookup.get(columns.start),'f')?.textContent??'';
    const sourceRow=rn(row);
    const task={
      id:rowIds.get(sourceRow)??crypto.randomUUID(),parent:level===1?null:parent.task.id,phase:startFormula.includes('_PSEmptyPhase'),
      name:taskName.replace(/^(?:\.\s+)+/,''),lead:value('lead'),mode:mode==='auto'||startFormula.includes('_PSAuto')?'Auto':'Manual',
      manual,duration,progress:num(value('progress')),deps:[],sourceRow
    };
    for(const k of ['priority','description','owners','comments','attachments','estimatedHours','actualStart','actualFinish'])if(extras[task.id]?.[k]!=null)task[k]=extras[task.id][k];
    const item={task,wbs,cachedEnd,mode,pred:trim(value('dep'))};
    stack.splice(level-1,stack.length,item);oldWbs.set(wbs,item);oldDates.set(task.id,item);
    tasks.push(task);last=sourceRow;
  }
  if(tasks.length>MAX_TASKS) throw new Error('รองรับสูงสุด '+MAX_TASKS+' งานต่อไฟล์');
  const byDay=new Map(history.map(point=>[point.date,point]));
  for(const [key,stored] of labels){
    const match=/^_PS_PhaseProgress_(\d+)_(\d+)$/.exec(key);
    if(!match)continue;
    const point=byDay.get(Number(match[1])-offset),phase=oldWbs.get(match[2]),value=num(stored);
    if(point&&phase&&value!=null&&value>=0&&value<=1){
      (point.phases??={})[phase.task.id]=value;
    }
  }
  const tree=outline(tasks);
  for(const row of tree.rows) {
    const {task}=row, info=oldDates.get(task.id);
    task.deps=parseDeps(info.pred,oldWbs);
    if(row.children.length&&row.level===1) task.phase=true;
    if(task.phase||row.children.length) {
      task.progress=null;task.duration=null;
    } else if(!info.mode&&!savedManual.has(info.wbs)&&task.mode!=='Auto'&&task.deps.length) {
      const dates=task.deps.map(dep=>oldDates.get(dep.id)?.cachedEnd);
      if(task.manual==null||task.deps.every(dep=>!dep.type)&&dates.every(n=>n!=null)&&Math.max(...dates.map((n,i)=>n+task.deps[i].lag))===task.manual) task.mode='Auto';
    }
  }
  // The workbook's project fields are the Vertex42 Gantt layout used by the source file.
  const projectDate=norm(read(cells(rowAt.get(4)).get('B')))==='PROJECTSTARTDATE'?cells(rowAt.get(4)).get('C'):null;
  const titleCell=cells(rowAt.get(1)).get('A');
  const title=trim(read(titleCell))||name.replace(/\.xlsm$/i,'');
  const start=toDay(read(projectDate))??tasks.find(t=>t.manual!=null)?.manual??null;
  return {zip,wb,rels,types,styles,macroEnabled,sheet,rowAt,read,offset,macro,projectDate,titleCell,
    model:{tasks,weekend,holidays,history,revisions,activity,resources,timeLogs,title,start,file:name,sheet:sheet.name},last};
}

function editStyles(doc) {
  const parent=one(doc.documentElement,'cellXfs'),base=children(parent,'xf'),memo=new Map();
  if(!base.length) throw new Error('ไม่พบรูปแบบเซลล์ใน Excel');
  let next=base.length;
  return (id,locked,indent=null)=>{
    const original=base[id]??base[0];
    const oldIndent=Number(get(one(original,'alignment'),'indent')||0);
    const oldLocked=!['0','false'].includes(get(one(original,'protection'),'locked'));
    if(oldLocked===locked&&(indent==null||oldIndent===indent)) return id;
    const key=[id,locked,indent].join(':');
    if(memo.has(key)) return memo.get(key);
    const copy=original.cloneNode(true);
    if(indent!=null) {
      let align=one(copy,'alignment');
      if(!align) {align=element(copy,'alignment');copy.insertBefore(align,one(copy,'protection')??one(copy,'extLst')??null);}
      align.setAttribute('horizontal','left');align.setAttribute('indent',indent);copy.setAttribute('applyAlignment','1');
    }
    let protection=one(copy,'protection');
    if(!protection) {protection=element(copy,'protection');copy.insertBefore(protection,one(copy,'extLst')??null);}
    protection.setAttribute('locked',locked?'1':'0');copy.setAttribute('applyProtection','1');
    parent.append(copy);memo.set(key,next++);parent.setAttribute('count',next);
    return next-1;
  };
}
function setName(wb,name,value) {
  const root=wb.documentElement;
  let list=one(root,'definedNames');
  if(!list&&value==null) return;
  if(!list) {
    list=element(root,'definedNames');
    root.insertBefore(list,Array.from(root.children).find(node=>['calcPr','oleSize','customWorkbookViews','pivotCaches','extLst'].includes(node.localName))??null);
  }
  let item=children(list,'definedName').find(node=>get(node,'name')===name);
  if(value==null) {item?.remove();return;}
  if(!item) {item=add(list,'definedName');item.setAttribute('name',name);item.setAttribute('hidden','1');}
  item.textContent=value;
}
function shiftRow(row,n,translate) {
  row.setAttribute('r',n);
  for(const cell of children(row,'c')) {
    cell.setAttribute('r',column(cell)+n);
    const f=one(cell,'f');
    if(f&&translate) {
      if(f.textContent) f.textContent=translate(f.textContent);
      if(f.hasAttribute('ref')) f.setAttribute('ref',translate(get(f,'ref')));
    }
  }
}
function refRuns(col,indices) {
  const groups=[];
  for(const n of indices) {
    const prev=groups.at(-1);
    if(prev&&prev[1]+1===n) prev[1]=n;
    else groups.push([n,n]);
  }
  return groups.map(([a,b])=>a===b?col+a:col+a+':'+col+b);
}
function operation(fn,refs) {
  if(refs.length<=200) return fn+'('+refs.join(',')+')';
  const partial=[operation(fn,refs.slice(0,200)),operation(fn,refs.slice(200))];
  return (fn==='COUNT'?'SUM':fn)+'('+partial.join(',')+')';
}

export async function exportWorkbook(book,model,{protectFormulas=false,includeLabor=false,webView}={}) {
  const {zip,wb,rels,types,sheet,last,offset,rowAt}=book;
  const {rows,data,columns:c,header,doc}=sheet;
  const root=doc.documentElement,styleDoc=await parse(zip,book.styles),style=editStyles(styleDoc);
  const plan=calculate(model);
  if(plan.rows.length>MAX_TASKS) throw new Error('รองรับสูงสุด '+MAX_TASKS+' งานต่อไฟล์');
  for(const row of plan.rows) {
    const ambiguous=row.task.deps.find(dep=>!dep.invalid&&!dep.id&&plan.byWbs.has(dep.wbs));
    if(ambiguous) throw new Error('ตรวจ Predecessor ของ WBS '+row.wbs+' เพราะหมายเลข '+ambiguous.wbs+' ถูกใช้โดยอีกงาน');
  }
  const first=header+1, newLast=header+plan.rows.length, delta=newLast-last;
  const number=new Map(plan.rows.map((row,i)=>[row.task.id,first+i]));
  await writeRevisionMetadata(wb,model,plan,number,sheet,includeLabor);
  const remap=new Map(plan.rows.filter(row=>row.task.sourceRow).map(row=>[row.task.sourceRow,number.get(row.task.id)]));
  const source=rows.filter(row=>rn(row)>=first&&rn(row)<=last),footer=rows.filter(row=>rn(row)>last);
  const template=footer.filter(row=>marker.test(book.read(cells(row).get(c.name))));
  const formula=(row,key)=>one(cells(row).get(c[key]),'f')?.textContent??'';
  const sourceGroup=source.find(row=>/MIN\(|_PSEmptyPhase/.test(formula(row,'start')));
  const sourceTask=source.find(row=>!formula(row,'start'))??template[0];
  const managed=new Set(Object.values(c).filter(Boolean));
  for(const key of named(wb).keys()) if(/^_PS_Manual_\d+$/.test(key)) setName(wb,key,null);
  const explicitlyManual=plan.rows.filter(row=>!row.summary&&row.task.mode==='Manual'&&row.task.deps.length).map(row=>row.wbs);
  let group=[], groupLength=0, groupIndex=1;
  for(const wbs of explicitlyManual) {
    if(groupLength+wbs.length+1>220) {
      setName(wb,'_PS_Manual_'+groupIndex++,'"'+group.join(',')+'"');
      group=[];groupLength=0;
    }
    group.push(wbs);groupLength+=wbs.length+1;
  }
  if(group.length) setName(wb,'_PS_Manual_'+groupIndex,'"'+group.join(',')+'"');
  const asDate=n=>n==null?null:n+offset;
  const snapshots=new Map();
  for(const item of model.history??[]) {
    if(!Number.isInteger(item?.date)||item.date+offset<(offset===24107?0:1)||item.date>2932896||
       !Number.isFinite(item.value)||item.value<0||item.value>1) continue;
    snapshots.set(item.date,item.value);
  }
  for(const key of named(wb).keys()) if(/^_PS_(?:Progress_\d+|PhaseProgress_\d+_\d+)$/.test(key)) setName(wb,key,null);
  for(const [date,value] of [...snapshots].sort((a,b)=>a[0]-b[0])) setName(wb,'_PS_Progress_'+asDate(date),String(value));
  for(const point of model.history??[]){
    if(!snapshots.has(point.date))continue;
    for(const [id,value] of Object.entries(point.phases??{})){
      const row=plan.index.get(id);
      if(row?.level===1&&Number.isFinite(value)&&value>=0&&value<=1)
        setName(wb,'_PS_PhaseProgress_'+asDate(point.date)+'_'+row.wbs,String(value));
    }
  }
  const ref=(key,n)=>c[key]+n;
  const moveFormula=(str,old,n)=>str.replace(/"(?:[^"]|"")*"|(\$?[A-Z]{1,3}\$?)(\d+)(?![\w.(])/g,(whole,p,d)=>{
    if(!p||Number(d)>1048576||colNum(p.replaceAll('$',''))>16384) return whole;
    const r=Number(d);
    return p+(r===old?n:r>last&&r<1048576?r+delta:remap.get(r)??r);
  });
  const mask=Array.from({length:7},(_,i)=>model.weekend.includes((i+1)%7)?'1':'0').join('');
  const holidays=[...new Set(model.holidays.map(item=>asDate(item.date)))];
  setName(wb,'_PS_Workweek',mask==='0000011'?null:'"'+mask+'"');
  setName(wb,'_PS_Holidays',holidays.length?'{'+holidays.join(';')+'}':null);
  for(const key of named(wb).keys()) if(/^_PS_Holiday_\d+$/.test(key)) setName(wb,key,null);
  for(const item of model.holidays) if(item.name) setName(wb,'_PS_Holiday_'+asDate(item.date),'"'+item.name.replaceAll('"','""')+'"');

  let protection=one(root,'sheetProtection');
  if(protectFormulas){
    if(!protection){protection=element(root,'sheetProtection');root.insertBefore(protection,data.nextSibling);}
    protection.setAttribute('sheet','1');
  }else protection?.remove();
  const format=one(root,'sheetFormatPr');
  if(format) format.setAttribute('outlineLevelRow',Math.max(0,...plan.rows.map(row=>row.level-1)));

  for(const row of source) row.remove();
  for(const row of plan.rows) {
    const {task}=row,n=number.get(task.id), original=rowAt.get(task.sourceRow);
    const refTemplate=template[Math.min(row.level-1,template.length-1)];
    const seed=(row.summary?sourceGroup:refTemplate??sourceTask)??original??sourceTask??source[0];
    const base=original??seed;
    const result=base?.cloneNode(true)??element(data,'row');
    const old=rn(result);
    shiftRow(result,n,old===n?null:text=>moveFormula(text,old,n));
    result.removeAttribute('hidden');result.removeAttribute('collapsed');
    if(row.level>1) result.setAttribute('outlineLevel',row.level-1);
    else result.removeAttribute('outlineLevel');
    if(!original) for(const cell of children(result,'c')) if(!managed.has(column(cell))) setCell(cell,null);
    const output=cells(result),wasGroup=original&&/MIN\(|_PSEmptyPhase/.test(formula(original,'start'));
    const styleCells=cells(original&&Boolean(wasGroup)===row.summary?original:seed);
    const write=(key,value,fx=null,locked=Boolean(fx),string=false)=>{
      const col=c[key];
      if(!col) return;
      let cell=output.get(col);
      if(!cell) {
        cell=element(result,'c');cell.setAttribute('r',col+n);
        result.insertBefore(cell,children(result,'c').find(item=>colNum(column(item))>colNum(col))??null);
      }
      const s=style(Number(get(styleCells.get(col),'s')||0),locked,key==='name'?row.level-1:null);
      if(s) cell.setAttribute('s',s);else cell.removeAttribute('s');
      setCell(cell,value,fx,string);
    };
    write('wbs',row.wbs,null,true);
    write('name',task.name);write('lead',task.lead);
    write('dep',row.summary?'':depText(task.deps,plan.index),null,row.summary);
    write('mode',row.summary?'':task.mode,null,row.summary);
    const begin=ref('start',n),end=ref('end',n),days=ref('days',n);
    const both='AND(ISNUMBER('+begin+'),ISNUMBER('+end+'))';
    if(row.summary) {
      const descendants=row.children.map(child=>number.get(child.task.id));
      const starts=refRuns(c.start,descendants), ends=refRuns(c.end,descendants);
      const totalStart=starts.length?operation('COUNT',starts):'0';
      const xStart=starts.length?'IF('+totalStart+'=0,"",'+operation('MIN',starts)+')':'IF(N("_PSEmptyPhase")=0,"","")';
      const unsized=row.children.filter(child=>child.start!=null&&child.end==null).map(child=>ref('start',number.get(child.task.id)));
      const xEnd=ends.length?'IF('+totalStart+'=0,"",'+operation('MAX',[...ends,...unsized])+')':'IF(FALSE,0,"")';
      write('start',asDate(row.start),xStart);write('end',asDate(row.end),xEnd);
      write('days',row.duration,'IF('+both+','+end+'-'+begin+'+1,"")');
      if(c.progress) {
        const prog=refRuns(c.progress,descendants), sizes=refRuns(c.days,descendants);
        const weighted=prog.map((range,i)=>'SUMPRODUCT('+range+','+sizes[i]+')');
        const h=prog.length?'IF('+operation('COUNT',prog)+'=0,"",IF('+operation('SUM',sizes)+'=0,'+
          operation('SUM',prog)+'/'+operation('COUNT',prog)+',('+weighted.join('+')+')/'+operation('SUM',sizes)+'))':'IF(FALSE,0,"")';
        if(h.length>8100) throw new Error('Phase '+row.wbs+' มีงานย่อยมากเกินขนาดสูตรของ Excel');
        write('progress',row.progress,h);
      }
    } else {
      let auto=null;
      if(task.mode==='Auto') {
        const links=row.edges.map(edge=>ref(edge.type?.startsWith('S')?'start':'end',number.get(edge.source.task.id)));
        if(row.cycle||task.deps.some(dep=>dep.invalid||!plan.index.has(dep.id))||row.edges.some(edge=>edge.source===row)) auto='IF(N("_PSAuto")=0,"","")';
        else if(links.length){
          const workday=(from,steps)=>'_xlfn.WORKDAY.INTL('+from+','+steps+','+(mask==='0000011'?'1':'_PS_Workweek')+(holidays.length?',_PS_Holidays':'')+')';
          const signed=n=>(n>=0?'+':'')+n;
          const dates=links.map((anchor,i)=>{
            const {type,unit,lag}=row.edges[i];
            if(!type)return anchor+signed(lag);
            let value;
            if(unit==='calendar')value=anchor+signed(lag+(type==='FS'?1:0));
            else{
              const first=workday(type==='FS'?anchor:anchor+'-1',1);
              value=lag?workday(first,lag):first;
            }
            return value+(type.endsWith('F')?'-MAX('+days+',1)+1':'');
          });
          auto='IFERROR(IF(COUNT('+links.join(',')+')='+links.length+',MAX('+dates.join(',')+')+N("_PSAuto"),""),"")';
          if(auto.length>8100)throw new Error('Predecessor ของ WBS '+row.wbs+' มีลิงก์เกินขนาดสูตร Excel');
        }
        else if(book.projectDate) auto='IF(ISNUMBER($C$4),$C$4+N("_PSAuto"),"")';
        else auto=row.start==null?'IF(N("_PSAuto")=0,"","")':asDate(row.start)+'+N("_PSAuto")';
      }
      write('start',asDate(row.start),auto);write('days',row.duration);
      write('end',asDate(row.end),'IF(AND(ISNUMBER('+begin+'),ISNUMBER('+days+')),'+begin+'+MAX('+days+',1)-1,"")');
      write('progress',row.progress);
    }
    const working=mask==='1111111'?'0':mask==='0000011'&&!holidays.length?'NETWORKDAYS('+begin+','+end+')':
      '_xlfn.NETWORKDAYS.INTL('+begin+','+end+','+(mask==='0000011'?'1':'_PS_Workweek')+(holidays.length?',_PS_Holidays':'')+')';
    write('work',row.work,'IF('+both+','+working+',"")');
    data.insertBefore(result,footer[0]??null);
  }
  for(const row of footer) {
    const old=rn(row);
    if(delta) shiftRow(row,old+delta,text=>moveFormula(text,old,old+delta));
  }
  if(book.projectDate&&model.start!=null&&book.read(book.projectDate)!==String(asDate(model.start))) setCell(book.projectDate,asDate(model.start));
  if(book.titleCell&&book.read(book.titleCell)!==model.title) setCell(book.titleCell,model.title);

  const updateRange=value=>value.split(/\s+/).map(token=>{
    const m=/^(\$?[A-Z]{1,3}\$?)(\d+)(?::(\$?[A-Z]{1,3}\$?)(\d+))?$/.exec(token);
    if(!m) return token;
    const [,a,l,b,h]=m,lo=Number(l),hi=Number(h);
    if(b&&lo<=first&&hi>=last&&hi>=first) return a+l+':'+b+Math.max(lo,hi+delta);
    if(lo>last) return a+(lo+delta)+(b?':'+b+(hi+delta):'');
    return a+(remap.get(lo)??lo)+(b?':'+b+(remap.get(hi)??hi):'');
  }).join(' ');
  for(const item of [...children(root,'dimension'),...children(root,'autoFilter'),...all(root,'mergeCell')]) item.setAttribute('ref',updateRange(get(item,'ref')));
  for(const node of children(root,'conditionalFormatting')) {
    const range=get(node,'sqref');
    if(newLast>=first&&range.startsWith(c.days+(first+1)+' ')&&!range.includes(':')) {
      node.setAttribute('sqref',c.days+first+':'+c.days+newLast);
      const rule=one(one(node,'cfRule'),'formula');
      if(rule) rule.textContent='AND(ISNUMBER($'+c.start+first+'),NOT(ISNUMBER($'+c.days+first+')))';
    } else node.setAttribute('sqref',updateRange(range));
  }
  for(const node of [...all(root,'dataValidation'),...all(root,'ignoredError')]) {
    if(node.hasAttribute('sqref')) node.setAttribute('sqref',updateRange(get(node,'sqref')));
  }
  for(const node of all(root,'sqref')) node.textContent=updateRange(node.textContent);
  for(const name of all(wb,'definedName')) {
    if(get(name,'localSheetId')!==String(sheet.index)||!['_xlnm._FilterDatabase','_xlnm.Print_Area'].includes(get(name,'name'))) continue;
    const text=name.textContent, bang=text.lastIndexOf('!');
    if(bang>=0) name.textContent=text.slice(0,bang+1)+updateRange(text.slice(bang+1));
  }
  fitScheduleColumns(book,plan,styleDoc);
  paintExcelGantt(book,model,plan,styleDoc,first);
  const calc=one(wb.documentElement,'calcPr');
  if(calc) {calc.setAttribute('fullCalcOnLoad','1');calc.setAttribute('forceFullCalc','1');}
  for(const link of all(rels,'Relationship')) if(get(link,'Type').endsWith('/calcChain')) {
    const path=resolve(get(link,'Target'));
    if(!zip.entries.has(path)) continue;
    const chain=await parse(zip,path);
    let sheetId='';
    for(const cell of children(chain.documentElement,'c')) {
      if(cell.hasAttribute('i')) sheetId=get(cell,'i');
      if(sheetId===sheet.id) cell.remove();
      else if(sheetId) cell.setAttribute('i',sheetId);
    }
    if(chain.documentElement.children.length) zip.set(path,xmlText(chain));
    else {
      zip.set(path,null);link.remove();
      for(const type of all(types,'Override')) if(get(type,'PartName')==='/'+path) type.remove();
      zip.set('xl/_rels/workbook.xml.rels',xmlText(rels));zip.set('[Content_Types].xml',xmlText(types));
    }
  }
  if(webView) writeWebView(book,webView);
  zip.set(sheet.path,xmlText(doc));zip.set('xl/workbook.xml',xmlText(wb));zip.set(book.styles,xmlText(styleDoc));
  return zip.build(book.macroEnabled);
}
