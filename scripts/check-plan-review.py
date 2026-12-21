"""Run after npm run build -- --domain-routing with Playwright and Chrome."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import os, threading
from playwright.sync_api import sync_playwright

os.chdir(Path(__file__).resolve().parents[1] / "public")

class Handler(SimpleHTTPRequestHandler):
    extensions_map={'.mjs':'text/javascript','.webmanifest':'application/manifest+json'}
    def do_GET(self):
        if self.path=='/':
            self.path='/grantt.html'
        super().do_GET()
    def log_message(self,*args):
        pass

server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
url='http://127.0.0.1:'+str(server.server_port)+'/'
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='chrome')
    for width in [1280,390,320]:
        context=browser.new_context(viewport={'width':width,'height':800},is_mobile=width<600,has_touch=width<600)
        errors=[]
        def load():
            page=context.new_page()
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.set_default_timeout(7000)
            page.goto(url)
            page.locator('.sheet-row').first.wait_for(state='attached')
            return page
        p=load()
        q=p.locator
        p.evaluate("""async()=>{const {newTask,today}=await import('/schedule.mjs');
        const model={title:'Capacity test',tasks:Array.from({length:2},(_,i)=>({...newTask(),manual:today()+i*2,duration:7,owners:['MEP'],estimatedHours:70,name:'Test '+i})),weekend:[0,6],holidays:[],history:[],start:today()};
        const {createRevision}=await import('/revisions.mjs');
        const {calculate}=await import('/schedule.mjs');
        for(const name of ['Original','Rev 1','Rev <2>']){
            createRevision(model,calculate(model),name,'Test changes');
            model.tasks[0].duration++;
        }
        model.baselineId=model.revisions[0].id;
        await new Promise((resolve,reject)=>{const req=indexedDB.open('newman-schedule-v1',1);req.onsuccess=()=>{
        const tx=req.result.transaction('documents','readwrite');tx.objectStore('documents').put({model,archive:null},'active');tx.oncomplete=resolve;tx.onabort=reject;}}) }""")
        p.reload()

        q('.sheet-row').nth(1).wait_for(state='attached')
        def desk(tab):
            q('#schedule-options').click()
            q('#schedule-menu').get_by_text('Project desk',exact=True).click()
            go(tab)
        def go(tab):
            menu=q('#field-center .desk-nav')
            if menu.is_visible():
                menu.select_option(tab)
            else:
                q('#field-center nav [data-field="'+tab+'"]').click()
        desk('health')
        panel=q('#field-center section')
        assert 'Report progress' in panel.inner_text(),ascii(panel.inner_text())
        go('baselines')
        assert 'Rev <2>' in panel.inner_text() and '+3 d' in panel.inner_text(),ascii(panel.inner_text())
        q('[data-changes]').check()
        assert panel.locator('tbody tr').count()==1
        q('[data-pin="1"]').select_option('-1')
        assert panel.locator('thead th').count()==6
        q('[data-pin="0"]').select_option('1')
        assert '+2 d' in panel.inner_text()
        assert q('[data-pin="2"]').input_value()=='0'
        go('crew')
        q('[data-crew-choice]').select_option(label='MEP')
        assert 'Assigned work' in panel.inner_text() and 'Test 0' in panel.inner_text()
        q('[data-field=level]').click()
        q('#leveling [data-back]').click()
        assert q('#field-center').is_visible()
        print(width,panel.evaluate('el=>el.scrollWidth-el.clientWidth'))
        assert not errors,errors
        context.close()
