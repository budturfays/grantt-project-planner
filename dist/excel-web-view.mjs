const spreadsheet='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const officeRels='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageRels='http://schemas.openxmlformats.org/package/2006/relationships';
const drawing='http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing';
const drawingMain='http://schemas.openxmlformats.org/drawingml/2006/main';
const xlMime='application/vnd.openxmlformats-officedocument.';
const svgNamespace='http://www.w3.org/2000/svg';
const serialize=node=>new XMLSerializer().serializeToString(node);

function activeRules(rules){
  return Array.from(rules,rule=>{
    if(rule instanceof CSSMediaRule) return matchMedia(rule.conditionText).matches?activeRules(rule.cssRules):'';
    return rule.cssText;
  }).join('\n');
}

export async function captureWebView(board,grid){
  await document.fonts.ready;
  const workspace=board.closest('.workspace'), mode=board.dataset.view;
  const tableWidth=mode==='timeline'?0:parseFloat(grid.style.getPropertyValue('--natural'))||0;
  const chartWidth=mode==='list'?0:parseFloat(grid.style.getPropertyValue('--chart'))||0;
  const width=Math.ceil(Math.max(board.clientWidth,tableWidth+chartWidth));
  const html=document.documentElement.cloneNode(false), body=document.body.cloneNode(false);
  const frame=board.parentElement.cloneNode(false), sheet=workspace.cloneNode(false);
  const captureBoard=board.cloneNode(true), captureGrid=captureBoard.querySelector('#grid');
  const legend=workspace.querySelector('.legend').cloneNode(true);
  const title=document.createElement('div');
  title.className='excel-view-title';
  title.textContent=document.querySelector('#title').textContent;
  const style=document.createElement('style');
  // Inline the app stylesheet and resolve media queries against the current viewport.
  style.textContent=[...document.styleSheets].filter(s=>s.ownerNode?.matches('link[rel=stylesheet]'))
    .map(s=>activeRules(s.cssRules)).join('\n')+`
    html,body{margin:0!important;padding:0!important;background:white!important;display:block!important}
    .workspace{margin:0!important;position:static!important;display:block!important;width:100%;border:0!important;overflow:visible!important}
    .excel-view-title{height:48px;padding:12px 14px;font-size:18px;font-weight:700}
    #board{min-height:0!important;max-height:none!important;height:auto!important;padding:0!important;overflow:hidden!important}
    #board #grid{width:${width}px!important;min-width:0!important}
    #grid :is(.inspect-cursor,.bar-jump){visibility:hidden!important}
    .workspace>.legend{display:flex;align-items:center;padding:6px 14px;height:34px;overflow:hidden}
    `;
  html.append(style,body);body.append(sheet);
  sheet.classList.remove('focused');sheet.append(title,frame);
  frame.append(captureBoard);
  if(mode!=='list')sheet.append(legend);
  if(mode==='gantt'){
    captureGrid.style.setProperty('--left',tableWidth+'px');
    captureGrid.style.setProperty('--table-overflow','0px');
    captureGrid.style.setProperty('--table-scroll','0px');
    captureGrid.classList.remove('pin-wbs','pin-task');
  }
  const labels=captureGrid.querySelector('.curve-scale-labels');
  if(labels)labels.setAttribute('transform','translate('+labels.dataset.exportX+' 0)');
  const height=48+grid.offsetHeight+(mode==='list'?0:34);
  const scale=Math.min(2,12000/width,12000/height,Math.sqrt(20e6/(width*height)));
  const canvas=document.createElement('canvas');
  canvas.width=Math.ceil(width*scale);canvas.height=Math.ceil(height*scale);
  const picture=document.createElementNS(svgNamespace,'svg');
  picture.setAttribute('width',canvas.width);
  picture.setAttribute('height',canvas.height);
  picture.setAttribute('viewBox',`0 0 ${width} ${height}`);
  const viewport=document.createElementNS(svgNamespace,'foreignObject');
  viewport.setAttribute('width',width);viewport.setAttribute('height',height);
  viewport.append(html);picture.append(viewport);
  const image=new Image();
  image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(serialize(picture));
  await image.decode();
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0);
  const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  if(!png) throw new Error('The web view image could not be created.');
  return {width,height,bytes:new Uint8Array(await png.arrayBuffer())};
}

