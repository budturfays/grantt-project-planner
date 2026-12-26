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
        def command(text):
            p.keyboard.press('Control+k')
            q('#desk-search input').fill(text)
            p.keyboard.press('Enter')
        p.evaluate("""async()=>{const {newTask,today}=await import('/schedule.mjs');
        const model={title:'Capacity test',tasks:Array.from({length:700},(_,i)=>({...newTask(),duration:i===1?6:2,manual:today()+i%14,name:'Test '+i})),weekend:[0,6],holidays:[],history:[],start:today()};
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
        assert 0<q('#grid .bar').count()<130
        assert q('#grid .chart-row').last.locator('.bar').count()==1
        assert q('#grid .chart-row').first.locator('.bar').count()==0
        command('Project map')
        q('#plan-map select').select_option(index=5)
        q('#plan-map [data-go]').click()
        p.wait_for_timeout(200)
        assert q('#board').evaluate('e=>e.scrollTop')<600
        q('[data-act=view][data-value=list]').click()
        q('#board').evaluate('b=>{b.scrollTop=0;b.scrollLeft=0}')
        p.wait_for_timeout(250)
        cells=q('#grid [data-field=duration]')
        cells.nth(1).evaluate('e=>e.scrollIntoView({block:"nearest",inline:"center"})')
        p.wait_for_timeout(220)
        cells.nth(1).focus()
        q('#fill-grip').wait_for()
        grip=q('#fill-grip').bounding_box()
        target=cells.nth(3).bounding_box()
        p.mouse.move(grip['x']+6,grip['y']+6)
        p.mouse.down()
        p.mouse.move(grip['x']+6,target['y']+10,steps=8)
        p.mouse.up()
        p.wait_for_timeout(300)
        print('Fill',width,cells.nth(3).inner_text(),errors)
        assert cells.nth(3).inner_text().strip()=='6'
        assert q('#save-info').get_attribute('data-status')=='saved'
        p.keyboard.press('Control+z')
        assert cells.nth(3).inner_text().strip()=='2'
        if width==1280:
            edge=q('[data-column=start] .column-edge')
            def resize_column(delta):
                box=edge.bounding_box()
                p.mouse.move(box['x']+4,box['y']+4)
                p.mouse.down()
                p.mouse.move(box['x']+4+delta,box['y']+4,steps=5)
                p.mouse.up()
            col=q('[data-column=start]')
            before=col.bounding_box()['width']
            resize_column(40)
            assert abs(col.bounding_box()['width']-before-40)<2
            q('[data-act=saved-views]').click()
            q('#save-view-form input').fill('Test workspace')
            q('#save-view-form button').click()
            p.keyboard.press('Escape')
            resize_column(-25)
            q('[data-act=saved-views]').click()
            q('#apply-view').click()
            assert abs(col.bounding_box()['width']-before-40)<2
            p.evaluate("""()=>{window.originalTx=IDBDatabase.prototype.transaction; IDBDatabase.prototype.transaction=function(name,mode,...args){
                if(mode==='readwrite')throw Error('Test failure');
                return window.originalTx.call(this,name,mode,...args)
            }}""")
            p.keyboard.press('Control+y')
            q('#save-info[data-status=failed]').wait_for(state='attached')
            p.evaluate('()=>{IDBDatabase.prototype.transaction=window.originalTx}')
            q('#save-info').evaluate('el=>el.click()')
            q('#save-info[data-status=saved]').wait_for(state='attached')
        command('Dark mode')
        assert p.evaluate("getComputedStyle(document.documentElement).filter")=='none'
        q('[data-act=view][data-value=gantt]').click()
        p.wait_for_timeout(300)
        if os.getenv("WORKSPACE_QA"):p.screenshot(path='../../dark'+str(width)+'.png')
        assert not errors,errors
        context.close()
