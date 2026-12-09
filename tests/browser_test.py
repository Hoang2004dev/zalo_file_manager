"""Local integration fixture; requires playwright and Chromium, no Zalo account."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
base=Path(__file__).resolve().parents[1]
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('ZFM_TEST_BROWSER', '/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
    page=browser.new_page()
    page.set_content('''<div id="chatView" data-conversation-id="g123"></div><div id="scroll" style="height:300px;width:350px;overflow-y:auto"><div id="innerScrollContainer" style="position:relative;height:1440px;overflow:hidden"></div></div>''')
    page.evaluate('''() => { const p=document.querySelector('#scroll'), r=document.querySelector('#innerScrollContainer'); window.clicked=[]; let batch;
    function snapshot() { return {...batch, durationMs:1000, summary:ZFMCore.summarize(batch.files)}; }
    window.chrome={runtime:{sendMessage:async m=>{
      if (m.type === 'ZFM_BATCH_START') { batch={id:'batch', files:m.files.map(file=>({...file,state:'queued'}))}; return snapshot(); }
      if (m.type === 'ZFM_ATTEMPT_FIND') {
        const file = batch.files.find(entry => entry.rowId === m.rowId);
        if (file.name === window.clicked.at(-1)?.name) { file.state='in_progress'; return {file:{...file}}; }
      }
      if (m.type === 'ZFM_BATCH_STATUS') {
        for (const file of batch.files) if (file.state === 'in_progress') file.state='complete';
        return snapshot();
      }
      if (m.type === 'ZFM_BATCH_FINISH') return snapshot();
      if (m.type === 'ZFM_BATCH_EXPORT') return {files:['load.json','errors.json'],batch:snapshot()};
      return {};
    }}}; const draw=()=>{r.replaceChildren();for(let i=0;i<18;i++){const y=i*80;if(y+80<p.scrollTop-30||y>p.scrollTop+330)continue;const row=document.createElement('div');row.id='item_'+i;row.style.cssText=`position:absolute;top:${y}px;width:100%;height:80px`;row.innerHTML=`<div class="cb-info-file-item"><div class="cb-info-file-item__file-name" title="test-${i}.pdf">truncated</div><div class="cb-info-file-item__file-size"><span>6.89 KB</span></div><div icon="icon-solid-download" data-disabled="">Download</div></div>`;row.querySelector('[icon]').onclick=()=>window.clicked.push({id:i,name:'test-'+i+'.pdf'});r.append(row);}};p.addEventListener('scroll',draw);draw();}''')
    page.add_script_tag(path=str(base/'core.js'));page.add_script_tag(path=str(base/'content.js'))
    page.locator('#toggle').click();page.locator('#scan').click()
    expect(page.locator('#status')).to_contain_text('18 file',timeout=25000)
    assert page.locator('.file').count()==18
    page.locator('#search').fill('test-17.pdf');page.locator('#select').click()
    page.locator('#search').fill('test-0.pdf');page.locator('#select').click()
    page.locator('#search').fill('');page.locator('#download').click()
    expect(page.locator('#status')).to_contain_text('Đã tải 2 · Lỗi 0 · Chưa bắt đầu 0',timeout=20000)
    expect(page.locator('.state').filter(has_text='Đã tải xong')).to_have_count(2)
    assert page.evaluate('window.clicked.map(x=>x.id)')==[0,17]
    print('PASS: virtual scroll (18/18), filter, selection across views, native button clicks, mock Edge acknowledgement')
    browser.close()
