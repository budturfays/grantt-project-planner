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
        p.keyboard.press('Control+k')
        q('#desk-search input').fill('presentation')
        p.keyboard.press('Enter')
        p.wait_for_timeout(320)
        assert q('#grid').evaluate('el=>el.inert') and q('#board').bounding_box()['height']>700
        q('#show-bar button').click()
        assert not q('#grid').evaluate('el=>el.inert')
        q('#schedule-options').click()
        q('#schedule-menu').get_by_text('Dark mode',exact=True).click()
        assert q('html.desk-dark').count()
        q('#schedule-options').click()
        q('#schedule-menu').get_by_text('Dark mode',exact=True).click()
        q('#schedule-options').click()
        lang=q('#schedule-menu button').filter(has_text='English')
        lang.click()
        assert q('[data-act=view][data-value=gantt]').inner_text().strip()!='Split'
        q('#schedule-options').click()
        lang.click()
        assert q('[data-act=view][data-value=gantt]').inner_text().strip()=='Split'
        if width==1280:
            task=q('#grid .sheet-row [data-field=task]').nth(1)
            original=task.inner_text()
            for value in ['Test A','Test B']:
                task.focus()
                p.keyboard.press('F2')
                q('[data-field=task] input').fill(value)
                p.keyboard.press('Enter')
            for change,expected in [('Undo 2',original),('Redo 2','Test B')]:
                q('#schedule-options').click()
                q('#schedule-menu').get_by_text('Undo / Redo',exact=True).click()
                q('#edit-steps .dialog-body button').filter(has_text=change).click()
                assert expected in task.inner_text(),task.inner_text()
            assert not errors
            head=q('.sheet-head')
            q('[data-column=start]').drag_to(q('[data-column=end]'))
            print(head.inner_text())
            assert head.inner_text().index('End')<head.inner_text().index('Start')
            q('[data-column=task]').dblclick()
            assert q('[data-column=task]').bounding_box()['width']>185
            q('#schedule-options').click()
            q('#columns-open').click()
            q('[aria-label="Freeze columns"]').select_option('none')
            q('#columns-dialog [data-reset]').click()
            p.keyboard.press('Escape')
        p.evaluate("""async()=>{const {newTask,today}=await import('/schedule.mjs');
        const model={title:'Capacity test',tasks:Array.from({length:700},(_,i)=>({...newTask(),manual:today()+i%14,name:'Test '+i})),weekend:[0,6],holidays:[],history:[],start:today()};
        await new Promise((resolve,reject)=>{const req=indexedDB.open('newman-schedule-v1',1);req.onsuccess=()=>{
        const tx=req.result.transaction('documents','readwrite');tx.objectStore('documents').put({model,archive:null},'active');tx.oncomplete=resolve;tx.onabort=reject;}}) }""")
        p.reload()
        q('#grid.large-plan .sheet-row').nth(699).wait_for(state='attached')
        q('[data-act=view][data-value=gantt]').click()
        q('#board').evaluate('b=>b.scrollTop=b.scrollHeight')
        p.wait_for_timeout(500)
        last=q('.sheet-row').nth(699).bounding_box()
        bar=q('.chart-row').nth(699).bounding_box()
        print(width,last,bar,errors)
        assert abs(last['y']-bar['y'])<1 and last['y']<800 and not errors
        context.close()
