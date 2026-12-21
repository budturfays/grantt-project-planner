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
        context.set_offline(True)
        p.reload()
        q=p.locator
        q('#schedule-options').click()
        p.get_by_text('AI Planning Assistant',exact=True).first.click()
        q('#ai-planner [name=scope]').fill('ติดตั้ง HVAC และระบบดับเพลิง')
        q('#ai-planner [name=start]').fill('2026-12-20')
        q('#ai-planner [name=target]').fill('2026-12-25')
        q('#ai-planner [data-quick]').click()
        q('#ai-planner [data-metrics].late').wait_for()
        assert q('#ai-planner .brief-row').count()==42
        assert '2026-12-21' in q('[data-metrics]').inner_text()
        q('#ai-planner [data-days]').first.fill('6')
        q('#ai-planner [data-deps]').first.fill('1.1.2FS')
        assert q('#ai-planner [data-save]').is_disabled()
        q('#ai-planner [data-deps]').first.fill('')
        assert q('#ai-planner [data-save]').is_enabled()
        print('Screen',width,'overflow',q('#ai-planner .dialog-body').evaluate('el=>el.scrollWidth-el.clientWidth'))
        q('#ai-planner [data-chat]').click()
        assert 'HVAC' in q('[data-prompt]').input_value()
        q('#ai-planner [data-json]').fill('{"tasks":[{"wbs":"1","name":"Ductwork"},{"wbs":"1.1","name":"Install","calendarDays":3},{"wbs":"1.2","name":"Handover","calendarDays":0,"predecessors":"1.1FS"}]}')
        q('#ai-planner [data-read]').click()
        assert q('#ai-planner .brief-row').count()==3
        q('#ai-planner [data-save]').click()
        q('#ai-planner').wait_for(state='hidden')
        p.reload()
        q('.sheet-row').nth(2).wait_for(state='attached')
        assert q('.sheet-row').count()==3
        assert p.evaluate("""async()=>new Promise(resolve=>{const req=indexedDB.open('newman-schedule-v1');req.onsuccess=()=>{const r=req.result.transaction('documents').objectStore('documents').getAllKeys();r.onsuccess=()=>resolve(r.result.some(k=>k.startsWith('library:')))}})""")
        assert not errors,errors
        context.close()
    browser.close()
server.shutdown()
