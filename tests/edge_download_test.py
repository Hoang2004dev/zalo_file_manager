"""Exercise the native Downloads folder and the two JSON reports in Edge."""
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright


BASE = Path(__file__).resolve().parents[1]
FILENAME = 'Báo cáo #1 %.txt'
PAYLOAD = 'nội dung từ kho file'
SIZES = ['12 KB', '1.50 MB', '800 B', '2,5 KB']
ROWS = ''.join(f'''
  <div id="item_{index}">
    <div class="cb-info-file-item">
      <div class="cb-info-file-item__file-name" title="{'Auth' if index == 3 else FILENAME}">File {index}</div>
      <div class="cb-info-file-item__file-size"><span>{size}</span></div>
      <button icon="icon-solid-download" aria-disabled="{'true' if index == 4 else 'false'}"
        onclick="downloadFile({index})">Tải xuống</button>
    </div>
  </div>''' for index, size in enumerate(SIZES, 1))
PAGE = f'''
  <div id="conversationList"><div anim-data-id="g111">
    <div class="conv-item selected"><span class="conv-item-title__name">Nhóm kiểm thử</span></div>
  </div></div>
  <header id="header"><div class="threadChat"><span class="header-title">Nhóm kiểm thử</span></div></header>
  <div id="innerScrollContainer">{ROWS}</div>
  <script>
    function downloadFile(index) {{
      const link = document.createElement('a');
      link.download = index === 3 ? 'Auth.zip' : {json.dumps(FILENAME)};
      const content = index === 3 ? new Uint8Array(800) : {json.dumps(PAYLOAD)} + ' ' + index;
      link.href = URL.createObjectURL(new Blob([content], {{type: index === 3 ? 'application/zip' : 'text/plain'}}));
      link.click();
    }}
  </script>'''


with TemporaryDirectory(prefix='zfm-edge-') as temp, sync_playwright() as pw:
    base = Path(temp)
    downloads = base / 'downloads'
    profile = base / 'profile'
    downloads.mkdir()
    (profile / 'Default').mkdir(parents=True)
    (profile / 'Default' / 'Preferences').write_text(json.dumps({
        'download': {'default_directory': str(downloads), 'prompt_for_download': False},
        'profile': {'default_content_setting_values': {'automatic_downloads': 1}},
    }), encoding='utf-8')

    context = pw.chromium.launch_persistent_context(
        profile,
        executable_path=os.environ.get('ZFM_EDGE', '/usr/bin/microsoft-edge'),
        args=['--no-sandbox', f'--disable-extensions-except={BASE}', f'--load-extension={BASE}'],
        headless=True,
    )
    try:
        worker = context.service_workers[0] if context.service_workers else context.wait_for_event('serviceworker')
        page = context.pages[0]
        protocol = context.new_cdp_session(page)
        protocol.send('Browser.setDownloadBehavior', {'behavior': 'default'})
        page.route('https://chat.zalo.me/**', lambda route: route.fulfill(
            content_type='text/html; charset=utf-8', body=PAGE))

        def scan():
            page.locator('#toggle').click()
            page.locator('#scan').click()
            expect(page.locator('#status')).to_contain_text('Đã quét 4 file')
            expect(page.locator('#scan-stats')).to_contain_text('≈ 1,51 MB')

        page.goto('https://chat.zalo.me/g111')
        scan()
        assert not list(downloads.iterdir())
        page.locator('#select').click()
        page.locator('#download').click()
        expect(page.locator('#status')).to_contain_text('Đã tải 3 · Lỗi 1 · Chưa bắt đầu 0', timeout=20000)
        expect(page.locator('#status')).to_contain_text('Đã lưu 2 file log trong Downloads.')
        expect(page.locator('#batch-stats')).to_contain_text('3 xong')
        expect(page.locator('#batch-stats')).to_contain_text('1 lỗi')

        assert all(entry.is_file() for entry in downloads.iterdir())
        [main_path] = downloads.glob('zalo-download-log-*.json')
        [error_path] = downloads.glob('zalo-download-errors-*.json')
        main = json.loads(main_path.read_text(encoding='utf-8'))
        errors = json.loads(error_path.read_text(encoding='utf-8'))
        assert main['conversation'] == {'key': 'id-g111', 'id': 'g111', 'name': 'Nhóm kiểm thử'}
        assert main['scan']['files'] == 4 and main['scan']['knownBytes'] == 1588512
        assert main['summary']['complete'] == 3 and main['summary']['failed'] == 1
        by_row = {item['rowId']: item for item in main['files']}
        for index in [1, 2]:
            item = by_row[f'item_{index}']
            assert item['state'] == 'complete' and item['durationMs'] >= 0
            assert (downloads / item['savedAs']).read_text(encoding='utf-8') == f'{PAYLOAD} {index}'
            assert item['bytesReceived'] == len((f'{PAYLOAD} {index}').encode('utf-8'))
        auth = by_row['item_3']
        assert auth['name'] == 'Auth' and auth['savedAs'] == 'Auth.zip' and auth['state'] == 'complete'
        assert auth['verifiedOrigin'] and auth['bytesReceived'] == 800
        assert (downloads / 'Auth.zip').stat().st_size == 800
        assert [item['rowId'] for item in errors['files']] == ['item_4']
        assert errors['files'][0]['state'] == 'unavailable'
        assert errors['files'][0]['reason']
        items = worker.evaluate('chrome.downloads.search({})')
        assert all(Path(item['filename']).parent == downloads for item in items)

        page.reload()
        scan()
        page.locator('#retry').click()
        expect(page.locator('#counts')).to_have_text('Đã chọn 1 file')
        assert page.locator('.file').filter(has_text='Nút tải không khả dụng').locator('input').is_checked()
        page.locator('#export').click()
        expect(page.locator('#status')).to_have_text('Đã lưu 2 file log trong Downloads.')
        assert list(downloads.glob('zalo-download-log-*.json')) == [main_path]
        assert list(downloads.glob('zalo-download-errors-*.json')) == [error_path]
        print('PASS: native Downloads, file selection, sizes, success and error JSON, reload and retry selection')
    finally:
        context.close()
