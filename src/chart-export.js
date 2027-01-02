import { jsPDF } from 'jspdf';

const q=(s,root=document)=>root.querySelector(s);
const all=(s,root=document)=>Array.from(root.querySelectorAll(s));
const css=n=>getComputedStyle(n);
const box=n=>n.getBoundingClientRect();
const color=k=>css(document.documentElement).getPropertyValue('--g-'+k).trim();
const header=112, footer=44, pad=18;
const textLayers=new WeakMap();
function fillText(ctx,value,x,y,size,maxWidth){
  const text=String(value??'');
  if(maxWidth==null)ctx.fillText(text,x,y);else ctx.fillText(text,x,y,maxWidth);
  const layer=textLayers.get(ctx);
  if(!layer||!text.trim())return;
  const width=Math.min(ctx.measureText(text).width,maxWidth??Infinity);
  const left=ctx.textAlign==='center'?x-width/2:['right','end'].includes(ctx.textAlign)?x-width:x;
  layer.push({text,x:left,y,size,width});
}
function text(ctx,value,x,y,size=14,weight=400,ink='#192b43',maxWidth){
  ctx.font=weight+' '+size+'px "Segoe UI",Tahoma,sans-serif';
  ctx.fillStyle=ink;fillText(ctx,value,x,y,size,maxWidth);
}
function paintCell(ctx,value,x,y,width,height,weight){
  ctx.save();ctx.beginPath();ctx.rect(x,y,width,height);ctx.clip();
  ctx.font=weight+' 13px "Segoe UI",Tahoma,sans-serif';
  let label=value.replace(/\s+/g,' ').trim();
  const available=width-9;
  if(ctx.measureText(label).width>available){
    const segments=Array.from(new Intl.Segmenter().segment(label),entry=>entry.segment);
    let low=0,high=segments.length;
    while(low<high){
      const mid=Math.ceil((low+high)/2);
      if(ctx.measureText(segments.slice(0,mid).join('')+'…').width<=available)low=mid;
      else high=mid-1;
    }
    label=segments.slice(0,low).join('').trimEnd()+'…';
  }
  text(ctx,label,x+5,y+height/2+4,13,weight);ctx.restore();
}
async function svgLayer(node){
  if(!node)return null;
  const clone=node.cloneNode(true);
  const props=['stroke','stroke-width','stroke-dasharray','stroke-linecap','stroke-linejoin','fill','opacity','visibility','font','paint-order'];
  const copies=[clone,...clone.querySelectorAll('*')];
  [node,...node.querySelectorAll('*')].forEach((n,i)=>{
    const dst=copies[i], s=css(n);
    for(const prop of props){dst.style.setProperty(prop,s.getPropertyValue(prop));}
    if(n.hasAttribute('marker-end'))dst.setAttribute('marker-end',n.getAttribute('marker-end'));
  });
  const scaleLabels=q('.curve-scale-labels',clone);
  if(scaleLabels)scaleLabels.setAttribute('transform','translate('+scaleLabels.dataset.exportX+' 0)');
  const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)],{type:'image/svg+xml;charset=utf-8'}));
  try { const image=new Image();image.src=url;await image.decode();return image; }
  finally {URL.revokeObjectURL(url);}
}
function rowsForLegend(){
  const swatch=k=>css(q('.legend .'+k+'-key')).backgroundColor;
  return {phase:swatch('phase'),task:swatch('task'),progress:document.documentElement.dataset.colorMode==='phase'?color('group1'):color('progress')};
}
function legend(ctx,y,overlay,baseline){
  let x=pad;
  const entries=[['phase','Phase'],['task','Task'],['progress','Completed'],['milestone','Milestone']];
  if(overlay)entries.push(['planned','Planned'],['actual','Actual']);
  if(baseline)entries.push(['baseline','Baseline']);
  const first=rowsForLegend();
  for(const [key,label] of entries){ctx.fillStyle=first[key]||color(key);ctx.fillRect(x,y-7,11,4);
    text(ctx,label,x+17,y,12,400,'#485c72');x+=ctx.measureText(label).width+36;}
}
const pathColors={
  critical:['#ce3546','#ffe4e6','#a51228'],
  near:['#c27008','#ffedc4','#844401'],
  other:['#284a78','#e7effb','#284a78']
};
function pathLegend(ctx,y){
  ctx.save();
  const thai=document.documentElement.dataset.workspaceLanguage==='th';
  let x=pad;
  for(const [kind,label] of [['critical',thai?'วิกฤต':'Critical'],['near',thai?'ใกล้วิกฤต':'Near critical']]){
    ctx.strokeStyle=pathColors[kind][0];ctx.lineWidth=2;
    ctx.setLineDash(kind==='near'?[4,2]:[]);
    ctx.strokeRect(x+1,y-10,18,10);
    text(ctx,label,x+26,y,12,600,'#354863');
    x+=ctx.measureText(label).width+46;
  }
  text(ctx,thai?'เวลาสำรอง   wd = วันทำงาน   cd = วันปฏิทิน':'Total Float   wd = working days   cd = calendar days',x,y,12,400,'#485c72');
  ctx.restore();
}
async function chartLayout(root,report){
  const pathLabel=root.dataset.pathLabel;
  const view=root.parentElement.dataset.view;
  const gridOnly=view==='list';
  const rows=all('.sheet-row',root), bars=all('.chart-row',root);
  if(!rows.length)throw new Error('ยังไม่มีงานที่แสดงอยู่ในแผน');
  const sheet=q('.sheet-head',root),chart=q('.chart-head',root),left=view==='timeline'?0:Math.round(sheet.scrollWidth),cw=gridOnly?0:Math.round(box(chart).width);
  const xFor=n=>box(n).left-box(chart).left;
  const monthEndInk=n=>n.classList.contains('month-end')?css(n).color:null;
  const col=gridOnly?[]:all('.day',chart).map(n=>({x:xFor(n),w:box(n).width,label:q('.day-number',n)?.textContent??n.textContent,initial:q('.day-initial',n)?.textContent,off:n.classList.contains('off'),today:n.classList.contains('today'),monthEndInk:monthEndInk(n)}));
  const today=q('.today-line',root);
  const daily=chart?.classList.contains('with-weekdays');
  const months=gridOnly?[]:all('.month',chart).map(n=>({
    x:xFor(n),w:box(n).width,label:n.textContent,monthEndInk:monthEndInk(n),
    short:daily?n.textContent.slice(0,3):n.textContent
  }));
  const fields=(left?[...sheet.children]:[]).map(n=>({x:box(n).left-box(sheet).left+sheet.scrollLeft,w:box(n).width,label:n.textContent}));
  const svg=q('.schedule-curve',root),dep=q('.dependencies',root);
  // Crop the same overlay and routing geometry consistently across report pages.
  const curveY=svg?parseFloat(svg.style.top)||0:0;
  let height=0;
  const items=rows.map((r,i)=>{
    const b=gridOnly?r:bars[i],rect=box(b),values=[...r.children].map(c=>{
      const milestone=q('.milestone-toggle',c);
      return milestone?(milestone.checked?'Yes':'—'):q('.txt',c)?.textContent??c.textContent;
    });
    const label=q('.timeline-caption',b);
    const taskHeight=2*parseFloat(b.style.getPropertyValue('--task-center'));
    const badge=q('.float-badge',b);
    const caption=label?{badge:badge?.textContent,name:badge?label.textContent.slice(badge.textContent.length):label.textContent,x:parseFloat(label.style.left),w:box(label).width,h:box(label).height,
      top:box(label).top-rect.top,above:label.classList.contains('above-bar'),inside:label.classList.contains('in-bar')}:null;
    const row={taskHeight:taskHeight||rect.height,label:caption,at:height,h:rect.height,summary:r.classList.contains('summary'),values,indent:parseFloat(q('.task-name',r)?.style.getPropertyValue('--indent'))||0};
    if(!report&&left&&row.summary){
      row.stripe=css(r).getPropertyValue('--phase-color').trim();
      r.classList.remove('selected');
      row.tint=css(r).backgroundColor;
    }
    if(gridOnly){height+=row.h;return row;}
    const bar=q('.bar',b),base=q('.baseline-bar',b);
    if(bar)row.bar={critical:bar.classList.contains('critical-bar'),group:bar.classList.contains('critical-group'),fill:css(bar).backgroundColor,done:css(q('b',bar)).backgroundColor,x:parseFloat(bar.style.left),w:parseFloat(bar.style.width),kind:bar.classList.contains('milestone')?'milestone':bar.classList.contains('phase')?'phase':'task',p:parseFloat(q('b',bar).style.width)/100};
    if(pathLabel&&bar){
      row.risk=bar.classList.contains('path-critical')?'critical':bar.classList.contains('path-near')?'near':'other';
    }
    if(base)row.base={x:parseFloat(base.style.left),w:parseFloat(base.style.width)};
    height+=row.h;return row;
  });
  const hasBase=!!q('.baseline-bar,.baseline-curve',root),todayX=today?parseFloat(today.style.left):null;
  const title=report?.title??q('#title').textContent,range=report?.range??q('#range').textContent;
  const [curve,dependencies]=await Promise.all([svgLayer(svg),svgLayer(dep)]);
  return {pathLabel,width:Math.max(pathLabel?660:0,left+cw+2*pad),left,cw,items,col,months,fields,todayX,curve,dependencies,curveY,hasBase,title,range};
}
function page(data,rows,scale,pageInfo,selectable){
  const {width,left,cw,fields,col,months}=data, x0=pad+left;
  const contentWidth=width-2*pad;
  const bodyHeight=rows.reduce((n,r)=>n+r.h,0),height=header+bodyHeight+footer+(data.pathLabel?28:0);
  const canvas=document.createElement('canvas');canvas.width=Math.ceil(width*scale);canvas.height=Math.ceil(height*scale);
  const ctx=canvas.getContext('2d');ctx.scale(scale,scale);
  if(selectable)textLayers.set(ctx,selectable);
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,width,height);
  text(ctx,data.title,pad,32,23,600);text(ctx,data.range+'   •   '+pageInfo,pad,55,14,400,'#53657a',data.pathLabel?contentWidth:undefined);
  ctx.fillStyle='#f3f6fa';ctx.fillRect(pad,68,contentWidth,header-68);
  for(const f of fields)paintCell(ctx,f.label,pad+f.x,68,f.w,header-68,600);
  for(const m of months){
    const x=x0+m.x;
    const inset=Math.min(4,m.w/8);
    ctx.save();ctx.beginPath();ctx.rect(x,68,m.w,19);ctx.clip();
    ctx.font='600 12px "Segoe UI",Tahoma,sans-serif';ctx.fillStyle=m.monthEndInk||'#192b43';
    const available=m.w-2*inset;
    const label=ctx.measureText(m.label).width<=available?m.label:m.short;
    fillText(ctx,label,x+inset,83,12,available);
    ctx.restore();
  }
  for(const c of col){ctx.fillStyle=c.today?'#e3efff':c.off?'#edf0f5':'#f4f7fb';ctx.fillRect(x0+c.x,87,c.w-1,25);
    const ink=c.monthEndInk||(c.today?'#1856ae':'#40516a');
    if(c.initial){
      const center=x0+c.x+c.w/2;
      ctx.save();ctx.textAlign='center';
      text(ctx,c.label,center,98,11,600,ink);
      text(ctx,c.initial,center,108,9,500,ink);
      ctx.restore();
    }else text(ctx,c.label,x0+c.x+5,104,12,500,ink);
  }
  const drawRowRule=y=>{
    ctx.fillStyle='#c9d3e0';
    ctx.fillRect(pad,y-1,contentWidth,1);
  };
  let y=header;
  drawRowRule(y);
  for(const row of rows){
    ctx.fillStyle=row.summary?'#f4f7fb':'#ffffff';ctx.fillRect(pad,y,contentWidth,row.h);
    if(row.stripe){
      ctx.fillStyle=row.tint;ctx.fillRect(pad,y,left,row.h);
      ctx.fillStyle=row.stripe;ctx.fillRect(pad,y,3,row.h);
    }
    fields.forEach((f,i)=>{const ind=f.label==='Task'?row.indent:0;paintCell(ctx,row.values[i],pad+f.x+ind,y,f.w-ind,row.taskHeight,row.summary?600:400);});
    for(const c of col){if(c.off){ctx.fillStyle='#41537309';ctx.fillRect(x0+c.x,y,c.w,row.h);}
      ctx.fillStyle='#4153731a';ctx.fillRect(x0+c.x,y,1,row.h);}
    const b=row.bar, mid=y+row.taskHeight/2;
    if(b){const x=x0+b.x;ctx.fillStyle=b.fill;
      if(b.kind==='milestone'){ctx.save();ctx.translate(x+5,mid);ctx.rotate(Math.PI/4);ctx.fillRect(-4.5,-4.5,9,9);ctx.restore();}
      else if(b.kind==='phase'){ctx.fillRect(x,mid-3,b.w,7);for(const edge of [x,x+b.w-3])ctx.fillRect(edge,mid,3,5);}
      else{ctx.fillRect(x,mid-8,b.w,16);ctx.fillStyle=b.done;ctx.fillRect(x,mid-8,b.w*b.p,16);}
    }
    const risk=row.risk&&row.risk!=='other';
    if(b&&(risk||b.critical||b.group)){
      ctx.save();ctx.strokeStyle=risk?pathColors[row.risk][0]:color('critical')||'#c62b48';ctx.lineWidth=2;
      if(b.group||row.risk==='near')ctx.setLineDash([4,2]);
      const x=x0+b.x;
      if(b.kind==='milestone'){ctx.translate(x+5,mid);ctx.rotate(Math.PI/4);ctx.strokeRect(-6,-6,12,12);}
      else{const h=b.kind==='phase'?10:19;ctx.strokeRect(x-1,mid-h/2,b.w+2,h);}
      ctx.restore();
    }
    if(row.label){
      const {name,x,w,h,top,above,inside}=row.label;
      const labelY=y+top;
      ctx.save();ctx.beginPath();ctx.rect(x0+x,labelY,w,h);ctx.clip();
      let labelX=x0+x+(inside?4:2);
      if(row.label.badge){
        const [,bg,ink]=pathColors[row.risk];
        ctx.font='600 11px "Segoe UI",Tahoma,sans-serif';
        const size=Math.ceil(ctx.measureText(row.label.badge).width)+8;
        ctx.fillStyle=bg;ctx.fillRect(labelX,labelY+(h-15)/2,size,15);
        text(ctx,row.label.badge,labelX+4,labelY+h/2+4,11,600,ink);
        labelX+=size+4;
      }
      if(inside){ctx.shadowColor='#000';ctx.shadowBlur=2;ctx.shadowOffsetY=1;}
      else{ctx.fillStyle='#fffffff0';ctx.fillRect(labelX-2,labelY,Math.max(0,x0+x+w-labelX+2),h);}
      const size=above?11:12;
      text(ctx,name,labelX,labelY+(h+size)/2-2,size,600,inside?'#fff':'#20354e');ctx.restore();
    }
    if(row.base){ctx.save();ctx.setLineDash([4,3]);ctx.strokeStyle=color('baseline');ctx.lineWidth=2;ctx.beginPath();
      ctx.moveTo(x0+row.base.x,mid+10);ctx.lineTo(x0+row.base.x+row.base.w,mid+10);ctx.stroke();ctx.restore();}
    y+=row.h;
    drawRowRule(y);
  }
  ctx.save();ctx.beginPath();ctx.rect(x0,header,cw,bodyHeight);ctx.clip();
  if(data.dependencies)ctx.drawImage(data.dependencies,x0,header-rows[0].at);
  if(data.curve)ctx.drawImage(data.curve,x0,header-rows[0].at+data.curveY);
  if(data.todayX!=null){
    const x=x0+data.todayX;ctx.strokeStyle='#2874ce';ctx.lineWidth=2;ctx.setLineDash([5,4]);
    ctx.beginPath();ctx.moveTo(x,header);ctx.lineTo(x,header+bodyHeight);ctx.stroke();
  }
  ctx.restore();
  if(data.todayX!=null){
    const x=x0+Math.max(19,Math.min(cw-19,data.todayX));
    ctx.fillStyle='#2874ce';ctx.fillRect(x-17,header,34,13);text(ctx,'Today',x-14,header+10,10,650,'#fff');
  }
  if(cw)legend(ctx,y+27,!!data.curve,data.hasBase);
  if(data.pathLabel)pathLegend(ctx,y+53);
  return canvas;
}
function download(blob,filename){
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
const fileName=title=>title.replace(/[<>:"/\\|?*]/g,'-').trim()||'Project Schedule';
export async function exportChart(mode){
  await document.fonts.ready;
  const {readExportGrid}=await import(/* webpackIgnore: true */ '/app.mjs');
  const data=await readExportGrid(chartLayout,{mode,png:true});
  const total=data.items.reduce((h,r)=>h+r.h,header+footer+(data.pathLabel?28:0));
  const scale=Math.min(2,16000/data.width,16000/total,Math.sqrt(24e6/(data.width*total)));
  if(scale<0.5)throw new Error('แผนยาวเกินความละเอียดของ PNG กรุณาเลือก PDF หรือกรองงานก่อนส่งออก');
  const label={gantt:'Split',list:'Grid',timeline:'Timeline'}[mode];
  const c=page(data,data.items,scale,data.pathLabel?label+'   •   '+data.pathLabel:label);
  const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'));
  if(!blob)throw new Error('สร้างภาพไม่ได้ กรุณาลองส่งออก PDF');
  download(blob,fileName(data.title)+' - '+label+'.png');
}
function addSearchableText(pdf,entries,ratio){
  for(const {text,x,y,size,width} of entries){
    if(!width)continue;
    const unicode=/[^ -~]/.test(text);
    const glyphs=text.replace(/[^ -~]/g,'n');
    const fontSize=Math.max(.5,size*ratio*pdf.internal.scaleFactor);
    pdf.setFontSize(fontSize);
    if(unicode){
      const hex=Array.from({length:text.length},(_,i)=>text.charCodeAt(i).toString(16).padStart(4,'0')).join('');
      pdf.internal.write('/Span << /ActualText <FEFF'+hex+'> >> BDC');
    }
    pdf.text(glyphs,8+x*ratio,8+y*ratio,{renderingMode:'invisible',horizontalScale:width*ratio/pdf.getTextWidth(glyphs)});
    if(unicode)pdf.internal.write('EMC');
  }
}
export async function preparePdf(options){
  const {paper,fit}=options;
  await document.fonts.ready;
  const {readPdfGrid}=await import(/* webpackIgnore: true */ '/app.mjs');
  const data=await readPdfGrid(options,chartLayout);
  const pdf=new jsPDF({orientation:'landscape',unit:'mm',format:paper,compress:true});
  const w=pdf.internal.pageSize.getWidth()-16,h=pdf.internal.pageSize.getHeight()-16;
  const margins=header+footer+(data.pathLabel?28:0);
  const usable=data.width*h/w-margins,pages=[];let group=[],space=0;
  for(const row of data.items){if(fit!=='single'&&group.length&&space+row.h>usable){pages.push(group);group=[];space=0;}group.push(row);space+=row.h;}
  pages.push(group);
  const previews=pages.map((rows,i)=>{
    if(i)pdf.addPage();
    const logicalHeight=rows.reduce((sum,row)=>sum+row.h,margins);
    const pixelScale=Math.min(2,3600/data.width,9600/logicalHeight,Math.sqrt(18e6/(logicalHeight*data.width)));
    const info='Page '+(i+1)+' / '+pages.length+(data.pathLabel?'   •   '+data.pathLabel:'');
    const selectable=[],c=page(data,rows,pixelScale,info,selectable);
    const ratio=Math.min(w/c.width,h/c.height),image=c.toDataURL('image/jpeg',.93);
    const width=c.width*ratio,height=c.height*ratio;
    pdf.addImage(image,'JPEG',8,8,width,height);
    addSearchableText(pdf,selectable,ratio*pixelScale);
    c.width=c.height=0;
    return {image,width,height};
  });
  return {pages:previews,paperWidth:w+16,paperHeight:h+16,save:()=>download(pdf.output('blob'),fileName(data.title)+'.pdf')};
}

