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
        tool('documents')
        d=q('#document-control')
        d.locator('[data-new]').click()
        def field(k):
            return d.locator('[name='+k+']')
        field('kind').select_option('RFI')
        for k,value in [('ref','RFI-01'),('title','Duct clearance'),('owner','Site team'),('date','2025-01-01')]:
            field(k).fill(value)
        def submit():
            assert d.locator('.dialog-body').evaluate('el=>el.scrollWidth-el.clientWidth')<=1
            d.locator('[data-save]').click()
            d.wait_for(state='hidden')
            saved()
        submit()
        tool('documents')
        d.get_by_label('Review status').select_option('Overdue')
        d.get_by_label('Search documents').fill('clearance')
        d.locator('[data-row-index]').click()
        field('state').select_option('Approved')
        field('submitted').fill('2025-01-01')
        field('approved').fill('2025-01-02')
        field('by').fill('Reviewer')
        submit()
        p.reload()
        home.locator('[data-continue]').click()
        tool('documents')
        d.get_by_label('Review status').select_option('Closed')
        d.locator('[data-row-index]').click()
        assert 'Reviewer' in d.locator('[data-history]').inner_text()
        d.locator('[data-revise]').click()
        field('rev').fill('01')
        field('date').fill('2027-01-15')
        submit()
        tool('documents')
        assert d.locator('[data-row-index]').count()==1
        d.locator('[data-row-index]').click()
        assert d.locator('[data-history] p').count()==3
        assert not errors,errors
        print(width,'Document register passed')
        context.close()
    browser.close()
server.shutdown()
