import {prepareDraft} from './ai-draft-model.mjs';
import {templates} from './template-library.mjs';
import {calculate,day,iso,weekday,today} from './schedule.mjs';
import {esc,planningDialog} from './planning-dialog.mjs';

const trades=[
 ['cleanroom',/clean\s*room|hepa|ห้องสะอาด|คลีนรูม/i],
 ['hvac',/hvac|air.condition|\bahu\b|\bfcu\b|ปรับอากาศ|แอร์/i],
 ['fire',/fire\s*(?:protection|fighting)|sprinkler|ดับเพลิง|สปริงเกลอร์/i],
 ['plumbing',/plumbing|drainage|sanitary|ประปา|สุขาภิบาล|น้ำเสีย|น้ำฝน/i],
 ['duct',/duct|ท่อลม|ท่อดักท์/i],
 ['piping',/piping|\bpipe[s]?\b|chilled.water|ท่อน้ำ|ท่อไอน้ำ|ท่อเหล็ก|ท่อพี(?:วีซี|พีอาร์)|ท่อระบบ/i],
 ['commissioning',/commissioning|\btab\b|ทดสอบระบบ/i]
];
export function quickPlan(scope){
  const lines=scope.split(/\n+/).map(s=>s.trim().replace(/^[-•]\s*/, '')).filter(Boolean);
  const tasks=[];
  const detailed=lines.map(s=>s.match(/^(.+?)\s*[:–-]?\s*(\d{1,4})\s*(?:วัน|days?|d)$/i));
  if(lines.length>1&&detailed.every(Boolean)){
    tasks.push({wbs:'1',name:'Work sequence'});
    detailed.forEach(([,name,n],i)=>tasks.push({wbs:'1.'+(i+1),name:name.trim(),calendarDays:+n,predecessors:i?'1.'+i+'FS':''}));
    return {tasks,assumptions:['ใช้ระยะเวลาที่ระบุแต่ละบรรทัด เรียงงานต่อกันแบบ FS ตามลำดับ']};
  }
  let keys=trades.filter(([,re])=>re.test(scope)).map(([k])=>k);
  if(keys.length>1)keys=keys.filter(k=>k!=='commissioning');
  if(!keys.length)throw Error('ระบุระบบ เช่น HVAC, ท่อลม, ประปา หรือพิมพ์งานหลายบรรทัดพร้อมจำนวนวัน');
  const last=[];
  keys.forEach((key,k)=>{
    const [title,phases]=templates[key],prefix=keys.length>1?(k+1)+'.':'';
    if(prefix)tasks.push({name:title,wbs:String(k+1)});
    let prev;
    phases.forEach(([name,items],j)=>{
      const phase=prefix+(j+1);
      tasks.push({name,wbs:phase});
      items.forEach(([name,calendarDays,refs],i)=>{
        const wbs=phase+'.'+(i+1);
        const predecessors=refs?refs.split(' ').map(ref=>prefix+ref+'FS').join(', '):prev?prev+'FS':'';
        tasks.push({name,wbs,calendarDays,predecessors});prev=wbs;
      });
    });
    last.push(prev+'FS');
  });
  if(keys.length>1)tasks.push({wbs:String(keys.length+1),name:'Integrated handover',calendarDays:0,predecessors:last.join(', ')});
  return {tasks,assumptions:['เทมเพลต '+keys.map(k=>templates[k][0]).join(', '),
    'ระยะเวลาเป็นค่าตั้งต้น ยังไม่ได้คำนวณจากปริมาณหรือจำนวนช่าง'+(keys.length>1?' แต่ละระบบเริ่มพร้อมกัน ตรวจงานซ้ำและจุดเชื่อมต่อก่อนใช้':'')]};
}
export function readAnswer(raw){
  const data=JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''));
  if(!Array.isArray(data?.tasks)||!data.tasks.length||data.tasks.length>250)throw Error('Expected 1–250 tasks in JSON.');
  return {assumptions:data.assumptions??[],tasks:data.tasks.map(t=>({
    name:t.name,wbs:t.wbs,...(t.calendarDays==null?{}:{calendarDays:t.calendarDays}),predecessors:t.predecessors??''
  }))};
}
export function draftRequest(options,scope){
  return [
    'Create a practical project schedule for this scope. Return JSON only, no markdown. Match the language of the brief.',
    'Use 2–6 phases. Use sequential string WBS in outline order. Phase rows have no duration or links. Leaf tasks use whole calendarDays (0 for milestone). Use predecessors as comma-separated earlier leaf WBS plus FS, SS, FF or SF, e.g. "1.1FS, 1.2SS+2". Allow independent work in parallel. No links to phases. Max 45 rows. List estimates and missing information as assumptions. Do not force unrealistic dates.',
    'Format: {"assumptions":["..."],"tasks":[{"wbs":"1","name":"Phase"},{"wbs":"1.1","name":"Activity","calendarDays":2,"predecessors":""},{"wbs":"1.2","name":"Gate","calendarDays":0,"predecessors":"1.1FS"}]}',
    'Project: '+JSON.stringify(options),'Scope: '+JSON.stringify(scope)
  ].join('\n');
}
const schema={type:'object',properties:{assumptions:{type:'array',items:{type:'string'}},tasks:{type:'array',items:{type:'object',properties:{wbs:{type:'string'},name:{type:'string'},calendarDays:{type:'integer'},predecessors:{type:'string'}},required:['wbs','name']}}},required:['tasks','assumptions']};
export async function localDraft(api,prompt,signal,progress){
  const session=await api.create({signal,monitor(m){
    m.addEventListener('downloadprogress',e=>progress?.(Math.round(e.loaded*100)));
  }});
  try{
    const answer=await session.prompt(prompt,{signal,responseConstraint:schema});
    return readAnswer(answer);
  }finally{session.destroy()}
}
export function planPreview(options,reply){
  const input={...reply,...options};
  const start=day(options.start);
  if(!Number.isFinite(start))throw Error('เลือกวันเริ่มโครงการ');
  let first=start;
  while(options.nonWorkingWeekdays.includes(weekday(first)))first++;
  input.start=iso(first);
  const data=prepareDraft(input);
  if(data.finish>day('2199-12-31'))throw Error('Schedule ends after 2199.');
  return {...data,plan:calculate(data.model),shift:first-start};
}
export function openPlanner(save){
  const style=document.createElement('link');
  style.rel='stylesheet';style.href=new URL('./ai-planner.css',import.meta.url);
  const dlg=planningDialog('ai-planner','AI Planning Assistant',
    `<div class="brief-input">
    <label>Project title<input name="project" maxlength="180" placeholder="ใช้บรรทัดแรกหากเว้นว่าง"></label>
    <label>Start<input type="date" name="start" min="1901-01-01" max="2199-12-31" required></label>
    <label>Target finish<input type="date" name="target" min="1901-01-01" max="2199-12-31"></label>
    <label>Working week<select name="week"><option value="5">Mon – Fri</option><option value="6">Mon – Sat</option><option value="7">Every day</option></select></label></div>
    <label>ขอบเขตงาน<textarea name="scope" rows="3" maxlength="5000" placeholder="เช่น ติดตั้งระบบ HVAC และดับเพลิงในโรงงาน พร้อมทดสอบและส่งมอบ"></textarea></label>
    <div class="brief-actions"><button class="button primary" data-local disabled>On-device AI</button><button class="button" data-quick>Quick draft</button><button class="button" data-chat>Use ChatGPT</button></div>
    <small data-engine>กำลังตรวจสอบ AI ในเครื่อง…</small>
    <small>Quick draft ใช้เทมเพลตตามระบบที่พบ หรือพิมพ์งานทีละบรรทัด เช่น “ติดตั้งท่อลม 5 วัน” และ “ตรวจรับ 1 วัน”</small>
    <div data-paste hidden><p>คัดลอกคำสั่งไปยัง ChatGPT แล้วนำคำตอบ JSON มาวางด้านล่าง ตรวจข้อมูลโครงการก่อนส่ง</p>
    <textarea aria-label="Prompt" rows="3" readonly data-prompt></textarea>
    <button class="button" data-copy>Copy prompt</button>
    <textarea aria-label="JSON" maxlength="150000" rows="4" placeholder="Paste JSON here" data-json></textarea>
    <button class="button" data-read>Review JSON</button></div>
    <div data-output></div>`,
    '<span role="status" aria-live="polite"></span><button class="button primary" data-save disabled>Save & open</button>');
  dlg.prepend(style);
  const q=s=>dlg.querySelector(s),field=k=>q('[name='+k+']'),out=q('[data-output]'),status=q('[role=status]'),commit=q('[data-save]'),local=q('[data-local]');
  field('start').value=iso(today());
  const api=globalThis.LanguageModel,abort=new AbortController();
  let response,checked,source='',running=false,available=false;
  const info=msg=>status.textContent=msg;
  const scope=()=>field('scope').value.trim();
  function options(){
    if(!scope())throw Error('กรุณาระบุขอบเขตงาน');
    const start=field('start'),target=field('target');
    if(!start.validity.valid||!target.validity.valid||target.value&&target.value<start.value)throw Error('ตรวจสอบวันเริ่มและวันส่งมอบ');
    return {title:field('project').value.trim()||scope().split('\n')[0].slice(0,180),
      start:start.value,...(target.value?{targetFinish:target.value}:{}),
      nonWorkingWeekdays:field('week').value==='5'?[0,6]:field('week').value==='6'?[0]:[]};
  }
  function invalidate(){
    response=checked=null;out.replaceChildren();commit.disabled=true;info('');
  }
  function validate(){
    checked=null;commit.disabled=true;
    const metrics=q('[data-metrics]');
    if(!metrics)return;
    metrics.textContent='';
    for(const el of out.querySelectorAll('[data-dates]'))el.textContent='—';
    try{
      checked=planPreview(options(),response);
      const {finish,targetFinish,plan,shift}=checked;
      metrics.textContent=source+' · '+iso(checked.model.start)+' → '+iso(finish)+' · '+plan.rows.length+' rows'+
        (shift?' · เลื่อนไปวันทำงานแรก':'')+(targetFinish==null?'':finish===targetFinish?' · ตรงกำหนด':finish>targetFinish?' · ช้า '+(finish-targetFinish)+' วัน':' · เร็ว '+(targetFinish-finish)+' วัน');
      metrics.classList.toggle('late',targetFinish!=null&&finish>targetFinish);
      plan.rows.forEach((r,i)=>{q('[data-dates="'+i+'"]').textContent=iso(r.start)+' → '+iso(r.end)});
      info('แผนเดิมจะเก็บใน Project library');commit.disabled=false;
    }catch(e){info(e.message)}
  }
  function review(data,method){
    invalidate();
    const preview=planPreview(options(),data);
    response=data;source=method;
    out.innerHTML='<div data-metrics></div><ul>'+preview.assumptions.map(a=>'<li>'+esc(a)+'</li>').join('')+'</ul>'+
      '<p>แก้จำนวนวันและ Predecessor ได้ · 0 วัน = Milestone</p>'+
      preview.plan.rows.map((r,i)=>{
        const title=esc(r.wbs+' '+r.task.name);
        return '<div class="brief-row '+(r.summary?'summary':'')+'"><div>'+title+'<small data-dates="'+i+'"></small></div>'+
          (r.summary?'':'<label>Days<input data-days="'+i+'" type="number" min="0" max="3650" required value="'+r.duration+'"></label><label>Predecessor<input data-deps="'+i+'" maxlength="1500" value="'+esc(data.tasks[i].predecessors)+'"></label>')+'</div>';
      }).join('');
    validate();out.scrollIntoView({block:'start'});
  }
  const prompt=()=>draftRequest(options(),scope());
  function run(fn){try{fn()}catch(e){invalidate();info(e.message)}}
  q('[data-quick]').onclick=()=>run(()=>{options();review(quickPlan(scope()),'Template / rules')});
  q('[data-chat]').onclick=()=>run(()=>{
    q('[data-prompt]').value=prompt();q('[data-paste]').hidden=false;
    q('[data-paste]').scrollIntoView({block:'nearest'});
  });
  q('[data-copy]').onclick=async()=>{
    try{await navigator.clipboard.writeText(q('[data-prompt]').value);info('Copied')}
    catch{q('[data-prompt]').select();info('เลือกข้อความแล้วคัดลอก')}
  };
  q('[data-read]').onclick=()=>run(()=>review(readAnswer(q('[data-json]').value),'ChatGPT / JSON'));
  dlg.oninput=e=>{
    const el=e.target;
    if(running)return;
    if(el===field('scope')||el===q('[data-json]'))invalidate();
    if(el.name&&!q('[data-paste]').hidden){
      try{q('[data-prompt]').value=prompt()}catch{q('[data-prompt]').value=''}
    }
    if(!response)return;
    if('days' in el.dataset)response.tasks[+el.dataset.days].calendarDays=el.valueAsNumber;
    if('deps' in el.dataset)response.tasks[+el.dataset.deps].predecessors=el.value.trim();
    validate();
  };
  function lock(value){
    running=value;
    q('.dialog-body').inert=value;
    local.disabled=value||!available;commit.disabled=value||!checked;
  }
  let needsDownload=false;
  local.onclick=async()=>{
    if(!available||running)return;
    try{
      const text=prompt();
      if(needsDownload&&!navigator.onLine){info('เชื่อมต่ออินเทอร์เน็ตเพื่อดาวน์โหลดโมเดลครั้งแรก');return}
      if(needsDownload&&!window.confirm('ดาวน์โหลดโมเดล AI ผ่านเบราว์เซอร์เพื่อสร้างแผนหรือไม่? อาจใช้พื้นที่หลาย GB แนะนำ Wi-Fi'))return;
      invalidate();lock(true);info('กำลังสร้างร่างในเครื่อง…');
      const result=await localDraft(api,text,abort.signal,n=>info(n<100?'Downloading model · '+n+'%':'กำลังสร้างร่างในเครื่อง…'));
      needsDownload=false;local.textContent='On-device AI';
      if(dlg.open){
        q('[data-json]').value=JSON.stringify(result,null,2);
        try{review(result,'On-device AI')}catch(e){
          q('[data-prompt]').value=text;q('[data-paste]').hidden=false;
          throw e;
        }
      }
    }catch(e){info('AI สร้างร่างไม่สำเร็จ ลองใช้ภาษาอังกฤษหรือ Use ChatGPT · '+e.message)}
    finally{lock(false)}
  };
  commit.onclick=async()=>{
    if(running||!checked)return;
    lock(true);
    try{await save({...checked.model,blank:true});dlg.close()}
    catch(e){info(e.message);lock(false)}
  };
  dlg.onclose=()=>{abort.abort();dlg.remove()};
  dlg.showModal();
  (async()=>{
    try{
      const state=api&&await api.availability();
      needsDownload=state==='downloadable'||state==='downloading';
      available=state==='available'||needsDownload;
      if(needsDownload)local.textContent='Download & run AI';
    }catch{}
    local.hidden=!available;local.disabled=!available;
    q('[data-engine]').textContent=available?'On-device AI ทำงานในเครื่อง แนะนำให้ใช้ภาษาอังกฤษ':'AI ในเครื่องยังไม่พร้อม เลือก Use ChatGPT สำหรับร่างด้วย AI หรือ Quick draft แบบออฟไลน์';
  })();
}
