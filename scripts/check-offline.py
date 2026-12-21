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
        p.wait_for_function('!!navigator.serviceWorker.controller')
        assert p.evaluate("""async()=>{
          const cache=await caches.open((await caches.keys()).find(k=>k.startsWith('grantt-shell-')));
          const files=(await cache.keys()).map(k=>new URL(k.url).pathname);
          return files.includes('/')&&files.includes('/schedule-template.xlsx')&&!files.some(k=>k.startsWith('/api/')||k==='/mcp');
        }""")
        if width<600:p.locator('.mobile-focus').click()
        p.locator('.project-more').first.click()
        p.get_by_text('Install & offline',exact=True).first.click()
        p.wait_for_function("document.querySelector('[data-ready]')?.textContent==='Ready offline'")
        if width==1280:
            p.evaluate("""async()=>{const key=(await caches.keys()).find(k=>k.startsWith('grantt-shell-'));
              await (await caches.open(key)).delete('/schedule-template.xlsx')}""")
            p.locator('[data-retry]').click()
            p.wait_for_function("async()=>!!(await caches.match('/schedule-template.xlsx'))")
        p.locator('#offline-dialog .dialog-head button').click()
        context.set_offline(True)
        p.close()
        p=load()
        assert p.locator('.commandbar').get_by_text('Offline',exact=True).is_visible()
        assert p.evaluate("""async()=>{try{await fetch('/api/rooms');return false}catch{return true}}""")
        p.keyboard.press('u')
        p.locator('[data-progress]').first.fill('47')
        p.locator('#field-center [data-field=save]').click()
        p.wait_for_function("""async()=>new Promise(resolve=>{
          const req=indexedDB.open('newman-schedule-v1');
          req.onsuccess=()=>{const result=req.result.transaction('documents').objectStore('documents').get('active');
          result.onsuccess=()=>resolve(result.result?.model.tasks.some(t=>t.progress===.47))};
        })""")
        p.close()
        p=load()
        p.keyboard.press('u')
        assert p.locator('[data-progress]').first.input_value()=='47'
        p.locator('#field-center .dialog-head button').click()
        assert p.evaluate("""async()=>{const {openWorkbook}=await import('/workbook.mjs');
          const book=await openWorkbook(await (await fetch('/schedule-template.xlsx')).arrayBuffer(),'schedule.xlsx');
          return book.model.tasks.length>0}""")
        context.set_offline(False)
        p.locator('.commandbar').get_by_text('Offline',exact=True).wait_for(state='hidden')
        assert not errors,errors
        print('Offline restart, edits, persistence and reconnect passed',width)
        context.close()
    browser.close()
server.shutdown()
