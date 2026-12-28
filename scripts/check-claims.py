"""Run after npm run build -- --domain-routing with Playwright and Chrome."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import os, threading
from playwright.sync_api import sync_playwright

os.chdir(Path(__file__).resolve().parents[1] / "public")

class Handler(SimpleHTTPRequestHandler):
    extensions_map={'.mjs':'text/javascript','.webmanifest':'application/manifest+json'}
    def do_GET(self):
        if self.path.split('?')[0]=='/':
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
        context.add_init_script("window.print=()=>{document.documentElement.setAttribute('data-print-test','yes')}")
        p=load()
        q=p.locator
        home=q('#project-home')
        home.wait_for()
        print(width,'overflow',home.locator('.dialog-body').evaluate('el=>el.scrollWidth-el.clientWidth'))
        home.locator('[data-continue]').click()
        def tool(name):
            q('#schedule-options').click()
            q('[data-act='+name+']').first.click()
        tool('boq')
        d=q('#boq')
        d.wait_for()
        for key,value in dict(name='PPR',unit='m',qty='100',done='25',material='60',labor='40').items():
            d.locator('input[name='+key+']').fill(value)
        assert '10,000.00' in d.locator('[data-total]').inner_text()
        assert '25%' in d.locator('[data-total]').inner_text()
        assert d.locator('.dialog-body').evaluate('el=>el.scrollWidth-el.clientWidth')<=1
        d.locator('[data-budget]').check()
        d.locator('[data-progress]').check()
        d.get_by_text('Save BOQ',exact=True).click()
        p.wait_for_function("document.querySelector('#save-info').dataset.status==='saved'")
        p.on('dialog',lambda dialog:dialog.accept())
        tool('claims')
        c=q('#claims')
        for name,value in [('client','Client A'),('contractor','Contractor B'),('retention','5'),('q0','20'),('r0','150')]:
            c.locator('[name='+name+']').fill(value)
        assert '2,850.00' in c.locator('[data-summary]').inner_text()
        assert c.locator('.dialog-body').evaluate('e=>e.scrollWidth-e.clientWidth')<=1
        c.locator('[data-save]').click()
        p.wait_for_function("document.querySelector('#save-info').dataset.status==='saved'")
        p.reload()
        home.locator('[data-continue]').click()
        tool('claims')
        assert '712.50' in c.locator('[data-summary]').inner_text()
        assert not c.locator('[name=r0]').is_editable()
        c.locator('[name=q0]').fill('26')
        assert c.locator('[data-save]').is_disabled()
        c.locator('[name=q0]').fill('25')
        c.locator('[data-save]').click()
        p.wait_for_function("document.querySelector('#save-info').dataset.status==='saved'")
        tool('claims')
        assert c.locator('[data-save]').is_disabled()
        c.locator('[data-history]').select_option('0')
        assert '2,850.00' in c.locator('article').inner_text()
        c.locator('[data-history]').select_option('1')
        assert '3,562.50' in c.locator('article').inner_text()
        assert '712.50' in c.locator('article').inner_text()
        c.locator('[data-print]').click()
        printed=p.frame_locator('iframe[title="Print claim"]')
        printed.locator('html[data-print-test=yes]').wait_for(state='attached')
        assert '712.50' in printed.locator('article').inner_text()
        assert '60.00' not in printed.locator('article').inner_text()
        assert not errors,errors
        print(width,'Claims passed')
        context.close()
    browser.close()
server.shutdown()
