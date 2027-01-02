import {scheduleCheck} from './schedule-check.mjs';
import {mountSheetTools} from './sheet-tools.mjs';
import {library} from './plan-library.mjs';
import {positionPopover} from './popover-layout.mjs';
import {mountPublisher} from './client-report.mjs';
import {mountSavedViews,mountTemplates} from './planning-views.mjs';
import {traceNetwork} from './dependency-trace.mjs';
import {mountFloatingNotes} from './floating-notes.mjs';
import {mountGanttGestures} from './gantt-gestures.mjs';
import {pathSelection} from './path-report.mjs';
import {criticalPath} from './critical-path.mjs';
import {ranges,dayWidth,timeAxis,mountDivider} from './time-axis.mjs';
import {trackModel,recordChanges,details,bindDetails,openActivity,commentNote,priorityOptions} from './task-tracking.mjs';
import {mountGridEditor} from './grid-editor.mjs';
import {bindPredecessorPicker} from './predecessor-picker.mjs';
import {openVariance,planningDialog} from './planning-dialog.mjs';
import {mountScenario} from './scenario.mjs';
import {mountLaborReport} from './labor-report.mjs';
import {openControls} from './project-controls.mjs';
import {openField,tabs as deskTabs} from './field-center.mjs';
const deskStyle=document.createElement('link');
deskStyle.rel='stylesheet';deskStyle.href=new URL('./field-center.css',import.meta.url);
document.head.append(deskStyle);
import {editCalendars} from './task-calendars.mjs';
import {openCash} from './cash-flow.mjs';
import {mountSheetWindow} from './sheet-window.mjs';
import {chartWindow,miniMap} from './workspace-tools.mjs';
import {mountNavigation} from './navigation.mjs';
import {mountDeskTools} from './desk-tools.mjs';
import {mountColumns} from './column-picker.mjs';
import {overlaySVG,bindOverlay} from './schedule-overlay.mjs';
import {mountRevisions,upgradeRevisions} from './revisions.mjs';
import {mountTeam} from './team-room.mjs';
import {phaseProfiles,taskBreakdown,bindInspector} from './curve-explorer.mjs';
import { progressProfile, seriesFor, curveGraphic } from './progress.mjs';
import { curveReport } from './curve-report.mjs';
import { calculate, changeLevel, day, depText, iso, MAX_LEVEL, MAX_TASKS, monday, newTask, outline, parseDeps, subtreeEnd, today } from './schedule.mjs';
import { exportWorkbook, openWorkbook } from './workbook.mjs';
import { captureWebView } from './excel-web-view.mjs';
import { reviewAiDraft, showDraftBanner } from './ai-draft-review.mjs';

const $=selector=>document.querySelector(selector);
const optionsMenu=$('#schedule-menu'), optionsButton=$('#schedule-options');
const controlsButton=document.createElement('button');
controlsButton.type='button';
controlsButton.className='layer-control';
controlsButton.dataset.act='project-controls';
controlsButton.setAttribute('aria-haspopup','dialog');
controlsButton.textContent='Project Controls';
const taskCalendarButton=controlsButton.cloneNode(false);
taskCalendarButton.dataset.act='task-calendars';
taskCalendarButton.textContent='Task calendars & limits';
optionsMenu.querySelector('[data-act=labor]').before(taskCalendarButton);
optionsMenu.querySelector('[data-act=labor]').before(controlsButton);
const cashButton=controlsButton.cloneNode(false);
cashButton.dataset.act='cash-flow';
cashButton.textContent='Cost & Cash Flow';
const boqButton=cashButton.cloneNode(false);
boqButton.dataset.act='boq';boqButton.textContent='Bill of quantities (BOQ)';
const claimButton=boqButton.cloneNode(false);
claimButton.dataset.act='claims';claimButton.textContent='Progress claims';
const voButton=boqButton.cloneNode(false);
voButton.dataset.act='variations';voButton.textContent='Variation orders (VO)';
const docsButton=boqButton.cloneNode(false);
docsButton.dataset.act='documents';docsButton.textContent='Document control';
const purchaseButton=boqButton.cloneNode(false);
purchaseButton.dataset.act='purchasing';purchaseButton.textContent='Procurement tracker';
controlsButton.after(docsButton,purchaseButton,cashButton,boqButton,voButton,claimButton);
const toolList=optionsMenu.querySelector('.layer-controls');
function menuSection(label,keys){
  const heading=document.createElement('div');
  heading.className='tools-heading';heading.textContent=label;
  toolList.append(heading);
  for(const key of keys){
    const node=optionsMenu.querySelector(key.startsWith('#')?key:'[data-act="'+key+'"]');
    if(node)toolList.append(node);
  }
}
const deskButton=document.createElement('button');
deskButton.className='layer-control team-shortcut';
deskButton.textContent='Project desk';
deskButton.onclick=()=>showDesk('overview');
toolList.append(deskButton);
const aiPlannerButton=document.createElement('button');
aiPlannerButton.className='layer-control team-shortcut';
aiPlannerButton.textContent='AI Planning Assistant';
aiPlannerButton.onclick=async()=>{
  if(!loaded||busy||scenario.active()||samplePreview||draftId||team?.active()||!db)
    return toast('Open a personal plan with local storage and exit What-if first.',true);
  const owner=model,signature=JSON.stringify(model);
  try{
    const {openPlanner}=await import('./ai-planner.mjs');
    openPlanner(async next=>{
      if(busy||scenario.active()||model!==owner||JSON.stringify(model)!==signature||team?.active())
        throw Error('Plan changed. Reopen the assistant.');
      busy=true;
      try{
        const id=crypto.randomUUID();
        await dbRun('readwrite',s=>{
          s.put({id,name:'Before planning · '+model.title,at:Date.now(),model,archive},'library:'+id);
          return s.put({model:next,archive:null},documentKey);
        });
        if(taskDialog.open)taskDialog.close();
        replaceSchedule(next,monday(next.start));
        toast('Plan created · previous plan saved in Project library');
      }finally{busy=false}
    });
  }catch(e){toast(e.message,true)}
};
toolList.append(aiPlannerButton);
const shelf=document.createElement('button');
shelf.className='layer-control team-shortcut';shelf.textContent='Project library';
const homeButton=document.createElement('button');
homeButton.className='layer-control team-shortcut';homeButton.textContent='Projects';
homeButton.onclick=()=>showProjects();
shelf.onclick=showLibrary;toolList.append(homeButton,shelf);
menuSection('Planning',['project-controls','calendar','task-calendars','revisions']);
const checkButton=document.createElement('button');
checkButton.className='layer-control';checkButton.textContent='Schedule check';
checkButton.onclick=()=>reviewSchedule();toolList.append(checkButton);
menuSection('Costs',['labor','cash-flow']);
menuSection('Collaboration',['publish-report','activity']);
const teamTool=document.createElement('button');
teamTool.className='layer-control team-shortcut';
teamTool.type='button';teamTool.textContent='Team Sync & approvals';
teamTool.hidden=new URLSearchParams(location.search).get('sample')==='1';
teamTool.onclick=()=>$('#team-button')?.click();
toolList.append(teamTool);
menuSection('Display',['#columns-open','date-sort','arrows','bar-labels','overlay','touch-edit']);
function placeOptions(){
  if(!optionsMenu.matches(':popover-open'))return;
  if(!positionPopover(optionsMenu,optionsButton,{align:'end',maxWidth:792,minWidth:792,maxHeight:670}))optionsMenu.hidePopover();
}
optionsMenu.addEventListener('toggle',()=>{optionsButton.setAttribute('aria-expanded',optionsMenu.matches(':popover-open'));placeOptions();});
optionsMenu.addEventListener('click',e=>{if(e.target.closest('button'))optionsMenu.hidePopover();});
window.addEventListener('resize',placeOptions);
window.addEventListener('scroll',event=>{if(event.target!==optionsMenu)placeOptions();},true);
window.visualViewport?.addEventListener('resize',placeOptions);
window.visualViewport?.addEventListener('scroll',placeOptions);
const grid=$('#grid'),board=$('#board'),taskDialog=$('#task-dialog'),calDialog=$('#calendar-dialog'),confirmation=$('#confirm-dialog');
const workspace=board.closest('.workspace');
const editTools=$('#edit-tools'),displayTools=$('#toolbar-display'),navigationTools=$('#toolbar-navigation');
const criticalButton=$('[data-act=critical]');
const editing=$('.editing'),phaseButton=$('[data-act=phase]');
const compactTime=$('#compact-time-tools');
const desktop=matchMedia('(min-width: 651px)');
function placeToolbarControls(){
  const width=workspace.clientWidth;
  const editHost=width<1320?$('#compact-edit-tools'):editing;
  if(editTools.parentElement!==editHost)editHost.insertBefore(editTools,editHost===editing?phaseButton:null);
  const displayHost=width<1000?compactTime:$('#toolbar-display-slot');
  const navigationHost=desktop.matches&&width<710?compactTime:$('.time-tools');
  const criticalHost=desktop.matches&&width<760?compactTime:$('#toolbar-critical-slot');
  for(const [control,host] of [[navigationTools,navigationHost],[displayTools,displayHost],[criticalButton,criticalHost]]){
    if(control.parentElement!==host)host.append(control);
  }
  placeOptions();
}
desktop.addEventListener('change',placeToolbarControls);
placeToolbarControls();
let tableOverflow=0;
const tableScroll=()=>Math.max(0,Math.min(board.scrollLeft,tableOverflow));
const timelineScroll=()=>board.scrollLeft-tableScroll();
function syncSharedScroll(){
  if(board.dataset.view!=='gantt')return;
  const offset=tableScroll();
  grid.style.setProperty('--table-scroll',offset+'px');
  grid.querySelector('.sheet-head').scrollLeft=offset;
  grid.querySelector('.sheet-body').scrollLeft=offset;
}
let jumpCache;
const mountBars=chartWindow(board,grid,()=>{jumpCache=null;updateBarJumps()});
const sheetWindow=mountSheetWindow(board,grid);
function updateBarJumps(){
  const chart=grid.querySelector('.chart-body');
  if(!chart)return;
  const rect=chart.getBoundingClientRect(),pane=board.getBoundingClientRect();
  const split=view==='gantt'?parseFloat(grid.style.getPropertyValue('--left')):0;
  const left=Math.max(0,pane.left+board.clientLeft+split-rect.left);
  const right=Math.min(chart.clientWidth,pane.left+board.clientLeft+board.clientWidth-rect.left);
  if(jumpCache?.chart!==chart)jumpCache={chart,buttons:[...chart.querySelectorAll('.bar-jump')].map(button=>({button,start:Number(button.dataset.start),end:Number(button.dataset.end)}))};
  if(jumpCache.left===left&&jumpCache.right===right)return;
  jumpCache.left=left;jumpCache.right=right;
  for(const {button,start,end} of jumpCache.buttons){
    const earlier=end<=left,later=start>=right;
    const hide=!(earlier||later)||right-left<45;
    if(button.hidden!==hide)button.hidden=hide;
    if(button.hidden)continue;
    button.style.left=(earlier?left+5:right-37)+'px';
    const direction=earlier?'left':'right';
    if(button.dataset.direction!==direction)button.dataset.direction=direction;
  }
}
let jumpFrame,lastHorizontal;
board.addEventListener('scroll',()=>{
  if(jumpFrame)return;
  if(board.scrollLeft===lastHorizontal)return;
  jumpFrame=requestAnimationFrame(()=>{
    jumpFrame=0;lastHorizontal=board.scrollLeft;
    syncSharedScroll();updateBarJumps();
  });
});
grid.addEventListener('focusin',event=>{
  if(board.dataset.view!=='gantt'||!event.target.closest('[data-field]'))return;
  const sheet=event.target.closest('.sheet-body');
  if(!sheet)return;
  const pane=sheet.getBoundingClientRect(),field=event.target.getBoundingClientRect();
  const key=event.target.closest('[data-field]').dataset.field;
  if((key==='wbs'&&grid.classList.contains('pin-wbs'))||(key==='task'&&grid.classList.contains('pin-task')))return;
  const left=pane.left+(parseFloat(grid.style.getPropertyValue('--pinned-width'))||0);
  const delta=field.left<left?field.left-left:
    field.right>pane.right&&field.width<=pane.right-left?field.right-pane.right:0;
  const offset=Math.max(0,Math.min(sheet.scrollLeft+delta,tableOverflow));
  if(Math.abs(offset-tableScroll())>1)board.scrollLeft=offset;
  syncSharedScroll();
});
const layoutFloatingNotes=mountFloatingNotes(board);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const dateFormats=new Map();
function fmt(n,style='short') {
  if(n==null) return '—';
  if(!dateFormats.has(style)) {
    const options={
      short:{day:'2-digit',month:'short'}, full:{day:'2-digit',month:'short',year:'numeric'},
      month:{month:'long',year:'numeric'}, label:{weekday:'short',day:'2-digit',month:'short',year:'numeric'}
    };
    dateFormats.set(style,new Intl.DateTimeFormat('en-GB',{timeZone:'UTC',...options[style]}));
  }
  return dateFormats.get(style).format(new Date(n*86400000));
}
const percent=n=>n==null?'—':Math.round(n*100)+'%';
const numeric=value=>value==null||value===''?null:Number(value);
const NOW=today();
const pageParams=new URLSearchParams(location.search);
const draftId=pageParams.get('aiDraft');
const samplePreview=!draftId&&pageParams.get('sample')==='1';
const projectId=pageParams.get('project');
let documentKey=draftId?'ai-draft:'+draftId:!samplePreview&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(projectId)?'project:'+projectId:'active';
$('#sample-banner').hidden=!samplePreview;
const paths={
  settings:'<path d="M10 2h4l1 3 2 1 3-1 2 3-2 2v4l2 2-2 3-3-1-2 1-1 3h-4l-1-3-2-1-3 1-2-3 2-2v-4L2 8l2-3 3 1 2-1z"/><circle cx="12" cy="12" r="3"/>',
  minimize:'<path d="M5 13h14"/>',
  'expand-all':'<path d="m7 8 5-5 5 5M7 16l5 5 5-5M5 12h14"/>',
  'collapse-all':'<path d="m7 3 5 5 5-5M7 21l5-5 5 5M5 12h14"/>',
  undo:'<path d="M9 14 4 9l5-5M4 9h10a5 5 0 0 1 0 10h-3"/>',
  redo:'<path d="m15 14 5-5-5-5m5 5H10a5 5 0 0 0 0 10h3"/>',
  columns:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16m6-16v16"/>',
  revision:'<path d="M3 10a9 9 0 1 1 2 8M3 4v6h6m3-3v5l4 2"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 0 1 6 0c0 2-3 2.5-3 5m0 3h.01"/>',
  upload:'<path d="M12 16V4m-4 4 4-4 4 4M4 16v4h16v-4"/>',
  download:'<path d="M12 4v12m-4-4 4 4 4-4M4 17v3h16v-3"/>',
  folder:'<path d="M3.5 5.5h6l2 2H21v12H3.5z"/>',
  calendar:'<rect x="4" y="6" width="16" height="15" rx="2"/><path d="M8 3v6m8-6v6M4 11h16m-11 4h.01m5.9 0h.01m-5.9 3h.01"/>',
  gantt:'<path d="M4 5h8m-4 7h12m-9 7h7M4 3v4m4 3v4m3 3v4"/>',
  list:'<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  search:'<circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4.5 4.5"/>',
  outdent:'<path d="M4 5h16M4 19h16M11 10h9m-9 4h9m-13 1-3-3 3-3"/>',
  indent:'<path d="M4 5h16M4 19h16M11 10h9m-9 4h9m-16 1 3-3-3-3"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',left:'<path d="m14 6-6 6 6 6"/>',
  right:'<path d="m10 6 6 6-6 6"/>',down:'<path d="m6 9 6 6 6-6"/>',
  dependency:'<circle cx="5" cy="6" r="2"/><circle cx="19" cy="18" r="2"/><path d="M7 6h5v12h5"/>',
  shield:'<path d="m12 3 7 3v5c0 4-2.7 7.6-7 10-4.3-2.4-7-6-7-10V6z"/><path d="m9 11 2 2 4-4"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  delete:'<path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/>',
  layers:'<path d="m12 4 9 5-9 5-9-5zm-9 9 9 5 9-5m-18 4 9 5 9-5"/>',
  progress:'<path d="M5 19V9m5 10V5m5 14v-8m5 8V7"/>',
  edit:'<path d="m14.5 5.5 4 4M5 19l4-.8L20 7l-4-4L5.8 14.8z"/>',
  warn:'<path d="m12 4 9 16H3zm0 6v4m0 3h.01"/>'
};
const icon=(key,size=17)=>'<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">'+paths[key]+'</svg>';
document.querySelectorAll('i[data-icon]').forEach(node=>node.innerHTML=icon(node.dataset.icon));

