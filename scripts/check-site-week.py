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
        const model={title:'Capacity test',tasks:Array.from({length:2},(_,i)=>({...newTask(),manual:today()+i*2,duration:7,name:'Test '+i})),weekend:[0,6],holidays:[],history:[],start:today()};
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
        save=q('#field-center [data-field=save]')
        desk('drawings')
        q('#field-center [data-add]').first.click()
        q('.drawing-line [name=ref]').fill('AC-01 <test>')
        q('.drawing-line [name=state]').select_option('Revise')
        save.click()
        desk('materials')
        q('[aria-label=Material]').first.fill('AHU-01')
        q('[aria-label="Order date"]').first.fill('2026-01-02')
        q('[aria-label="Delivery date"]').first.fill('2026-01-01')
        save.click()
        assert 'Order must' in q('#field-center [role=status]').inner_text()
        q('[aria-label="Order date"]').first.fill('2025-12-28')
        save.click()
        p.wait_for_timeout(700)
        p.reload()
        q('.sheet-row').nth(1).wait_for(state='attached')
        desk('weekly')
        report=q('#field-center section').inner_text()
        assert 'AC-01 <test>' in report and 'AHU-01' in report,ascii(report)
        p.evaluate('()=>{window.print=()=>window.printed=document.querySelector("#desk-print").textContent}')
        q('[data-field=pdf]').click()
        assert 'AHU-01' in p.evaluate('window.printed')
        go('delay')
        assert 'Revision required' in q('#field-center section').inner_text()
        go('recover')
        target=p.evaluate("async()=>{const {today,iso}=await import('/schedule.mjs');return iso(today()+7)}")
        q('#field-center [data-target]').fill(target)
        q('[data-field=suggest]').click()
        assert q('[data-cut]').evaluate_all('els=>els.reduce((n,e)=>n+Number(e.value),0)')==1
        assert not errors,errors
        print('Passed',width)
        context.close()
