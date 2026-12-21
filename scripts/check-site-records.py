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
        p.evaluate("""async()=>{const {newTask,today,iso}=await import('/schedule.mjs');
        const model={title:'Capacity test',tasks:Array.from({length:2},(_,i)=>({...newTask(),manual:today()+i*2,duration:7,deliveries:[{item:'AHU-01',state:'Ordered',ordered:iso(today()-1),date:iso(today()+3)}],name:'Test '+i})),weekend:[0,6],holidays:[],history:[],start:today()};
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
        def add(tab,ref):
            desk(tab)
            q('[data-field=site-add]').click()
            q('#site-entry [name=task]').select_option('0')
            q('#site-entry [name=ref]').fill(ref)
            assert q('#site-entry').evaluate('e=>e.scrollWidth<=e.clientWidth+1')
        stage=q('#site-entry [data-stage]')
        def commit():
            stage.click()
            save.click()
            q('#field-center').wait_for(state='detached')
        add('daily','Install AHU')
        q('#site-entry [name=crew]').fill('3')
        q('#site-entry [name=note]').fill('Check clearance')
        photo=p.screenshot()
        q('[data-picture]').set_input_files({'name':'site.png','mimeType':'image/png','buffer':photo})
        q('#site-entry .site-photo').wait_for()
        commit()
        add('inspection','IR-01')
        q('#site-entry [name=points]').fill('Gasket\nBolt torque')
        q('#site-entry [name=state]').select_option('Passed')
        stage.click()
        assert 'Complete all' in q('#site-entry [role=status]').inner_text()
        q('[data-point]').first.check()
        q('#site-entry [name=state]').select_option('Reinspect')
        commit()
        add('payment','Invoice 001')
        q('#site-entry [name=amount]').fill('10000.25')
        q('#site-entry [name=received]').fill('11000')
        stage.click()
        assert 'exceeds' in q('#site-entry [role=status]').inner_text()
        q('#site-entry [name=received]').fill('5000')
        commit()
        p.wait_for_timeout(500)
        p.reload()
        q('.sheet-row').nth(1).wait_for(state='attached')
        desk('payment')
        panel=q('#field-center section')
        assert '5,000.25' in panel.inner_text()
        go('daily')
        assert q('#field-center .site-photo').evaluate('e=>e.decode().then(()=>e.naturalWidth>0)')
        p.evaluate('()=>{window.print=()=>window.printed=document.querySelector("#desk-print").innerHTML}')
        q('[data-field=pdf]').click()
        printed=p.evaluate('window.printed')
        assert 'site-photo' in printed and 'site-edit' not in printed
        go('procurement')
        assert 'After start' in panel.inner_text()
        go('meeting')
        s=panel.inner_text()
        assert 'IR-01' in s and 'Check clearance' in s and 'AHU-01' in s and 'Invoice 001' not in s
        go('inspection')
        q('[data-field^=site-edit]').click()
        assert q('[data-point]').first.is_checked()
        q('[data-point]').last.check()
        q('#site-entry [name=state]').select_option('Passed')
        commit()
        desk('meeting')
        assert 'IR-01' not in panel.inner_text()
        go('daily')
        p.once('dialog',lambda dialog:dialog.accept())
        q('[data-field^=site-delete]').click()
        assert not q('#field-center .site-photo').count()
        p.once('dialog',lambda dialog:dialog.dismiss())
        go('meeting')
        assert save.is_visible()
        p.once('dialog',lambda dialog:dialog.accept())
        go('meeting')
        go('daily')
        assert q('#field-center .site-photo').count()==1
        p.once('dialog',lambda dialog:dialog.accept())
        q('[data-field^=site-delete]').click()
        save.click()
        desk('daily')
        assert not q('#field-center .site-photo').count()
        go('payment')
        assert '5,000.25' in panel.inner_text()
        assert not errors,errors
        print('Site records passed',width)
        context.close()