const nodes=(doc,name)=>Array.from(doc.getElementsByTagNameNS('*',name));
function append(parent,name,attributes){
  const node=parent.ownerDocument.createElementNS(parent.namespaceURI,name);
  for(const [key,value] of Object.entries(attributes))node.setAttribute(key,value);
  parent.append(node);return node;
}

export function writeWebView({zip,wb,rels,types},{bytes,width,height}){
  const sheets=nodes(wb,'sheet'), relationships=nodes(rels,'Relationship');
  const paths=suffix=>{
    const name='grantt-web-view'+suffix;
    return {sheet:`worksheets/${name}.xml`,sheetRels:`worksheets/_rels/${name}.xml.rels`,
      art:`drawings/${name}.xml`,artRels:`drawings/_rels/${name}.xml.rels`,image:`media/${name}.png`};
  };
  let suffix='', id='rIdGranttWebView', path=paths(suffix), index=1;
  let link;
  while(true){
    link=relationships.find(node=>node.getAttribute('Id')===id);
    if(link?.getAttribute('Target')===path.sheet&&link.getAttribute('Type')===officeRels+'/worksheet'&&
       sheets.some(node=>node.getAttributeNS(officeRels,'id')===id)) break;
    if(!link&&!Object.values(path).some(part=>zip.entries.has('xl/'+part)))break;
    suffix='-'+(++index);id='rIdGranttWebView'+index;path=paths(suffix);
  }
  if(!link){
    const used=new Set(sheets.map(node=>node.getAttribute('name').toLowerCase()));
    let name='Web View', number=1;
    while(used.has(name.toLowerCase()))name='Web View ('+(++number)+')';
    const sheetId=Math.max(0,...sheets.map(node=>Number(node.getAttribute('sheetId'))))+1;
    const sheet=append(nodes(wb,'sheets')[0],'sheet',{name,sheetId});
    sheet.setAttributeNS(officeRels,'r:id',id);
    append(rels.documentElement,'Relationship',{Id:id,Type:officeRels+'/worksheet',Target:path.sheet});
  }
  const override=(part,mime)=>{
    const PartName='/xl/'+part;
    if(!nodes(types,'Override').some(node=>node.getAttribute('PartName')===PartName)){
      append(types.documentElement,'Override',{PartName,ContentType:mime});
    }
  };
  override(path.sheet,xlMime+'spreadsheetml.worksheet+xml');
  override(path.art,xlMime+'drawing+xml');
  override(path.image,'image/png');
  const relationship=(kind,target)=>`<Relationships xmlns="${packageRels}"><Relationship Id="rId1" Type="${officeRels}/${kind}" Target="../${target}"/></Relationships>`;
  const cx=width*9525,cy=height*9525;
  const put=(part,value)=>zip.set('xl/'+part,value);
  put(path.sheet,`<worksheet xmlns="${spreadsheet}" xmlns:r="${officeRels}"><sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews><sheetData/><drawing r:id="rId1"/></worksheet>`);
  put(path.sheetRels,relationship('drawing',path.art));
  put(path.art,`<xdr:wsDr xmlns:xdr="${drawing}" xmlns:a="${drawingMain}" xmlns:r="${officeRels}">
  <xdr:oneCellAnchor>
    <xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>
    <xdr:ext cx="${cx}" cy="${cy}"/>
    <xdr:pic>
      <xdr:nvPicPr><xdr:cNvPr id="1" name="Web View" descr="Project schedule as shown in the web planner"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>
      <xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>
      <xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr>
    </xdr:pic>
    <xdr:clientData/>
  </xdr:oneCellAnchor></xdr:wsDr>`);
  put(path.artRels,relationship('image',path.image));
  put(path.image,bytes);
  put('_rels/workbook.xml.rels',serialize(rels));
  zip.set('[Content_Types].xml',serialize(types));
}
