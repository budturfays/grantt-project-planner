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
        p.reload()
        home.locator('[data-continue]').click()
        tool('boq')
        assert 'Gantt 25%' in d.locator('[data-total]').inner_text()
        assert d.locator('[data-budget]').is_checked()
        d.locator('[data-excel] summary').click()
        d.locator('textarea').fill('Valve\\tea\\t1\\t0\\t500\\t100'.replace('\\t','\t'))
        d.locator('[data-append]').click()
        assert '10,600.00' in d.locator('[data-total]').inner_text()
        d.locator('[data-remove]').last.click()
        d.locator('input[name=done]').fill('101')
        assert d.locator('[role=alert]').inner_text()
        d.locator('input[name=done]').fill('50')
        d.get_by_text('Save BOQ',exact=True).click()
        tool('cash-flow')
        assert '10,000.00' in q('#cash-flow [data-totals]').inner_text()
        q('#cash-flow [data-tab="2"]').click()
        assert q('#cash-flow').get_by_text('Edit in BOQ').count()==2
        assert not errors,errors
        print(width,'BOQ passed')
        context.close()
    browser.close()
server.shutdown()
