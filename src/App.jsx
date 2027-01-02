import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createPortal, flushSync } from 'react-dom';
import { ConfigProvider, theme, Button, Modal, ColorPicker, Dropdown, Space, Alert, Radio } from 'antd';
import { FileImageOutlined, FilePdfOutlined, DownOutlined, DownloadOutlined, UploadOutlined, PlusOutlined, QuestionCircleOutlined, BgColorsOutlined, TeamOutlined } from '@ant-design/icons';

const config = {
  algorithm: theme.defaultAlgorithm,
  token: {colorPrimary:'#2468d4', colorText:'#192b43', colorBgLayout:'#ffffff', borderRadius:6},
  components: { Layout:{bodyBg:'#ffffff',headerBg:'#ffffff',footerBg:'#ffffff'} }
};
const defaults = {
  group1:['Phase 1','#3976dc'], group2:['Phase 2','#159779'], group3:['Phase 3','#e16b47'],
  group4:['Phase 4','#8c66ca'], group5:['Phase 5','#c08c1f'], group6:['Phase 6','#cc598b'],
  phase:['Phase / Main Task','#326cd4'], task:['Task','#8aafe9'], progress:['Completed','#326cd4'],
  milestone:['Milestone','#b56811'], dependency:['Dependency','#526985'],
  planned:['Planned S-Curve','#324d71'], actual:['Actual S-Curve','#c05a16'], baseline:['Baseline','#8b4fae']
};
const palettes={
  'Workshop':['#3976dc','#159779','#e16b47','#8c66ca','#c08c1f','#cc598b'],
  'Botanical':['#137c68','#648536','#ce7038','#5b73ac','#b64e75','#8b6949'],
  'Spectrum':['#6856cf','#008cba','#dd5c7e','#c78015','#258870','#5078bf'],
  'Restaurant Launch':['#348ff6','#ffaa36','#62c06e','#ff7919','#0ba36b','#dc1453'],
  'Restaurant Accents':['#05aeed','#a879f7','#ed81bd','#f2cd2f','#a6d957','#3d97bd']
};
const storage='schedule.chart.colors.v1';
const previousDefaults={'phase': '#85a5ff', 'task': '#376ab1', 'progress': '#69b1ff', 'milestone': '#ffc069', 'dependency': '#a6b5ca', 'planned': '#f0f0f0', 'actual': '#ffab75', 'baseline': '#c49af1'};
const modeKey='schedule.chart.colorMode';
function initialMode(){try {return localStorage.getItem(modeKey)==='type'?'type':'phase';}catch{return 'phase';}}
function initialColors(){
  let saved={};
  try { const current=localStorage.getItem(storage+'.light');saved=JSON.parse(current ?? localStorage.getItem(storage)) || {};
    if(!current)for(const [key,value] of Object.entries(previousDefaults)){if(saved[key]?.toLowerCase()===value) delete saved[key];} } catch {}
  return Object.fromEntries(Object.entries(defaults).map(([k,[,v]])=>[k,/^#[0-9a-f]{6}$/i.test(saved[k])?saved[k]:v]));
}
function applyColors(colors){
  for (const [key,value] of Object.entries(colors)) document.documentElement.style.setProperty('--g-'+key,value);
}
const q=s=>document.querySelector(s);
const samplePreview=new URLSearchParams(location.search).get('sample')==='1';
const top=q('.top-actions');
const projectHeader=top.closest('.project-head');
const compactHeaderWidth=680;
const file=q('#file');
top.replaceChildren();
top.after(file);
const paletteHost=document.createElement('div');
q('.layer-controls').append(paletteHost);
const exportItems=[
  {key:'xml-export',icon:<DownloadOutlined/>,label:'Export Project XML'},
  {key:'excel',icon:<DownloadOutlined/>,label:'Export Excel'},
  {key:'pdf',icon:<FilePdfOutlined/>,label:'Export PDF'},
  {key:'png',icon:<FileImageOutlined/>,label:'Export PNG',children:[
    {key:'gantt',label:'Split'},{key:'list',label:'Grid'},{key:'timeline',label:'Timeline'}
  ]}
];
function Shell(){
  const [colors,updateColors]=useState(initialColors);
  const [mode,setMode]=useState(initialMode);
  function chooseMode(value){
    document.documentElement.dataset.colorMode=value;setMode(value);
    try {localStorage.setItem(modeKey,value);} catch {}
  }
  const [open,setOpen]=useState(false);
  const [compact,setCompact]=useState(false);
  useEffect(()=>{
    const observer=new ResizeObserver(([entry])=>setCompact(entry.contentRect.width<compactHeaderWidth));
    observer.observe(projectHeader);
    return ()=>observer.disconnect();
  },[]);
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [pdf,setPdf]=useState(null);
  function change(next){
    applyColors(next); updateColors(next);
    try { localStorage.setItem(storage+'.light',JSON.stringify(next)); } catch {}
  }
  async function download(kind){
    if(kind==='xml-export'||kind==='xml-import'){q('[data-act="'+kind+'"]').click();return;}
    if(kind==='excel'){ q('[data-act="export"]').click();return; }
    setError('');setBusy(kind);
    try {
      const {exportChart,preparePdf}=await import('./chart-export.js');
      if(kind==='pdf'){
        const {pdfSettings}=await import(/* webpackIgnore: true */ '/app.mjs');
        setPdf({...pdfSettings(),prepare:preparePdf});
      }else await exportChart(kind);
    } catch(e){setError(e.message || 'สร้างไฟล์ไม่สำเร็จ กรุณาลองอีกครั้ง');}
    finally {setBusy('');}
  }
  const projectItems=[
    ...(!samplePreview&&compact?[{key:'team',icon:<TeamOutlined/>,label:'Team Sync'}]:[]),
    ...(!samplePreview?[{key:'new',icon:<PlusOutlined/>,label:'New project'},{key:'template',label:'New from template'},{key:'report',label:'Share report'}]:[]),
    ...(!samplePreview&&compact?[{key:'import',icon:<UploadOutlined/>,label:'Import Excel'}]:[]),
    ...(!samplePreview?[{key:'xml-import',icon:<UploadOutlined/>,label:'Import Project XML'}]:[]),
    {key:'offline',label:'Install & offline'},
    {key:'help',icon:<QuestionCircleOutlined/>,label:'คู่มือ'},
    ...(compact?[{type:'divider'},...exportItems]:[])
  ];
  return <>
    {createPortal(<>
      <Button id="team-button" hidden={samplePreview||compact} icon={<TeamOutlined/>}>Team Sync</Button>
      {!samplePreview&&<button data-act="new" hidden type="button">New project</button>}
      {!samplePreview&&<button data-act="new-template" hidden type="button">New from template</button>}
      <button data-act="help" hidden type="button">คู่มือ</button>
      {!samplePreview&&<Button data-act="import" hidden={compact} icon={<UploadOutlined/>}>Import Excel</Button>}
      <button data-act="export" hidden type="button">Export Excel</button>
      <button hidden type="button" data-act="xml-import">Import Project XML</button>
      <button hidden type="button" data-act="xml-export">Export Project XML</button>
      {!compact&&<Dropdown rootClassName="project-action-menu" placement="bottomRight" trigger={['click']} menu={{onClick:({key})=>download(key),items:exportItems}}>
        <Button aria-label="Export" type="primary" loading={!!busy} icon={<DownloadOutlined/>}>{busy?'Exporting…':'Export'} <DownOutlined/></Button>
      </Dropdown>}
      <Dropdown rootClassName="project-action-menu" placement="bottomRight" trigger={['click']} menu={{onClick:({key})=>{
        const command={team:'#team-button',new:'[data-act=new]',template:'[data-act=new-template]',report:'[data-act=publish-report]',import:'[data-act=import]',help:'[data-act=help]'}[key];
        if(key==='offline')window.dispatchEvent(new Event('schedule-offline'));
        else if(command)q(command).click();else download(key);
      },items:projectItems}}>
        <Button className="project-more" aria-label="Project actions" loading={compact&&!!busy}>More <DownOutlined/></Button>
      </Dropdown>
    </>,top)}
    {createPortal(<Button size="small" icon={<BgColorsOutlined/>} onClick={()=>setOpen(true)}>Chart colors</Button>,paletteHost)}
    <Modal title="Chart colors" open={open} onCancel={()=>setOpen(false)} footer={<Space>
      <Button onClick={()=>change(initialDefaults())}>Reset colors</Button>
      <Button type="primary" onClick={()=>setOpen(false)}>Done</Button></Space>}>
      <p className="palette-note">เลือกสีเพื่อดูผลบนแผนทันที สีที่เลือกจะใช้ใน PDF และ PNG และจดจำไว้ในเบราว์เซอร์นี้</p>
      <Radio.Group className="palette-mode" aria-label="Color by" value={mode} onChange={e=>chooseMode(e.target.value)}
        options={[{value:'phase',label:'By phase'},{value:'type',label:'By task type'}]} optionType="button" buttonStyle="solid"/>
      {mode==='phase'&&<div className="palette-presets" aria-label="Phase palettes">{Object.entries(palettes).map(([name,swatches])=>{
        const active=swatches.every((value,i)=>colors['group'+(i+1)]===value);
        return <button type="button" key={name} aria-pressed={active} onClick={()=>change({...colors,...Object.fromEntries(swatches.map((v,i)=>['group'+(i+1),v]))})}>
          <span aria-hidden="true">{swatches.map(v=><i key={v} style={{background:v}}/>)}</span>{name}</button>;
      })}</div>}
      <div className="palette-fields">{Object.entries(defaults).filter(([key])=>key.startsWith('group')?mode==='phase':!['phase','task','progress'].includes(key)||mode==='type').map(([key,[label]])=><div key={key} className="palette-field">
        <label id={'color-'+key}>{label}</label>
        <ColorPicker aria-labelledby={'color-'+key} value={colors[key]} disabledAlpha showText onChange={color=>change({...colors,[key]:color.toHexString()})}/>
      </div>)}</div>
    </Modal>
    <Modal title="Export" open={!!error} footer={<Button onClick={()=>setError('')}>Close</Button>} onCancel={()=>setError('')}>
      <Alert type="warning" showIcon message={error}/>
    </Modal>
    {pdf&&<PdfPreview {...pdf} close={()=>setPdf(null)}/>}
  </>;
}
function PdfPreview({pathMode,nearDays=3,phases,columns,fields:initialFields,title:initialTitle,from:initialFrom,to:initialTo,prepare,close}){
  const [phase,setPhase]=useState('');
  const [paper,setPaper]=useState('a3');
  const [fit,setFit]=useState('width');
  const [active,setActive]=useState(0);
  const [zoom,setZoom]=useState(100);
  const [fields,setFields]=useState(initialFields);
  const [title,setTitle]=useState(initialTitle);
  const [filter,setFilter]=useState(pathMode==='critical'?'critical':pathMode?'cpm-'+pathMode:'all');
  const [threshold,setThreshold]=useState(nearDays);
  const [dateMode,setDateMode]=useState('scope');
  const [from,setFrom]=useState(initialFrom);
  const [to,setTo]=useState(initialTo);
  const [showToday,setShowToday]=useState(false);
  const [result,setResult]=useState(null);
  const [error,setError]=useState('');
  const current=result?.pages[active];
  useEffect(()=>{
    let waiting=true;
    setResult(null);setError('');setActive(0);
    const timer=setTimeout(()=>prepare({phase,paper,fit,filter,nearDays:threshold,fields,title,showToday,from:dateMode==='custom'?from:'',to:dateMode==='custom'?to:''})
      .then(value=>{if(waiting)setResult(value);},failure=>{if(waiting)setError(failure.message||'เปิดตัวอย่าง PDF ไม่ได้');}),90);
    return ()=>{waiting=false;clearTimeout(timer);};
  },[phase,paper,fit,filter,threshold,fields,title,showToday,dateMode,from,to,prepare]);
  return <Modal title="PDF Preview" open onCancel={close} width={1010}
    footer={<Space><Button onClick={close}>Cancel</Button>
      <Button type="primary" icon={<DownloadOutlined/>} disabled={!result} onClick={()=>result.save()}>Download PDF</Button></Space>}>
    <div className="pdf-options">
      <label>Scope <select aria-label="Scope" value={phase} onChange={e=>setPhase(e.target.value)}>
        <option value="">Entire project</option>
        {phases.map(option=><option key={option.id} value={option.id}>{option.label}</option>)}
      </select></label>
      <label>Paper <select aria-label="Paper" value={paper} onChange={e=>setPaper(e.target.value)}>
        <option value="a3">A3 landscape</option><option value="a4">A4 landscape</option>
      </select></label>
      <label>Fit <select aria-label="Fit" value={fit} onChange={e=>setFit(e.target.value)}>
        <option value="width">Fit width</option><option value="single">One page</option>
      </select></label>
    </div>
    <details className="pdf-content">
      <summary>Report content</summary>
      <div className="pdf-options">
        <label>Report title <input aria-label="Report title" value={title} maxLength={180} onChange={e=>setTitle(e.target.value)}/></label>
        <label>Task filter <select aria-label="Task filter" value={filter} onChange={e=>setFilter(e.target.value)}>
          <option value="all">All tasks</option><option value="14">Next 14 days</option><option value="overdue">Overdue</option><option value="critical">Critical</option>
          <option value="cpm-risk">Critical &amp; near critical</option>
          <option value="cpm-near">Near critical</option>
          <option value="cpm-longest">Longest Path</option>
          <option value="cpm-all">All scheduled tasks (CPM)</option><option value="milestones">Milestones</option>
        </select></label>
        {['cpm-risk','cpm-near','cpm-all'].includes(filter)&&<label>Near critical up to
          <select aria-label="Near critical up to" value={threshold} onChange={e=>setThreshold(Number(e.target.value))}>
            {[1,2,3,5,7,10,14].map(n=><option key={n} value={n}>{n} wd</option>)}
          </select></label>}
        <label>Timeline <select aria-label="Timeline dates" value={dateMode} onChange={e=>setDateMode(e.target.value)}>
          <option value="scope">Fit report scope</option><option value="custom">Custom dates</option>
        </select></label>
        {dateMode==='custom'&&<><label>From <input type="date" aria-label="PDF from" value={from} onChange={e=>setFrom(e.target.value)}/></label>
          <label>To <input type="date" aria-label="PDF to" value={to} onChange={e=>setTo(e.target.value)}/></label></>}
      </div>
      <fieldset><legend>Columns</legend><div className="pdf-columns">
        {columns.map(([key,label])=><label key={key}><input type="checkbox" checked={key==='task'||fields.includes(key)} disabled={key==='task'}
          onChange={e=>setFields(e.target.checked?[...fields,key]:fields.filter(id=>id!==key))}/> {label}</label>)}
      </div></fieldset>
      <label className="pdf-today"><input type="checkbox" checked={showToday} onChange={e=>setShowToday(e.target.checked)}/> Show Today marker</label>
    </details>
    {error?<Alert type="warning" showIcon message={error}/>:current?<>
      <div className="pdf-preview-window">
        <div className="pdf-preview-paper" style={{width:zoom+'%',aspectRatio:result.paperWidth+'/'+result.paperHeight}}>
          <img src={current.image} alt={'Gantt preview page '+(active+1)}
            style={{top:(800/result.paperHeight)+'%',left:(800/result.paperWidth)+'%',width:(100*current.width/result.paperWidth)+'%'}}/>
        </div>
      </div>
      <div className="pdf-pages">
        <Button size="small" disabled={!active} onClick={()=>setActive(active-1)}>Previous</Button>
        <span aria-live="polite">Page {active+1} / {result.pages.length}</span>
        <Button size="small" disabled={active+1>=result.pages.length} onClick={()=>setActive(active+1)}>Next</Button>
        <select aria-label="Preview zoom" value={zoom} onChange={e=>setZoom(Number(e.target.value))}>
          <option value="100">100%</option><option value="150">150%</option><option value="200">200%</option>
        </select>
      </div>
    </>:<p className="pdf-wait" role="status">กำลังจัดหน้าตัวอย่าง…</p>}
  </Modal>;
}
function initialDefaults(){return Object.fromEntries(Object.entries(defaults).map(([k,[,v]])=>[k,v]));}
document.documentElement.dataset.colorMode=initialMode();
applyColors(initialColors());
const mount=document.createElement('div'); document.body.append(mount);
flushSync(()=>createRoot(mount).render(<ConfigProvider theme={config}><Shell/></ConfigProvider>));
import(/* webpackIgnore: true */ '/app.mjs');

