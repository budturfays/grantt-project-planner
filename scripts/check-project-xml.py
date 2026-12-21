from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
import threading,os
from pathlib import Path
os.chdir(Path(__file__).resolve().parents[1]/"dist")
class H(SimpleHTTPRequestHandler):
 extensions_map={'.mjs':'text/javascript','.js':'text/javascript','.css':'text/css'}
 def log_message(self,*a):pass
http=ThreadingHTTPServer(('127.0.0.1',0),H)
threading.Thread(target=http.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 b=pw.chromium.launch(channel="chrome")
 for w in [1280,390,320]:
  p=b.new_page(viewport={'width':w,'height':800},is_mobile=w<600,has_touch=w<600)
  p.on('pageerror',lambda e:print(ascii(str(e))))
  p.set_default_timeout(4500)
  p.goto('http://127.0.0.1:'+str(http.server_port))
  q=p.locator
  q('.sheet-row').first.wait_for(state='attached')
  if w==1280:
   print(p.evaluate("""async()=>{
    const {writeProject,readProject}=await import('/project-xml.mjs');
    const {makeTemplate,templates}=await import('/template-library.mjs');
    const {calculate,day}=await import('/schedule.mjs');
    for(const key of Object.keys(templates)){
     const m=makeTemplate(key,day('2026-12-21'));
     m.holidays.push({name:'Test & holiday',date:m.start+3});
     m.tasks[1].owners=['Bob','Test & A'];m.tasks[1].progress=.35;
     m.tasks[1].actualStart=m.start;
     const xml=writeProject(m,true);
     const next=readProject(xml);
     const summary=plan=>JSON.stringify(plan.rows.map(r=>[r.wbs,r.task.name,r.start,r.end,r.task.progress,r.task.owners,r.task.actualStart,r.task.deps.map(d=>[d.type,d.lag,plan.index.get(d.id).wbs])]));
     if(summary(next.plan)!==summary(calculate(m)))throw Error(key);
    }
    const ext='<Project xmlns="http://schemas.microsoft.com/project"><StartDate>2026-12-21T08:00:00</StartDate><Tasks><Task><UID>0</UID><OutlineLevel>0</OutlineLevel></Task><Task><UID>4</UID><Name>A &amp; B</Name><Duration>PT16H0M0S</Duration></Task><Task><UID>8</UID><Name>End</Name><Milestone>1</Milestone><PredecessorLink><PredecessorUID>4</PredecessorUID><Type>1</Type><LinkLag>4800</LinkLag><LagFormat>7</LagFormat></PredecessorLink></Task></Tasks></Project>';
    const rows=readProject(ext).plan.rows;
    if(rows.length!==2||rows[1].start!==day('2026-12-24')||rows[0].task.name!=='A & B')throw Error('External XML dates');
    for(const sample of ['<!DOCTYPE Project>'+ext,ext.replace('UID>8','UID>4'),ext.replace('UID>4</Predecessor','UID>99</Predecessor')]){
      let rejected=false;
      try{readProject(sample)}catch{rejected=true}
      if(!rejected)throw Error('Expected rejection');
    }
    for(const type of ['SS','FS','FF','SF']){
      const m=makeTemplate('duct',day('2026-12-21'));
      m.tasks[2].deps[0]={id:m.tasks[1].id,type,lag:-1,unit:'calendar'};
      const link=readProject(writeProject(m)).model.tasks[2].deps[0];
      if(link.type!==type||link.lag!==-1||link.unit!=='calendar')throw Error(type);
    }
    return 'Template, external XML, link and validation checks passed'
   }"""))
  if w<600:q('.mobile-focus').click()
  q('.project-more' if w<600 else '[aria-label=Export]').first.click()
  p.get_by_text('Export Project XML',exact=True).filter(visible=True).first.click()
  q('#project-xml').wait_for()
  print(w,ascii(q('#project-xml [role=alert]').inner_text()),q('#project-xml .dialog-body').evaluate('e=>e.scrollWidth-e.clientWidth'))
  with p.expect_download() as dl:q('#project-xml [data-go]').click()
  raw=dl.value.path().read_bytes()
  q('.project-more').first.click()
  p.get_by_text('Import Project XML',exact=True).filter(visible=True).first.click()
  def upload(data):q('#project-xml input').set_input_files(dict(name='Plan.xml',mimeType='application/xml',buffer=data))
  upload(b'<Project/>')
  p.wait_for_function("document.querySelector('#project-xml [role=alert]').textContent.length>0")
  assert q('#project-xml [data-go]').is_disabled()
  upload(raw)
  q('#project-xml [data-go]').click()
  q('#project-xml').wait_for(state='hidden')
  p.reload()
  q('.sheet-row').nth(10).wait_for(state='attached')
  assert p.evaluate("""async()=>new Promise(resolve=>{const req=indexedDB.open('newman-schedule-v1');req.onsuccess=()=>{const r=req.result.transaction('documents').objectStore('documents').getAllKeys();r.onsuccess=()=>resolve(r.result.some(k=>k.startsWith('library:')))}})""")
  p.close()
 b.close()
http.shutdown()
