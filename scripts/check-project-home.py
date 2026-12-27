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
        def rename(name):
            q('#rename-project').evaluate('el=>el.click()')
            q('#project-name-input').fill(name)
            q('#project-name-input').press('Enter')
            p.wait_for_function("name=>document.querySelector('#title').textContent.trim()===name",arg=name)
            p.wait_for_function("document.querySelector('#save-info').dataset.status==='saved'")
        rename('Original draft')
        rename('Original')
        def projects():
            q('#schedule-options').click()
            q('#schedule-menu').get_by_text('Projects',exact=True).click()
            home.wait_for()
        projects()
        home.locator('[data-save-current]').click()
        home.get_by_label('Template name').fill('Site prototype')
        home.get_by_text('Save template',exact=True).click()
        home.locator('[data-save-pattern]').wait_for(state='hidden')
        home.locator('[data-new]').click()
        source=home.get_by_label('Start from')
        source.select_option('hvac')
        home.locator('[data-start-date]').fill('2027-01-09')
        assert '2027-01-11' in home.locator('[data-template-preview]').inner_text()
        source.select_option(label='Site prototype')
        home.get_by_text('Preview schedule').click()
        assert home.locator('[data-template-preview] small').count()==11
        assert home.locator('.dialog-body').evaluate('e=>e.scrollWidth-e.clientWidth')<=1
        home.get_by_label('Project name').fill('Project B')
        home.get_by_text('Create & open').click()
        p.wait_for_url('**/?project=*')
        p.wait_for_function("document.querySelector('#title')?.textContent.trim()==='Project B'")
        q('.sheet-row').nth(10).wait_for(state='attached')
        rename('Project B revised')
        p.reload()
        p.wait_for_function("document.querySelector('#title')?.textContent.trim()==='Project B revised'")
        projects()
        row=home.locator('[data-key]').filter(has_text='Project B')
        row.locator('input').fill('HVAC')
        row.locator('[data-pin]').click()
        home.get_by_label('Search projects').fill('hvac')
        assert home.locator('[data-key]').count()==1
        home.get_by_label('Search projects').fill('')
        home.locator('[data-key="active"] [data-open]').click()
        p.wait_for_url('**/?project=active')
        p.wait_for_function("document.querySelector('#title')?.textContent.trim()==='Original'")
        p.goto(url)
        home.wait_for()
        assert 'Project B revised' in home.locator('[data-key]').first.inner_text()
        assert row.locator('input').input_value()=='HVAC'
        home.locator('[data-compare]').click()
        q('#portfolio input').nth(1).check()
        assert q('#portfolio tbody tr').count()==2
        q('#portfolio [aria-label=Close]').click()
        home.locator('[data-startup]').uncheck()
        home.locator('[data-continue]').click()
        p.reload()
        q('#title').get_by_text('Original').wait_for()
        assert not home.is_visible()
        keys=p.evaluate("""async()=>new Promise(resolve=>{const db=indexedDB.open('newman-schedule-v1');db.onsuccess=()=>{const r=db.result.transaction('documents').objectStore('documents').getAllKeys();r.onsuccess=()=>resolve(r.result)}})""")
        assert any(k.startswith('history:project:') for k in keys),keys
        assert 'history:active:' in keys,keys
        assert not errors,errors
        print(width,'Projects passed')
        context.close()
    browser.close()
server.shutdown()
