import {Zip} from './zip.mjs';
import {iso} from './schedule.mjs';

const ns='http://schemas.openxmlformats.org/';
const office=ns+'officeDocument/2006/relationships';
const header='xmlns:p="'+ns+'presentationml/2006/main" xmlns:a="'+ns+'drawingml/2006/main" xmlns:r="'+office+'"';
const mime='application/vnd.openxmlformats-officedocument.presentationml.';
const xml=v=>String(v).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const units=n=>Math.round(n*9525);
const box=(x,y,w,h)=>'<a:xfrm><a:off x="'+units(x)+'" y="'+units(y)+'"/><a:ext cx="'+units(w)+'" cy="'+units(h)+'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>';
const fill=c=>'<a:solidFill><a:srgbClr val="'+c+'"/></a:solidFill>';
const tree=content=>'<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>'+content+'</p:spTree>';
const relations=items=>'<Relationships xmlns="'+ns+'package/2006/relationships">'+items.map(([kind,path],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+office+'/'+kind+'" Target="'+path+'"/>').join('')+'</Relationships>';
const plain='<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
const font='<a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface="Tahoma"/>';
const theme='<a:theme xmlns:a="'+ns+'drawingml/2006/main" name="Schedule"><a:themeElements><a:clrScheme name="Schedule">'+
  ['dk1','lt1','dk2','lt2','accent1','accent2','accent3','accent4','accent5','accent6','hlink','folHlink'].map((k,i)=>'<a:'+k+'><a:srgbClr val="'+['172C47','FFFFFF','405574','F1F5FA','165AC3','037866','BD561C','9264B5','658496','C29D22','125ACC','83349C'][i]+'"/></a:'+k+'>').join('')+
  '</a:clrScheme><a:fontScheme name="Schedule"><a:majorFont>'+font+'</a:majorFont><a:minorFont>'+font+'</a:minorFont></a:fontScheme>'+
  '<a:fmtScheme name="Schedule"><a:fillStyleLst>'+plain.repeat(3)+'</a:fillStyleLst><a:lnStyleLst>'+('<a:ln w="9525">'+plain+'</a:ln>').repeat(3)+'</a:lnStyleLst><a:effectStyleLst>'+'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)+'</a:effectStyleLst><a:bgFillStyleLst>'+plain.repeat(3)+'</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>';
async function png(src){
  const img=new Image();img.src=src;await img.decode();
  const canvas=document.createElement('canvas');
  const ratio=Math.min(2,2000/img.naturalWidth,1000/img.naturalHeight);
  canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio));
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
  const blob=await new Promise(done=>canvas.toBlob(done));
  return {bytes:new Uint8Array(await blob.arrayBuffer()),ratio:canvas.width/canvas.height};
}
export async function buildDeck(report,logo){
  const empty=new Uint8Array(22);empty.set([80,75,5,6]);
  const zip=new Zip(empty.buffer),types=[],slides=[];
  function part(path,kind,source){
    types.push('<Override PartName="/'+path+'" ContentType="'+(kind==='theme'?'application/vnd.openxmlformats-officedocument.theme+xml':mime+kind+'+xml')+'"/>');
    zip.set(path,source);
  }
  const link=(path,rels)=>zip.set(path,relations(rels));
  link('_rels/.rels',[['officeDocument','ppt/presentation.xml']]);
  part('ppt/theme/theme1.xml','theme',theme);
  part('ppt/slideMasters/slideMaster1.xml','slideMaster','<p:sldMaster '+header+'><p:cSld>'+tree('')+'</p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>');
  link('ppt/slideMasters/_rels/slideMaster1.xml.rels',[['slideLayout','../slideLayouts/slideLayout1.xml'],['theme','../theme/theme1.xml']]);
  part('ppt/slideLayouts/slideLayout1.xml','slideLayout','<p:sldLayout '+header+' type="blank" preserve="1"><p:cSld name="Blank">'+tree('')+'</p:cSld></p:sldLayout>');
  link('ppt/slideLayouts/_rels/slideLayout1.xml.rels',[['slideMaster','../slideMasters/slideMaster1.xml']]);
  const mark=logo?await png(logo):null;
  if(mark)zip.set('ppt/media/logo.png',mark.bytes);
  if(report.curve)zip.set('ppt/media/curve.png',(await png('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(report.curve))).bytes);
  const pages=[['Executive summary']];
  for(const [title,heads,rows] of report.sections){
    for(let i=0;i<rows.length;i+=7)pages.push([title+(rows.length>7?'   ('+(i/7+1)+'/'+Math.ceil(rows.length/7)+')':''),heads,rows.slice(i,i+7)]);
  }
  for(const [title,heads,rows] of pages){
    const index=slides.length+1,rels=[['slideLayout','../slideLayouts/slideLayout1.xml']];
    let body='',id=1;
    function text(value,x,y,w,h,size,color='172C47',bold=false,bg=''){
      body+='<p:sp><p:nvSpPr><p:cNvPr id="'+(++id)+'" name="Text '+id+'"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>'+box(x,y,w,h)+(bg?fill(bg):'<a:noFill/>')+'<a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr anchor="ctr" tIns="0" bIns="0"><a:normAutofit/></a:bodyPr><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="'+size*100+'" b="'+Number(bold)+'">'+fill(color)+'<a:latin typeface="Arial"/><a:cs typeface="Tahoma"/></a:rPr><a:t>'+xml(value)+'</a:t></a:r></a:p></p:txBody></p:sp>';
    }
    function picture(name,x,y,w,h){
      rels.push(['image','../media/'+name+'.png']);
      body+='<p:pic><p:nvPicPr><p:cNvPr id="'+(++id)+'" name="'+name+'"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId'+rels.length+'"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>'+box(x,y,w,h)+'</p:spPr></p:pic>';
    }
    text(report.title,48,17,980,34,15,'165AC3',true);
    text(title,48,53,1160,58,27,'172C47',true);
    if(mark){const w=Math.min(138,62*mark.ratio);picture('logo',1220-w,20,w,w/mark.ratio);}
    if(!heads){
      report.metrics.forEach(([key,val],i)=>{
        text(key,48+i*299,126,288,34,13,'405574',false,'F1F5FA');
        text(val,48+i*299,160,288,49,25,'165AC3',true,'F1F5FA');
      });
      text(report.detail,48,215,1184,42,15);
      if(report.curve)picture('curve',100,263,1078,341);
      else text('No dated work to plot',48,300,1100,60,20);
      text(report.method,48,606,1184,50,12,'405574');
    }else{
      [heads,...rows].forEach((row,j)=>row.forEach((v,i)=>{
        const size=String(v).length>70?11:15;
        text(v,[48,685,891][i],j?168+(j-1)*69:126,[637,206,341][i],j?68:42,j?size:13,j?'172C47':'FFFFFF',!j,!j?'163964':j%2?'F1F5FA':'FFFFFF');
      }));
    }
    text('PROJECT STATUS     /     '+iso(report.now)+'     /     '+report.horizon+' DAY LOOKAHEAD',48,669,900,30,11,'405574',true);
    text(index+' / '+pages.length,1130,669,110,30,12,'165AC3',true);
    slides.push(['slide','slides/slide'+index+'.xml']);
    part('ppt/slides/slide'+index+'.xml','slide','<p:sld '+header+'><p:cSld>'+tree(body)+'</p:cSld></p:sld>');
    link('ppt/slides/_rels/slide'+index+'.xml.rels',rels);
  }
  part('ppt/presentation.xml','presentation.main','<p:presentation '+header+'><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>'+slides.map((_,i)=>'<p:sldId id="'+(256+i)+'" r:id="rId'+(i+2)+'"/>').join('')+'</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>');
  link('ppt/_rels/presentation.xml.rels',[['slideMaster','slideMasters/slideMaster1.xml'],...slides]);
  zip.set('[Content_Types].xml','<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>'+types.join('')+'</Types>');
  return new Blob([await zip.build(false)],{type:mime+'presentation'});
}
export async function downloadDeck(report,logo){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(await buildDeck(report,logo));a.download='Project-status-'+iso(report.now)+'.pptx';
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
