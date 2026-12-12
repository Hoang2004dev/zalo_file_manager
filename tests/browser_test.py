"""Exercise the file panel in Edge or Chromium without a Zalo account."""
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


EXTENSION = Path(os.environ.get('ZFM_TEST_EXTENSION', Path(__file__).resolve().parents[1])).resolve()
PAGE = '''
  <div id="chatView" data-conversation-id="g123"><div id="messageViewContainer"></div></div>
  <div id="scroll" style="height:300px;width:350px;overflow-y:auto">
    <div id="innerScrollContainer" style="position:relative;height:1440px;overflow:hidden"></div>
  </div>
'''
FIXTURE = '''() => {
  const chat = document.querySelector('#messageViewContainer');
  const scroll = document.querySelector('#scroll');
  const vault = document.querySelector('#innerScrollContainer');
  const emojiCodes = ['/-strong', '/-heart', ':>', ':o', ':-((', ':-h'];
  const others = new Map([[3, ['/-heart', '/-heart']], [6, [':o']], [15, [':o']]]);
  const mine = new Map([[3, ['/-strong']], [15, [':-h']]]);
  window.clicked = [];
  window.jumped = [];
  window.reacted = [];
  window.removed = [];
  let batch;

  function snapshot() {
    return {...batch, durationMs: 1000, summary: ZFMCore.summarize(batch.files)};
  }

  window.chrome = {runtime: {sendMessage: async message => {
    if (message.type === 'ZFM_BATCH_START') {
      batch = {id: 'batch', files: message.files.map(file => ({...file, state: 'queued'}))};
      return snapshot();
    }
    if (message.type === 'ZFM_ATTEMPT_FIND') {
      const file = batch.files.find(entry => entry.rowId === message.rowId);
      if (file.name === window.clicked.at(-1)?.name) {
        file.state = 'in_progress';
        return {file: {...file}};
      }
    }
    if (message.type === 'ZFM_BATCH_STATUS') {
      for (const file of batch.files) if (file.state === 'in_progress') file.state = 'complete';
      return snapshot();
    }
    if (message.type === 'ZFM_BATCH_FINISH') {
      batch.endedAt = new Date().toISOString();
      return snapshot();
    }
    if (message.type.startsWith('ZFM_EXPORT_')) throw Error('Unexpected export');
    return {};
  }}};

  function showMessage(index) {
    const all = [...(others.get(index) || []), ...(mine.get(index) || [])];
    chat.innerHTML = `<div class="message-reaction-container">
      <div id="reaction-btn-${index}">
        <div class="msg-reaction-icon">Thích</div>
        <div class="emoji-list-wrapper hide-elist"><div class="reaction-emoji-list"></div></div>
      </div>
    </div>`;
    if (all.length) {
      const summary = document.createElement('div');
      summary.className = 'reacts-list reaction-shadow';
      summary.innerHTML = `<div class="react-icon-list"></div><div class="total-reacts">${all.length}</div>`;
      for (const code of new Set(all)) {
        const icon = document.createElement('div');
        icon.className = 'react-icon';
        const text = document.createElement('span');
        text.className = 'emoji-sizer';
        text.textContent = code;
        icon.append(text);
        summary.firstElementChild.append(icon);
      }
      chat.firstElementChild.prepend(summary);
    }
    const picker = chat.querySelector('.emoji-list-wrapper');
    const icon = chat.querySelector('.msg-reaction-icon');
    icon.onmouseover = () => setTimeout(() => picker.classList.remove('hide-elist'), 150);
    icon.onclick = () => window.reacted.push([index, 'default']);
    for (const code of emojiCodes) {
      const option = document.createElement('div');
      option.className = 'reaction-emoji-icon';
      const text = document.createElement('span');
      text.textContent = code;
      option.append(text);
      option.onclick = () => {
        if (picker.classList.contains('hide-elist')) return;
        window.reacted.push([index, code]);
        picker.classList.add('hide-elist');
        setTimeout(() => {
          mine.set(index, [...(mine.get(index) || []), code]);
          showMessage(index);
        }, 60);
      };
      picker.firstElementChild.append(option);
    }
    if (mine.has(index)) {
      const clear = document.createElement('i');
      clear.className = 'fa fa-close clear-react';
      const action = index === 0 ? clear : document.createElement('div');
      if (action !== clear) {
        action.className = 'reaction-emoji-icon';
        action.append(clear);
      }
      action.onclick = () => {
        if (picker.classList.contains('hide-elist')) return;
        window.removed.push(index);
        picker.classList.add('hide-elist');
        setTimeout(() => {
          mine.delete(index);
          showMessage(index);
        }, 60);
      };
      picker.firstElementChild.append(action);
    }
  }

  window.receiveReaction = (index, code) => {
    others.set(index, [...(others.get(index) || []), code]);
    showMessage(index);
  };

  function renderVault() {
    vault.replaceChildren();
    for (let index = 0; index < 18; index++) {
      const y = index * 80;
      if (y + 80 < scroll.scrollTop - 30 || y > scroll.scrollTop + 330) continue;
      const row = document.createElement('div');
      row.id = `item_${index}`;
      row.style.cssText = `position:absolute;top:${y}px;width:100%;height:80px`;
      const name = `test-${index}.pdf`;
      row.innerHTML = `<div class="cb-info-file-item">
        <div class="cb-info-file-item__file-name" title="${name}">truncated</div>
        <div class="cb-info-file-item__file-size"><span>6.89 KB</span></div>
        ${index === 15 ? '' : '<div icon="icon-solid-download">Download</div>'}
      </div>`;
      const download = row.querySelector('[icon]');
      if (download) download.onclick = () => window.clicked.push({id: index, name});
      row.firstElementChild.oncontextmenu = event => {
        event.preventDefault();
        if (index === 14) return;
        const menu = document.createElement('div-14');
        menu.className = 'zmenu-item';
        menu.textContent = index === 16 ? 'Jump to message' : 'Xem tin nhắn gốc';
        menu.onclick = () => {
          menu.remove();
          window.jumped.push(index);
          setTimeout(() => showMessage(index), 50);
        };
        document.body.append(menu);
      };
      vault.append(row);
    }
  }

  scroll.addEventListener('scroll', renderVault);
  renderVault();
  showMessage(3);
}'''


