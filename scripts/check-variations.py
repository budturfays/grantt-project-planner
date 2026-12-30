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
        p.on('dialog',lambda d:d.accept())
        def saved():
            p.wait_for_function("document.querySelector('#save-info').dataset.status==='saved'")
        tool('cash-flow')
        q('#cash-flow [data-tab="3"]').click()
        q('[name=contract]').fill('10000')
        q('[name=remaining]').fill('6000')
        q('[data-forecast] [type=submit]').click()
        saved()
        q('#cash-flow [aria-label=Close]').click()
        for n,sign,amount in [('VO1','1','2000'),('VO2','-1','500')]:
            tool('variations')
            d=q('#variations')
            d.locator('[name=number]').fill(n)
            d.locator('[name=description]').fill('Duct revision')
            d.locator('[name=amount]').fill(amount)
            d.locator('[name=sign]').select_option(sign)
            d.locator('[name=status]').select_option('Approved')
            d.locator('[name=date]').fill('2025-01-01')
            d.locator('[name=reference]').fill('Signed order')
            assert d.locator('.dialog-body').evaluate('el=>el.scrollWidth-el.clientWidth')<=1
            d.locator('[data-save]').click()
            d.wait_for(state='hidden')
            saved()
        tool('cash-flow')
        q('#cash-flow [data-tab="3"]').click()
        assert '11,500.00' in q('[data-profit]').inner_text()
        assert '5,500.00' in q('[data-profit]').inner_text()
        q('#cash-flow [aria-label=Close]').click()
        tool('claims')
        c=q('#claims')
        for name,value in [('client','Company'),('contractor','Builder'),('retention','5'),('vo0','1500'),('vo1','500')]:
            c.locator('[name='+name+']').fill(value)
        assert '950.00' in c.locator('[data-summary]').inner_text()
        c.locator('[data-save]').click()
        saved()
        p.reload()
        home.locator('[data-continue]').click()
        tool('claims')
        c.locator('[name=vo0]').fill('2000')
        assert '475.00' in c.locator('[data-summary]').inner_text()
        c.locator('[data-history]').select_option('0')
        assert 'VO2' in c.locator('article').inner_text()
        assert '-500.00' in c.locator('article').inner_text()
        assert not errors,errors
        print(width,'VO passed')
        context.close()
    browser.close()
server.shutdown()
