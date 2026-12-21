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
        const model={title:'แผนงาน MEP & Utility',tasks:Array.from({length:12},(_,i)=>({...newTask(),manual:today()+i*2-3,duration:7,progress:i===0?.4:0,name:'งานระบบ <HVAC> '+i})),weekend:[0,6],holidays:[],history:[],start:today()};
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
        desk('executive')
        panel=q('#field-center section')
        assert 'Next 14 days' in panel.inner_text()
        q('[data-horizon]').select_option('28')
        assert 'Next 28 days' in panel.inner_text()
        assert panel.locator('svg polyline').count()==3
        assert panel.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
        q('[data-logo]').set_input_files({'name':'test.png','mimeType':'image/png','buffer':p.screenshot()})
        q('.field-title img').wait_for()
        p.evaluate('()=>{window.print=()=>window.printed=document.querySelector("#desk-print").innerHTML}')
        q('[data-field=pdf]').click()
        assert 'polyline' in p.evaluate('window.printed')
        with p.expect_download() as pending:
            q('[data-field=slides]').click()
        import zipfile,xml.etree.ElementTree as ET
        file=pending.value.path()
        with zipfile.ZipFile(file) as z:
            assert not z.testzip()
            assert 'ppt/media/curve.png' in z.namelist() and 'ppt/media/logo.png' in z.namelist()
            assert 'ppt/slides/slide3.xml' in z.namelist()
            for key in z.namelist():
                if key.endswith(('.xml','.rels')): ET.fromstring(z.read(key))
            assert 'งานระบบ &lt;HVAC&gt;' in z.read('ppt/slides/slide2.xml').decode()
        if width==1280 and os.getenv('CHECK_DECK'):
            pending.value.save_as(os.environ['CHECK_DECK'])
        assert not errors,errors
        print('Executive passed',width)
        context.close()
