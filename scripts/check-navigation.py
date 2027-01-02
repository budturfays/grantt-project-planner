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
        context=browser.new_context(service_workers='block' if width in (390,1280) else 'allow',viewport={'width':width,'height':800},is_mobile=width<600,has_touch=width<600)
        errors=[]
        def load():
            page=context.new_page()
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.set_default_timeout(7000)
            if width in (390,1280):
                # Add a parallel task with a short deadline to the test browser only.
                def seed_parallel(route):
                    source=Path('app.mjs').read_text(encoding='utf-8')
                    injected="example.tasks.push({...task('Float test',p3,1,0,'Site'),finishLimit:start+4});"
                    injected+="example.tasks.push(task('Outside risk window',p3,1,0,'Site'));"
                    route.fulfill(content_type='text/javascript',body=source.replace('return example;',injected+'return example;'))
                page.route('**/app.mjs*',seed_parallel)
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
        star=q('#quick-favorites')
        assert star.is_hidden()
        def check_toolbar():
            if width>650:
                return
            bar=q('.commandbar').bounding_box()
            edge=bar['x']
            for selector in ['.view[data-value=gantt]', '.view[data-value=list]', '.view[data-value=timeline]',
                             '.commandbar [data-act=phase]', '#quick-favorites', '#schedule-options']:
                item=q(selector)
                if item.is_hidden() and selector=='#quick-favorites':
                    continue
                box=item.bounding_box()
                assert box and box['x']>=edge-1 and box['width']>=35, (selector,box,edge)
                edge=box['x']+box['width']
                assert edge<=bar['x']+bar['width']+1, (selector,edge,bar)
        check_toolbar()
        toolbar_height=q('.commandbar').bounding_box()['height']
        menu=q('#schedule-menu')
        q('#schedule-options').click()
        search=menu.locator('input[type=search]')
        search.wait_for()
        p.wait_for_timeout(200)
        print(width,menu.bounding_box(),menu.locator('.tool-group button').count(),errors)
        search.fill('Primavera')
        assert menu.locator('.tool-group button:visible').count()==2
        search.fill('nosuchtool')
        assert menu.locator('[role=status]').first.is_visible()
        search.press('Escape')
        assert menu.is_visible() and search.input_value()==''
        search.fill('ปฏิทิน')
        assert menu.locator('[data-act=calendar]').is_visible()
        for term,key in [('รายงานประจำวัน','daily'),('forecast','forecast'),('แผนจัดซื้อ','procurement')]:
            search.fill(term)
            assert menu.locator('[data-desk-page]:visible').count()==1
            if key=='daily':
                search.press('ArrowDown')
                assert menu.locator('[data-desk-page=daily]:focus').count()==1
                p.keyboard.press('Enter')
            elif key=='forecast':
                search.press('Enter')
            else:
                menu.locator('[data-desk-page=procurement]').click()
            q('#field-center').wait_for()
            assert q('#field-center .desk-nav').input_value()==key
            p.keyboard.press('Escape')
            q('#schedule-options').click()
            search.wait_for()
            p.wait_for_function("document.querySelector('.tool-search input').value===''")
            assert not menu.locator('[data-desk-page]').count()
        recent=menu.locator('[data-recent-page]')
        def recent_keys():
            return recent.evaluate_all('items=>items.map(e=>e.dataset.recentPage)')
        assert recent_keys()==['procurement','forecast','daily'],recent_keys()
        recent.last.click()
        q('#field-center').wait_for()
        assert q('#field-center .desk-nav').input_value()=='daily'
        p.keyboard.press('Escape')
        q('#schedule-options').click()
        p.wait_for_function("document.querySelector('[data-recent-page]')?.dataset.recentPage==='daily'")
        assert recent_keys()==['daily','procurement','forecast']
        assert menu.evaluate('el=>el.scrollWidth<=el.clientWidth')
        search.fill('dashboard')
        assert not recent.first.is_visible()
        assert menu.locator('.tool-group button:visible').count()==1
        search.fill('report')
        assert menu.locator('[data-desk-page]:visible').count()>=3
        search.press('Enter')
        assert menu.is_visible()
        search.fill('project desk')
        search.press('Enter')
        desk=q('#field-center')
        desk.wait_for()
        p.wait_for_timeout(200)
        print(desk.bounding_box(),desk.locator('.dialog-body').evaluate('e=>[e.scrollWidth-e.clientWidth,e.clientHeight]'),errors)
        assert desk.locator('nav button').count()==desk.locator('.desk-nav option').count()==23
        keys=desk.locator('.desk-nav option').evaluate_all('opts=>opts.map(o=>o.value)')
        assert len(set(keys))==23
        for key in keys:
            target=desk.locator('nav [data-field="'+key+'"]')
            if width<641:
                desk.locator('.desk-nav').select_option(key)
            else:
                target.click()
            assert target.get_attribute('aria-pressed')=='true',key
            if key=='paths':
                assert desk.locator('[data-near-days]').input_value()=='3'
                desk.locator('[data-near-days]').select_option('5')
                desk.locator('[data-path-view]').select_option('longest')
                assert desk.locator('[data-near-days]').input_value()=='5'
                assert desk.locator('tbody tr').count()>0
                assert desk.locator('.dialog-body').evaluate('e=>e.scrollWidth<=e.clientWidth+1')
            assert desk.locator('section').first.inner_text().strip(),key
        p.keyboard.press('Escape')
        p.reload()
        q('#project-home [data-continue]').click()
        q('#schedule-options').click()
        recent.first.wait_for()
        assert recent_keys()==keys[-3:][::-1],recent_keys()
        menu.locator('.clear-recent').click()
        assert menu.is_visible() and not recent.count()
        assert p.evaluate("localStorage.getItem('grantt.desk.recent.v1')") is None
        toggle=menu.locator('.favorite-toggle')
        toggle.click()
        search.fill('รายงานประจำวัน')
        menu.locator('[data-pin=page-daily]').click()
        search.fill('')
        menu.locator('[data-pin=calendar]').click()
        menu.locator('[data-pin=page-forecast]').click()
        menu.locator('.pinned .move-up').last.click()
        menu.locator('.pinned .move-down').first.click()
        toggle.click()
        def favorites():
            return menu.locator('[data-favorite]').evaluate_all('els=>els.map(e=>e.dataset.favorite)')
        assert favorites()==['page-forecast','page-daily','calendar'],favorites()
        p.reload()
        q('#project-home [data-continue]').click()
        q('#schedule-options').click()
        menu.locator('[data-favorite=calendar]').wait_for()
        assert favorites()==['page-forecast','page-daily','calendar']
        assert menu.evaluate('el=>el.scrollWidth<=el.clientWidth')
        search.fill('forecast')
        assert not menu.locator('.favorite-strip').is_visible()
        search.fill('')
        menu.locator('[data-favorite=page-forecast]').click()
        desk.wait_for()
        assert desk.locator('.desk-nav').input_value()=='forecast'
        p.keyboard.press('Escape')
        q('#schedule-options').click()
        toggle.click()
        menu.locator('[data-pin=page-daily]').click()
        toggle.click()
        assert favorites()==['page-forecast','calendar']
        menu.locator('[data-favorite=calendar]').click()
        q('#calendar-dialog').wait_for()
        p.keyboard.press('Escape')
        star.wait_for()
        check_toolbar()
        assert q('.commandbar').bounding_box()['height']==toolbar_height
        assert star.bounding_box()['x']+star.bounding_box()['width']<=width
        task_search=q('#search')
        if width<=650:
            rows=q('.sheet-row')
            before=rows.count()
            subbar=q('.workspace-subbar')
            height=subbar.bounding_box()['height']
            assert task_search.bounding_box()['width']>=32
            task_search.tap()
            assert task_search.bounding_box()['width']>=width-30
            task_search.fill('survey')
            task_search.press('Enter')
            assert 0<rows.count()<before
            assert subbar.bounding_box()['height']==height
            assert q('.board-filters').is_visible()
            task_search.tap()
            task_search.fill('1.2')
            assert 0<rows.count()<before
            p.set_viewport_size({'width':900,'height':800})
            q('.commandbar #search').wait_for()
            assert task_search.input_value()=='1.2'
            p.set_viewport_size({'width':width,'height':800})
            q('.workspace-subbar #search').wait_for()
            assert task_search.input_value()=='1.2'
            task_search.tap()
            task_search.press('Escape')
            assert rows.count()==before and not task_search.input_value()
            assert q('.workspace.focused').count()==1
            check_toolbar()
        else:
            assert q('.commandbar #search').is_visible()
        star.click()
        quick=q('#favorite-shortcuts')
        quick.wait_for()
        p.wait_for_timeout(120)
        rect=quick.bounding_box()
        assert rect['x']>=0 and rect['x']+rect['width']<=width,rect
        assert quick.locator('button').evaluate_all('els=>els.map(e=>e.dataset.shortcut)')==favorites()
        quick.locator('[data-shortcut=page-forecast]').click()
        desk.wait_for()
        assert desk.locator('.desk-nav').input_value()=='forecast'
        p.keyboard.press('Escape')
        star.click()
        quick.locator('[data-shortcut=calendar]').click()
        q('#calendar-dialog').wait_for()
        p.keyboard.press('Escape')
        q('#schedule-options').click()
        toggle.click()
        for key in ['calendar','page-forecast']:
            menu.locator('[data-pin='+key+']').click()
        toggle.click()
        assert star.is_hidden()
        search.fill('CPM')
        search.press('Enter')
        desk.wait_for()
        desk.locator('[data-near-days]').select_option('5')
        desk.locator('[data-path-view]').select_option('longest')
        count=desk.locator('.path-report tbody tr').count()
        desk.locator('[data-field=show-path]').click()
        chip=q('#path-filter')
        chip.wait_for()
        assert str(count) in chip.inner_text()
        assert q('#board .bar:not(.phase)').count()==count
        chip.click()
        assert desk.locator('[data-path-view]').input_value()=='longest'
        assert desk.locator('[data-near-days]').input_value()=='5'
        desk.locator('[data-path-view]').select_option('near')
        assert desk.locator('[data-field=show-path]').is_disabled()==(desk.locator('.path-report tbody tr').count()==0)
        desk.locator('[data-path-view]').select_option('risk')
        desk.locator('[data-field=show-path]').click()
        assert '5 wd' in chip.inner_text()
        assert q('#board .bar.path-critical').count()>0
        assert q('#board .float-critical').count()>0
        assert 'Total Float' in q('#board .bar.path-critical').first.get_attribute('title')
        if width==1280:
            # Inspect the actual canvas drawing calls and verify the downloaded PNG.
            p.evaluate("""() => {
              window.pngLabels=[];
              const draw=CanvasRenderingContext2D.prototype.fillText;
              CanvasRenderingContext2D.prototype.fillText=function(...args){
                if(this.canvas.width>600)window.pngLabels.push(args[0]);
                return draw.apply(this,args);
              };
            }""")
            def png_labels(mode):
                p.evaluate('window.pngLabels=[]')
                p.get_by_role('button',name='Export',exact=True).click()
                q('.ant-dropdown:visible').get_by_text('Export PNG',exact=True).first.hover()
                item=q('.ant-dropdown-menu-sub:visible').get_by_text(mode,exact=True).first
                item.wait_for()
                with p.expect_download(timeout=12000) as result:
                    item.click()
                with result.value.path().open('rb') as image:
                    assert image.read(8)==bytes.fromhex('89504e470d0a1a0a')
                return p.evaluate('window.pngLabels')
            for mode in ['Split','Timeline','Grid']:
                labels=png_labels(mode)
                assert 'Float test' in labels and 'Outside risk window' not in labels,mode
                if mode!='Grid':
                    assert 'Near critical' in labels and 'Critical' in labels
                    assert '0 wd' in labels and any('Total Float ' in t for t in labels)
                else:
                    assert 'Near critical' not in labels
            p.get_by_role('button',name='Export',exact=True).click()
            q('.ant-dropdown:visible').get_by_text('Export PDF',exact=True).first.click()
            q('.pdf-content summary').click()
            pdf_filter=q('select[aria-label="Task filter"]')
            assert pdf_filter.input_value()=='cpm-risk'
            assert q('select[aria-label="Near critical up to"]').input_value()=='5'
            p.evaluate('window.pngLabels=[]')
            pdf_filter.select_option('cpm-near')
            p.wait_for_function("window.pngLabels.includes('Near critical')")
            with p.expect_download(timeout=12000) as download:
                p.get_by_role('button',name='Download PDF').click()
            with download.value.path().open('rb') as pdf:
                assert pdf.read(5)==b'%PDF-'
            p.keyboard.press('Escape')
            q('.pdf-content').wait_for(state='hidden')
            assert '5 wd' in chip.inner_text()
        if width==390:
            near=q('#board .bar.path-near')
            assert near.count()==1,near.count()
            assert 'Float test' in near.get_attribute('aria-label')
            assert near.evaluate('b=>getComputedStyle(b).outlineStyle')=='dashed'
            assert q('#board .float-near').count()==1
            chip.click()
            desk.locator('[data-near-days]').select_option('1')
            desk.locator('[data-field=show-path]').click()
            assert near.count()==0
        q('.board-filters [data-value=all]').click()
        assert not chip.count()
        if width==1280:
            labels=png_labels('Timeline')
            assert 'Outside risk window' in labels and 'Near critical' not in labels
        assert not q('#board .float-badge, #board .path-near, #board .path-critical').count()
        assert not errors,errors
        print(width,'favorites passed')
        context.close()
    browser.close()
server.shutdown()
