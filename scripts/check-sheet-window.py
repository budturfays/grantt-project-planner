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
        const model={title:'Capacity test',tasks:Array.from({length:700},(_,i)=>({...newTask(),duration:i===1?6:2,manual:today()+i%14,name:i===320?'Progress':'Test '+i})),weekend:[0,6],holidays:[],history:[],start:today()};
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
        assert 0<q('#grid [data-field=task]').count()<120
        assert q('#grid .sheet-row').last.locator('[data-field=task]').inner_text().startswith('Test 699')
        assert q('#grid .sheet-row').first.locator('[data-field]').count()==0
        q('#multi-tools').click()
        q('#sheet-tools [data-op=all]').click()
        copied=p.evaluate("""()=>{const c=new DataTransfer(); document.body.dispatchEvent(new ClipboardEvent('copy',{clipboardData:c,bubbles:true,cancelable:true}));return c.getData('text/plain')}""")
        assert len(copied.splitlines())==700 and 'Test 0' in copied and 'Test 699' in copied
        q('#multi-tools').click()
        q('#sheet-tools [data-op=clear]').click()
        if width==1280:
            layout=p.evaluate("""async()=>{const {readExportGrid}=await import('/app.mjs');return readExportGrid(root=>[root.querySelectorAll('[data-field=task]').length,root.querySelectorAll('.chart-row').length,root.textContent.includes('Test 320'),root.textContent.includes('Test 699'),root.textContent.includes('Test 0')])}""")
            print('Export',layout)
            assert layout==[700,700,False,True,True]
        command('Columns')
        toggle=q('#columns-dialog input[value="duration"]')
        toggle.check()
        assert q('#grid [data-column=duration]').count()==1
        p.keyboard.press('Escape')
        q('#board').evaluate('b=>b.scrollTop=b.scrollHeight/2')
        p.wait_for_timeout(300)
        current=q('#grid .sheet-row').nth(350)
        assert current.locator('[data-field=task]').inner_text().startswith('Test 350')
        current.locator('[data-field=duration]').focus()
        p.keyboard.press('ArrowDown')
        assert p.evaluate("document.activeElement.closest('.sheet-row').textContent.includes('Test 351')")
        p.wait_for_timeout(150)
        for i in [350,351,352]:
            left=q('.sheet-row').nth(i).bounding_box()
            right=q('.chart-row').nth(i).bounding_box()
            assert abs(left['y']-right['y'])<1 and abs(left['height']-right['height'])<1,(left,right)
        q('#schedule-options').click()
        q('#schedule-menu button').filter(has_text='English').click()
        command('Project desk')
        q('#field-center .desk-nav').evaluate("""m=>{m.value='materials';m.dispatchEvent(new Event('change',{bubbles:true}))}""")
        q('.supply-line select').first.select_option('Ordered')
        assert q('.supply-line select').first.input_value()=='Ordered'
        assert q('.supply-line select').first.locator('option:checked').text_content()=='สั่งแล้ว'
        assert 'Progress' in q('#field-center .supply-group').nth(320).inner_text()
        assert not errors,errors
        print('Sheet window passed',width)
        context.close()
