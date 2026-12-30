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
        tool('purchasing')
        d=q('#purchasing')
        d.locator('[data-new]').click()
        def fill(**data):
            for field,value in data.items():
                d.locator('[name='+field+']').fill(str(value))
        def submit():
            assert d.locator('.dialog-body').evaluate('el=>el.scrollWidth-el.clientWidth')<=1
            d.locator('[data-save]').click()
            d.wait_for(state='hidden')
            saved()
            tool('purchasing')
        fill(item='PPR pipe',unit='m',qty=100,lead=14,mr='MR-1',requested='2025-01-01',date='2025-01-15')
        submit()
        d.get_by_label('Order filter').select_option('At risk')
        d.get_by_text('MR-1',exact=True).click()
        fill(pr='PR-1',raised='2025-01-02',po='PO-1',vendor='Supplier',ordered='2025-01-03',shipped='2025-01-04',ref='DN1',received='2025-01-05',receivedQty=60)
        submit()
        assert 'Partial receipt' in d.inner_text()
        d.locator('input[type=search]').fill('Supplier')
        d.get_by_text('PO-1',exact=True).click()
        fill(ref='DN1',received='2025-01-06',receivedQty=40)
        d.locator('[data-save]').click()
        assert 'Duplicate' in d.locator('[role=alert]').inner_text()
        fill(ref='DN2',receivedQty=41)
        d.locator('[data-save]').click()
        assert 'exceed' in d.locator('[role=alert]').inner_text()
        fill(receivedQty=40)
        submit()
        assert '100 / 100 m' in d.inner_text()
        p.reload()
        home.locator('[data-continue]').click()
        tool('purchasing')
        d.get_by_label('Order filter').select_option('Received')
        d.get_by_text('PO-1',exact=True).click()
        assert d.locator('[data-receipts] p').count()==2
        d.locator('[data-back]').click()
        d.locator('[aria-label=Close]').click()
        q('#schedule-options').click()
        q('#schedule-menu').get_by_text('Project desk',exact=True).click()
        menu=q('#field-center .desk-nav')
        if menu.is_visible(): menu.select_option('procurement')
        else: q('#field-center nav [data-field=procurement]').click()
        assert 'PPR pipe' in q('#field-center section').inner_text()
        q('#field-center [data-field=purchases]').click()
        d.wait_for()
        assert not errors,errors
        print(width,'Purchase tracking passed')
        context.close()
    browser.close()
server.shutdown()