function sample() {
  const monthStart=day(iso(NOW).slice(0,7)+'-01');
  const start=Math.max(monthStart,monday(NOW));
  const phase=name=>({...newTask(null,true),name});
  const task=(name,parent,duration,progress,lead,before=null,lag=1)=>({
    ...newTask(parent.id),name,duration,progress,lead,mode:before?'Auto':'Manual',manual:before?null:start,deps:before?[{id:before.id,lag}]:[]
  });
  const p1=phase('Engineering & Preparation');
  const a=task('Site survey & verification',p1,2,1,'Site Engineer');
  const b={...task('Shop drawings & approval',p1,4,.75,'Design Team',a),priority:'P2'};
  const c={...task('Material procurement',p1,5,.4,'Procurement',b,-1),priority:'P3'};
  const p2=phase('Installation');
  const d={...task('Support & hanger installation',p2,3,0,'Site Team',c),priority:'P1'};
  const e={...task('Duct & pipe installation',p2,4,0,'MEP Team',d),priority:'P2'};
  const f={...task('Installation inspection',p2,0,0,'QC Engineer',e),priority:'P1'};
  const p3=phase('Testing & Handover');
  const g={...task('Testing & commissioning',p3,2,0,'Commissioning',f),priority:'P1'};
  const h={...task('Client handover',p3,0,0,'Project Manager',g),priority:'P2'};
  const example={title:'MEP Installation Schedule',start,weekend:[0,6],holidays:[],file:'',sheet:'',tasks:[p1,a,b,c,p2,d,e,f,p3,g,h]};
  // Seed progress from the day before work starts through today's reporting date.
  const snapshots=[
    [0,0,0],[.35,0,0],[.85,0,0],[1,.15,0],
    [1,.35,0],[1,.55,.1],[1,.65,.2],[1,.75,.4]
  ].slice(0,NOW-start+2);
  const tracked=[a,b,c],ids=new Map(tracked.map((item,i)=>[item.id,i]));
  tracked.forEach((item,i)=>{item.progress=snapshots.at(-1)[i];});
  const rows=calculate(example).rows;
  example.history=snapshots.map((values,i)=>{
    const reported=rows.map(row=>ids.has(row.task.id)?{...row,progress:values[ids.get(row.task.id)]}:row);
    return progressRecord(start-1+i,progressProfile(reported),phaseProfiles(reported,progressProfile));
  });
  return example;
}

const compactView=matchMedia('(max-width:640px), (pointer:coarse) and (max-height:500px)');
const mobileFocus=document.createElement('button');
mobileFocus.type='button';
mobileFocus.className='mobile-focus';
mobileFocus.dataset.act='focus';
mobileFocus.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+
  '<path class="expand" d="M9 4H4v5M15 4h5v5M4 15v5h5M20 15v5h-5"/>'+
  '<path class="shrink" d="M4 9h5V4M20 9h-5V4M9 20v-5H4M15 20v-5h5"/></svg>';
workspace.append(mobileFocus);
function mountMobileZoom(group){
  const toggle=document.createElement('button');
  toggle.type='button';
  toggle.className='zoom-toggle';
  toggle.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">'+
    '<g><circle cx="10" cy="10" r="7"/><path d="M15 15l6 6M7 10h6M10 7v6"/></g><path d="M6 6l12 12M6 18L18 6"/></svg>';
  group.prepend(toggle);
  let timer;
  function expand(open){
    clearTimeout(timer);
    toggle.setAttribute('aria-expanded',String(open));
    toggle.title=open?'Hide zoom controls':'Show zoom controls';
    toggle.setAttribute('aria-label',toggle.title);
    if(open)timer=setTimeout(()=>{
      if(!group.matches(':has(:focus-visible)'))expand(false);
    },4000);
  }
  const close=()=>expand(false);
  close();
  toggle.addEventListener('click',()=>expand(toggle.getAttribute('aria-expanded')!=='true'));
  group.addEventListener('click',event=>{
    if(compactView.matches&&event.target.closest('[data-act]'))expand(true);
  });
  group.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&toggle.getAttribute('aria-expanded')==='true'){
      event.stopPropagation();
      close();
      toggle.focus();
    }
  });
  function dismiss(event){
    if(toggle.getAttribute('aria-expanded')==='true'&&!group.contains(event.target))close();
  }
  document.addEventListener('pointerdown',dismiss,true);
  document.addEventListener('focusin',dismiss);
  compactView.addEventListener('change',close);
}
mountMobileZoom($('#floating-zoom'));
function setScheduleFocus(on){
  workspace.classList.toggle('focused',on);
  workspace.querySelector('.focus-toggle').setAttribute('aria-pressed',String(on));
  mobileFocus.title=on?'Exit full screen':'Full screen';
  mobileFocus.setAttribute('aria-label',mobileFocus.title);
}
phaseButton.setAttribute('aria-label','Add Phase');
phaseButton.title='Add Phase';
setScheduleFocus(compactView.matches);
const preferredView=()=>compactView.matches?'timeline':'gantt';
var clearSheetSelection;
let model=sample(),archive=null,plan,origin=model.start,span=21,view=compactView.matches?'list':'gantt',arrows=true,query='',selected=model.tasks[1]?.id;
let criticalOn=false,barLabels=true,critical;
try{criticalOn=localStorage.getItem('schedule.criticalPath')==='on';barLabels=localStorage.getItem('schedule.barLabels')!=='off';}catch{}
const labelMeasure=document.createElement('canvas').getContext('2d');
function pathMarker(row,selection=pathFilter){
  if(!selection?.ids.has(row.task.id))return null;
  const id=row.task.id,slack=pathAnalysis.float.get(id);
  if(!slack)return null;
  const thai=document.documentElement.dataset.workspaceLanguage==='th';
  const kind=pathAnalysis.tasks.has(id)?'critical':selection.near.has(id)?'near':'other';
  const status=kind==='critical'?(thai?'วิกฤต':'Critical'):kind==='near'?(thai?'ใกล้วิกฤต':'Near critical'):'';
  const amount=slack.days<0&&slack.work===0?slack.days+' cd':slack.work+' wd';
  const detail=[status,'Total Float '+amount,slack.days+(thai?' วันปฏิทิน':' calendar days')].filter(Boolean).join(' · ');
  return {kind,amount,detail};
}
function barLabel(row,left,right,chartWidth,marker){
  const above=row.summary&&!row.parent;
  let label=row.task.name;
  if(above){
    const duration=row.duration+(row.duration===1?' day':' days');
    label=duration+', '+percent(row.progress)+' '+label;
  }
  labelMeasure.font='600 '+(above?11:12)+'px "Segoe UI",Tahoma,sans-serif';
  const badgeWidth=marker?Math.ceil(labelMeasure.measureText(marker.amount).width)+12:0;
  const desired=labelMeasure.measureText(label).width+(above?5:12)+badgeWidth;
  const inside=!row.summary&&row.duration!==0&&right-left>=desired;
  const gap=row.duration===0?9:6;
  const after=chartWidth-right-gap,before=left-gap;
  const placeBefore=!inside&&after<desired&&before>after;
  const x=above?Math.max(2,Math.min(left,chartWidth-desired-2)):
    inside?left+2:placeBefore?Math.max(0,left-gap-desired):right+gap;
  const room=above?chartWidth-x-2:inside?right-left-4:placeBefore?left-gap-x:after;
  if(room<16)return '';
  const badge=marker&&room>=badgeWidth+16?'<span class="float-badge float-'+marker.kind+'">'+marker.amount+'</span>':'';
  return '<span class="timeline-caption'+(above?' above-bar':inside?' in-bar':'')+'" aria-hidden="true" style="left:'+x+'px;max-width:'+room+'px">'+badge+esc(label)+'</span>';
}
let scale='Days',zoom=100,dateSort=false,fitted=false,boardFilter='all',pathAnalysis,pathFilter;
const splitWidth=mountDivider(board,$('#split-handle'),()=>render());
let team,personalCopy,keepArchive=false;
let overlay=true;try{const old=JSON.parse(localStorage.getItem('newman.schedule.display.v2')||'{}');overlay=localStorage.getItem('schedule-overlay')===null?old.overlay!==false:localStorage.getItem('schedule-overlay')!=='off';}catch{}
let overlaySeries,baselineRows=new Map(),baseProfile=null,visibleFields=[];
const columns=mountColumns({button:$('#columns-open'),dialog:$('#columns-dialog'),getView:()=>view==='timeline'?'gantt':view,render:()=>render()});
const revisions=mountRevisions({getModel:()=>model,getPlan:()=>plan,save:()=>persist(),redraw:()=>render()});
const scenario=mountScenario({read:()=>({model,plan}),fmt,notify:toast,onChange:()=>render(),apply:(tasks,count)=>{
  model.tasks=tasks;render();persist();toast('นำ What-if ไปใช้ '+count+' รายการ',false,true);
}});
const densityKey=()=>compactView.matches?'schedule.mobileRowDensity':'schedule.rowDensity';
function preferredDensity(){
  const fallback=compactView.matches?'compact':'standard';
  try{return localStorage.getItem(densityKey())||fallback;}catch{return fallback;}
}
let density=preferredDensity(),traceId=null,trace=null;
compactView.addEventListener('change',()=>{
  density=preferredDensity();
  render();
});
const mobileActions=document.createElement('div');
mobileActions.className='mobile-row-actions';
mobileActions.innerHTML='<button type="button" data-act="task">+ Task</button><button type="button" data-act="subtask">+ Subtask</button>';
const mobileToolbar=document.createElement('div');
mobileToolbar.className='mobile-toolbar';
mobileToolbar.append(mobileActions);
board.parentElement.after(mobileToolbar);
const planningStrip=$('#planning-strip');
const planningButtons=planningStrip.querySelector('.planning-buttons');
function positionPlanningButtons(){
  if(compactView.matches)mobileToolbar.append(planningButtons);
  else planningStrip.prepend(planningButtons);
}
positionPlanningButtons();
compactView.addEventListener('change',positionPlanningButtons);
const templates=mountTemplates({now:NOW,apply:(next,start)=>replaceSchedule(next,start)});
const views=mountSavedViews({read:()=>({
  view,density,boardFilter,query,scale,span,zoom,origin,fitted,dateSort,collapsed:[...collapsed],
  layout:columns.layout(view==='list'?'list':'gantt'),
  fields:columns.fields(view==='list'?'list':'gantt').map(([key])=>key)
}),apply:applySavedView});
function applySavedView(settings){
  if(['compact','standard','comfortable'].includes(settings.density)){
    density=settings.density;try{localStorage.setItem(densityKey(),density);}catch{}
  }
  if(['gantt','list','timeline'].includes(settings.view)){
    view=settings.view;
    if(settings.layout)columns.restoreLayout(view==='list'?'list':'gantt',settings.layout);
    if(Array.isArray(settings.fields))columns.setFields(view==='list'?'list':'gantt',settings.fields);
    boardFilter=settings.boardFilter??'all';query=settings.query??'';
    $('#search').value=query;
    collapsed=new Set((settings.collapsed??[]).filter(id=>plan.index.has(id)));
    dateSort=Boolean(settings.dateSort);
    scale=Object.hasOwn(ranges,settings.scale)?settings.scale:'Days';
    span=Number.isFinite(settings.span)?Math.max(1,Math.min(settings.span,4000)):21;
    origin=Number.isFinite(settings.origin)?settings.origin:initialDate();
    fitted=Boolean(settings.fitted);
    $('#time-scale').value=scale;
    if(scale==='Days'&&[...$('#span').options].some(option=>Number(option.value)===span))$('#span').value=span;
    board.scrollTop=board.scrollLeft=0;
    if(settings.fit){fitRows(plan.rows);return;}
    setZoom(Number.isFinite(settings.zoom)?settings.zoom:100,false);return;
  }
  render();
}
function beginScenario(){
  if(scenario.active()){scenario.review(selected);return;}
  if(taskDialog.open){
    readDraft();
    if(pending||JSON.stringify(draft)!==JSON.stringify(draftBase)){
      toast('Save or close Task Details before starting What-if.',true);return;
    }
    taskDialog.close();
  }
  if(view==='list')view='gantt';
  scenario.start();
}
let relationshipsDialog;
function openRelationships(){
  if(!trace)return;
  relationshipsDialog??=planningDialog('trace-dialog','Dependency chain','<div class="planning-scroll"></div>');
  const graph=scenario.projection()??plan;
  const sections=[['Upstream tasks',trace.before],['Downstream tasks',trace.after]];
  relationshipsDialog.querySelector('.planning-scroll').innerHTML=sections.map(([label,ids])=>
    '<h3>'+label+'</h3>'+(ids.size?'<table><thead><tr><th>Task</th><th>Assignee</th><th>Finish</th><th>Progress</th></tr></thead><tbody>'+
    graph.rows.filter(row=>ids.has(row.task.id)).map(row=>'<tr><td><button type="button" class="task-link" data-act="jump" data-id="'+esc(row.task.id)+
      '">'+esc(row.wbs+' '+row.task.name)+'</button></td><td>'+esc((row.task.owners??[]).join(', ')||row.task.lead||'—')+
      '</td><td>'+fmt(row.end,'full')+'</td><td>'+percent(row.progress)+'</td></tr>').join('')+'</tbody></table>':'<p>No linked tasks</p>')).join('');
  relationshipsDialog.onclick=event=>{if(event.target.closest('[data-act=jump]'))relationshipsDialog.close();};
  relationshipsDialog.showModal();
}
function renderPlanningStrip(){
  const active=scenario.active(),control=$('#planning-status');
  $('#scenario-actions').hidden=!active;
  workspace.classList.toggle('scenario-active',active);
  action('trace-details').hidden=!trace||active;
  action('scenario-apply').disabled=!scenario.canApply();
  action('what-if').setAttribute('aria-pressed',String(active));
  const trigger=action('trace');
  trigger.disabled=!selected||view==='timeline'&&!plan.index.has(selected);
  trigger.textContent=trace?'Clear trace':'Trace';
  trigger.setAttribute('aria-pressed',String(Boolean(trace)));
  control.hidden=!active&&!trace;
  const title=plan.index.get(traceId)?.task.name;
  control.textContent=active?scenario.summary():trace?title+' · '+trace.before.size+' upstream · '+trace.after.size+' downstream':'';
}
const publisher=mountPublisher({read:()=>({model,plan})});
const labor=mountLaborReport({read:()=>({model,plan}),save:()=>{render();persist();},fmt,today:NOW});
let collapsed=new Set(),draft,draftBase,draftDep,pending,refreshTaskComments,db,toastTimer,busy=false,loaded=false;
const action=name=>$('[data-act="'+name+'"]');
const rowElement=id=>id?grid.querySelector('[data-row="'+id+'"]'):null;
function toast(message,error=false,undo=false) {
  const node=$('#toast');
  node.textContent=message;node.classList.toggle('error',error);clearTimeout(toastTimer);
  if(undo){
    const button=document.createElement('button');
    button.type='button';button.textContent='Undo';
    button.onclick=()=>restoreEdit(false);node.append(button);
  }
  toastTimer=setTimeout(()=>node.textContent='',error||undo?7200:3500);
}
function scheduleImpact(next,id){
  const moved=next.rows.filter(row=>{
    const before=plan.index.get(row.task.id);
    return !row.summary&&row.task.id!==id&&before&&(row.start!==before.start||row.end!==before.end);
  });
  if(!moved.length)return '';
  const example=moved.find(row=>row.duration===0)??moved[0],original=plan.index.get(example.task.id);
  const delta=original.end!=null&&example.end!=null?example.end-original.end:null;
  const shift=delta?((delta>0?'+':'')+delta+' วัน'):fmt(original.start)+' → '+fmt(example.start);
  return 'งานที่ได้รับผลกระทบ '+moved.length+' งาน · '+example.wbs+' '+example.task.name+' '+shift;
}
const scheduleFields=['manual','mode','duration','deps'];
const changedSchedule=(before,after)=>scheduleFields.some(key=>JSON.stringify(before?.[key])!==JSON.stringify(after[key]));
const updatedTasks=(id,patch)=>model.tasks.map(task=>task.id===id?{...task,...patch}:task);
async function commitSchedule(id,patch){
  const previous=plan.index.get(id),task=previous?.task;
  if(!task)return;
  if(scenario.active()){
    if(Object.keys(patch).every(key=>scheduleFields.includes(key)))scenario.stage(id,patch);
    else toast('Apply or discard What-if before editing task details.',true);
    return;
  }
  const tasks=updatedTasks(id,patch),nextTask=tasks.find(item=>item.id===id);
  let impact='';
  if(changedSchedule(task,nextTask)){
    const next=calculate({...model,tasks});
    if(patch.deps&&next.index.get(id)?.cycle&&!previous.cycle){toast('ลิงก์นี้จะทำให้ Predecessor วนกลับมาที่งานเดิม',true);return;}
    impact=scheduleImpact(next,id);
    if(impact&&!await confirm('Apply schedule change?',impact,'Apply'))return;
  }
  Object.assign(task,patch);selected=id;render();persist();
  if(impact)toast(impact,false,true);
}
function initialDate() {
  const rows=calculate(model).rows.filter(row=>row.start!=null);
  if(!rows.length)return monday(model.start??NOW);
  const first=Math.min(...rows.map(row=>row.start)),last=Math.max(...rows.map(row=>row.end??row.start));
  return monday(NOW<first?first:NOW>last?Math.max(first,last-span+7):NOW);
}
function rootPhase(row){
  while(row?.parent)row=row.parent;
  return row;
}
function axisFor(rows){
  const scheduled=rows.filter(row=>row.start!=null&&row.end!=null);
  if(!scheduled.length)return null;
  const origin=Math.min(...scheduled.map(row=>row.start));
  const span=Math.max(...scheduled.map(row=>row.end))-origin+1;
  const scale=span<=28?'Days':span<=140?'Weeks':span<=540?'Months':span<=1800?'Quarters':'Years';
  return {origin,span,scale};
}
function fitRows(rows){
  const axis=axisFor(rows);
  if(!axis){toast('ช่วงนี้ยังไม่มีงานที่กำหนดวันที่');return;}
  ({origin,span,scale}=axis);fitted=true;
  $('#time-scale').value=scale;
  $('#chart-zoom').value=100;
  setZoom(100,false);
  board.scrollLeft=0;
}
function revealBar(row){
  if(!row||row.start==null)return;
  if(row.end<origin||row.start>=origin+span){
    origin=scale==='Hours'?row.start:monday(row.start);board.scrollLeft=0;render();
  }
  const pane=view==='gantt'?parseFloat(grid.style.getPropertyValue('--left')):0;
  const x=(row.start-origin)*parseFloat(grid.style.getPropertyValue('--day'));
  board.scrollLeft=x>0?tableOverflow+Math.max(0,x-(board.clientWidth-pane)*.15):0;
  syncSharedScroll();updateBarJumps();
}
function dbOpen() {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('newman-schedule-v1',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('documents');
    req.onerror=()=>reject(req.error);req.onsuccess=()=>resolve(req.result);
  });
}
function dbRun(mode,operation) {
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('documents',mode),request=operation(tx.objectStore('documents'));
    tx.oncomplete=()=>resolve(request.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
  });
}
const backward=[],forward=[];
let historyModel,historyState;
mountDeskTools({toolList,workspace,board,grid,setScheduleFocus,
  title:()=>model.title,
  steps:()=>scenario.active()?null:{backward,forward,current:historyState},
  restore:restoreEdit});
