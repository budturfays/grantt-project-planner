import {mountFavorites} from './favorites.mjs';
import {recentPages,clearRecentPages} from './field-center.mjs';

function mountTaskSearch(){
  const input=document.querySelector('#search');
  const field=input.closest('.search');
  const filters=document.querySelector('.workspace-subbar .board-filters');
  const slot=document.createComment('desktop task search');
  field.before(slot);
  const mobile=matchMedia('(max-width:650px)');
  function place(){
    if(mobile.matches)filters.before(field);
    else slot.after(field);
  }
  mobile.addEventListener('change',place);
  place();
  input.setAttribute('enterkeyhint','search');
  input.addEventListener('keydown',event=>{
    if(!mobile.matches||event.isComposing)return;
    if(event.key!=='Escape'&&event.key!=='Enter')return;
    event.preventDefault();
    event.stopPropagation();
    if(event.key==='Escape'&&input.value){
      input.value='';
      input.dispatchEvent(new Event('input',{bubbles:true}));
    }
    input.blur();
  });
}

export function mountNavigation(menu,list,{showDesk,deskTabs,homeButton,deskButton,shelf,aiPlannerButton,checkButton,teamTool,mapButton,saveInfo}){
  const css=document.createElement('link');
  css.rel='stylesheet';
  css.href=new URL('./navigation.css',import.meta.url);
  document.head.append(css);
  mountTaskSearch();

  const search=document.createElement('input');
  search.type='search';
  search.autocomplete='off';
  const header=document.createElement('div');
  header.className='tool-search';
  header.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M15 15l6 6"/></svg>';
  header.append(search);
  menu.prepend(header);
  const empty=document.createElement('div');
  empty.setAttribute('role','status');
  list.after(empty);
  list.querySelectorAll('.tools-heading').forEach(el=>el.remove());
  const aliases={
    calendar:'ปฏิทิน', 'task-calendars':'ปฏิทินงาน', documents:'เอกสาร',purchasing:'จัดซื้อ วัสดุ',
    boq:'ปริมาณ ราคา',claims:'เบิกงวด',variations:'งานเพิ่มลด',labor:'แรงงาน','cash-flow':'กระแสเงินสด',
    'columns-open':'คอลัมน์',arrows:'ลูกศร',overlay:'กราฟ',activity:'ประวัติ',revisions:'แก้ไข รุ่น'
  };
  const remaining=new Set(list.children);
  const groups=[];
  function group(en,th,items){
    const box=document.createElement('div');
    box.className='tool-group';
    box.setAttribute('role','group');
    const title=document.createElement('div');
    title.className='tool-title';
    box.append(title);
    const entries=[];
    for(const item of items){
      const node=typeof item==='string'?list.querySelector('[data-act="'+item+'"],#'+item):item;
      if(!remaining.delete(node))continue;
      const alias=node===deskButton?'ภาพรวมโครงการ dashboard':aliases[node.dataset.act||node.id];
      entries.push({node,original:node.textContent,alias});
      box.append(node);
    }
    groups.push({en,th,box,title,entries});
    list.append(box);
  }
  group('Projects','โครงการ',[deskButton,homeButton,shelf,mapButton,aiPlannerButton,saveInfo]);
  group('Planning','วางแผน',['project-controls',checkButton,'calendar','task-calendars','revisions','documents']);
  group('Cost & procurement','ต้นทุนและจัดซื้อ',['boq','purchasing','labor','cash-flow','variations','claims']);
  group('Team & exchange','ทีมและไฟล์',[teamTool,'publish-report','activity','xer-import','xer-export']);
  group('Gantt','การแสดงผล',['columns-open','date-sort','arrows','bar-labels','overlay','touch-edit']);
  group('More tools','เครื่องมือเพิ่มเติม',remaining);

  const thai=()=>document.documentElement.dataset.workspaceLanguage==='th';
  const keywords={
    paths:'เส้นทางวิกฤต งานวิกฤต เวลาสำรอง longest path near critical float cpm',
    executive:'ผู้บริหาร', weekly:'รายงานประจำสัปดาห์ รายงานรายสัปดาห์',
    meeting:'ประชุมหน้างาน', daily:'รายงานประจำวัน รายงานรายวัน', inspection:'ตรวจงาน ตรวจสอบ',
    procurement:'แผนจัดซื้อ จัดหา', payment:'ชำระเงิน เบิกจ่าย', health:'สุขภาพแผนงาน',
    baselines:'เปรียบเทียบแผนฐาน', client:'รายงานลูกค้า', delay:'ล่าช้า ความล่าช้า',
    recover:'แผนเร่งรัด', crew:'กำลังคน แรงงาน', ahead:'แผนล่วงหน้า look ahead',
    update:'อัปเดตความก้าวหน้า', actuals:'วันที่จริง เริ่มจริง จบจริง', forecast:'คาดการณ์ มูลค่างาน',
    materials:'วัสดุ', drawings:'แบบก่อสร้าง แบบงานระบบ', backup:'สำรองข้อมูล กู้คืน', keys:'ปุ่มลัด คีย์ลัด'
  };
  const recent=document.createElement('div');
  recent.className='desk-recent';
  recent.hidden=true;
  list.before(recent);
  function renderRecent(){
    recent.replaceChildren();
    const keys=recentPages();
    recent.hidden=!keys.length;
    if(!keys.length)return;
    const label=document.createElement('span');
    label.textContent=thai()?'เปิดล่าสุด':'Recent';
    recent.append(label);
    for(const key of keys){
      const button=document.createElement('button');
      button.type='button';
      button.dataset.recentPage=key;
      button.textContent=deskTabs[key];
      button.onclick=()=>showDesk(key);
      recent.append(button);
    }
    const clear=document.createElement('button');
    clear.type='button';
    clear.className='clear-recent';
    clear.textContent=thai()?'ล้าง':'Clear';
    clear.title=thai()?'ล้างรายการหน้าที่เปิดล่าสุดในเครื่องนี้':'Clear recent pages on this device';
    clear.setAttribute('aria-label',clear.title);
    clear.onclick=e=>{
      e.stopPropagation();
      clearRecentPages();
      renderRecent();
      search.focus({preventScroll:true});
    };
    recent.append(clear);
  }
  const pages=document.createElement('div');
  pages.className='tool-group';
  pages.setAttribute('role','group');
  pages.hidden=true;
  list.append(pages);
  const favoriteKeys=new Map([[deskButton,'desk'],[homeButton,'projects'],[shelf,'library'],
    [aiPlannerButton,'planner'],[checkButton,'check'],[teamTool,'team'],[mapButton,'map']]);
  const favorites=mountFavorites({menu,header,search,recent,groups,deskTabs,showDesk,thai,
    favoriteKeys,keywords,saveInfo,reset:()=>{search.value='';filter();menu.scrollTop=0}});
  let results=[];
  function findPages(words){
    pages.replaceChildren();
    pages.hidden=true;
    if(!words[0])return [];
    const buttons=[];
    for(const [key,name] of Object.entries(deskTabs)){
      if(key==='overview')continue; // Already matched by the Project desk launcher.
      const label=(name+' '+(keywords[key]||'')).toLowerCase();
      if(!words.every(w=>label.includes(w)))continue;
      const button=document.createElement('button');
      button.type='button';
      button.className='layer-control';
      button.dataset.deskPage=key;
      button.textContent=name;
      button.onclick=()=>showDesk(key);
      buttons.push(button);
    }
    if(buttons.length){
      const title=document.createElement('div');
      title.className='tool-title';
      title.textContent=thai()?'หน้าในโครงการ':'Project desk';
      pages.setAttribute('aria-label',title.textContent);
      pages.append(title,...buttons);
      pages.hidden=false;
    }
    return buttons;
  }
  function filter(){
    const words=search.value.trim().toLowerCase().split(/\s+/);
    favorites.strip.hidden=!!words[0]||!favorites.strip.childElementCount;
    recent.hidden=!!words[0]||!recent.childElementCount;
    const matches=[];
    for(const {en,th,box,entries} of groups){
      box.classList.remove('tool-empty');
      for(const {node,original,alias} of entries){
        const label=[en,th,original,node.textContent,alias].join(' ').toLowerCase();
        node.classList.toggle('tool-miss',!words.every(w=>label.includes(w)));
      }
    }
    for(const {box,entries} of groups){
      let visible=false;
      for(const {node} of entries){
        if(!node.getClientRects().length)continue;
        visible=true;
        if(node.matches('button:enabled'))matches.push(node);
      }
      box.classList.toggle('tool-empty',!visible);
    }
    const direct=findPages(words);
    matches.push(...direct);
    results=matches;
    empty.textContent=!direct.length&&groups.every(g=>g.box.classList.contains('tool-empty'))?
      (thai()?'ไม่พบเครื่องมือ':'No matching tools'):'';
    return matches;
  }
  search.oninput=()=>{menu.scrollTop=0;if(favorites.editing())favorites.draw();else filter()};
  menu.addEventListener('keydown',e=>{
    if(favorites.editing()||e.isComposing||!search.value.trim()||!results.length)return;
    const index=results.indexOf(e.target);
    if(e.target!==search&&index<0)return;
    if(e.key!=='ArrowDown'&&e.key!=='ArrowUp')return;
    e.preventDefault();
    e.stopPropagation();
    const next=e.key==='ArrowDown'?index+1:index<0?results.length-1:index-1;
    (results[next]||search).focus();
  });
  search.onkeydown=e=>{
    if(e.isComposing)return;
    if(favorites.editing()){
      if(e.key==='Enter')e.preventDefault();
      if(e.key==='Escape'){
        e.preventDefault();e.stopPropagation();
        if(search.value){search.value='';favorites.draw()}else favorites.close();
      }
      return;
    }
    if(e.key==='Escape'&&search.value){
      e.preventDefault();e.stopPropagation();search.value='';filter();
    }else if(e.key==='Enter'&&search.value.trim()){
      e.preventDefault();
      const matches=filter();
      if(matches.length===1)matches[0].click();
    }
  };
  menu.addEventListener('toggle',()=>{
    if(!menu.matches(':popover-open'))return;
    menu.classList.remove('editing-favorites');
    search.value='';
    renderRecent();
    search.placeholder=thai()?'ค้นหาเครื่องมือหรือรายงาน':'Find a tool or report';
    search.setAttribute('aria-label',search.placeholder);
    for(const {title,en,th,box} of groups){
      title.textContent=thai()?th:en;
      box.setAttribute('aria-label',title.textContent);
    }
    filter();
    favorites.open();
    menu.scrollTop=0;
    if(matchMedia('(pointer:fine)').matches)search.focus({preventScroll:true});
  },true);
}