with sync_playwright() as pw:
    browser = pw.chromium.launch(
        executable_path=os.environ.get('ZFM_TEST_BROWSER', '/usr/bin/chromium'),
        headless=True,
        args=['--no-sandbox'],
    )
    page = browser.new_page()
    page.set_content(PAGE)
    page.evaluate(FIXTURE)
    page.add_script_tag(path=str(EXTENSION / 'core.js'))
    page.add_script_tag(path=str(EXTENSION / 'content.js'))

    def row(index):
        return page.locator('.file').filter(has=page.get_by_text(f'test-{index}.pdf', exact=True))

    def checked(index):
        return row(index).get_by_role('checkbox')

    def emoji_preview(index):
        return row(index).locator('.file-reactions')

    def emoji_menu(index):
        row(index).get_by_role('button', name=f'Emoji cho test-{index}.pdf', exact=True).click()

    search = page.locator('#search')
    counts = page.locator('#counts')
    status = page.locator('#status')
    page.locator('#toggle').click()
    page.locator('#scan').click()
    expect(status).to_contain_text('18 file', timeout=25000)
    expect(page.locator('.file')).to_have_count(18)
    expect(emoji_preview(3)).to_have_text('❤️ 👍 · 3 lượt emoji · Có emoji của bạn')
    expect(emoji_preview(6)).to_be_empty()
    page.evaluate("window.receiveReaction(3, ':o')")
    expect(emoji_preview(3)).to_have_text('❤️ 😮 👍 · 4 lượt emoji · Có emoji của bạn')

    row(2).locator('.name').click()
    row(0).locator('.name').click(modifiers=['Shift'])
    expect(counts).to_have_text('Đã chọn 3 file')
    expect(checked(1)).to_be_checked()
    checked(0).click(modifiers=['Shift'])
    expect(counts).to_have_text('Đã chọn 0 file')

    search.fill('test-1')
    checked(1).click()
    checked(11).click(modifiers=['Shift'])
    expect(counts).to_have_text('Đã chọn 3 file')
    search.fill('')
    expect(checked(10)).to_be_checked()
    expect(checked(2)).not_to_be_checked()
    page.locator('#clear').click()

    search.fill('test-0.pdf')
    page.locator('#select').click()
    search.fill('test-1')
    checked(14).click()
    checked(16).click(modifiers=['Shift'])
    expect(counts).to_have_text('Đã chọn 4 file')
    expect(checked(15)).to_be_checked()
    search.fill('')
    expect(checked(0)).to_be_checked()
    expect(checked(2)).not_to_be_checked()
    expect(checked(13)).not_to_be_checked()
    expect(checked(17)).not_to_be_checked()

    emoji_menu(3)
    page.get_by_role('button', name='Buồn', exact=True).click()
    expect(status).to_contain_text('cho 1/1 file')
    expect(emoji_preview(3)).to_have_text('❤️ 😮 👍 😢 · 5 lượt emoji · Có emoji của bạn')
    assert page.evaluate('window.reacted') == [[3, ':-((']]
    assert page.evaluate('window.jumped') == []

    emoji_menu(6)
    page.get_by_role('button', name='Xem emoji', exact=True).click()
    expect(status).to_contain_text('Đã đọc emoji của 1/1 file')
    expect(emoji_preview(6)).to_have_text('😮 · 1 lượt emoji')
    emoji_menu(6)
    page.get_by_role('button', name='Thu hồi emoji của tôi', exact=True).click()
    expect(status).to_contain_text('1 file không có emoji của bạn')
    assert page.evaluate('window.removed') == []

    emoji_menu(3)
    page.get_by_role('button', name='Thu hồi emoji của tôi', exact=True).click()
    expect(status).to_contain_text('Đã thu hồi emoji ở 1/1 file')
    expect(emoji_preview(3)).to_have_text('❤️ 😮 · 3 lượt emoji')
    assert page.evaluate('window.removed') == [3]

    page.locator('#react-selected').click()
    page.get_by_role('button', name='Yêu thích', exact=True).click()
    expect(status).to_contain_text('cho 3/4 file', timeout=20000)
    expect(status).to_contain_text('1 file gặp lỗi')
    expect(row(14)).to_contain_text('Không thấy mục Xem tin nhắn gốc')
    expect(row(15)).to_contain_text('Đã gửi yêu cầu ❤️')
    assert page.evaluate('window.jumped') == [6, 3, 0, 15, 16]
    assert page.evaluate('window.reacted.slice(1)') == [[0, '/-heart'], [15, '/-heart'], [16, '/-heart']]
    expect(counts).to_have_text('Đã chọn 4 file')

    page.locator('#react-selected').click()
    page.get_by_role('button', name='Thu hồi emoji của tôi', exact=True).click()
    expect(status).to_contain_text('Đã thu hồi emoji ở 3/4 file', timeout=20000)
    expect(status).to_contain_text('1 file gặp lỗi')
    expect(emoji_preview(0)).to_have_text('Chưa có emoji')
    expect(emoji_preview(15)).to_have_text('😮 · 1 lượt emoji')
    assert page.evaluate('window.removed') == [3, 0, 15, 16]

    page.locator('#download').click()
    expect(status).to_contain_text('Đã tải 3 · Lỗi 0 · Chưa bắt đầu 0', timeout=20000)
    expect(page.locator('.state').filter(has_text='Đã tải xong')).to_have_count(3)
    expect(page.locator('#export-errors')).to_be_disabled()
    assert page.evaluate('window.clicked.map(item => item.id)') == [0, 14, 16]
    print('PASS: virtual scroll, Shift selection, viewing, adding and removing reactions, native downloads')
    browser.close()
