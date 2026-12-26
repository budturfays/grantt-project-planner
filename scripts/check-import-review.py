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
        def xer(mode):
            q('#schedule-options').click()
            q('[data-act=xer-'+mode+']').click()
            q('#project-xml').wait_for()
        xer('export')
        with p.expect_download() as dl:
            q('#project-xml [data-go]').click()
        data=dl.value.path().read_bytes()
        assert dl.value.suggested_filename.endswith('.xer')
        xer('import')
        def upload(buf):
            q('#project-xml input').set_input_files(dict(name='Plan.xer',mimeType='text/plain',buffer=buf))
        upload(data.split(b'%E')[0])
        p.wait_for_function("document.querySelector('#project-xml [role=alert]').textContent.length>0")
        assert q('#project-xml [data-go]').is_disabled()
        upload(data.replace(b'Site survey',b'New survey'))
        q('#project-xml').get_by_text('Schedule changes by WBS').wait_for()
        assert q('#project-xml .dialog-body').evaluate('e=>e.scrollWidth-e.clientWidth')<=1
        q('#project-xml [data-go]').click()
        q('#project-xml').wait_for(state='hidden')
        p.reload()
        q('.sheet-row').nth(10).wait_for(state='attached')
        def library():
            return p.evaluate("""async()=>new Promise(resolve=>{const req=indexedDB.open('newman-schedule-v1');req.onsuccess=()=>{const r=req.result.transaction('documents').objectStore('documents').getAllKeys();r.onsuccess=()=>resolve(r.result.filter(k=>k.startsWith('library:')).length)}})""")
        assert library()==1
        for action in ['[aria-label="Close"]','[data-go]']:
            q('#file').set_input_files('schedule-template.xlsx')
            q('#workbook-review '+action).click()
            q('#workbook-review').wait_for(state='hidden')
            assert library()==(1 if 'Close' in action else 2)
        assert not errors,errors
        print(width,'XER preview, import, Excel cancel, backup OK')
        context.close()
    browser.close()
server.shutdown()