function snapshot(){
  const {activity,...data}=model;
  return {data:JSON.stringify(data),selected,time:Date.now()};
}
function prepareHistory(){
  if(historyModel===model)return;
  historyModel=model;historyState=snapshot();
  backward.length=forward.length=0;
}
function historyControls(){
  action('undo').disabled=!backward.length;
  action('redo').disabled=!forward.length;
}
function captureEdit(){
  prepareHistory();
  const next=snapshot();
  if(next.data===historyState.data)return;
  backward.push(historyState);
  if(backward.length>30)backward.shift();
  historyState=next;forward.length=0;historyControls();
}
function restoreEdit(redo,count=1){
  const from=redo?forward:backward,to=redo?backward:forward;
  if(!from.length)return;
  while(count-->0&&from.length){to.push(historyState);historyState=from.pop();}
  const data=JSON.parse(historyState.data);
  for(const key of Object.keys(model))if(key!=='activity'&&!Object.hasOwn(data,key))delete model[key];
  Object.assign(model,data);
  selected=model.tasks.some(t=>t.id===historyState.selected)?historyState.selected:model.tasks[0]?.id;
  const selectedRow=outline(model.tasks).index.get(selected);
  for(let parent=selectedRow?.parent;parent;parent=parent.parent)collapsed.delete(parent.task.id);
  render(selected);persist();rowElement(selected)?.scrollIntoView({block:'nearest'});
  toast(redo?'ทำซ้ำการแก้ไขแล้ว':'ย้อนการแก้ไขแล้ว');
}
let backupKey='history:'+documentKey+':';
const saveInfo=document.createElement('button');
saveInfo.className='layer-control';saveInfo.type='button';saveInfo.id='save-info';
const mapButton=document.createElement('button');mapButton.className='layer-control';mapButton.type='button';
mapButton.textContent='Project map';toolList.append(mapButton,saveInfo);
for(const mode of ['Import','Export']){
  const button=document.createElement('button');
  button.type='button';button.className='layer-control';button.dataset.act='xer-'+mode.toLowerCase();
  button.textContent=mode+' Primavera XER';toolList.append(button);
}
mapButton.onclick=()=>miniMap(plan.rows,selected,id=>{
  const row=plan.index.get(id);
  if(!row)return;
  for(let p=row.parent;p;p=p.parent)collapsed.delete(p.task.id);
  selected=id;query='';$('#search').value='';boardFilter='all';
  if(view==='list')view='gantt';
  render(id);revealBar(row);
  const el=rowElement(id);
  if(el)board.scrollTop+=el.getBoundingClientRect().top-board.getBoundingClientRect().top-board.clientHeight/2;
});
let sequence=0;
mountNavigation(optionsMenu,toolList,{showDesk,deskTabs,homeButton,deskButton,shelf,aiPlannerButton,checkButton,teamTool,mapButton,saveInfo});
function saveState(status,text){
  saveInfo.dataset.status=status;saveInfo.textContent=text;
  saveInfo.disabled=status!=='failed'&&status!=='warning';
}
saveState('idle','Local autosave');
saveInfo.onclick=()=>{if(!busy&&loaded&&!samplePreview&&!team?.active()&&!scenario.active())persist()};
window.addEventListener('beforeunload',e=>{
  if(['failed','pending'].includes(saveInfo.dataset.status)){e.preventDefault();e.returnValue=true;}
});
function saveWithBackup(){
  const current={model,archive,at:Date.now()};
  return dbRun('readwrite',store=>{
    const old=store.get(documentKey),cursor=store.get(backupKey);
    cursor.onsuccess=()=>{
      if(!old.result?.model)return;
      const index=cursor.result??0;
      store.put({...old.result,at:Date.now()},backupKey+index);
      store.put((index+1)%8,backupKey);
    };
    return store.put(current,documentKey);
  });
}
async function showProjects(create=false){
  const source=model;
  if(saveInfo.dataset.status==='pending'&&db){
    await dbRun('readonly',s=>s.getKey(documentKey)).catch(()=>{});
  }
  const valid=()=>loaded&&db&&!busy&&!samplePreview&&!draftId&&!scenario.active()&&!team?.active()&&source===model&&
    !['pending','failed'].includes(saveInfo.dataset.status)&&!taskDialog.open;
  if(!valid())return toast('Finish saving and return to your personal plan first.',true);
  try{
    const {projectHome}=await import('./project-home.mjs');
    await projectHome({run:dbRun,current:documentKey,model,valid,create});
  }catch(e){toast('Unable to open Projects. '+e.message,true)}
}
function showLibrary(){
  if(!loaded||busy||!db||samplePreview||team?.active()||scenario.active()||draftId)return toast('Library is available in the local personal workspace.',true);
  const current=model, prefix='library:';
  const valid=()=>current===model&&!busy&&!team?.active()&&!scenario.active();
  library({current,
    source:()=>{
      if(!valid())throw Error('Reopen library before saving.');
      return {model,archive};
    },
    restore:data=>{
      if(!valid())throw Error('Reopen library before restoring.');
      const id=crypto.randomUUID(),name='Restored · '+data.model.title;
      return dbRun('readwrite',s=>s.put({...data,name,id,at:Date.now()},prefix+id));
    },
    get:()=>dbRun('readonly',s=>s.getAll(IDBKeyRange.bound(prefix,prefix+'~'))),
    put:name=>{
      if(!valid())throw Error();
      const id=crypto.randomUUID();
      return dbRun('readwrite',s=>s.put({model,archive,name,id,at:Date.now()},prefix+id));
    },
    remove:id=>dbRun('readwrite',s=>s.delete(prefix+id)),
    open:async id=>{
      const data=await dbRun('readonly',s=>s.get(prefix+id));
      if(!valid()||!data)return false;
      if(taskDialog.open)taskDialog.close();
      model=data.model;archive=data.archive;origin=initialDate();selected=model.tasks[0]?.id;
      traceId=null;query='';boardFilter='all';collapsed.clear();$('#search').value='';
      board.scrollLeft=board.scrollTop=0;render();await persist();return true;
    }});
}
function showDesk(tab){
  if(busy||!loaded||document.querySelector('dialog:modal'))return;
  if(scenario.active())return toast('Apply or discard What-if first.',true);
  const source=model,signature=JSON.stringify(model);
  const unchanged=()=>source===model&&!busy&&!scenario.active()&&JSON.stringify(model)===signature;
  const local=()=>db&&!samplePreview&&!team?.active();
  openField({model,plan,purchases:local()&&!draftId?()=>purchaseButton.click():null,personal:!team?.active()&&!samplePreview,path:pathAnalysis,baseline:revisions.baseline(),tab,
    pathFilter,
    showPath(mode,days){
      boardFilter='paths-'+mode+'-'+days;
      query='';$('#search').value='';traceId=null;
      if(view==='list')view=preferredView();
      board.scrollTop=0;
      fitRows(plan.rows);
      document.querySelector('.board-filters').scrollLeft=0;
    },
    apply(tasks){
      if(!unchanged())return false;
      model.tasks=tasks;render();persist();toast(samplePreview?'Preview updated':'Plan updated');return true;
    },
    history:local()?async()=> (await dbRun('readonly',s=>s.getAll(IDBKeyRange.bound(backupKey+'0',backupKey+'7')))).sort((a,b)=>b.at-a.at):null,
    restore(b){
      if(!local()||!unchanged())return false;
      if(taskDialog.open)taskDialog.close();
      model=b.model;archive=b.archive;selected=model.tasks[0]?.id;origin=initialDate();
      query='';$('#search').value='';boardFilter='all';traceId=null;collapsed.clear();
      board.scrollLeft=board.scrollTop=0;render();persist();toast('Backup restored');return true;
    }});
}
async function persist() {
  captureEdit();recordChanges(model);
  if(samplePreview)return;
  if(team?.active()){team.changed();return;}
  const token=++sequence,source=model;
  saveState('pending','Saving…');
  let warning=false;
  if(!db){saveState("failed","Not saved · Retry");toast('บันทึกในเบราว์เซอร์ไม่ได้ กรุณา Export ก่อนปิดหน้า',true);return;}
  try {
    try{await saveWithBackup()}catch{
      if(token!==sequence||model!==source)return;
      warning=true;
      await dbRun('readwrite',store=>store.put({model,archive},documentKey));
      toast('Saved without backup. Check browser storage.',true);
    }

    if(token===sequence)saveState(warning?'warning':'saved',warning?'Saved without backup · Retry':'Saved locally · '+new Date().toLocaleTimeString());
  } catch {
    if(token!==sequence)return;
    saveState('failed','Not saved · Retry');
    toast('เบราว์เซอร์บันทึกข้อมูลไม่ได้ กรุณา Export ก่อนปิดหน้า',true);
    return;
  }
}
let statusDay=NOW,profile,reportSeries,scopeId='',scopedProfile,scopeLabel,groups;
const setStatusDay=n=>{statusDay=n;renderAnalysis();};
$('#curve-scope').addEventListener('change',event=>{scopeId=event.target.value;renderAnalysis();});
function refreshProgress(){
  profile=progressProfile(plan.rows);groups=phaseProfiles(plan.rows,progressProfile);
  const daily=seriesFor(profile,model.history??[],NOW,NOW);
  const dated=plan.rows.filter(r=>r.start!=null&&r.end!=null);
  $('#project-dates').textContent=dated.length?fmt(Math.min(...dated.map(r=>r.start)),'full')+'  —  '+fmt(Math.max(...dated.map(r=>r.end)),'full'):'ยังไม่ได้กำหนดช่วงงาน';
  overlaySeries=daily;
  const planned=profile.planned(NOW);
  $('#actual-badge').textContent=percent(daily.actual);$('#planned-badge').textContent=percent(planned);
  const variance=daily.actual==null||planned==null?null:Math.round(1000*(daily.actual-planned))/10;
  const varianceBadge=$('#variance-badge');
  varianceBadge.textContent=variance==null?'—':(variance>0?'+':'')+variance+' pp';
  varianceBadge.dataset.tone=variance<0?'behind':variance>0?'ahead':'neutral';
  if($('#analysis-dialog').open)renderAnalysis();
  renderLookahead();
}
function renderLookahead(){
  const mode=$('#look-filter').value;
  const due=plan.rows.filter(row=>matchesLookahead(row,mode)).sort((a,b)=>a.end-b.end||a.start-b.start);
  $('#lookahead').innerHTML=due.length?due.map(row=>{
    const id=esc(row.task.id);
    return '<div class="lookahead-entry" style="--phase-color:'+phaseColor(row)+'">'+
      '<button class="look-row'+(row.end<NOW&&row.progress<1?' is-late':'')+(row.duration===0?' look-milestone':'')+'" data-act="jump" data-id="'+id+'">'+
      '<time>'+fmt(row.end)+'</time><strong>'+esc(row.task.name)+'</strong><small>'+esc(row.wbs)+' · '+percent(row.progress)+'</small></button>'+
      '<button type="button" class="look-trace" data-act="trace-jump" data-id="'+id+'" aria-label="Trace '+esc(row.task.name)+'" title="Trace dependencies">'+
      icon('dependency',15)+'</button></div>';
  }).join(''):'<p>ไม่มีงานตรงกับช่วงที่เลือก</p>';
}
function matchesLookahead(row,mode){
  if(mode==='all')return true;
  if(row.summary||row.end==null)return false;
  if(mode===boardFilter&&pathFilter)return pathFilter.ids.has(row.task.id);
  if(mode==='critical')return pathAnalysis.tasks.has(row.task.id);
  if(mode==='milestones')return row.duration===0;
  if(row.progress>=1)return false;
  return mode==='overdue'?row.end<NOW:row.end>=NOW&&row.start<NOW+Number(mode);
}
const pathChip=document.createElement('button');
pathChip.type='button';
pathChip.id='path-filter';
pathChip.setAttribute('aria-pressed','true');
pathChip.onclick=()=>showDesk('paths');
function refreshBoardFilters(){
  const match=/^paths-(critical|near|risk|longest|all)-(1|2|3|5|7|10|14)$/.exec(boardFilter);
  pathFilter=null;
  if(match){
    const mode=match[1],days=Number(match[2]);
    const {visible,near}=pathSelection(plan.rows,pathAnalysis,days,mode);
    pathFilter={mode,days,near,ids:new Set(visible.map(r=>r.task.id))};
    const thai=document.documentElement.dataset.workspaceLanguage==='th';
    const names=thai?{critical:'วิกฤต',near:'ใกล้วิกฤต',risk:'วิกฤตและใกล้วิกฤต',longest:'Longest Path',all:'งานที่มีวันที่'}:
      {critical:'Critical',near:'Near critical',risk:'Critical & near',longest:'Longest Path',all:'Scheduled'};
    const limit=mode==='near'||mode==='risk'?' ≤ '+days+(thai?' วันทำงาน':' wd'):'';
    pathChip.textContent=names[mode]+limit+' · '+visible.length;
    pathChip.title=thai?'เปลี่ยนตัวกรองเส้นทาง':'Change path filter';
    if(!pathChip.isConnected)document.querySelector('.board-filters [data-value="all"]').after(pathChip);
  }else pathChip.remove();
  for(const button of document.querySelectorAll('[data-act=board-filter]')){
    const mode=button.dataset.value,count=button.querySelector('small');
    button.setAttribute('aria-pressed',String(mode===boardFilter));
    if(count)count.textContent=plan.rows.filter(row=>matchesLookahead(row,mode)).length;
  }
}
function renderAnalysis(){
  const group=groups.get(scopeId);
  if(!group)scopeId='';
  scopedProfile=group?.profile??profile;
  scopeLabel=group?group.root.wbs+' '+group.root.task.name:'Entire project';
  const picker=$('#curve-scope');
  picker.replaceChildren(new Option('Entire project',''),...[...groups].map(([id,g])=>new Option(g.root.wbs+' · '+g.root.task.name,id)));
  picker.value=scopeId;
  const history=group?(model.history??[]).filter(p=>Number.isFinite(p.phases?.[scopeId])).map(p=>({date:p.date,value:p.phases[scopeId]})):model.history??[];
  reportSeries=seriesFor(scopedProfile,history,statusDay,NOW);
  const planned=scopedProfile.planned(statusDay),actual=reportSeries.actual,delta=actual==null||planned==null?null:(actual-planned)*100;
  $('#analysis-project').textContent=model.title;
  $('#status-date').value=iso(statusDay);
  const metric=(title,value,cls='')=>'<div><span>'+title+'</span><strong class="'+cls+'">'+value+'</strong></div>';
  const variance=delta==null?'—':(delta>0?'+':'')+Number(delta.toFixed(1))+' pp';
  $('#curve-details').innerHTML='<div class="curve-metrics">'+metric('Planned',percent(planned))+metric('Actual',percent(actual))+metric('Variance',variance,delta<0?'negative':'')+'</div>'+curveGraphic(scopedProfile,reportSeries,statusDay,fmt)+'<div class="curve-legend"><span class="key-plan">Planned</span><span class="key-actual">Actual</span></div>';
  bindInspector(scopedProfile,reportSeries,statusDay,fmt,setStatusDay);
  $('#weight-table').innerHTML=taskBreakdown(group?.rows??plan.rows,scopedProfile,statusDay,esc,phaseColor);
  $('#history-title').textContent='Progress records ('+reportSeries.saved.length+')';
  const records=reportSeries.saved.map((record,i)=>{
    const target=scopedProfile.planned(record.date),prior=reportSeries.saved[i-1];
    const pp=n=>n==null?'—':(n>0?'+':'')+(100*n).toFixed(1)+' pp';
    return '<tr><td><button class="record-date" data-act="record-date" data-date="'+record.date+'">'+fmt(record.date,'full')+'</button></td><td>'+percent(target)+'</td><td><strong>'+percent(record.value)+'</strong></td><td>'+pp(target==null?null:record.value-target)+'</td><td>'+pp(prior?record.value-prior.value:null)+'</td></tr>';
  }).reverse();
  $('#history-list').innerHTML=records.length?'<table><thead><tr>'+['Report Date','Planned','Actual','Variance','Change'].map(key=>'<th scope="col">'+key+'</th>').join('')+'</tr></thead><tbody>'+records.join('')+'</tbody></table><p class="analysis-note">เลือกวันที่เพื่อดูงวดนั้น Change แสดงผลต่างจากงวดที่บันทึกครั้งก่อน</p>':'<p>ยังไม่มีผลที่บันทึกใน Scope นี้</p>';
  action('record').disabled=profile.actual==null||statusDay>NOW;
  action('curve-export').disabled=!scopedProfile.total;
}
function progressRecord(date,profile,groups){
  return {date,value:profile.actual,phases:Object.fromEntries([...groups]
    .filter(([,group])=>Number.isFinite(group.profile.actual)).map(([id,group])=>[id,group.profile.actual]))};
}
async function recordProgress(){
  if(!profile.total||profile.actual==null||statusDay>NOW)return;
  const prior=(model.history??[]).find(item=>item.date===statusDay);
  if(prior||statusDay!==NOW){
    const message='บันทึกผลทั้งโครงการ '+percent(profile.actual)+' พร้อมผลแต่ละ Phase ณ วันที่ '+fmt(statusDay,'full')+(prior?' แทนรายการเดิม':'');
    if(!await confirm('ยืนยันวันที่รายงาน',message,'Record Progress'))return;
  }
  model.history=[...(model.history??[]).filter(p=>p.date!==statusDay),progressRecord(statusDay,profile,groups)].sort((a,b)=>a.date-b.date);
  await persist();refreshProgress();toast('บันทึกผลวันที่ '+fmt(statusDay)+' แล้ว');
}
$('#status-date').addEventListener('change',ev=>{
  const n=day(ev.target.value);
  if(Number.isFinite(n)){statusDay=n;renderAnalysis();}
});
$('#look-filter').addEventListener('change',renderLookahead);
const renameForm=$('#rename-project-form'),renameButton=$('#rename-project'),nameInput=$('#project-name-input');
function setRenaming(editing){
  renameForm.hidden=!editing;
  $('#project-title-display').hidden=editing;
  if(editing){nameInput.setCustomValidity('');nameInput.value=model.title;nameInput.focus();nameInput.select();}
  else renameButton.focus({preventScroll:true});
}
renameButton.onclick=()=>setRenaming(true);
$('#cancel-rename').onclick=()=>setRenaming(false);
nameInput.oninput=()=>nameInput.setCustomValidity('');
renameForm.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setRenaming(false);}};
renameForm.onsubmit=e=>{
  e.preventDefault();
  const title=nameInput.value.trim();
  if(!title){nameInput.setCustomValidity('กรุณากรอกชื่อแผนงาน');nameInput.reportValidity();return;}
  setRenaming(false);
  if(title!==model.title){model.title=title;render();persist();}
};
function metrics() {
  const title=$('#title');
  title.textContent=model.title;
  title.title=model.title;
  $('#context').textContent=model.file?model.sheet:model.blank?'แผนงานของคุณ':'โครงการตัวอย่าง';
  renderOverview();refreshProgress();
  const baseline=revisions.baseline();
  baselineRows=new Map((baseline?.rows??[]).map(r=>[r.id,r]));
  baseProfile=baseline?progressProfile(baseline.rows):null;
  $('#rev-count').textContent=model.revisions?.length||'';
  const key=$('#base-key');key.hidden=!baseline||view==='list';key.querySelector('em').textContent=baseline?.name??'';
  document.querySelectorAll('.curve-key').forEach(el=>el.hidden=!overlay||view==='list');
  $('#team-button').disabled=!loaded||samplePreview;

}
const phaseColors=Array.from({length:6},(_,i)=>'var(--g-group'+(i+1)+')');
function phaseIndex(row) {
  let phase=row;
  while(phase.parent) phase=phase.parent;
  return Number(phase.wbs)-1;
}
const phaseColor=row=>phaseColors[phaseIndex(row)%phaseColors.length];
function renderOverview() {
  const roots=plan.rows.filter(row=>!row.parent);
  const selectedRoot=plan.index.get(selected)?.wbs.split('.')[0];
  const panel=$('#overview');
  panel.hidden=!roots.length;
  panel.innerHTML=roots.map(row=>{
    const color=phaseColor(row);
    const dates=row.start==null?'ยังไม่กำหนดวันที่':fmt(row.start)+' – '+fmt(row.end);
    const pct=percent(row.progress);
    return '<button type="button" class="phase-stop" data-act="phase-jump" data-id="'+esc(row.task.id)+'" style="--phase-color:'+color+'" aria-current="'+(selectedRoot===row.wbs)+'" title="'+esc(row.task.name)+'">'
      +'<span class="phase-id">WBS '+esc(row.wbs)+'</span><strong>'+esc(row.task.name)+'</strong>'
      +'<span class="phase-foot"><time>'+dates+'</time><b>'+pct+'</b></span><span class="phase-meter"><i style="width:'+((row.progress??0)*100)+'%"></i></span></button>';
  }).join('');
}
function updateOutlineControls(){
  const parents=plan.rows.filter(row=>row.children.length);
  const expand=action('expand-all'),fold=action('collapse-all');
  const filtered=Boolean(query)||boardFilter!=='all';
  expand.disabled=filtered||!parents.some(row=>collapsed.has(row.task.id));
  fold.disabled=filtered||!parents.some(row=>!collapsed.has(row.task.id));
  expand.title=filtered?'ล้างตัวกรองเพื่อขยายงานทุกระดับ':'ขยายงานย่อยทุกระดับ';
  fold.title=filtered?'ล้างตัวกรองเพื่อย่องานทุกระดับ':'ย่อทุกระดับให้เหลือเฉพาะงานระดับบนสุด';
}
function visibleRows() {
  const state=new Set();
  if(!query&&boardFilter==='all') return plan.rows.filter(row=>{
    const hidden=state.has(row.task.parent);
    if(hidden||collapsed.has(row.task.id)) state.add(row.task.id);
    return !hidden;
  });
  for(const row of plan.rows) if(matchesLookahead(row,boardFilter)&&[row.wbs,row.task.name,row.task.lead].join(' ').toLocaleLowerCase().includes(query)) {
    for(let item=row;item&&!state.has(item.task.id);item=item.parent) state.add(item.task.id);
  }
  return plan.rows.filter(row=>state.has(row.task.id));
}
function classes(row) {
  const id=row.task.id;
  return (row.summary?' summary':'')+(id===selected?' selected':'')+
    (id===traceId?' trace-anchor':trace&&!trace.includes(id)?' trace-muted':'');
}
function renderInspectorDependencies(row,current){
  const target=$('#inspector-links');
  const links=traceNetwork(current,row.task.id);
  const entry=(item,label,edge)=>'<div class="inspector-relation"><button type="button" class="task-link" data-act="jump" data-id="'+
    esc(item.task.id)+'">'+esc(item.wbs+' '+item.task.name)+'</button><small>'+label+' · '+esc(linkCaption(edge))+'</small></div>';
  const html=links.incoming.map(edge=>entry(edge.source,'Predecessor',edge)).join('')+
    links.outgoing.map(({edge,row:item})=>entry(item,'Successor',edge)).join('');
  if(target.dataset.content!==html) {
    target.dataset.content=html;
    target.innerHTML=html||'<p class="inspector-muted">No linked tasks</p>';
  }
}
function linkCaption(edge){
  const lag=edge.lag??0;
  const unit=edge.type&&edge.unit!=='calendar'?'wd':'cd';
  return (edge.type??'FS')+(lag?' '+(lag>0?'+':'')+lag+unit:'');
}
function rowHTML(row,fields=visibleFields) {
  const {task}=row,id=task.id;
  const filtered=Boolean(query)||boardFilter!=='all',open=!collapsed.has(id)||filtered;
  const mark=row.children.length?'<button class="row-mark" data-act="collapse" data-id="'+id+'" aria-expanded="'+open+'" aria-label="แสดงหรือซ่อนงานย่อย"'+(filtered?' disabled':'')+'>'+icon(open?'down':'right',15)+'</button>':
    row.summary?'<span class="row-mark">'+icon('folder',14)+'</span>':'';
  const issue=row.issues.length?'<span class="row-warning" title="'+esc(row.issues.join('\n'))+'" aria-label="'+esc(row.issues.join('. '))+'">'+icon('warn',15)+'</span>':'';
  const name='<span class="task-name" style="--indent:'+Math.min(60,(row.level-1)*12)+'px">'+mark+'<span class="txt" title="'+esc(task.name)+'">'+esc(task.name)+'</span>'+issue+
    '<button class="row-edit" data-act="edit" data-id="'+id+'" aria-label="แก้ไข '+esc(task.name)+'" title="Task Details">'+icon('edit',14)+'</button></span>';
  const extra=(value,center='')=>'<span class="extra '+center+'" title="'+esc(value)+'">'+esc(value|| (value===0?0:'—'))+'</span>';
  const base=baselineRows.get(id),baselineEnd=base?.end,delta=baselineEnd==null||row.end==null?0:row.end-baselineEnd;
  const variance=delta?'<small class="finish-delta '+(delta>0?'late':'early')+'" title="Baseline '+fmt(baselineEnd)+' → '+fmt(row.end)+'">'+(delta>0?'+':'')+delta+'d</small>':'';
  const difference=(before,after,unit,scale=1)=>{
    if(before==null||after==null)return '—';
    const value=Math.round((after-before)*scale*10)/10;
    return (value>0?'+':'')+value+' '+unit;
  };
  const slack=pathAnalysis.float.get(id);
  const dateCell=(value,suffix='')=>'<span class="date"'+(row.summary?'':' data-grid-date title="คลิกเพื่อเลือกวันที่"')+'>'+fmt(value)+suffix+'</span>';
  const workEdit=!row.summary&&row.duration!==0&&row.start!=null?' data-grid-work title="คลิกเพื่อแก้วันทำงาน"':'';
  const work='<span class="extra center"'+workEdit+'>'+esc(row.work??'—')+'</span>';
  const milestone=row.summary?'—':'<input type="checkbox" class="milestone-toggle" aria-label="Milestone '+esc(task.name)+'"'+(task.duration===0?' checked':'')+'>';
  const priorityTag=task.priority?'<b class="priority-tag '+esc(task.priority)+'">'+esc(task.priority)+'</b>':'';
  const values={priority:'<span class="extra">'+priorityTag+'</span>',owners:extra((task.owners??[]).join(', ')),wbs:'<span class="wbs" title="'+row.wbs+'"><span>'+row.wbs+'</span></span>',task:name,
    start:dateCell(row.start),end:dateCell(row.end,variance),milestone:'<span class="milestone-cell">'+milestone+'</span>',
    progress:'<span class="progress">'+(row.summary?percent(row.progress):'<button class="quick-percent" data-act="quick-progress" data-id="'+esc(id)+'" aria-label="Update progress '+esc(task.name)+'">'+percent(row.progress)+'</button>')+'</span>',duration:extra(row.duration,'center'),work,
    mode:extra(row.summary?'':task.mode,'center'),dep:extra(depText(task.deps,plan.index)),lead:extra(task.lead),
    float:slack?'<span class="extra center" title="'+slack.days+' calendar days">'+slack.work+' wd</span>':extra(null,'center'),
    estimate:extra(task.estimatedHours,'center'),
    baseStart:extra(fmt(base?.start),'center'),baseEnd:extra(fmt(base?.end),'center'),baseDays:extra(base?.duration,'center'),baseProgress:extra(percent(base?.progress),'center'),
    deltaStart:extra(difference(base?.start,row.start,'d'),'center'),deltaEnd:extra(difference(base?.end,row.end,'d'),'center'),
    deltaDays:extra(difference(base?.duration,row.duration,'d'),'center'),deltaProgress:extra(difference(base?.progress,row.progress,'pp',100),'center')};
  const actions='<div class="row-add-actions"><button type="button" data-act="task" data-id="'+esc(id)+'" title="เพิ่มงานระดับเดียวกันด้านล่าง (Ctrl + Enter)">+ Task</button><button type="button" data-act="subtask" data-id="'+esc(id)+'" title="เพิ่มงานย่อย (Ctrl + Shift + Enter)"'+(row.level>=MAX_LEVEL?' disabled':'')+'>+ Subtask</button></div>';
  return '<div class="sheet-row'+classes(row)+'" style="--phase-color:'+phaseColor(row)+'" tabindex="0" aria-label="'+esc(row.wbs+' '+task.name)+'" data-row="'+id+'">'+fields.map(([key])=>values[key].replace(/^<span/,'<span tabindex="0" data-field="'+key+'"')).join('')+actions+(task.comments?.length?'<div class="sheet-note-lane">'+(view==='list'?commentNote(task):'')+'</div>':'')+'</div>';
}
function gantt(rows,heights,width,axis={origin,span,scale,live:true}) {
  const {origin,span,scale,live}=axis;
  const style=getComputedStyle(live?board:document.documentElement),height=parseInt(style.getPropertyValue('--row')),noteHeight=parseInt(style.getPropertyValue('--comment-lane'));
  const {header,backdrop,todayX}=timeAxis(scale,origin,span,width,plan,axis.showToday===false?null:NOW,fmt,new Map(model.holidays.map(h=>[h.date,h.name])));
  const positions=new Map(),notes=[];
  const last=origin+span-1;
  let top=0;
  const bars=rows.map((row,i)=>{
    const hasNote=axis.includeNotes!==false&&Boolean(row.task.comments?.length);
    const {full=height+(hasNote?noteHeight:0),task=height}=heights[i]??{};
    const center=top+task/2;top+=full;
    const previous=live&&axis.simulated?plan.index.get(row.task.id):null;
    const moved=previous&&(previous.start!==row.start||previous.end!==row.end);
    let bar='';
    if(moved&&previous.start!=null&&previous.end!=null&&previous.end>=origin&&previous.start<=last){
      const left=(Math.max(previous.start,origin)-origin)*width+2;
      const right=(Math.min(previous.end,last)-origin+1)*width-2;
      bar='<span class="sim-previous" aria-hidden="true" style="left:'+left+'px;width:'+Math.max(5,right-left)+'px"></span>';
    }
    if(row.start!=null&&row.end!=null&&row.start<=last&&row.end>=origin) {
      const milestone=row.duration===0;
      const left=(Math.max(row.start,origin)-origin)*width+(milestone?Math.max(0,(width-10)/2):Math.min(3,width*.08));
      const right=milestone?left+10:Math.max(left+2,(Math.min(row.end,last)-origin+1)*width-Math.min(3,width*.08));
      positions.set(row.task.id,{left,right,y:center});
      const marker=axis.pdfPaths?pathMarker(row,axis.pdfPaths):
        live&&(!axis.exporting||axis.pathLabel)&&!axis.simulated?pathMarker(row):null;
      const driving=critical?.tasks.has(row.task.id),group=critical?.summaries.has(row.task.id);
      const title=esc((marker?marker.detail+' · ':driving?'Critical path · ':group?'Contains critical tasks · ':'')+row.task.name+' · '+fmt(row.start)+' – '+fmt(row.end));
      const visibleStart=Math.max(row.start,origin),visibleEnd=Math.min(row.end,last);
      const completedUntil=row.start+(row.end-row.start+1)*(row.progress??0);
      const paint=Math.max(0,Math.min(100,100*(completedUntil-visibleStart)/(visibleEnd-visibleStart+1)));
      bar+='<button tabindex="-1" data-act="edit" data-id="'+row.task.id+'" class="bar '+(milestone?'milestone':row.summary?'phase':'')+(marker?' path-'+marker.kind:'')+(driving?' critical-bar':group?' critical-group':'')+(moved?' sim-changed':'')+
        '" title="'+title+'" aria-label="'+title+'" style="left:'+left+'px;width:'+(right-left)+'px"><b style="width:'+paint+'%"></b></button>';
      if(barLabels||marker&&axis.pdfPaths)bar+=barLabel(row,left,right,span*width,marker);
      if(!row.summary&&!axis.exporting){
        const control=(kind,x,label)=>'<button type="button" class="bar-control '+kind+'" data-bar-control="'+kind+'" data-id="'+esc(row.task.id)+'" style="left:'+Math.max(5,Math.min(span*width-5,x))+'px" aria-label="'+label+' '+esc(row.task.name)+'" title="'+label+'"></button>';
        if(row.start>=origin){
          bar+=control('link-start',left-7,'Link to Start');
          if(!milestone&&right-left>=16)bar+=control('resize-start',left+1,'Drag Start');
        }
        if(row.end<=last){
          bar+=control('link-end',right+7,'Link from Finish');
          if(!milestone&&right-left>=16)bar+=control('resize-end',right-1,'Drag End');
        }
      }
    }
    const old=baselineRows.get(row.task.id);
    if(old?.start!=null&&old?.end!=null&&old.start<=last&&old.end>=origin){
      const l=(Math.max(origin,old.start)-origin)*width+3;
      const r=(Math.min(last,old.end)-origin+1)*width-3;
      bar+='<span class="baseline-bar" title="'+esc(revisions.selectedName()+' · '+fmt(old.start)+' – '+fmt(old.end))+'" style="left:'+l+'px;width:'+Math.max(4,r-l)+'px"></span>';
    }
    if(hasNote){
      const position=positions.get(row.task.id);
      const x=position?.left??4,y=top-noteHeight+2;
      const anchor=position?' data-anchor-x="'+Math.min(position.right,position.left+10)+'" data-anchor-y="'+position.y+'"':'';
      notes.push(commentNote(row.task,'data-x="'+x+'" data-y="'+y+'"'+anchor+' aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight Alt+Home"'));
    }
    if(live&&!axis.exporting&&row.start!=null&&row.end!=null){
      const start=(row.start-origin)*width,end=(row.end-origin+1)*width;
      bar+='<button class="bar-jump" hidden type="button" data-act="show-bar" data-id="'+esc(row.task.id)+'" data-start="'+start+'" data-end="'+end+'" title="'+esc(row.task.name+' · '+fmt(row.start))+'" aria-label="ไปยัง '+esc(row.task.name)+'">'+icon('left',15)+'</button>';
    }
    if(axis.windowRows){axis.windowRows.push({top:top-full,bottom:top,id:row.task.id,html:bar});bar='';}
    return '<div class="chart-row'+classes(row)+'" style="height:'+full+'px;--task-center:'+task/2+'px;--phase-color:'+phaseColor(row)+'">'+bar+'</div>';
  }).join('');
  const links=[],linkBadges=[];
  if(arrows||live&&trace) for(const row of rows) for(const edge of row.edges) {
    const from=positions.get(edge.source.task.id),to=positions.get(row.task.id);
    if(!from||!to||from===to)continue;
    const fromStart=edge.type?.startsWith('S'),toFinish=edge.type?.endsWith('F');
    const sourceDay=fromStart?edge.source.start:edge.source.end,targetDay=toFinish?row.end:row.start;
    if(sourceDay<origin||sourceDay>last||targetDay<origin||targetDay>last)continue;
    const x=fromStart?from.left:from.right,dest=toFinish?to.right:to.left;
    const elbow=Math.max(1,Math.min(span*width-1,x+(fromStart?-8:8))),lane=to.y+(to.y>from.y?-13:13);
    const approach=Math.max(1,Math.min(span*width-1,dest+(toFinish?8:-8)));
    const direct=toFinish?elbow-dest>3:dest-elbow>3;
    const route='M'+x+' '+from.y+'H'+elbow+(direct?'V'+to.y:'V'+lane+'H'+approach+'V'+to.y)+'H'+dest;
    const traced=live&&trace?.links(edge.source.task.id,row.task.id);
    if(traced){
      const caption=linkCaption(edge),labelWidth=caption.length*5.8+8;
      const lx=Math.max(labelWidth/2+1,Math.min(span*width-labelWidth/2-1,elbow)),ly=Math.max(2,lane-8);
      linkBadges.push('<g class="dependency-tag" transform="translate('+lx+' '+ly+')"><rect x="'+(-labelWidth/2)+'" width="'+labelWidth+
        '" height="14"/><text y="10" text-anchor="middle">'+esc(caption)+'</text></g>');
    }
    const kind=edge.invalid?'warning':critical?.links.has(edge)?'critical-link':'normal', active=row.task.id===selected||edge.source.task.id===selected;
    links.push('<path data-link-type="'+(edge.type??'FS')+'" class="'+kind+(active?' active':'')+(traced?' trace-link':live&&trace?' trace-muted':'')+'" d="'+route+'" marker-end="url(#'+kind+'-tip)"/>');
  }
  const marker=(kind,color)=>'<marker id="'+kind+'-tip" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto" markerUnits="userSpaceOnUse"><polygon points="0 0,6 3,0 6" fill="'+color+'"/></marker>';
  const lines=links.length?'<svg class="dependencies" aria-hidden="true" width="'+span*width+'" height="'+top+'"><defs>'+
    marker('normal','#566d58')+marker('warning','#a64a32')+marker('critical-link','#c62b48')+'</defs>'+links.join('')+linkBadges.join('')+'</svg>':'';
  const graph=overlay?overlaySVG({profile,series:overlaySeries,origin,span,width,height:Math.min(top,Math.max(130,Math.min(window.innerHeight*.42,310))),baseProfile}):'';
  const floating=notes.length?'<div class="chart-notes"><svg aria-hidden="true"></svg>'+notes.join('')+'</div>':'';
  return {width:span*width,html:header+'<div class="chart-body">'+backdrop+bars+lines+graph+floating+(todayX==null?'':'<span class="today-line" style="left:'+todayX+'px" aria-hidden="true"></span>')+'</div>'};
}
function updateHierarchyControls(){
  const active=plan.index.get(selected),position=model.tasks.findIndex(task=>task.id===selected);
  mobileActions.hidden=!active||!rowElement(selected);
  mobileActions.lastElementChild.disabled=!active||active.level>=MAX_LEVEL;
  action('outdent').disabled=!active?.parent;
  action('indent').disabled=!active||position<1||!model.tasks.slice(0,position).some(t=>t.parent===active.task.parent)||
    model.tasks.slice(position,subtreeEnd(model.tasks,position)).some(t=>plan.index.get(t.id).level===MAX_LEVEL);
}
function sheetMarkup(rows,fields=visibleFields,windowRow=null){
  const headers=fields.map(([key,label])=>'<span data-column="'+key+'" class="'+(['wbs','task','dep','lead'].includes(key)?'':'center')+'">'+label+'</span>').join('');
  const body=rows.length?rows.map(row=>windowRow?windowRow(row,rowHTML(row,fields)):rowHTML(row,fields)).join(''):'<p class="empty">'+(query||boardFilter!=='all'?'ไม่พบงานที่ตรงกับตัวกรอง':'กด Add Phase หรือ Add Task เพื่อเริ่มแผนงาน')+'</p>';
  return '<div class="sheet-head">'+headers+'</div><div class="sheet-body">'+body+'</div>';
}
function render(focus=null) {
  trackModel(model);upgradeRevisions(model);prepareHistory();historyControls();plan=calculate(model);pathAnalysis=criticalPath(plan.rows,plan.calendar);critical=criticalOn?pathAnalysis:null;metrics();refreshBoardFilters();
  if(!plan.index.has(traceId))traceId=null;
  trace=traceId?traceNetwork(scenario.projection()??plan,traceId):null;
  board.closest('.workspace').dataset.density=density;
  renderPlanningStrip();
  action('critical').setAttribute('aria-pressed',criticalOn);
  action('bar-labels').setAttribute('aria-pressed',barLabels);
  $('.tool-zoom').hidden=view==='list';action('arrows').disabled=view==='list';action('touch-edit').disabled=view==='list';
  action('critical').disabled=view==='list';action('bar-labels').disabled=view==='list';
  $('#critical-key').hidden=!critical?.tasks.size||view==='list';
  let rows=visibleRows();
  if(dateSort){
    const shown=new Set(rows),sorted=[];
    const visit=siblings=>{for(const row of [...siblings].sort((a,b)=>(a.start??Infinity)-(b.start??Infinity))){
      if(shown.has(row)){sorted.push(row);visit(row.children);}
    }};
    visit(plan.rows.filter(row=>!row.parent));rows=sorted;
  }
  $('#span').hidden=scale!=='Days'||fitted;
  displayTools.hidden=navigationTools.hidden=view==='list';
  $('.time-settings').hidden=view==='list';
  $('#count').textContent=rows.length+(rows.length!==plan.rows.length?' / '+plan.rows.length:'')+' รายการ';
  $('#range').textContent=fmt(origin)+' – '+fmt(origin+span-1);
  board.dataset.view=view;
  $('#floating-zoom').hidden=view==='list';
  for(const node of document.querySelectorAll('[data-act=view]')) {
    const active=node.dataset.value===view;
    node.classList.toggle('active',active);node.setAttribute('aria-pressed',active);
  }
  action('arrows').setAttribute('aria-pressed',arrows);
  updateOutlineControls();
  visibleFields=columns.fields(view==='timeline'?'gantt':view);
  const windowed=rows.length>=200&&view!=='timeline';
  const scrollX=board.scrollLeft,scrollY=board.scrollTop;
  const previousOverflow=tableOverflow;
  const natural=columns.size(plan.rows,view==='timeline'?'gantt':view,grid,board,r=>depText(r.task.deps,plan.index),compactView.matches&&density==='compact');
  const leftWidth=splitWidth(natural,view);
  grid.style.setProperty('--natural',natural+'px');
  if(view!=='list'){
    grid.style.setProperty('--left',leftWidth+'px');
    if(view==='gantt'){
      const fields=grid.style.getPropertyValue('--fields').split(' ').map(parseFloat);
      const i=visibleFields.findIndex(([key])=>key==='task');
      const original=fields[i];fields[i]=columns.fittedTask()?original:Math.max(115,original+leftWidth-natural);
      grid.style.setProperty('--natural',(natural-original+fields[i])+'px');
      grid.style.setProperty('--fields',fields.map(n=>n+'px').join(' '));
    }
  }
  board.classList.toggle('unpin',view==='list');
  grid.classList.remove('large-plan');
  const layoutKey=[view,density,innerWidth,board.clientWidth,leftWidth,grid.style.getPropertyValue('--fields'),getComputedStyle(board).getPropertyValue('--row')].join('|');
  const buildRow=sheetWindow.start(windowed?layoutKey:'');
  grid.innerHTML=sheetMarkup(rows,visibleFields,windowed?buildRow:null);
  columns.bind(grid);
  clearSheetSelection?.();
  updateHierarchyControls();
  const sheet=grid.querySelector('.sheet-body');
  tableOverflow=view==='gantt'?Math.max(0,sheet.scrollWidth-sheet.clientWidth):0;
  grid.style.setProperty('--table-overflow',tableOverflow+'px');
  const fieldWidths=grid.style.getPropertyValue('--fields').split(' ').map(parseFloat);
  const widthOf=key=>fieldWidths[visibleFields.findIndex(([id])=>id===key)]??0;
  const wbsWidth=widthOf('wbs');
  const pinWbs=columns.pin()!=='none'&&tableOverflow>0&&wbsWidth>0&&leftWidth-wbsWidth>=76;
  const pinTask=columns.pin()==='auto'&&tableOverflow>0&&leftWidth-widthOf('task')-(pinWbs?wbsWidth:0)>=76;
  grid.classList.toggle('pin-wbs',pinWbs);grid.classList.toggle('pin-task',pinTask);
  grid.style.setProperty('--wbs-width',wbsWidth+'px');
  grid.style.setProperty('--pin-wbs',pinWbs?wbsWidth+'px':'0px');
  grid.style.setProperty('--pinned-width',(pinWbs?wbsWidth:0)+(pinTask?widthOf('task'):0)+'px');
  sheetWindow.connect();
  grid.classList.toggle('large-plan',rows.length>=200);
  redrawChart(rows,leftWidth);
  board.scrollLeft=scrollX>previousOverflow?scrollX-previousOverflow+tableOverflow:Math.min(scrollX,tableOverflow);
  board.scrollTop=scrollY;
  if(windowed)sheetWindow.update();
  syncSharedScroll();
  board.onscroll?.();
  updateBarJumps();
  action('fit-project').disabled=!plan.rows.some(row=>row.start!=null&&row.end!=null);
  const phase=rootPhase(plan.index.get(selected));
  action('fit-phase').disabled=phase?.start==null||phase.end==null;
  action('overlay').disabled=view==='list';action('overlay').setAttribute('aria-pressed',String(overlay));
  revisions.refresh();syncTaskDrawer();
  rowElement(focus)?.focus({preventScroll:true});
}
function sheetHeights(root){
  return Array.from(root.querySelectorAll('.sheet-row'),node=>{
    const full=node.getBoundingClientRect().height;
    const actions=node.querySelector('.row-add-actions')?.getBoundingClientRect().height??0;
    const notes=node.querySelector('.sheet-note-lane')?.getBoundingClientRect().height??0;
    return {full,task:full-actions-notes};
  });
}
function redrawChart(rows,leftWidth){
  mountBars([]);
  grid.querySelectorAll('.chart-head,.chart-body').forEach(n=>n.remove());
  if(view!=='list'){
    const base=parseInt(getComputedStyle(document.documentElement).getPropertyValue('--day'));
    const width=fitted?Math.max(1,board.clientWidth-leftWidth)/span*zoom/100:dayWidth(scale,zoom,board.clientWidth-leftWidth,span,base);
    grid.style.setProperty('--day',width+'px');
    const preview=scenario.projection();
    const chartRows=preview?rows.map(row=>preview.index.get(row.task.id)??row):rows;
    const windowRows=rows.length>=200?[]:null;
    const chart=gantt(chartRows,view==='timeline'?[]:(sheetWindow.sizes()??sheetHeights(grid)),width,{origin,span,scale,live:true,windowRows,simulated:!!preview});
    grid.style.setProperty('--chart',chart.width+'px');
    grid.insertAdjacentHTML('beforeend',chart.html);
    if(windowRows)mountBars(windowRows);
  }
  layoutFloatingNotes(grid.querySelector('.chart-body'));
  bindOverlay({board,grid,origin,span,profile,series:overlaySeries,fmt});
  updateBarJumps();
}
const exportMeasure=document.createElement('canvas').getContext('2d');
function readExportLayout({mode,rows,fields,axis,width,includeNotes=false},read){
  const stage=document.createElement('div'),output=document.createElement('div'),copy=document.createElement('div');
  stage.className='export-stage';stage.inert=true;
  output.className='board export-board';output.dataset.view=mode;
  copy.className='grid export-grid';
  if(axis.pathLabel)copy.dataset.pathLabel=axis.pathLabel.replace(/\d+$/,String(rows.filter(r=>!r.summary).length));
  copy.innerHTML=sheetMarkup(rows,fields);
  copy.querySelectorAll('.row-add-actions,.row-edit').forEach(node=>node.remove());
  if(!includeNotes)copy.querySelectorAll('.sheet-note-lane').forEach(node=>node.remove());

  const boardStyle=getComputedStyle(board),mainHeight=parseFloat(boardStyle.getPropertyValue('--row'));
  const noteHeight=includeNotes&&rows.some(row=>row.task.comments?.length)?parseFloat(boardStyle.getPropertyValue('--comment-lane')):0;
  const rowHeight=mainHeight+noteHeight;
  copy.style.setProperty('--export-row',rowHeight+'px');
  copy.style.setProperty('--export-main-row',mainHeight+'px');
  const liveWidths=grid.style.getPropertyValue('--fields').split(' ').map(parseFloat);
  exportMeasure.font='700 14px '+boardStyle.fontFamily;
  const widths=fields.map(([key,label,min])=>{
    const task=key==='task';
    const current=liveWidths[visibleFields.findIndex(([id])=>id===key)]??min;
    let needed=exportMeasure.measureText(label).width+22;
    for(const cell of copy.querySelectorAll('[data-field="'+key+'"]')){
      const value=(cell.querySelector('.txt')?.textContent??cell.textContent).replace(/\s+/g,' ').trim();
      const adornments=task?(parseFloat(cell.style.getPropertyValue('--indent'))||0)+
        (cell.querySelector('.row-mark')?26:0)+(cell.querySelector('.row-warning')?20:0):0;
      needed=Math.max(needed,exportMeasure.measureText(value).width+adornments+22);
    }
    return Math.ceil(Math.max(current,Math.min(task?520:260,needed)));
  });
  const left=mode==='timeline'?0:widths.reduce((sum,value)=>sum+value,0);
  const timelineWidth=mode==='list'?0:axis.span*width;
  copy.style.setProperty('--fields',widths.map(value=>value+'px').join(' '));
  copy.style.setProperty('--left',left+'px');
  copy.style.setProperty('--natural',left+'px');
  copy.style.setProperty('--chart',timelineWidth+'px');
  copy.style.setProperty('--day',width+'px');
  const bodyWidth=Math.ceil(left+timelineWidth);
  output.style.width=copy.style.width=bodyWidth+'px';
  output.append(copy);stage.append(output);document.body.append(stage);
  try{
    if(mode!=='list'){
      const preview=axis.simulated?scenario.projection():null;
      const chartRows=preview?rows.map(row=>preview.index.get(row.task.id)??row):rows;
      const heights=rows.map(()=>({full:rowHeight,task:mainHeight}));
      copy.insertAdjacentHTML('beforeend',gantt(chartRows,heights,width,{...axis,includeNotes,exporting:true}).html);
      if(includeNotes)layoutFloatingNotes(copy.querySelector('.chart-body'));
    }
    return read(copy);
  }finally{stage.remove();}
}
export function readExportGrid(read,{includeNotes=false,mode=view,png=false}={}){
  const pathLabel=png&&mode!=='list'&&pathFilter&&!scenario.projection()?pathChip.textContent:'';
  const rows=Array.from(grid.querySelectorAll('.sheet-row'),node=>plan.index.get(node.dataset.row));
  const fields=mode===view?visibleFields:columns.fields(mode==='list'?'list':'gantt');
  const width=view==='list'&&mode!=='list'
    ?dayWidth(scale,zoom,board.clientWidth,span,parseInt(getComputedStyle(document.documentElement).getPropertyValue('--day')))
    :parseFloat(grid.style.getPropertyValue('--day'))||0;
  return readExportLayout({mode,rows,fields,includeNotes,
    axis:{origin,span,scale,live:true,pathLabel,simulated:!!scenario.projection()},
    width},read);
}
export function pdfPhases(){
  return plan.rows.filter(row=>!row.parent&&row.summary&&row.start!=null).map(row=>({
    id:row.task.id,label:row.wbs+' · '+row.task.name
  }));
}
export function pdfSettings(){
  const project=axisFor(plan.rows);
  return {pathMode:pathFilter?.mode,nearDays:pathFilter?.days,phases:pdfPhases(),columns:columns.available(),fields:visibleFields.map(([id])=>id),
    from:iso(project?.origin),to:project?iso(project.origin+project.span-1):'',title:model.title};
}
export function readPdfGrid(options,read){
  const {phase:phaseId,filter,from,to,showToday}=options;
  const phase=phaseId?plan.index.get(phaseId):null;
  if(phaseId&&!phase)throw new Error('Phase นี้ไม่อยู่ในแผนแล้ว');
  const scope=phase?plan.rows.filter(row=>row===phase||row.wbs.startsWith(phase.wbs+'.')):plan.rows;
  const start=from?day(from):null,end=to?day(to):null;
  if((from||to)&&(!Number.isInteger(start)||!Number.isInteger(end)||start>end||start<day('1901-01-01')||end>day('2199-12-31')))throw new Error('เลือกช่วงวันที่ PDF ให้ถูกต้อง');
  const modes={risk:'Critical & near',near:'Near critical',longest:'Longest Path',critical:'Critical',all:'Scheduled'};
  const mode=filter?.startsWith('cpm-')?filter.slice(4):filter==='critical'?'critical':null;
  const days=options.nearDays??3;
  const analysis=mode&&Object.hasOwn(modes,mode)?pathSelection(plan.rows,pathAnalysis,days,mode):null;
  const pdfPaths=analysis?{ids:new Set(analysis.visible.map(r=>r.task.id)),near:analysis.near}:null;
  const show=new Set();
  for(const row of scope){
    const include=pdfPaths?pdfPaths.ids.has(row.task.id):matchesLookahead(row,filter||'all');
    if(!include||(start!=null&&(row.end==null||row.end<start||row.start>end)))continue;
    for(let current=row;current;current=current.parent){show.add(current);if(current===phase)break;}
  }
  const rows=scope.filter(row=>show.has(row));
  const axis=axisFor(rows);
  if(!axis&&pdfPaths)throw new Error('ไม่มีงานตรงกับตัวกรอง CPM ในช่วงที่เลือก ลองเปลี่ยนเกณฑ์หรือช่วงวันที่');
  if(!axis)throw new Error('ยังไม่มีงานที่กำหนดวันที่สำหรับ PDF');
  if(start!=null)Object.assign(axis,axisFor([{start,end}]));
  axis.showToday=showToday!==false;
  if(pdfPaths){
    const threshold=mode==='risk'||mode==='near'?' ≤ '+days+' wd':'';
    axis.pathLabel=modes[mode]+threshold+' · '+pdfPaths.ids.size;
    axis.pdfPaths=pdfPaths;
  }
  const definitions=options.fields?columns.available().filter(([key])=>key==='task'||options.fields.includes(key)):visibleFields;
  const width=Math.max(420,Math.min(1200,axis.span*36))/axis.span;
  return readExportLayout({mode:'gantt',rows,fields:definitions,axis,width},copy=>{
    const dates=fmt(axis.origin,'full')+' – '+fmt(axis.origin+axis.span-1,'full');
    return read(copy,{title:options.title?.trim()||model.title,range:phase?phase.task.name+' · '+dates:dates});
  });
}
const field=(label,control,hint='')=>'<label class="field"><span>'+label+'</span>'+control+(hint?'<small>'+hint+'</small>':'')+'</label>';
const projectedTasks=()=>{
  const tasks=[...model.tasks];
  if(pending) tasks.splice(pending.index,0,draft);
  else return tasks.map(task=>{
    if(task.id!==draft.id)return task;
    const merged={...task};
    for(const [key,value] of Object.entries(draft)){
      if(!draftBase||JSON.stringify(value)!==JSON.stringify(draftBase[key]))merged[key]=value;
    }
    return merged;
  });
  return tasks;
};
function readDraft() {
  const f=new FormData($('#task-form'));
  draft.name=String(f.get('name')).trim();draft.lead=String(f.get('lead')).trim();
  draft.owners=String(f.get('owners')??'').split(',').map(x=>x.trim()).filter(Boolean);
  draft.priority=String(f.get('priority')??'');draft.description=String(f.get('description')??'');
  if(f.has('estimate')) draft.estimatedHours=numeric(f.get('estimate'));
  if(!f.has('mode')) return;
  draft.mode=f.get('mode');
  if(draft.mode==='Manual') draft.manual=day(f.get('start'));
  draft.duration=numeric(f.get('duration'));
  const p=numeric(f.get('progress'));draft.progress=p==null?null:p/100;
  const pred=String(f.get('dep'));
  draft.deps=draftBase&&pred===draftDep?draftBase.deps:parseDeps(pred,outline(projectedTasks()).byWbs);
}
function previewDraft() {
  readDraft();
  const next=calculate({...model,tasks:projectedTasks()}),row=next.index.get(draft.id);
  const start=$('#manual-start');
  if(start&&draft.mode==='Auto') start.value=iso(row.start);
  const pct=row.progress==null?null:Math.round(row.progress*100);
  const progress=$('#inspector-progress'),status=$('#inspector-status');
  if(progress&&progress!==document.activeElement)progress.value=pct??0;
  status.dataset.state=row.progress===1?'done':row.progress>0?'active':'pending';
  status.textContent=row.progress===1?'Complete':row.progress>0?'In progress':pct==null?'Unreported':'Not started';
  $('#inspector-percent').textContent=pct==null?'—':pct+'%';
  $('#inspector-owners').innerHTML=(draft.owners??[]).map(owner=>{
    const initials=owner.trim().split(/\s+/).slice(0,2).map(part=>Array.from(part)[0]).join('').toLocaleUpperCase();
    return '<span class="inspector-owner"><span aria-hidden="true">'+esc(initials)+'</span>'+esc(owner)+'</span>';
  }).join('')||'<button type="button" class="task-link" data-inspector-assign>Assign</button>';
  const priority=$('#task-form [name=priority]');
  priority.dataset.priority=priority.value;
  $('#formula').innerHTML='<dl>'+
    [['Start date',fmt(row.start,'full')],['End date',fmt(row.end,'full')],
    ['Est. hours',draft.estimatedHours==null?'—':draft.estimatedHours+' h'],
    ['Duration',row.duration==null?'—':row.duration===0?'Milestone':row.duration+' calendar days']].map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl>';
  renderInspectorDependencies(row,next);
  $('#warnings').innerHTML=row.issues.length?'<p class="warning-box">'+row.issues.map(esc).join('<br>')+'</p>':'';
  const impact=$('#task-impact');
  impact.textContent=changedSchedule(plan.index.get(draft.id)?.task,row.task)?scheduleImpact(next,draft.id):'';
  impact.hidden=!impact.textContent;
}
function minimizeTaskDetails(minimized){
  if(!taskDialog.open||pending||!draft)return;
  const resume=$('#resume-task');
  taskDialog.hidden=minimized;resume.hidden=!minimized;
  if(minimized){
    resume.querySelector('span').textContent='Details · '+draft.name;
    resume.focus({preventScroll:true});
  }else{
    if(matchMedia('(max-width:760px)').matches)board.scrollIntoView({block:'start'});
    action('task-minimize').focus({preventScroll:true});
  }
}
function focusTaskComments(){
  const heading=$('#comments-heading');
  heading.scrollIntoView({block:'start'});
  heading.focus({preventScroll:true});
}
async function showTask(task,newPosition=null,comments=false) {
  if(taskDialog.open){
    if(pending)return;
    if(newPosition==null&&draft.id===task.id){
      if(taskDialog.hidden)minimizeTaskDetails(false);
      if(comments)focusTaskComments();
      return;
    }
    readDraft();
    if(JSON.stringify(draft)!==JSON.stringify(draftBase)&&
      !await confirm('ทิ้งการแก้ไขที่ยังไม่บันทึก?', 'บันทึกงานนี้ก่อน หากต้องการเก็บการแก้ไข', 'Discard'))return;
    taskDialog.addEventListener('close',()=>showTask(plan.index.get(task.id)?.task??task,newPosition,comments),{once:true});
    taskDialog.close();return;
  }
  draft=structuredClone(task);draftBase=null;draftDep=null;
  pending=newPosition==null?null:{index:newPosition};
  const row=calculate({...model,tasks:projectedTasks()}).index.get(task.id);
  if(!pending) {selected=task.id;render(selected);}
  $('#detail-project').textContent=model.title;
  $('#detail-title').textContent=row.summary?'Phase Details':'Task Details';
  taskDialog.style.setProperty('--inspector-accent',phaseColor(row));
  action('delete').hidden=Boolean(pending);
  const name='<textarea class="inspector-name" aria-label="Task" name="name" required maxlength="180" rows="1">'+esc(task.name)+'</textarea>';
  const lead=field('Lead','<input name="lead" maxlength="100" value="'+esc(task.lead)+'">');
  const owners=field('Assignees','<input name="owners" maxlength="400" placeholder="คั่นชื่อด้วยจุลภาค" value="'+esc((task.owners??[]).join(', '))+'">');
  const priority=field('Priority','<select name="priority">'+priorityOptions(task.priority)+'</select>');
  const predecessor=field('Predecessor','<input name="dep" maxlength="350" placeholder="1.2SS+2, 2.1FS" value="'+esc(depText(task.deps,plan.index))+'">','FS / SS / FF / SF ใช้วันทำงาน เติม cd สำหรับวันปฏิทิน เช่น 1.2FS+2cd');
  const mode=field('Start Mode','<select name="mode" id="mode"><option'+(task.mode==='Auto'?' selected':'')+'>Auto</option><option'+(task.mode==='Manual'?' selected':'')+'>Manual</option></select>');
  const start=field('Start','<input type="date" name="start" id="manual-start" min="1901-01-01" max="2199-12-31" value="'+iso(task.mode==='Manual'?task.manual:row.start)+'"'+(task.mode==='Auto'?' disabled':'')+'>');
  const days=field('Cal. Days','<input type="number" min="0" max="36500" step="1" name="duration" value="'+(task.duration??'')+'">','ใส่ 0 สำหรับ Milestone');
  const estimate=field('Est. hours','<input type="number" name="estimate" min="0" max="100000" step=".25" value="'+(task.estimatedHours??'')+'">');
  const progress='<input type="number" min="0" max="100" step="any" name="progress" aria-label="% Done" value="'+(task.progress==null?'':Number((task.progress*100).toFixed(8)))+'">';
  const description=field('Description','<textarea name="description" rows="2" maxlength="4000" placeholder="เพิ่มรายละเอียดงาน">'+esc(task.description)+'</textarea>');
  $('#task-fields').innerHTML='<section class="inspector-hero"><div class="inspector-identity"><i aria-hidden="true"></i><div>'+name+
    '<p id="detail-wbs">WBS '+esc(row.wbs)+' · Level '+row.level+'</p></div></div>'+
    '<div class="inspector-progress">'+(row.summary?'<output id="inspector-percent"></output>':
    '<input id="inspector-progress" type="range" min="0" max="100" aria-label="Task progress">'+progress+'<span aria-hidden="true">%</span><output id="inspector-percent" hidden></output>')+
    '<span id="inspector-status"></span></div><div class="inspector-people">'+priority+'<div id="inspector-owners"></div></div></section>'+
    '<section class="inspector-section"><h3>Schedule</h3><div id="formula" class="formula"></div>'+
    (row.summary||!(task.calendarId||task.startFloor!=null||task.finishLimit!=null||task.levelStart!=null)?'':
      '<p class="planning-caption">'+[
        esc(model.calendars?.find(c=>c.id===task.calendarId)?.name??'Project calendar'),
        task.startFloor!=null?'Earliest start '+iso(task.startFloor):'',
        task.finishLimit!=null?'Finish by '+iso(task.finishLimit):'',
        task.levelStart!=null?'Leveled start '+iso(task.levelStart):''
      ].filter(Boolean).join(' · ')+'</p>')+
    '<details class="inspector-edit"'+(pending?' open':'')+'><summary>Edit schedule and assignment</summary>'+
    (row.summary?'':predecessor+'<div class="twocol">'+mode+start+'</div><div class="twocol">'+days+estimate+'</div>')+
    '<div class="twocol">'+lead+owners+'</div></details><div id="warnings"></div><p id="task-impact" role="status" hidden></p></section>'+
    '<section class="inspector-section">'+description+'</section>'+
    '<section class="inspector-section"><div class="inspector-section-head"><h3>Dependencies</h3>'+
    (pending?'':'<button class="button small" type="button" data-act="trace" data-id="'+esc(task.id)+'">Trace</button>')+
    '</div><div id="inspector-links"></div></section>'+details();
  bindPredecessorPicker($('#task-form [name=dep]'),()=>plan.rows,task.id);
  refreshTaskComments=bindDetails(draft,model,toast,changeTaskComments);
  const range=$('#inspector-progress');
  if(range) range.oninput=()=>{$('#task-form [name=progress]').value=range.value;};
  previewDraft();draftBase=structuredClone(draft);draftDep=$('#task-form [name=dep]')?.value;
  taskDialog.classList.toggle('docked',!pending);
  action('task-minimize').hidden=Boolean(pending);
  if(pending){
    taskDialog.showModal();
    const input=$('#task-form [name=name]');input.focus();input.select();
  }else{
    taskDialog.show();$('#detail-title').focus({preventScroll:true});
    if(matchMedia('(max-width:760px)').matches)board.scrollIntoView({block:'start'});
    if(comments)focusTaskComments();
  }
}
function changeTaskComments(change){
  const task=pending?draft:plan.index.get(draft?.id)?.task;
  if(!task)return false;
  const current=task.comments??[],next=change(current);
  if(next===current)return false;
  task.comments=next;
  if(pending)refreshTaskComments(next);
  else{render();persist();}
  return true;
}
function syncTaskDrawer(){
  if(!taskDialog.open||pending||!draftBase)return;
  const row=plan.index.get(draft.id);
  if(!row){taskDialog.close();return;}
  const form=$('#task-form'),t=row.task;
  draft.comments=draftBase.comments=t.comments;
  refreshTaskComments?.(t.comments??[]);
  $('#detail-wbs').textContent='WBS '+row.wbs+' · Level '+row.level;
  const edits=[['name','name',t.name],['lead','lead',t.lead??''],['progress','progress',t.progress==null?'':Number((100*t.progress).toFixed(8))],
    ['dep','deps',depText(t.deps,plan.index)],['duration','duration',t.duration??''],
    ['estimate','estimatedHours',t.estimatedHours??''],['priority','priority',t.priority??''],
    ['description','description',t.description??''],['owners','owners',(t.owners??[]).join(', ')]];
  for(const [field,key,value] of edits){
    if(!form.elements[field])continue;
    const current=field==='dep'?draftDep:field==='progress'&&draftBase.progress!=null?Number((100*draftBase.progress).toFixed(8)):field==='owners'?(draftBase.owners??[]).join(', '):draftBase[key]??'';
    if(form.elements[field].value!==String(current))continue;
    form.elements[field].value=value;
    if(field==='progress')form.elements[field].oninput?.();
    if(field==='dep')draftDep=value;
    const defaults={owners:[],priority:'',description:'',estimatedHours:null,progress:null,lead:''};
    draftBase[key]=t[key]??defaults[key];
  }
  if(form.elements.mode&&form.elements.mode.value===draftBase.mode&&
    (draftBase.mode==='Auto'||form.elements.start.value===iso(draftBase.manual))){
    draftBase.mode=t.mode;draftBase.manual=t.manual;draft.manual=t.manual;
    form.elements.mode.value=t.mode;form.elements.start.disabled=t.mode==='Auto';form.elements.start.value=iso(row.start);
  }
  previewDraft();
}
$('#task-form').addEventListener('click',event=>{
  if(!event.target.closest('[data-inspector-assign]'))return;
  $('.inspector-edit').open=true;
  $('#task-form [name=owners]').focus();
});
$('#task-form').addEventListener('keydown',event=>{
  if(event.target.name==='name'&&event.key==='Enter')event.preventDefault();
});
$('#task-form').addEventListener('input',event=>{
  if(event.target.id==='mode') {
    const start=$('#manual-start');start.disabled=event.target.value==='Auto';
    if(!start.disabled) start.value=iso(draft.manual??day(start.value));
  }
  previewDraft();
});
$('#task-form').addEventListener('submit',event=>{
  if(event.submitter?.value==='cancel') return;
  event.preventDefault();readDraft();
  if(!draft.name) {$('#task-form [name=name]').reportValidity();setFieldNotice('กรุณากรอกชื่อ Task');return;}
  const saved=calculate({...model,tasks:projectedTasks()}).index.get(draft.id);
  if(!saved.summary&&saved.task.mode==='Manual'&&saved.task.manual==null) {
    $('#manual-start').focus();setFieldNotice('กรอก Start สำหรับ Manual หรือเลือก Auto');return;
  }
  const tasks=projectedTasks(),savedId=draft.id;
  for(let parent=plan.index.get(draft.parent);parent;parent=parent.parent)collapsed.delete(parent.task.id);
  if(pending) {query='';$('#search').value='';}
  taskDialog.close('save');model.tasks=tasks;selected=savedId;
  const impact=scheduleImpact(calculate({...model,tasks}),savedId);
  render(selected);rowElement(selected)?.scrollIntoView({block:'nearest'});persist();toast(impact||'บันทึก Task แล้ว',false,Boolean(impact));
});
function setFieldNotice(text) {$('#warnings').innerHTML='<p class="warning-box">'+esc(text)+'</p>';}
taskDialog.addEventListener('close',()=>{
  draft=draftBase=draftDep=pending=refreshTaskComments=null;
  taskDialog.hidden=false;$('#resume-task').hidden=true;
});
function insertTask(kind,id=selected){
  if(model.tasks.length>=MAX_TASKS){toast('รองรับสูงสุด '+MAX_TASKS+' งานต่อแผน',true);return;}
  const current=plan.index.get(id), position=model.tasks.findIndex(t=>t.id===id);
  const child=kind==='child', phase=kind==='phase';
  if(child&&(!current||current.level>=MAX_LEVEL)){toast('เลือกงานที่มีระดับต่ำกว่า Level '+MAX_LEVEL+' เพื่อเพิ่มงานย่อย',true);return;}
  const parent=phase?null:child?current.task.id:current?.task.parent??null;
  const task=newTask(parent,phase);
  task.manual=model.start??NOW;
  if(child&&!current.summary){
    // Start the first child from the former leaf schedule so its summary dates carry over.
    const {mode,manual,duration,deps,progress}=current.task;
    Object.assign(task,{mode,manual,duration,deps:structuredClone(deps),progress});
  }
  const insert=phase||position<0?model.tasks.length:kind==='above'?position:subtreeEnd(model.tasks,position);
  showTask(task,insert);
}
function indent(direction,id=selected) {
  if(!id||!changeLevel(model.tasks,id,direction)) return false;
  selected=id;const parent=model.tasks.find(t=>t.id===id).parent;
  if(parent) collapsed.delete(parent);
  render(id);rowElement(id)?.scrollIntoView({block:'nearest'});persist();
  toast('เปลี่ยนเป็น Level '+plan.index.get(id).level+' แล้ว');return true;
}
const progressEditor=$('#quick-progress'), progressValue=$('#quick-value'), slider=$('#quick-slider');
let progressTarget=null;
function openProgress(id){
  const row=plan.index.get(id);
  if(!row||row.summary)return;
  progressTarget={id,previous:row.task.progress};
  $('#quick-task').textContent=row.wbs+' · '+row.task.name;
  progressValue.value=row.progress==null?'':Number((row.progress*100).toFixed(4));
  slider.value=progressValue.value||0;
  progressEditor.showModal();progressValue.select();
}
slider.oninput=()=>progressValue.value=slider.value;
progressValue.oninput=()=>slider.value=progressValue.value||0;
progressValue.onkeydown=event=>{
  if(event.key==='Enter'){
    event.preventDefault();
    $('#quick-form').requestSubmit($('#quick-form [value="save"]'));
  }
};
$('#quick-form').onsubmit=event=>{
  if(event.submitter?.value==='cancel')return;
  event.preventDefault();
  const row=plan.index.get(progressTarget?.id);
  if(!row||row.summary){progressEditor.close();toast('งานนี้เปลี่ยนแล้ว กรุณาเลือกงานอีกครั้ง',true);return;}
  if(row.task.progress!==progressTarget.previous){
    progressEditor.close();openProgress(row.task.id);toast('มีการแก้ไขความคืบหน้าจากทีม กรุณาตรวจค่าล่าสุด',true);return;
  }
  row.task.progress=progressValue.value===''?null:Number(progressValue.value)/100;
  selected=row.task.id;progressEditor.close();render(selected);persist();toast('บันทึกความคืบหน้าแล้ว');
};
function confirm(title,message,button) {
  $('#confirm-title').textContent=title;$('#confirm-message').textContent=message;$('#confirm-ok').textContent=button;
  confirmation.returnValue='';confirmation.showModal();
  return new Promise(resolve=>confirmation.addEventListener('close',()=>resolve(confirmation.returnValue==='ok'),{once:true}));
}
async function deleteTask() {
  const id=draft.id,row=plan.index.get(id);
  if(!row||!await confirm('ลบ Task?',row.children.length?'งานย่อยใต้ Task นี้จะถูกลบพร้อมกัน':'Task ที่อ้างถึงงานนี้จะแจ้งเตือนว่าไม่พบ Predecessor','Delete')) return;
  const index=model.tasks.findIndex(t=>t.id===id);
  const removed=new Set(model.tasks.splice(index,subtreeEnd(model.tasks,index)-index).map(t=>t.id));
  for(const task of model.tasks) for(const dep of task.deps) if(removed.has(dep.id)) {dep.wbs=plan.index.get(dep.id).wbs;dep.id=null;}
  selected=model.tasks[Math.min(index,model.tasks.length-1)]?.id;taskDialog.close();render(selected);persist();toast('ลบ Task แล้ว');
}
function holiday(item={}) {
  const target=$('#holidays');
  if(target.children.length>=120) return;
  target.insertAdjacentHTML('beforeend','<div class="holiday"><input type="date" name="date" aria-label="วันที่หยุด" min="1901-01-01" max="2199-12-31" value="'+
    iso(item.date)+'"><input name="label" aria-label="ชื่อวันหยุด" placeholder="ชื่อวันหยุด" maxlength="80" value="'+esc(item.name)+'">'+
    '<button type="button" class="square" data-act="remove-holiday" aria-label="ลบวันหยุด">'+icon('delete',15)+'</button></div>');
}
function showCalendar() {
  const weekdays=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((label,i)=>{
    const n=(i+1)%7;
    return '<label><input name="off" type="checkbox" value="'+n+'"'+(model.weekend.includes(n)?' checked':'')+'>'+label+'</label>';
  }).join('');
  $('#calendar-fields').innerHTML=field('Project Name','<input name="title" required maxlength="180" value="'+esc(model.title)+'">')+
    field('Project Start','<input type="date" name="start" required min="1901-01-01" max="2199-12-31" value="'+iso(model.start??NOW)+'">')+
    '<div class="field-title">Non-working Days</div><div class="days-choice">'+weekdays+'</div><div class="field-title">Holidays</div><div id="holidays"></div>'+
    '<button type="button" class="button" data-act="holiday">'+icon('plus',15)+'Add Holiday</button>';
  model.holidays.forEach(holiday);calDialog.showModal();
}
$('#calendar-form').addEventListener('submit',event=>{
  if(event.submitter?.value==='cancel') return;
  event.preventDefault();
  const f=new FormData(event.currentTarget),title=String(f.get('title')).trim();
  if(!title) {event.currentTarget.elements.title.focus();return;}
  const start=day(f.get('start')), labels=f.getAll('label'), dates=f.getAll('date');
  const holidays=[...new Map(dates.map((date,i)=>[day(date),String(labels[i]).trim()]))].filter(([date])=>date!=null).map(([date,name])=>({date,name})).sort((a,b)=>a.date-b.date);
  const changed=start!==model.start;
  Object.assign(model,{title,start,weekend:f.getAll('off').map(Number),holidays});
  if(changed) origin=initialDate();
  calDialog.close();render();persist();toast('บันทึก Work Calendar แล้ว');
});

