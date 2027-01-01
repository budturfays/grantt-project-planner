import {dialogLabels,controlSelectors} from './dialog-language.mjs';
import {planningDialog} from './planning-dialog.mjs';

const style=document.createElement('link');
style.rel='stylesheet';
style.href=new URL('./desk-tools.css',import.meta.url);
document.head.append(style);

export function mountDeskTools({toolList,workspace,board,grid,setScheduleFocus,title,steps,restore}){
  const root=document.documentElement;
  const get=key=>{try{return localStorage.getItem('desk-'+key)==='1';}catch{return false;}};
  const save=(key,value)=>{try{localStorage.setItem('desk-'+key,value?'1':'0');}catch{}};
  const button=(label,run,parent=toolList)=>{
    const b=document.createElement('button');
    b.type='button';b.textContent=label;b.onclick=run;b.className='layer-control';parent.append(b);
    if(parent===toolList)b.dataset.favoriteKey=label;
    return b;
  };
  let presenting=false,focused;
  const bar=document.createElement('div');
  bar.id='show-bar';workspace.append(bar);
  const name=document.createElement('strong');bar.append(name);
  function present(){
    if(document.querySelector('#task-dialog[open]')){
      const message=planningDialog('show-notice',thai?'นำเสนอ':'Presentation',thai?'กรุณาปิดรายละเอียดงานก่อนนำเสนอ':'Close Task Details before presenting.');
      message.onclose=()=>message.remove();message.showModal();return;
    }
    focused=workspace.classList.contains('focused');
    presenting=true;
    name.textContent=title();
    setScheduleFocus(true);
    grid.inert=true;
    workspace.classList.add('show-plan');
    exit.focus({preventScroll:true});
    window.dispatchEvent(new Event('resize'));
  }
  function leave(){
    presenting=false;grid.inert=false;
    workspace.classList.remove('show-plan');
    setScheduleFocus(focused);
    window.dispatchEvent(new Event('resize'));
    document.querySelector('#schedule-options')?.focus({preventScroll:true});
  }
  const exit=button('Exit',leave,bar);
  function history(){
    const data=steps();
    const dialog=planningDialog('edit-steps',thai?'ย้อนกลับ / ทำซ้ำ':'Undo / Redo','');
    const body=dialog.querySelector('.dialog-body');
    if(!data)body.textContent=thai?'ใช้หรือยกเลิกแผนจำลองก่อน':'Apply or discard What-if first.';
    else if(!data.backward.length&&!data.forward.length)body.textContent=thai?'ยังไม่มีการแก้ไขในรอบนี้':'No edits in this session.';
    else {
      const list=(items,redo)=>items.slice().reverse().forEach((entry,i)=>{
        const model=JSON.parse(entry.data);
        const task=model.tasks.find(t=>t.id===entry.selected);
        const time=entry.time?new Date(entry.time).toLocaleTimeString():'';
        button([redo?'Redo':'Undo',i+1,'·',time,'·',task?.name||model.title,'·',model.tasks.length+' tasks'].join(' '),()=>{
          dialog.close();
          if(steps()?.current===data.current)restore(redo,i+1);
        },body);
      });
      list(data.backward,false);list(data.forward,true);
    }
    dialog.onclose=()=>dialog.remove();dialog.showModal();
  }
  function palette(){
    const dialog=planningDialog('desk-search',thai?'ค้นหาคำสั่ง':'Commands',
      '<input type="search" autofocus aria-label="Search commands" placeholder="Search / ค้นหา"><div data-results></div>');
    const input=dialog.querySelector('input'),results=dialog.querySelector('[data-results]');
    const commands=[...new Set([...workspace.querySelectorAll('.view,[data-act="today"],[data-act="fit-project"],[data-act="fit-phase"],[data-act="phase"],[data-act="critical"],.board-filters button'),...toolList.querySelectorAll('button')])];
    function filter(){
      results.replaceChildren();
      for(const el of commands){
        const text=el.textContent.trim();
        const terms=[text,english[text],labels[text]].join(' ').toLowerCase();
        if(!text||el===search||el.disabled||!terms.includes(input.value.trim().toLowerCase()))continue;
        button(text,()=>{dialog.close();el.click();},results);
      }
      if(!results.children.length)results.textContent=thai?'ไม่พบคำสั่ง':'No matches';
    }
    input.oninput=filter;filter();
    dialog.onkeydown=e=>{
      if(e.key==='Enter'&&e.target===input){e.preventDefault();results.firstElementChild?.click();}
      if(['ArrowUp','ArrowDown'].includes(e.key)){
        e.preventDefault();
        const items=[input,...results.children];
        items[(items.indexOf(e.target)+(e.key==='ArrowUp'?-1:1)+items.length)%items.length].focus();
      }
    };
    dialog.onclose=()=>dialog.remove();dialog.showModal();
  }
  const search=button('Commands · Ctrl K',palette);
  button('Undo / Redo',history);
  button('Presentation',present);
  const dark=button('Dark mode',()=>theme(!root.classList.contains('desk-dark')));
  function theme(on){
    root.classList.toggle('desk-dark',on);dark.setAttribute('aria-pressed',String(on));save('dark',on);
  }
  theme(get('dark'));
  const labels={'Split':'แบ่งจอ','Grid':'ตาราง','Timeline':'เส้นเวลา','Today':'วันนี้','Add Phase':'เพิ่มช่วงงาน','Critical Path':'เส้นทางวิกฤต','All tasks':'งานทั้งหมด','Next 14 days':'14 วันถัดไป','Overdue':'เกินกำหนด','Critical':'งานวิกฤต','Milestones':'จุดสำคัญ','Views':'มุมมอง','Trace':'ติดตาม','What-if':'จำลอง','Columns':'คอลัมน์','Fit Phase':'พอดีช่วงงาน','Fit Project':'พอดีโครงการ','Presentation':'นำเสนอ','Exit':'ออก','Dark mode':'โหมดมืด','Undo / Redo':'ย้อนกลับ / ทำซ้ำ','Commands · Ctrl K':'คำสั่ง · Ctrl K','History':'ประวัติ','Project desk':'ภาพรวมโครงการ','Calendar':'ปฏิทิน','Sort by date':'เรียงตามวันที่','Planning':'วางแผน','Costs':'ค่าใช้จ่าย','Display':'การแสดงผล','Collaboration':'การทำงานร่วมกัน','Task':'งาน','Start':'เริ่ม','End':'สิ้นสุด','Predecessor':'งานก่อนหน้า','Cal. Days':'วันปฏิทิน','Total Float':'เวลาสำรอง','Priority':'ความสำคัญ','Assignees':'ผู้รับผิดชอบ'};
  Object.assign(labels,{
    'AI Planning Assistant':'ผู้ช่วยวางแผน AI','Project library':'คลังโครงการ','Chart colors':'สีกราฟ','Project Controls':'ควบคุมโครงการ',
    'Work Calendar':'ปฏิทินทำงาน','Task calendars & limits':'ปฏิทินและข้อจำกัดงาน','Revisions':'ฉบับแก้ไข','Schedule check':'ตรวจแผน',
    'Time & Cost':'เวลาและต้นทุน','Cost & Cash Flow':'ต้นทุนและกระแสเงินสด','Share report':'แชร์รายงาน','Team Sync & approvals':'ซิงก์ทีมและอนุมัติ',
    'Dependencies':'ความสัมพันธ์งาน','Bar labels':'ชื่อบนแถบงาน','S-Curve overlay':'แสดง S-Curve','Touch edit':'แก้ไขด้วยการสัมผัส',
    'Milestone':'จุดสำคัญงาน','% Done':'% สำเร็จ','Work Days':'วันทำงาน','Start Mode':'โหมดเริ่ม','Lead':'หัวหน้า','Est. Hours':'ชั่วโมงประมาณการ',
    'Baseline Start':'เริ่มตามแผนเดิม','Baseline Finish':'จบตามแผนเดิม','Baseline Duration':'ระยะเวลาเดิม','Baseline % Done':'% ตามแผนเดิม',
    'Δ Start':'Δ เริ่ม','Δ Finish':'Δ สิ้นสุด','Δ Duration':'Δ ระยะเวลา','Δ Progress':'Δ ความคืบหน้า'
  });
  Object.assign(labels,{
    'Project map':'แผนที่โครงการ','Local autosave':'บันทึกอัตโนมัติในเครื่อง','Saving…':'กำลังบันทึก…','Not saved · Retry':'ยังไม่บันทึก · ลองอีกครั้ง','Saved without backup · Retry':'บันทึกแล้ว ไม่มีสำเนา · ลองอีกครั้ง',
    'Dashboard':'ภาพรวม','Executive':'สรุปผู้บริหาร','Weekly report':'รายงานประจำสัปดาห์','Site meeting':'ประชุมหน้างาน','Daily report':'รายงานประจำวัน','Inspections':'ตรวจรับงาน','Procurement':'แผนจัดซื้อ','Payments':'งวดเงิน','Schedule health':'คุณภาพแผน','Compare baselines':'เทียบแผนเดิม','Client report':'รายงานลูกค้า','Delay & baseline':'งานล่าช้าและแผนเดิม','Recovery plan':'แผนเร่งรัด','Manpower':'กำลังคน','Lookahead':'แผนล่วงหน้า','Progress':'ความก้าวหน้า','Actual dates':'วันที่ทำงานจริง','Forecast & EVM':'คาดการณ์และ EVM','Materials':'วัสดุ','Shop drawings':'แบบติดตั้ง','Backups':'ข้อมูลสำรอง','Shortcuts':'ปุ่มลัด',
    'Task Details':'รายละเอียดงาน','Save Task':'บันทึกงาน','Delete':'ลบ','Assign':'มอบหมาย','Schedule':'กำหนดการ','Start date':'วันเริ่ม','End date':'วันสิ้นสุด','Duration':'ระยะเวลา','Est. hours':'ชั่วโมงที่ประเมิน','Save Calendar':'บันทึกปฏิทิน','Edit schedule and assignment':'แก้ไขกำหนดการและผู้รับผิดชอบ',
    'Saved views':'มุมมองที่บันทึก','View':'มุมมองที่เลือก','Apply view':'ใช้มุมมอง','Save view':'บันทึกมุมมอง','Remove saved view':'ลบมุมมอง','Row density':'ความสูงแถว','Save current as':'ชื่อมุมมอง','Compact':'กะทัดรัด','Standard':'มาตรฐาน','Comfortable':'เว้นระยะ','Freeze in Split':'ตรึงในมุมมองแบ่งจอ','None':'ไม่ตรึง','Reset to default':'คืนค่าเริ่มต้น','Done':'เสร็จสิ้น','Close':'ปิด','Cancel':'ยกเลิก','Apply':'นำไปใช้','Print / PDF':'พิมพ์ / PDF','Layout':'ตั้งค่าหน้ากระดาษ','Print layout':'รูปแบบการพิมพ์','Logo':'โลโก้','Save changes':'บันทึกการแก้ไข','Update progress':'อัปเดตความก้าวหน้า','Suggest cuts':'เสนอการลดวัน','Apply plan':'ใช้แผน','Resource leveling':'ปรับกำลังคน','Edit materials':'แก้ไขวัสดุ','All dates':'ทุกวัน','Keep entry':'เก็บรายการ','Inspection request':'ใบขอตรวจงาน','Payment milestone':'งวดชำระเงิน','+ Drawing':'+ เพิ่มแบบ','+ Material':'+ เพิ่มวัสดุ',
    'Hours':'ชั่วโมง','Owner':'ผู้รับผิดชอบ','Due':'กำหนดส่ง','Status':'สถานะ','Date':'วันที่','Finish':'วันจบ','Current':'ปัจจุบัน','Baseline':'แผนเดิม','Shift':'ส่วนต่าง','Task / item':'งาน / รายการ','Assigned':'ผู้รับงาน','Reference':'อ้างอิง','Review':'ตรวจสอบ','Action':'การแก้ไข','Reason':'สาเหตุ','Actual start':'เริ่มจริง','Actual finish':'จบจริง','Actual':'ผลจริง','Planned':'ตามแผน','Variance':'ผลต่าง','Time':'เวลา','Notes':'หมายเหตุ','Critical open':'งานวิกฤตคงเหลือ','Unassigned':'ยังไม่มอบหมาย','Changes only':'เฉพาะที่เปลี่ยน','Weeks':'สัปดาห์','From':'ตั้งแต่','Target finish':'เป้าหมายวันจบ','Trial finish':'วันจบจำลอง','Days saved':'วันที่ลดได้','Hours / person':'ชั่วโมงต่อคน','Team / person':'ทีม / บุคคล','Current finish':'วันจบปัจจุบัน','People equiv.':'จำนวนคนเทียบเท่า'
  });
  Object.assign(labels,dialogLabels);
  const english=Object.fromEntries(Object.entries(labels).map(([a,b])=>[b,a]));
  let thai=get('thai');
  const language=button('ภาษาไทย / English',()=>{thai=!thai;save('thai',thai);translate();});
  function translate(){
    root.dataset.workspaceLanguage=thai?'th':'en';
    language.setAttribute('aria-pressed',String(thai));
    for(const el of document.querySelectorAll(controlSelectors+',.commandbar button,.board-filters button,#planning-strip button,#schedule-menu button,#schedule-menu .tools-heading,#floating-zoom button,#show-bar button,#grid .sheet-head [data-column],dialog .dialog-head h2,dialog .dialog-footer button,dialog .planning-footer button,dialog .planning-footer .field-logo,#saved-views label,#row-density option,#saved-views button,#columns-dialog label,#columns-dialog [aria-label="Freeze columns"] option,#task-fields summary,#task-fields h3,#task-fields label,#field-center nav button,#field-center .desk-nav option,#field-center .field-form label,#field-center [data-field],#field-center thead th,#field-center .field-stats>div,#field-center [data-add]')){
      if(el.closest('[data-checks],.field-progress,[contenteditable=true]')||el.matches('[data-row] [data-id],label:has([data-progress])'))continue;
      for(const node of el.childNodes)if(node.nodeType===3){
        const key=node.data.trim(),value=(thai?labels:english)[key];
        if(typeof value==='string'){
          if(el.tagName==='OPTION'&&!el.hasAttribute('value'))el.value=el.value;
          node.data=node.data.replace(key,value);
        }
        else if(el.id==='save-info')node.data=node.data.replace(thai?'Saved locally ·':'บันทึกในเครื่องแล้ว ·',thai?'บันทึกในเครื่องแล้ว ·':'Saved locally ·');
      }
    }
  }
  translate();
  let scheduled=false;
  new MutationObserver(changes=>{
    if(!thai||scheduled||!changes.some(c=>c.target===grid||c.target.id==='save-info'||c.target.id==='planning-strip'||c.target.id==='sheet-tools'||c.target.closest?.('dialog')||[...c.addedNodes].some(n=>n.tagName==='DIALOG')))return;
    scheduled=true;queueMicrotask(()=>{scheduled=false;translate()});
  }).observe(document.body,{childList:true,subtree:true});
  window.addEventListener('keydown',e=>{
    if(presenting){
      e.stopImmediatePropagation();
      if(e.key==='Escape'){e.preventDefault();leave();}
      if(e.key==='Tab'){e.preventDefault();exit.focus();}
      if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
        e.preventDefault();board.scrollBy({left:e.key==='ArrowLeft'?-90:e.key==='ArrowRight'?90:0,top:e.key==='ArrowUp'?-70:e.key==='ArrowDown'?70:0});
      }
    }else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!document.querySelector('dialog[open]')){
      e.preventDefault();e.stopImmediatePropagation();document.querySelector('#schedule-menu')?.hidePopover();palette();
    }
  },true);
}