const file=$('#file');
file.addEventListener('change',async()=>{
  const chosen=file.files[0];file.value='';
  if(!chosen||busy||team?.active()) return;
  if(!loaded||samplePreview||draftId||!db||scenario.active()){toast('Import Excel in a personal plan with browser storage enabled.',true);return}
  const source=model,signature=JSON.stringify(model);
  if(!/\.xls[mx]$/i.test(chosen.name)||chosen.size>35*1024*1024) {toast('เลือกไฟล์ .xlsx หรือ .xlsm ขนาดไม่เกิน 35 MB',true);return;}
  busy=true;action('import').disabled=true;
  try {
    const buffer=await chosen.arrayBuffer(), opened=await openWorkbook(buffer,chosen.name);
    const {confirmWorkbook}=await import('./import-review.mjs');
    if(!await confirmWorkbook(source,opened.model))return;
    if(model!==source||signature!==JSON.stringify(model)||team?.active()||scenario.active())throw Error('Plan changed. Reopen import.');
    const id=crypto.randomUUID();
    await dbRun('readwrite',store=>{
      store.put({model,archive,id,name:'Before Excel · '+model.title,at:Date.now()},'library:'+id);
      return store.put({model:opened.model,archive:buffer},documentKey);
    });
    if(taskDialog.open)taskDialog.close();
    traceId=null;boardFilter='all';
    archive=buffer;model=opened.model;selected=model.tasks[0]?.id;origin=initialDate();collapsed.clear();query='';$('#search').value='';
    board.scrollTop=board.scrollLeft=0;render();await persist();toast('นำเข้า '+model.tasks.length+' รายการจาก '+model.sheet);
  } catch(error) {toast(error.message,true);}
  finally {busy=false;action('import').disabled=false;}
});
let downloadURL;
$('#protect-formulas').addEventListener('change',()=>download(false,true));
const laborExport=document.createElement('label');
laborExport.className='protect-option';
laborExport.innerHTML='<input type="checkbox" id="include-labor"> Include Time &amp; Cost data';
$('#protect-help').after(laborExport);
const includeLogs=$('#include-labor');
includeLogs.addEventListener('change',()=>download(false,true));
async function download(report=false,refresh=false) {
  if(busy) return;
  busy=true;action('export').disabled=true;
  const snapshot=structuredClone(model),dialog=$('#download-dialog'),link=$('#download-link');
  if(downloadURL) {URL.revokeObjectURL(downloadURL);downloadURL=null;}
  link.hidden=true;link.removeAttribute('href');
  $('#download-file').textContent=snapshot.title;
  $('#download-hint').textContent='กำลังสร้างไฟล์ Excel…';
  const protection=$('#protect-formulas');
  if(!refresh)protection.checked=includeLogs.checked=false;
  const protectFormulas=protection.checked;
  const includeLabor=includeLogs.checked;
  $('#protect-option').hidden=report;$('#protect-help').hidden=report;protection.disabled=true;
  laborExport.hidden=report||!(snapshot.timeLogs?.length||Object.keys(snapshot.resources??{}).length||snapshot.tasks.some(task=>task.estimatedHours!=null));
  includeLogs.disabled=true;
  if(!dialog.open)dialog.showModal();
  try {
    if(report){
      const curve=await curveReport(snapshot.title+(scopeId?' · '+scopeLabel:''),scopedProfile,reportSeries,statusDay,fmt);
      const filename=((snapshot.title+(scopeId?'_'+scopeLabel:'')).replace(/[\\/:*?"<>|]/g,'_').slice(0,140)||'Project')+'_S-Curve.xlsx';
      downloadURL=URL.createObjectURL(curve);link.href=downloadURL;link.download=filename;link.hidden=false;
      $('#download-file').textContent=filename;$('#download-hint').textContent='รายงาน Excel มีกราฟ S-Curve และข้อมูลที่ใช้วาดกราฟ';return;
    }
    const webView=await document.fonts.ready.then(()=>readExportGrid(copy=>captureWebView(board,copy),{includeNotes:true})).catch(error=>{
      console.warn('Excel web view capture failed',error);
      return null;
    });
    let bytes=archive;
    if(!bytes) {
      const response=await fetch('./schedule-template.xlsx');
      if(!response.ok) throw new Error('โหลดแม่แบบ Excel ไม่สำเร็จ กรุณาลองอีกครั้ง');
      bytes=await response.arrayBuffer();
    }
    const original=await openWorkbook(bytes,snapshot.file||'Schedule.xlsx');
    const result=await exportWorkbook(original,snapshot,{protectFormulas,includeLabor,webView});
    const ext=original.macroEnabled?'.xlsm':'.xlsx';
    const title=snapshot.file?snapshot.file.replace(/(?:_Updated)?\.xls[mx]$/i,'')+'_Updated':snapshot.title;
    const filename=(title.replace(/[\\/:*?"<>|]/g,'_').slice(0,160)||'Project Schedule')+ext;
    downloadURL=URL.createObjectURL(result);
    link.href=downloadURL;link.download=filename;link.hidden=false;
    $('#download-file').textContent=filename;
    $('#download-hint').textContent=original.macroEnabled?'ไฟล์พร้อมดาวน์โหลด พร้อม VBA และชีตจากต้นฉบับ':'ไฟล์ Excel พร้อมดาวน์โหลด เปิดได้ด้วย Microsoft Excel';
    $('#download-hint').textContent+=webView?' · Includes a Web View sheet.':' · The current Web View could not be captured.';
  } catch(error) {$('#download-hint').textContent=error.message;}
  finally {busy=false;protection.disabled=includeLogs.disabled=false;action('export').disabled=false;}
}
function replaceSchedule(next,start){
  model=next;archive=null;selected=model.tasks[0]?.id??null;origin=start;
  traceId=null;collapsed.clear();query='';boardFilter='all';$('#search').value='';
  board.scrollLeft=board.scrollTop=0;render();persist();
}
const confirmNew=()=>confirm('สร้างแผนงานใหม่?','แผนใหม่จะเปิดแทนแผนปัจจุบัน ส่งออก Excel เพื่อเก็บแผนเดิมได้','New Schedule');
async function awaitNewTemplate() {
  if(await confirmNew())templates();
}
async function newProject() {
  if(db&&!draftId)return showProjects(true);
  if(!await confirmNew())return;
  replaceSchedule({title:'New Project Schedule',file:'',sheet:'',blank:true,start:NOW,weekend:[0,6],holidays:[],tasks:[]},monday(NOW));
  showCalendar();
}
document.addEventListener('click',async event=>{
  const target=event.target.closest('[data-act]');
  if(!target) {
    const row=event.target.closest('[data-row]');
    if(row&&row.dataset.row!==selected) {
      selected=row.dataset.row;
      render(selected);
    }
    return;
  }
  const id=target.dataset.id;
  if(scenario.active()&&['new','new-template','import','phase','task','subtask','delete','indent','outdent','undo','redo',
    'quick-progress','comments','calendar','revisions','record','labor','publish-report'].includes(target.dataset.act)){
    toast('Apply or discard What-if first.',true);return;
  }
  switch(target.dataset.act) {
    case 'what-if':beginScenario();break;
    case 'scenario-review':scenario.review(selected);break;
    case 'scenario-apply':scenario.commit();break;
    case 'scenario-discard':scenario.discard();break;
    case 'saved-views':views();break;
    case 'trace-details':openRelationships();break;
    case 'trace':{
      const next=id??(traceId?null:selected);
      if(id&&traceId===id)traceId=null;else traceId=next;
      if(traceId&&view==='timeline')view='gantt';
      render();break;
    }
    case 'xer-import':case 'xer-export':
    case 'xml-import':
    case 'xml-export':{
      const importing=target.dataset.act.endsWith('-import'),format=target.dataset.act.startsWith('xer-')?'XER':'XML';
      if(!loaded||busy||scenario.active()){toast('Finish loading or exit What-if first.',true);break}
      if(importing&&(team?.active()||samplePreview||draftId||!db)){toast('Import '+format+' in a personal plan with browser storage enabled.',true);break}
      const source=model,signature=JSON.stringify(model);
      try{
        const {projectDialog}=await import('./project-xml.mjs');
        projectDialog(source,importing?async next=>{
          if(model!==source||JSON.stringify(model)!==signature||busy||scenario.active()||team?.active())throw Error('Plan changed. Reopen import.');
          busy=true;
          try{
            const id=crypto.randomUUID();
            await dbRun('readwrite',store=>{
              store.put({model,archive,id,name:'Before '+format+' · '+model.title,at:Date.now()},'library:'+id);
              return store.put({model:next,archive:null},documentKey);
            });
            if(taskDialog.open)taskDialog.close();
            replaceSchedule(next,monday(next.start));
            toast('Imported '+format+' · previous plan in Project library');
          }finally{busy=false}
        }:null,format);
      }catch(e){toast(e.message,true)}
      break;
    }
    case 'new-template':if(!samplePreview&&!team?.active()&&loaded)awaitNewTemplate();break;
    case 'publish-report':publisher();break;
    case 'labor':labor(selected);break;
    case 'purchasing':{
      if(!loaded||!db||busy||team?.active()||samplePreview||draftId||scenario.active()){
        toast('Open a personal plan and exit What-if to track purchases.',true);break;
      }
      const source=model,signature=JSON.stringify(model);
      try{
        const {openPurchasing}=await import('./purchasing.mjs');
        openPurchasing(source,plan,selected,change=>{
          if(source!==model||busy||scenario.active()||team?.active()||signature!==JSON.stringify(model))return false;
          if(taskDialog.open)taskDialog.close();
          Object.assign(model,change);render();persist();return true;
        });
      }catch(e){toast(e.message,true)}
      break;
    }
    case 'documents':{
      if(!loaded||!db||busy||team?.active()||samplePreview||draftId||scenario.active()){
        toast('Open a personal plan and exit What-if to record documents.',true);break;
      }
      const source=model,signature=JSON.stringify(model);
      try{
        const {openDocuments}=await import('./document-control.mjs');
        openDocuments(source,plan,selected,change=>{
          if(source!==model||busy||scenario.active()||team?.active()||signature!==JSON.stringify(model))return false;
          if(taskDialog.open)taskDialog.close();
          Object.assign(model,change);render();persist();return true;
        },showDesk);
      }catch(e){toast(e.message,true)}
      break;
    }
    case 'variations':{
      if(!loaded||!db||busy||team?.active()||samplePreview||draftId||scenario.active()){
        toast('Open a personal plan and exit What-if to record variations.',true);break;
      }
      const source=model,signature=JSON.stringify(model);
      try{
        const {openVariations}=await import('./variations.mjs');
        openVariations(source,plan,next=>{
          if(source!==model||busy||scenario.active()||team?.active()||signature!==JSON.stringify(model))return false;
          model.variations=next;persist();return true;
        });
      }catch(e){toast(e.message,true)}
      break;
    }
    case 'claims':{
      if(!loaded||!db||busy||team?.active()||samplePreview||draftId||scenario.active()){
        toast('Open a personal plan and exit What-if to prepare claims.',true);break;
      }
      const source=model,signature=JSON.stringify(model);
      try{
        const {openClaims}=await import('./claims.mjs');
        openClaims(source,plan,change=>{
          if(model!==source||signature!==JSON.stringify(model)||busy||team?.active()||scenario.active())return false;
          Object.assign(model,change);persist();return true;
        });
      }catch(e){toast(e.message,true)}
      break;
    }
    case 'boq':{
      if(!loaded||!db||busy||team?.active()||samplePreview||draftId||scenario.active()) {
        toast('Open a personal plan and exit What-if to edit BOQ.',true);break;
      }
      const source=model,signature=JSON.stringify(model);
      try{
        const {openBOQ}=await import('./boq.mjs');
        openBOQ(source,plan,selected,change=>{
          if(model!==source||signature!==JSON.stringify(model)||busy||team?.active()||scenario.active())return false;
          if(taskDialog.open)taskDialog.close();
          Object.assign(model,change);render();persist();return true;
        });
      }catch(e){toast(e.message,true)}
      break;
    }
    case 'cash-flow':{
      if(!loaded||busy||scenario.active()){toast('Finish loading or exit What-if first.',true);break;}
      if(team?.active()){toast('Cost & Cash Flow is available in your personal plan.',true);break;}
      const source=model;
      openCash(model,plan,selected,samplePreview,(before,next,forecast=model.cashForecast)=>{
        if(source!==model||team?.active()||busy||(model.cashEntries??before)!==before)return false;
        model.cashEntries=next;model.cashForecast=forecast;persist();return true;
      });
      break;
    }
    case 'project-controls':
      if(scenario.active()){toast('Apply or discard What-if first.',true);break;}
      openControls(model,plan,pathAnalysis,today(),(source,signature,tasks)=>{
        if(model!==source||scenario.active()||busy||JSON.stringify(model)!==signature)return false;
        model.tasks=tasks;
        render();persist();toast('Resource leveling applied',false,true);
        return true;
      });
      break;
    case 'variance':openVariance({plan,path:pathAnalysis,profile,today:NOW,fmt});break;
    case 'board-filter':
      boardFilter=target.dataset.value;board.scrollTop=0;render();break;
    case 'fit-project':fitRows(plan.rows);break;
    case 'fit-phase':{
      const phase=rootPhase(plan.index.get(selected));
      if(phase)fitRows([phase]);
      break;
    }
    case 'show-bar':revealBar(plan.index.get(id));break;
    case 'date-sort':dateSort=!dateSort;target.setAttribute('aria-pressed',dateSort);render();break;
    case 'activity':openActivity(model);break;
    case 'revisions':revisions.open();break;
    case 'overlay':overlay=!overlay;try{localStorage.setItem('schedule-overlay',overlay?'on':'off');}catch{}render();break;
    case 'analysis': scopeId='';statusDay=NOW;renderAnalysis();$('#analysis-dialog').showModal();break;
    case 'analysis-close':$('#analysis-dialog').close();break;
    case 'curve-export':download(true);break;
    case 'record':recordProgress();break;
    case 'record-date':setStatusDay(Number(target.dataset.date));break;
    case 'new':if(!samplePreview&&!team?.active())newProject();break;
    case 'expand-all':
      collapsed.clear();render();break;
    case 'collapse-all':{
      collapsed=new Set(plan.rows.filter(row=>row.children.length).map(row=>row.task.id));
      let current=plan.index.get(selected);
      while(current?.parent)current=current.parent;
      selected=current?.task.id;
      render();break;
    }
    case 'quick-progress':openProgress(id);break;
    case 'phase-jump':
    case 'trace-jump':
    case 'jump':{
      const row=plan.index.get(id);
      if(!row)break;
      if(target.dataset.act==='trace-jump')traceId=id;
      for(let p=row.parent;p;p=p.parent)collapsed.delete(p.task.id);
      if(target.dataset.act==='phase-jump')collapsed.delete(id);
      selected=id;if(row.start!=null)origin=monday(row.start);if(view==='list')view=preferredView();query='';boardFilter='all';$('#search').value='';
      board.scrollLeft=0;render(id);rowElement(id)?.scrollIntoView({block:'nearest'});break;
    }
    case 'help':$('#help-dialog').showModal();break;
    case 'import':if(!samplePreview&&loaded&&!busy&&!team?.active()) file.click();break;
    case 'export':download();break;
    case 'calendar':showCalendar();break;
    case 'task-calendars':
      if(scenario.active()){toast('Apply or discard What-if first.',true);break;}
      editCalendars(model,selected,(source,signature,tasks,calendars)=>{
        if(model!==source||scenario.active()||busy||JSON.stringify(model)!==signature)return false;
        Object.assign(model,{tasks,calendars});render();persist();toast('Task calendars updated',false,true);
        return true;
      });
      break;
    case 'view':view=target.dataset.value;board.scrollLeft=0;render();break;
    case 'zoom-in':setZoom(zoom+10);break;
    case 'zoom-out':setZoom(zoom-10);break;
    case 'zoom-reset':setZoom(100);break;
    case 'task-minimize':minimizeTaskDetails(true);break;
    case 'task-resume':minimizeTaskDetails(false);break;
    case 'touch-edit':{
      const enabled=board.classList.toggle('touch-edit');
      target.setAttribute('aria-pressed',enabled);
      toast(enabled?'ลากแท่งหรือขอบเพื่อแก้วันงาน ปัดบริเวณว่างเพื่อเลื่อนกราฟ':'ปัดบนกราฟเพื่อเลื่อน แตะแท่งงานเพื่อดูรายละเอียด');
      break;
    }
    case 'task':insertTask('below',id);break;
    case 'undo':restoreEdit(false);break;
    case 'redo':restoreEdit(true);break;
    case 'subtask':insertTask('child',id);break;
    case 'critical':
      criticalOn=!criticalOn;
      try{localStorage.setItem('schedule.criticalPath',criticalOn?'on':'off');}catch{}
      render();break;
    case 'bar-labels':
      barLabels=!barLabels;
      try{localStorage.setItem('schedule.barLabels',barLabels?'on':'off');}catch{}
      render();break;
    case 'phase':insertTask('phase');break;
    case 'comments':showTask(plan.index.get(id).task,null,true);break;
    case 'edit':if(scenario.active())scenario.review(id);else showTask(plan.index.get(id).task);break;
    case 'indent':indent(1);break;
    case 'outdent':indent(-1);break;
    case 'collapse':if(collapsed.has(id)) collapsed.delete(id);else collapsed.add(id);render(id);break;
    case 'prev':origin-=scale==='Days'?7:Math.max(1,Math.round(span/4));render();break;
    case 'next':origin+=scale==='Days'?7:Math.max(1,Math.round(span/4));render();break;
    case 'today':{
      if(fitted){fitted=false;span=scale==='Days'?Number($('#span').value):ranges[scale];}
      origin=scale==='Hours'?NOW:monday(NOW);board.scrollLeft=0;render();
      const marker=grid.querySelector('.today-line');
      const available=board.clientWidth-parseFloat(grid.style.getPropertyValue('--left'));
      if(marker&&parseFloat(marker.style.left)>available-25)board.scrollLeft=tableOverflow+Math.max(0,parseFloat(marker.style.left)-available/2);
      break;
    }
    case 'arrows':arrows=!arrows;render();break;
    case 'delete':deleteTask();break;
    case 'focus':setScheduleFocus(!workspace.classList.contains('focused'));break;
    case 'holiday':holiday();$('#holidays .holiday:last-child input')?.focus();break;
    case 'remove-holiday':target.closest('.holiday').remove();break;
  }
});
grid.addEventListener('dblclick',event=>{
  const row=event.target.closest('[data-row]');
  if(row&&!event.target.closest('button')) showTask(plan.index.get(row.dataset.row).task);
});
grid.addEventListener('keydown',event=>{
  const row=event.target.closest('[data-row]');
  if(!row||event.key!=='Enter'||event.altKey||event.metaKey||(!event.ctrlKey&&!event.shiftKey)||event.target.closest('input,select,textarea'))return;
  event.preventDefault();event.stopImmediatePropagation();
  insertTask(event.ctrlKey?(event.shiftKey?'child':'below'):'above',row.dataset.row);
},true);
grid.addEventListener('keydown',event=>{
  const row=event.target;
  if(!row.matches('[data-row]')) return;
  if(event.key==='Tab'&&!event.ctrlKey&&!event.altKey&&!event.metaKey) {
    if(indent(event.shiftKey?-1:1,row.dataset.row)) event.preventDefault();
  } else if(event.key==='Enter') {
    event.preventDefault();showTask(plan.index.get(row.dataset.row).task);
  } else if(event.key==='ArrowUp'||event.key==='ArrowDown') {
    event.preventDefault();
    const next=event.key==='ArrowDown'?row.nextElementSibling:row.previousElementSibling;
    if(next?.dataset.row) {selected=next.dataset.row;render(selected);rowElement(selected)?.scrollIntoView({block:'nearest'});}
  }
});
$('#search').addEventListener('input',event=>{query=event.target.value.trim().toLocaleLowerCase();render();});
$('#span').addEventListener('change',event=>{fitted=false;span=Number(event.target.value);board.scrollLeft=0;render();});
$('#time-scale').onchange=e=>{fitted=false;scale=e.target.value;span=scale==='Days'?Number($('#span').value):ranges[scale];board.scrollLeft=0;render();};
function setZoom(next,keepCenter=true){
  const range=$('#chart-zoom');
  const clamped=Math.min(Number(range.max),Math.max(Number(range.min),next));
  const oldDay=parseFloat(grid.style.getPropertyValue('--day'));
  const pane=parseFloat(grid.style.getPropertyValue('--left'))||0;
  const center=Math.max(0,(board.clientWidth-(view==='timeline'?0:pane))/2);
  const tableOffset=tableScroll();
  const day=(timelineScroll()+center)/oldDay;
  zoom=clamped;range.value=zoom;
  action('zoom-reset').textContent=$('#zoom-value').textContent=zoom+'%';
  action('zoom-in').disabled=zoom>=Number(range.max);
  action('zoom-out').disabled=zoom<=Number(range.min);
  render();
  if(keepCenter&&Number.isFinite(day)){
    const x=day*parseFloat(grid.style.getPropertyValue('--day'))-center;
    board.scrollLeft=x>0?tableOverflow+x:Math.min(tableOffset,tableOverflow);
  }
}
$('#chart-zoom').oninput=e=>setZoom(Number(e.target.value));
function reviewSchedule(ids=[],offset=1){
  if(busy||!loaded||scenario.active())return toast('Finish other edits or What-if first.',true);
  const old=plan,signature=JSON.stringify(model);
  scheduleCheck({model,plan,ids,offset,apply(tasks){
    if(plan!==old||busy||scenario.active()||JSON.stringify(model)!==signature)return false;
    model.tasks=tasks;render();persist();toast('Schedule updated');return true;
  }});
}
clearSheetSelection=mountSheetTools({grid,move:reviewSchedule,anchor:optionsButton,read:()=>({model,plan}),
  notify:toast,edit:id=>{if(!scenario.active())showTask(plan.index.get(id).task)},
  insert:(kind,id)=>{if(!scenario.active()&&!busy)insertTask(kind,id)},
  apply:(tasks,state)=>{
    if(!loaded||busy||scenario.active()||state.model!==model||state.plan!==plan)return false;
    model.tasks=tasks;render();persist();toast('Rows updated');return true;
  }});
mountGridEditor({grid,compactMobile:()=>compactView.matches&&density==='compact',read:field=>field==='work'?(scenario.projection()??plan):plan,selectRow:id=>{
  if(selected===id)return;
  const old=rowElement(selected),next=rowElement(id);
  old?.classList.remove('selected');next?.classList.add('selected');
  sheetWindow.selection(old,next);
  selected=id;updateHierarchyControls();renderOverview();
  const rows=[...grid.querySelectorAll('.sheet-row')].map(n=>plan.index.get(n.dataset.row));
  redrawChart(rows,parseFloat(grid.style.getPropertyValue('--left')));
},notify:toast,commit:commitSchedule});
function commitBar(id,patch){
  if(scenario.active()){scenario.stage(id,patch);return ''; }
  const task=plan.index.get(id).task;
  const impact=scheduleImpact(calculate({...model,tasks:updatedTasks(id,patch)}),id);
  Object.assign(task,patch);selected=id;render();persist();
  if(impact)toast(impact,false,true);
  return impact;
}
function barPatch(row,kind,offset){
  const start=row.start+(kind==='resize-end'?0:offset),end=row.end+(kind==='resize-start'?0:offset);
  return kind==='resize-end'?{duration:end-row.start+1}:{mode:'Manual',manual:start,duration:row.duration===0?0:end-start+1};
}
mountGanttGestures({
  group:id=>scenario.active()?[]:clearSheetSelection.group(id),
  grid,board,lookup:id=>(scenario.projection()??plan).index.get(id),notify:toast,
  describe:(start,end,row,kind,delta)=>{
    if(scenario.active())return 'What-if · '+fmt(start)+' – '+fmt(end);
    const ids=kind==='move'?clearSheetSelection.group(row.task.id):[];
    if(ids.length)return ids.length+' tasks · '+(delta>0?'+':'')+delta+' d · '+fmt(start)+' – '+fmt(end);
    const tasks=updatedTasks(row.task.id,barPatch(row,kind,delta));
    const impact=delta?scheduleImpact(calculate({...model,tasks}),row.task.id):'';
    return fmt(start)+' – '+fmt(end)+(impact?'\n'+impact:'');
  },
  applyDates:(id,kind,offset)=>{
    const ids=kind==='move'&&!scenario.active()?clearSheetSelection.group(id):[];
    if(ids.length)return reviewSchedule(ids,offset);
    const row=(scenario.projection()??plan).index.get(id);
    const start=row.start+(kind==='resize-end'?0:offset),end=row.end+(kind==='resize-start'?0:offset);
    if(start<day('1901-01-01')||end>day('2199-12-31')){toast('วันที่อยู่นอกช่วงที่รองรับ',true);return;}
    const patch=barPatch(row,kind,offset);
    const changedToManual=patch.mode==='Manual'&&row.task.mode!=='Manual';
    const impact=commitBar(id,patch);
    if(!scenario.active()&&changedToManual&&!impact)toast('บันทึกช่วงวันที่แล้ว · เปลี่ยนเป็น Manual Start');
  },
  connect:(sourceId,targetId)=>{
    const activePlan=scenario.projection()??plan;
    const from=activePlan.index.get(sourceId),to=activePlan.index.get(targetId);
    if(!from||!to||from.summary||to.summary||from===to){toast('เลือกงานต้นทางและงานปลายทางคนละงาน',true);return false;}
    if(to.task.deps.some(edge=>edge.id===sourceId)){toast('งานคู่นี้เชื่อมกันอยู่แล้ว',true);return false;}
    const seen=new Set(),stack=[from];
    while(stack.length){
      const row=stack.pop();if(!row||seen.has(row))continue;
      if(row===to){toast('ลิงก์นี้จะทำให้ Predecessor วนกลับมาที่งานเดิม',true);return false;}
      seen.add(row);
      stack.push(...(row.summary?row.children:row.task.deps.map(edge=>activePlan.index.get(edge.id))));
    }
    const impact=commitBar(targetId,{deps:[...to.task.deps,{id:sourceId,wbs:from.wbs,lag:1}]});
    if(!scenario.active()&&!impact)toast('เชื่อม '+from.wbs+' → '+to.wbs+' แล้ว · Finish to Start +1 วัน');
    return true;
  }
});
let lastWidth;
const observer=new ResizeObserver(()=>{
  placeToolbarControls();
  const width=board.clientWidth+'-'+getComputedStyle(document.documentElement).getPropertyValue('--left');
  if(lastWidth!==width) {lastWidth=width;render();}
});
render();observer.observe(board);
let savedDraft=false;
try {
  if(!samplePreview){
    db=await dbOpen();
    let saved=await dbRun('readonly',store=>store.get(documentKey));
    if(!saved?.model&&documentKey.startsWith('project:')){
      documentKey='active';backupKey='history:active:';
      history.replaceState(null,'',location.pathname);
      saved=await dbRun('readonly',store=>store.get(documentKey));
      toast('Project not found in this browser. Showing the main plan.',true);
    }
    if(saved?.model){
      ({model,archive}=saved);selected=model.tasks[0]?.id;origin=initialDate();render();
      savedDraft=Boolean(draftId);
    }
  }
} catch {
  toast('เปิดแผนที่บันทึกไว้ในเบราว์เซอร์ไม่ได้',true);
 } finally {loaded=true;$('#team-button').disabled=samplePreview;renameButton.disabled=false;}
function useRoomModel(next,{created=false}={}){
  if(scenario.active())scenario.discard();
  if(!personalCopy){personalCopy={model,archive};keepArchive=created&&!!archive;}
  const firstEntry=model===personalCopy.model;
  model=structuredClone(next);archive=keepArchive?personalCopy.archive:null;
  if(keepArchive){model.file=personalCopy.model.file;model.sheet=personalCopy.model.sheet;const refs=new Map(personalCopy.model.tasks.map(t=>[t.id,t.sourceRow]));for(const t of model.tasks){if(refs.get(t.id))t.sourceRow=refs.get(t.id);}}
  if(!archive){model.file='';model.sheet='';for(const task of model.tasks)delete task.sourceRow;}
  if(firstEntry){origin=initialDate();collapsed.clear();query='';$('#search').value='';}
  if(!model.tasks.some(t=>t.id===selected))selected=model.tasks[0]?.id;
  action('new').disabled=true;action('import').disabled=true;
  render();
}
function restorePersonal(){
  if(scenario.active())scenario.discard();
  if(personalCopy){({model,archive}=personalCopy);personalCopy=null;keepArchive=false;}
  action('new').disabled=false;action('import').disabled=false;
  selected=model.tasks[0]?.id;origin=initialDate();collapsed.clear();query='';$('#search').value='';
  render();
}
function teamSchedule(){
  const {cashEntries,cashForecast,boq,claims,variations,documentLog,purchaseOrders,...schedule}=model;
  return schedule;
}
if(!samplePreview)team=mountTeam({button:$('#team-button'),readModel:teamSchedule,applyModel:useRoomModel,restoreLocal:restorePersonal,
  canApply:()=>!scenario.active()&&renameForm.hidden&&!grid.querySelector('.cell-input')&&!busy&&!board.classList.contains('dragging-bar')&&!document.querySelector('dialog[open]:not(#team-dialog):not(.docked)')});

if(!draftId&&!samplePreview&&db&&!location.search&&!location.hash&&
   await dbRun('readonly',s=>s.get('home-startup')).catch(()=>false)!==false)await showProjects();

if(draftId){
  if(savedDraft)showDraftBanner();
  else await reviewAiDraft(draftId,async next=>{
    await dbRun('readwrite',store=>store.put({model:next,archive:null},documentKey));
    replaceSchedule(next,monday(next.start));
  });
}

document.addEventListener('keydown',event=>{
  const key=event.key.toLowerCase(),redo=key==='y'||event.shiftKey;
  if((event.ctrlKey||event.metaKey)&&!event.altKey&&['z','y'].includes(key)&&
      !event.target.closest('input,textarea,select,[contenteditable]')&&!document.querySelector('dialog:modal')){
    event.preventDefault();if(scenario.active())toast('Apply or discard What-if first.',true);else restoreEdit(redo);return;
  }
  if(event.key==='Escape'&&taskDialog.matches('.docked[open]:not([hidden])')&&!document.querySelector('dialog:modal')){taskDialog.close();return;}
  if(event.key==='Escape'&&!document.querySelector('dialog[open]')){
    setScheduleFocus(false);
  }
  if(event.ctrlKey||event.metaKey||event.altKey||event.defaultPrevented||document.querySelector('dialog:modal')||
    event.target.closest('input,textarea,select,[contenteditable],.ant-dropdown,[popover]:popover-open'))return;
  const deskKey={d:'overview',u:'update',m:'crew',l:'ahead','?':'keys'}[key];
  if(deskKey&&!event.isComposing&&!event.target.closest('.sheet-body')&&!document.querySelector('dialog[open]')){
    event.preventDefault();showDesk(deskKey);return;
  }
  if(key==='w'){event.preventDefault();beginScenario();}
  if(key==='t'&&view!=='list'){event.preventDefault();action('today').click();}
  if(['arrowleft','arrowright'].includes(key)&&!event.target.closest('.sheet-body')&&view!=='list'&&event.target.closest('.workspace')){
    event.preventDefault();action(key==='arrowleft'?'prev':'next').click();
  }
});
