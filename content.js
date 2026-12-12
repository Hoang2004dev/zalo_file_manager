(() => {
  'use strict';
  const C = ZFMCore;
  const S = C.SELECTORS;
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const host = document.createElement('div');
  host.id = 'zfm-extension-host';
  document.documentElement.append(host);
  const shadow = host.attachShadow({mode: 'open'});
  shadow.innerHTML = `<style>
    :host{all:initial;position:fixed;right:18px;bottom:18px;z-index:2147483646;font:13px system-ui,sans-serif;color:#17243a}
    *{box-sizing:border-box}[hidden]{display:none!important}button,input,select{font:inherit}
    button,select{cursor:pointer;border:1px solid #d3dce9;border-radius:7px;padding:8px 10px;background:white;color:#23334b}
    button:disabled{opacity:.45;cursor:default}.primary{background:#0866e9;color:white;border-color:#0866e9;font-weight:650}
    #panel{width:min(460px,calc(100vw - 36px));max-height:calc(100vh - 72px);background:white;border:1px solid #d4deec;border-radius:12px;overflow:auto;margin-bottom:8px}
    #panel,#toggle{box-shadow:0 4px 20px #0002}header{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;background:#f0f5fc}
    header strong{font-size:16px}section{padding:8px 12px}.line{display:flex;gap:7px;align-items:center;flex-wrap:wrap;margin:6px 0}
    input[type=search]{flex:1;min-width:120px;border:1px solid #ccd6e3;border-radius:7px;padding:8px}
    #list{max-height:min(38vh,340px);overflow:auto;border-block:1px solid #e5eaf1}
    .file{display:flex;align-items:center;flex-wrap:wrap;gap:7px;padding:8px 12px;border-bottom:1px solid #eef1f5}
    .file label{display:flex;flex:1;align-items:center;gap:8px;min-width:0;cursor:pointer;user-select:none}
    .emoji-button{padding:3px 7px;font-size:17px;line-height:1.2}button[aria-expanded=true]{background:#eaf2ff;border-color:#0866e9}
    #emoji-picker{display:flex;flex-basis:100%;flex-direction:column;align-items:flex-end;gap:4px;padding:4px;background:#f0f5fc;border-radius:7px}
    #emoji-picker>div{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:4px}
    #emoji-picker button{padding:4px 8px}#emoji-picker button:hover{background:#dfeaff}.emoji-options button{font-size:18px}
    .info{flex:1;min-width:0}.name{overflow-wrap:anywhere;font-weight:550}.meta,#counts,.summary{color:#536681;font-size:12px}
    .file-reactions{color:#344e71}.file-reactions:empty{display:none}
    #conversation{overflow-wrap:anywhere;font-weight:600}.state{font-size:11px;color:#536681;max-width:116px;text-align:right;overflow-wrap:anywhere}
    .state[data-error],.download-error{color:#a72525}.download-error{overflow-wrap:anywhere}
    #batch-stats{margin-top:4px}#batch-stats:empty{display:none}
    #status{white-space:pre-wrap;line-height:1.4;margin:6px 0 0}#empty{padding:16px;text-align:center;color:#63738a}
  </style>
  <div id="panel" hidden>
    <header><strong>Zalo File Manager</strong><button id="close" title="Thu gọn">✕</button></header>
    <section>
      <div class="line"><button id="scan">Quét toàn bộ</button><button id="visible">Quét đang hiện</button><button id="stop" disabled>Dừng</button></div>
      <div id="conversation"></div>
      <div id="scan-stats" class="summary"></div>
      <div id="batch-stats" class="summary"></div>
      <div class="line"><input id="search" type="search" placeholder="Tìm tên file"><select id="ext" aria-label="Định dạng file"><option value="">Mọi định dạng</option></select></div>
      <div class="line"><button id="select">Chọn kết quả lọc</button><button id="retry">Chọn file lỗi</button><button id="clear">Bỏ chọn</button><span id="counts" title="Giữ Shift khi bấm để chọn một dải file"></span></div>
    </section>
    <div id="list"></div>
    <section>
      <div class="line" id="reaction-actions"><button id="react-selected" aria-expanded="false" aria-controls="emoji-picker">Emoji cho file đã chọn</button></div>
      <div class="line"><label>Chờ nhận tải <select id="wait"><option value="30">30 giây</option><option value="120" selected>120 giây</option><option value="300">5 phút</option></select></label><button id="download" class="primary">Tải đã chọn</button><button id="export-errors">Xuất lỗi</button></div>
      <div class="line"><button id="export-names" title="Xuất tất cả tên đã quét theo định dạng đang chọn">Xuất tên file</button>
        <label><input id="include-extension" type="checkbox" checked> Giữ đuôi file</label>
        <select id="name-layout" aria-label="Cách liệt kê tên file"><option value="lines">Mỗi tên một dòng</option><option value="inline">Cùng một dòng</option></select>
      </div>
      <div id="status" role="status">Mở kho File của cuộc trò chuyện để bắt đầu.</div>
    </section>
  </div><button id="toggle" class="primary">↓ Tải file hàng loạt</button>`;

  const $ = id => shadow.getElementById(id);
  const records = new Map(), selected = new Set(), known = new Map(), reactionResults = new Map();
  const fileReactions = new Map();
  const reactions = [
    ['👍', 'Thích', '/-strong'], ['❤️', 'Yêu thích', '/-heart'], ['😆', 'Haha', ':>'],
    ['😮', 'Bất ngờ', ':o'], ['😢', 'Buồn', ':-(('], ['😠', 'Tức giận', ':-h'],
  ];
  const reactionGlyphs = new Map(reactions.map(([emoji, , code]) => [code, emoji]));
  const reactionButtonPrefix = 'reaction-btn-';
  const statusLabels = {
    complete: 'Đã tải xong', in_progress: 'Edge đang tải', interrupted: 'Tải gián đoạn',
    unconfirmed: 'Chưa xác nhận', waiting: 'Chờ Edge nhận', unavailable: 'Nút tải không khả dụng',
    canceled: 'Đã hủy trong Edge', queued: 'Đang xếp hàng', not_started: 'Chưa bắt đầu',
  };
  let context, batch, monitorTimer, busy = false, exporting = false, stop = false, filter = '';
  let selectionAnchor = null, emojiTarget = null;
  const message = value => { $('status').textContent = value; };
  const emojiPicker = document.createElement('div');
  emojiPicker.id = 'emoji-picker';
  emojiPicker.setAttribute('role', 'group');
  emojiPicker.setAttribute('aria-label', 'Emoji');
  const emojiOptions = document.createElement('div');
  emojiOptions.className = 'emoji-options';
  for (const [emoji, label, code] of reactions) {
    const button = document.createElement('button');
    button.textContent = emoji;
    button.title = label;
    button.setAttribute('aria-label', label);
    button.onclick = () => reactToFiles(emoji, code);
    emojiOptions.append(button);
  }
  const emojiActions = document.createElement('div');
  const viewEmoji = document.createElement('button');
  viewEmoji.textContent = 'Xem emoji';
  viewEmoji.onclick = () => runEmojiAction('đọc emoji', 'Đã đọc emoji của');
  const removeEmoji = document.createElement('button');
  removeEmoji.textContent = 'Thu hồi emoji của tôi';
  removeEmoji.onclick = () => runEmojiAction('thu hồi emoji', 'Đã thu hồi emoji ở', removeReaction);
  emojiActions.append(viewEmoji, removeEmoji);
  emojiPicker.append(emojiOptions, emojiActions);

  async function request(type, details = {}) {
    const response = await chrome.runtime.sendMessage({type, ...details});
    if (response?.error) throw Error(response.error);
    return response || {};
  }

  function root() {
    return Array.from(document.querySelectorAll(S.root)).find(node => node.getClientRects().length && C.readRows(node).length);
  }

  function scrollParent(node) {
    let fallback = null;
    for (let parent = node.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
      if (!/auto|scroll|overlay/.test(getComputedStyle(parent).overflowY) || parent.clientHeight < 40) continue;
      if (parent.scrollHeight > parent.clientHeight + 2) return parent;
      fallback ||= parent;
    }
    return fallback;
  }

  async function readChat(identity) {
    const {id = '', name = 'Cuộc trò chuyện đang mở', fingerprint} = identity || {};
    if (id) return {id, name, key: 'id-' + id};
    if (!fingerprint) return {id, name, key: 'view-' + crypto.randomUUID()};
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(fingerprint));
    const key = Array.from(new Uint8Array(hash).slice(0, 16), byte => byte.toString(16).padStart(2, '0')).join('');
    return {id: '', name, key: 'chat-' + key};
  }

  function sameConversation() {
    const current = C.conversationIdentity(document);
    const original = context.identity;
    if (original?.id) return original.id === current?.id;
    if (original?.fingerprint) return original.fingerprint === current?.fingerprint;
    return (original?.name || '') === (current?.name || '');
  }

  function assertConversation(allowStopped = false) {
    if (stop && !allowStopped) throw Error('Đã dừng theo yêu cầu.');
    if (!sameConversation()) throw Error('Cuộc trò chuyện đã thay đổi.');
  }

  function assertContext(allowStopped = false) {
    assertConversation(allowStopped);
    if (root() !== context.r || !context.r.isConnected) throw Error('Kho File đã thay đổi. Hãy quét lại.');
  }

  const extensionless = '/';
  const fileFormat = file => C.extension(file.name) || extensionless;

  function recordsByFormat() {
    const ext = $('ext').value;
    const files = C.ordered(records);
    return ext ? files.filter(file => fileFormat(file) === ext) : files;
  }

  function visibleRecords() {
    const query = $('search').value.trim().toLocaleLowerCase();
    const files = recordsByFormat();
    return query ? files.filter(file => file.name.toLocaleLowerCase().includes(query)) : files;
  }

  function knownState(file) {
    return known.get(C.fileKey(file))?.state;
  }

  function canDownload(file) {
    return file.available && !['waiting', 'in_progress'].includes(knownState(file));
  }

  const number = new Intl.NumberFormat('vi-VN', {maximumFractionDigits: 2});
  const formatBytes = bytes => C.formatBytes(bytes, number);

  function formatDuration(ms) {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    return minutes ? `${minutes} phút ${seconds % 60} giây` : `${seconds} giây`;
  }

  function scanStats(mode, partial, started) {
    return {mode, partial, files: records.size, ...C.sumSizes(records.values()), durationMs: Date.now() - started};
  }

  function renderStats() {
    const scan = context?.scan;
    $('scan-stats').textContent = scan ? [
      `${scan.mode === 'visible' ? 'Phần đang hiện' : 'Đã quét'} ${scan.files} file`,
      scan.files > scan.unknownSizes ? `≈ ${formatBytes(scan.knownBytes)}` : '',
      scan.unknownSizes ? `${scan.unknownSizes} chưa rõ dung lượng` : '',
      `Quét ${formatDuration(scan.durationMs)}`, scan.partial ? 'Kết quả một phần' : '',
    ].filter(Boolean).join(' · ') : '';
    const stats = batch?.summary;
    $('batch-stats').textContent = stats ? [
      `Đợt tải ${stats.selected} file`, `${stats.complete} xong`, `${stats.active} đang xử lý`,
      `${stats.failed} lỗi`, `${stats.pending + stats.notStarted} chưa bắt đầu`,
      `${formatBytes(stats.receivedBytes)} đã nhận`, formatDuration(batch.durationMs),
    ].join(' · ') : '';
  }

  function updateEmojiPicker() {
    shadow.querySelector('button[aria-expanded="true"]')?.setAttribute('aria-expanded', 'false');
    const trigger = emojiTarget === '' ? $('react-selected') : $(`emoji-${emojiTarget}`);
    if (!trigger || trigger.disabled) emojiTarget = null;
    emojiPicker.hidden = emojiTarget === null;
    if (emojiPicker.hidden) {
      if (emojiPicker.parentElement !== $('reaction-actions')) $('reaction-actions').append(emojiPicker);
      return;
    }
    trigger.setAttribute('aria-expanded', 'true');
    if (emojiPicker.parentElement !== trigger.parentElement) trigger.parentElement.append(emojiPicker);
  }

  function toggleEmojiPicker(target) {
    emojiTarget = emojiTarget === target ? null : target;
    updateEmojiPicker();
    if (!emojiPicker.hidden) emojiOptions.firstElementChild.focus();
  }

  function selectFile(event, files, checkboxes, index) {
    const file = files[index];
    const checked = event.currentTarget.checked;
    const anchor = event.shiftKey ? files.findIndex(item => item.id === selectionAnchor) : -1;
    if (anchor < 0) selectionAnchor = file.id;
    const first = anchor < 0 ? index : Math.min(anchor, index);
    const last = anchor < 0 ? index : Math.max(anchor, index);
    for (let i = first; i <= last; i++) {
      checkboxes[i].checked = checked;
      if (checked) selected.add(files[i].id);
      else selected.delete(files[i].id);
    }
    updateControls();
  }

  function render() {
    const previous = $('ext').value;
    const extensions = [...new Set([...records.values()].map(fileFormat))].sort();
    const currentFilter = JSON.stringify(extensions);
    if (filter !== currentFilter) {
      filter = currentFilter;
      $('ext').replaceChildren(new Option('Mọi định dạng', ''), ...extensions.map(ext =>
        new Option(ext === extensionless ? 'Không có đuôi' : ext.toUpperCase(), ext)));
      $('ext').value = extensions.includes(previous) ? previous : '';
    }
    const fragment = document.createDocumentFragment();
    const files = visibleRecords();
    const checkboxes = [];
    if (!files.length) {
      const empty = document.createElement('div');
      empty.id = 'empty';
      empty.textContent = 'Chưa có file phù hợp';
      fragment.append(empty);
    }
    for (const [index, file] of files.entries()) {
      const row = document.createElement('div');
      row.className = 'file';
      const label = document.createElement('label');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = selected.has(file.id);
      checkbox.disabled = busy || exporting;
      checkbox.onclick = event => selectFile(event, files, checkboxes, index);
      checkboxes.push(checkbox);
      const info = document.createElement('div');
      info.className = 'info';
      const name = document.createElement('div');
      name.className = 'name';
      name.textContent = file.name;
      const size = document.createElement('div');
      size.className = 'meta';
      const entry = known.get(C.fileKey(file));
      size.textContent = [file.size || 'Không rõ dung lượng',
        Number.isFinite(entry?.durationMs) ? formatDuration(entry.durationMs) : '',
      ].filter(Boolean).join(' · ');
      const preview = document.createElement('div');
      preview.id = `reactions-${file.id}`;
      preview.className = 'meta file-reactions';
      preview.textContent = formatReactions(fileReactions.get(file.id));
      info.append(name, size, preview);
      const failed = C.isError(entry?.state);
      const errorReason = entry?.reasonCode ? `${entry.reason} (${entry.reasonCode})` : entry?.reason;
      if (failed && errorReason) {
        const detail = document.createElement('div');
        detail.className = 'meta download-error';
        detail.textContent = errorReason;
        info.append(detail);
      }
      const reaction = reactionResults.get(file.id);
      if (reaction) {
        const status = document.createElement('div');
        status.className = 'meta';
        status.textContent = reaction;
        info.append(status);
      }
      const status = document.createElement('span');
      status.className = 'state';
      status.textContent = statusLabels[entry?.state] || (file.available ? '' : statusLabels.unavailable);
      if (entry?.state === 'in_progress') {
        if (entry.paused) status.textContent = 'Edge đang tạm dừng';
        else if (entry.totalBytes > 0) status.textContent += ` ${Math.min(100, Math.floor((entry.bytesReceived || 0) / entry.totalBytes * 100))}%`;
      }
      if (entry?.verifiedOrigin === false) status.textContent += ' *';
      status.toggleAttribute('data-error', failed);
      status.title = [errorReason || entry?.savedAs, entry?.verifiedOrigin === false ? 'Khớp tên và thời điểm. Chưa xác minh nguồn.' : ''].filter(Boolean).join('\n');
      const react = document.createElement('button');
      react.id = `emoji-${file.id}`;
      react.className = 'emoji-button';
      react.textContent = '☺';
      react.title = 'Xem, thả hoặc thu hồi emoji';
      react.disabled = busy || exporting || !context?.scan;
      react.setAttribute('aria-label', `Emoji cho ${file.name}`);
      react.setAttribute('aria-expanded', 'false');
      react.setAttribute('aria-controls', 'emoji-picker');
      react.onclick = () => toggleEmojiPicker(file.id);
      label.append(checkbox, info, status);
      row.append(label, react);
      fragment.append(row);
    }
    $('list').replaceChildren(fragment);
    renderStats();
    updateControls();
  }

  function updateControls() {
    $('counts').textContent = `Đã chọn ${selected.size} file`;
    for (const id of ['scan', 'visible', 'select', 'clear', 'wait']) $(id).disabled = busy || exporting;
    $('retry').disabled = busy || exporting || ![...records.values()].some(file => canDownload(file) && C.isError(knownState(file)));
    $('download').disabled = busy || exporting || !context?.scan || ![...selected].some(id => canDownload(records.get(id)));
    $('react-selected').disabled = busy || exporting || !context?.scan || !selected.size;
    $('export-errors').disabled = busy || exporting || !batch?.endedAt || !!batch.summary.active || !batch.summary.failed;
    for (const id of ['export-names', 'include-extension', 'name-layout']) {
      $(id).disabled = busy || exporting || !context?.scan || !records.size;
    }
    $('stop').disabled = !busy || exporting;
    updateEmojiPicker();
  }

  function setBusy(value) {
    busy = value;
    if (value) {
      stop = false;
      emojiTarget = null;
    }
    render();
    monitorBatch();
  }

  async function move(position) {
    assertContext();
    context.p.scrollTop = Math.max(0, position);
    await sleep(260);
    for (let attempt = 0; attempt < 5; attempt++) {
      assertContext();
      const before = C.readRows(context.r).map(file => file.id).join(',');
      await sleep(100);
      if (before === C.readRows(context.r).map(file => file.id).join(',')) return;
    }
  }

  function signature(node) {
    return C.ordered(new Map(C.readRows(node).map(file => [file.id, file])))[0]?.id || '';
  }

  async function collectFiles(all, original) {
    const {r, p} = context;
    if (p) await move(0);
    context.first = signature(r);
    if (!context.first) throw Error('Không nhận diện được file đầu tiên.');
    if (!all && p) await move(original);
    C.mergeRows(records, C.readRows(r));
    render();
    if (!all || !p || p.scrollHeight <= p.clientHeight + 2) return false;

    let stable = 0, previousCount = records.size, previousHeight = p.scrollHeight;
    for (let step = 1; step <= 4000; step++) {
      assertContext();
      const max = Math.max(0, p.scrollHeight - p.clientHeight);
      const next = Math.min(max, p.scrollTop + C.scrollStep(p.clientHeight));
      if (next > p.scrollTop + 1) await move(next);
      else await sleep(650);
      assertContext();
      C.mergeRows(records, C.readRows(r));
      const atEnd = p.scrollTop >= p.scrollHeight - p.clientHeight - 2;
      stable = atEnd && records.size === previousCount && p.scrollHeight === previousHeight ? stable + 1 : 0;
      previousCount = records.size;
      previousHeight = p.scrollHeight;
      if (step % 5 === 0 || atEnd) {
        message(`Đang quét · ${records.size} file`);
        render();
      }
      if (stable >= 3) return false;
    }
    return true;
  }

  function locateRow(file) {
    const row = document.getElementById(file.id);
    return row && context.r.contains(row) && C.readRow(row)?.name === file.name ? row : null;
  }

  function enabledDownload(row) {
    const button = row?.querySelector(S.download);
    return button && button.getAttribute('data-disabled') !== 'true' &&
      button.getAttribute('aria-disabled') !== 'true' && !button.disabled ? button : null;
  }

  function unavailableReason(row) {
    if (!row) return 'Không tìm thấy file ở vị trí đã quét trong kho File của Zalo.';
    if (!row.querySelector(S.download)) return 'Zalo không hiển thị nút tải cho file này.';
    return 'Nút tải của file đang bị vô hiệu hóa trong Zalo.';
  }

  async function findInVault(file, locate) {
    const current = locate(file);
    if (current || !context.p) return current;
    for (const offset of [0, -.6, .6, -1.2, 1.2]) {
      await move(file.top + (offset - .25) * context.p.clientHeight);
      const node = locate(file);
      if (node) return node;
    }
    return null;
  }

  async function verifyVault() {
    assertContext();
    if (context.p) await move(0);
    if (signature(context.r) !== context.first) throw Error('Danh sách đầu kho đã thay đổi. Hãy quét lại.');
  }

  function messageReaction(file) {
    const id = reactionButtonPrefix + file.id.slice('item_'.length);
    return document.querySelector(`#messageViewContainer .message-reaction-container #${CSS.escape(id)}`);
  }

  function formatReactions(reaction) {
    if (!reaction) return '';
    return [reaction.icons, reaction.total && `${reaction.total} lượt emoji`,
      reaction.own && 'Có emoji của bạn',
    ].filter(Boolean).join(' · ') || 'Chưa có emoji';
  }

  function cacheReactions(id, button) {
    const picker = button?.querySelector('.emoji-list-wrapper');
    if (!picker) return null;
    const list = button.closest('.message-reaction-container').querySelector('.reacts-list');
    const icons = Array.from(list?.querySelectorAll('.react-icon-list .react-icon') || [], icon => {
      const code = icon.textContent.trim();
      return reactionGlyphs.get(code) || (/\p{Extended_Pictographic}/u.test(code) ? code : '');
    }).filter(Boolean).join(' ');
    const reaction = {icons, total: list?.querySelector('.total-reacts')?.textContent.trim() || '',
      own: !!picker.querySelector('.clear-react')};
    fileReactions.set(id, reaction);
    const preview = $(`reactions-${id}`);
    const text = formatReactions(reaction);
    if (preview && preview.textContent !== text) preview.textContent = text;
    return reaction;
  }

  function refreshVisibleReactions() {
    if (!context?.scan || !sameConversation()) return;
    const buttons = document.querySelectorAll(`#messageViewContainer .message-reaction-container [id^="${reactionButtonPrefix}"]`);
    for (const button of buttons) {
      const id = 'item_' + button.id.slice(reactionButtonPrefix.length);
      if (records.has(id)) cacheReactions(id, button);
    }
  }

  let reactionFrame;
  const reactionObserver = new MutationObserver(() => {
    if (reactionFrame !== undefined) return;
    reactionFrame = requestAnimationFrame(() => {
      reactionFrame = undefined;
      refreshVisibleReactions();
    });
  });

  function observeVisibleReactions() {
    reactionObserver.disconnect();
    const view = document.getElementById('messageViewContainer');
    if (!context?.scan || !view) return;
    reactionObserver.observe(view.closest('#chatView') || view, {childList: true, characterData: true, subtree: true});
    refreshVisibleReactions();
  }

  function originalMessageActions() {
    const labels = ['xem tin nhắn gốc', 'view original message', 'jump to message'];
    return [...document.querySelectorAll('.zmenu-item')].filter(item =>
      labels.includes(item.textContent.replace(/\s+/g, ' ').trim().toLowerCase()) &&
      item.getClientRects().length && getComputedStyle(item).visibility === 'visible');
  }

  async function waitForNative(probe, timeout, validate = assertContext) {
    const deadline = performance.now() + timeout;
    do {
      validate();
      const target = probe();
      if (target) return target;
      await sleep(100);
    } while (performance.now() < deadline);
    return null;
  }

  async function openMessageReaction(file) {
    const current = messageReaction(file);
    if (current) return current;

    const row = await findInVault(file, locateRow);
    assertContext();
    const item = row?.querySelector(S.item);
    if (!item?.isConnected) throw Error('Không tìm thấy file trong kho.');
    const existing = new Set(originalMessageActions());
    const rect = item.getBoundingClientRect();
    item.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true, cancelable: true, button: 2,
      clientX: Math.min(innerWidth - 1, Math.max(0, rect.left + rect.width / 2)),
      clientY: Math.min(innerHeight - 1, Math.max(0, rect.top + rect.height / 2)),
    }));
    const jump = await waitForNative(() => originalMessageActions().find(item => !existing.has(item)), 1800);
    if (!jump) throw Error('Không thấy mục Xem tin nhắn gốc.');
    assertContext();
    jump.click();
    return waitForNative(() => messageReaction(file), 8000, assertConversation);
  }

  async function revealNativePicker(file, button) {
    const icon = button.querySelector('.msg-reaction-icon');
    if (!icon) throw Error('Tin nhắn gốc chưa hiện nút emoji.');
    icon.dispatchEvent(new MouseEvent('mouseover', {bubbles: true, cancelable: true}));
    const picker = await waitForNative(() => messageReaction(file)?.querySelector('.emoji-list-wrapper:not(.hide-elist)'),
      2000, assertConversation);
    if (!picker) throw Error('Không mở được bảng emoji của Zalo.');
    return picker;
  }

  async function performReaction(file, button, previous, emoji, code) {
    const picker = await revealNativePicker(file, button);
    const option = [...picker.querySelectorAll('.reaction-emoji-icon')].find(item => item.textContent.trim() === code);
    if (!option) throw Error('Không thấy emoji này trong bảng của Zalo.');
    option.click();
    await waitForNative(() => {
      const current = cacheReactions(file.id, messageReaction(file));
      return current && (current.own !== previous.own || current.total !== previous.total || current.icons !== previous.icons);
    }, 1500, assertConversation);
    return {label: `Đã gửi yêu cầu ${emoji}`};
  }

  async function removeReaction(file, button, reaction) {
    const absent = {label: 'Bạn chưa thả emoji cho file này.', skipped: true};
    if (!reaction.own) return absent;
    const picker = await revealNativePicker(file, button);
    const clear = picker.querySelector('.clear-react');
    if (!clear) {
      cacheReactions(file.id, messageReaction(file));
      return absent;
    }
    clear.click();
    const removed = await waitForNative(() => {
      const current = cacheReactions(file.id, messageReaction(file));
      return current && !current.own;
    }, 4500, assertConversation);
    if (!removed) throw Error('Giao diện Zalo chưa xác nhận đã thu hồi emoji.');
    return {label: 'Đã thu hồi emoji của bạn.'};
  }

  function applyBatch(result) {
    batch = result;
    for (const entry of result.files) known.set(C.fileKey(entry), entry);
    render();
  }

  function monitorBatch() {
    clearTimeout(monitorTimer);
    if (busy || exporting || !batch?.summary.active || !batch.endedAt) return;
    const id = batch.id;
    const chat = context.chat;
    monitorTimer = setTimeout(async () => {
      try {
        assertConversation(true);
        const latest = await request('ZFM_BATCH_STATUS', {batchId: id, chat});
        if (!busy && !exporting && batch?.id === id && latest.id === id) {
          applyBatch(latest);
          monitorBatch();
        }
      } catch { /* Scan again to refresh saved states after a context change. */ }
    }, 1600);
  }

  function showFile(entry) {
    known.set(C.fileKey(entry), entry);
    batch.files = batch.files.map(file => file.rowId === entry.rowId ? entry : file);
    batch.summary = C.summarize(batch.files);
    render();
  }

  async function markAttempt(file, state, reason) {
    const result = await request('ZFM_ATTEMPT_ERROR', {batchId: batch.id, rowId: file.id, state, reason});
    showFile(result.file);
  }

  async function performDownload(file) {
    const seconds = Number($('wait').value);
    const details = {batchId: batch.id, rowId: file.id};
    let lastRow;
    if (!await findInVault(file, candidate => {
      const row = locateRow(candidate);
      if (row) lastRow = row;
      return enabledDownload(row);
    })) {
      await markAttempt(file, 'unavailable', unavailableReason(lastRow));
      return;
    }
    await request('ZFM_ATTEMPT_START', {...details, seconds});
    assertContext();
    const row = locateRow(file);
    const button = enabledDownload(row);
    if (!button) {
      await markAttempt(file, 'unavailable', unavailableReason(row));
      return;
    }

    showFile({rowId: file.id, name: file.name, size: file.size, state: 'waiting'});
    button.click();
    const deadline = Date.now() + seconds * 1000;
    let nextRefresh = Date.now() + 2000;
    while (!stop && Date.now() < deadline) {
      const result = await request('ZFM_ATTEMPT_FIND', details);
      if (result.matches > 1) {
        const reason = `Có ${result.matches} lượt tải trong Edge cùng khớp với tên file và thời điểm yêu cầu.`;
        await markAttempt(file, 'unconfirmed', reason);
        throw Error(`${reason} Kiểm tra edge://downloads trước khi thử lại.`);
      }
      if (result.file) {
        selected.delete(file.id);
        showFile(result.file);
        return;
      }
      if (Date.now() >= nextRefresh && batch.summary.active > 1) {
        applyBatch(await request('ZFM_BATCH_STATUS', {batchId: batch.id}));
        nextRefresh = Date.now() + 2000;
      }
      await sleep(700);
    }
    const reason = stop ? 'Đã dừng trong lúc chờ Edge nhận lượt tải.'
      : `Sau ${seconds} giây kể từ lúc bấm nút tải trong Zalo, Edge chưa có lượt tải phù hợp. Kiểm tra edge://downloads trước khi thử lại.`;
    await markAttempt(file, 'unconfirmed', reason);
    if (!stop) throw Error(reason);
  }

  async function runQueue(files) {
    const initial = await request('ZFM_BATCH_START', {chat: context.chat, scan: context.scan,
      files: files.map(file => ({rowId: file.id, name: file.name, size: file.size}))});
    applyBatch(initial);
    let problem = '';
    let current;
    try {
      await verifyVault();
      for (const [index, file] of files.entries()) {
        if (stop) break;
        assertContext();
        message(`Đang xử lý ${index + 1}/${files.length} · ${file.name}`);
        current = file;
        await performDownload(file);
        current = null;
        if (stop) break;
        applyBatch(await request('ZFM_BATCH_STATUS', {batchId: batch.id}));
        if (index + 1 < files.length) await sleep(850);
      }
    } catch (error) {
      if (!stop) {
        problem = error.message;
        if (current && !C.isError(knownState(current))) {
          try {
            await markAttempt(current, 'unconfirmed', problem);
          } catch (logError) {
            problem = `${problem}\nLỗi ghi nhật ký cho ${current.name} · ${logError.message}`;
          }
        }
      }
    }

    try {
      while (!stop && batch.summary.active && !batch.files.some(file => file.state === 'waiting')) {
        message(problem || 'Đang theo dõi các lượt Edge đã nhận…');
        await sleep(850);
        applyBatch(await request('ZFM_BATCH_STATUS', {batchId: batch.id}));
      }
    } catch (error) {
      problem ||= error.message;
    }

    const outcome = stop ? 'stopped' : problem ? 'attention' : 'completed';
    applyBatch(await request('ZFM_BATCH_FINISH', {batchId: batch.id, outcome, problem}));
    const totals = batch.summary;
    message([
      problem || (stop ? 'Đã dừng hàng đợi.' : ''),
      `Đã tải ${totals.complete} · Lỗi ${totals.failed} · Chưa bắt đầu ${totals.notStarted}` +
        (totals.active ? ` · Đang tải ${totals.active}` : ''),
    ].filter(Boolean).join('\n'));
  }

  function restoreScroll(r, p, position) {
    if (p && r.isConnected && root() === r) p.scrollTop = position;
  }

  async function scan(all) {
    if (busy || exporting) return;
    const r = root();
    if (!r) { message('Hãy mở kho File của cuộc trò chuyện.'); return; }
    const identity = C.conversationIdentity(document);
    const p = scrollParent(r);
    const original = p?.scrollTop || 0;
    const previous = context;
    const started = Date.now();
    const mode = all ? 'all' : 'visible';
    reactionObserver.disconnect();
    context = null;
    batch = null;
    records.clear();
    selected.clear();
    selectionAnchor = null;
    known.clear();
    reactionResults.clear();
    fileReactions.clear();
    $('conversation').textContent = '';
    setBusy(true);
    message('Đang quét kho File…');
    try {
      const chat = await readChat(identity);
      context = {r, p, identity, chat};
      $('conversation').textContent = chat.name;
      const partial = await collectFiles(all, original);
      context.scan = scanStats(mode, partial, started);
      if (chat.key.startsWith('view-') && previous?.r === r && previous.first === context.first) {
        context.chat = previous.chat;
      }
      const last = await request('ZFM_BATCH_LATEST', {chat: context.chat});
      if (last.id) applyBatch(last);
      message(`Đã quét ${records.size} file.${partial ? ' Danh sách có thể chưa đủ.' : ''}`);
    } catch (error) {
      if (context?.first && records.size && !context.scan) context.scan = scanStats(mode, true, started);
      message(error.message);
    } finally {
      restoreScroll(r, p, original);
      observeVisibleReactions();
      setBusy(false);
    }
  }

  async function downloadSelection() {
    if (busy || exporting || !context?.scan || !selected.size) return;
    const {r, p} = context;
    const original = p?.scrollTop || 0;
    const files = C.ordered(records).filter(file => selected.has(file.id) && canDownload(file));
    if (!files.length) return;
    setBusy(true);
    try {
      await runQueue(files);
    } catch (error) {
      message(error.message);
    } finally {
      restoreScroll(r, p, original);
      setBusy(false);
    }
  }

  function reactToFiles(emoji, code) {
    return runEmojiAction(`thả ${emoji}`, `Đã gửi yêu cầu thả ${emoji} cho`,
      (file, button, reaction) => performReaction(file, button, reaction, emoji, code));
  }

  async function runEmojiAction(activity, summary, perform) {
    if (busy || exporting || !context?.scan || emojiTarget === null) return;
    const files = emojiTarget === ''
      ? C.ordered(records).filter(file => selected.has(file.id))
      : [records.get(emojiTarget)];
    if (!files.length) return;
    const {r, p} = context;
    const original = p?.scrollTop || 0;
    let completed = 0, skipped = 0, failed = 0, problem = '';
    setBusy(true);
    message(`Đang chuẩn bị ${activity} · ${files.length} file…`);
    try {
      await verifyVault();
      for (const [index, file] of files.entries()) {
        assertContext();
        message(`Đang ${activity} · ${index + 1}/${files.length} · ${file.name}`);
        try {
          const button = await openMessageReaction(file);
          const reaction = cacheReactions(file.id, button);
          if (!reaction) throw Error('Tin nhắn gốc chưa hiện bảng emoji.');
          const result = await perform?.(file, button, reaction);
          if (result?.label) reactionResults.set(file.id, result.label);
          else reactionResults.delete(file.id);
          if (result?.skipped) skipped++;
          else completed++;
        } catch (error) {
          assertContext();
          reactionResults.set(file.id, error.message);
          failed++;
        }
      }
    } catch (error) {
      problem = error.message;
    } finally {
      if (sameConversation()) restoreScroll(r, p, original);
      setBusy(false);
    }
    const remaining = files.length - completed - skipped - failed;
    message([`${summary} ${completed}/${files.length} file.`,
      skipped ? `${skipped} file không có emoji của bạn.` : '',
      failed ? `${failed} file gặp lỗi. Xem lý do trên từng dòng.` : '',
      remaining ? `${remaining} file chưa xử lý.` : '', problem,
    ].filter(Boolean).join('\n'));
  }

  async function runExport(progress, exportFile) {
    exporting = true;
    render();
    try {
      assertConversation(true);
      message(progress);
      message(await exportFile());
    } catch (error) {
      message(`Lỗi xuất file · ${error.message}`);
    } finally {
      exporting = false;
      render();
      monitorBatch();
    }
  }

  function exportFileNames() {
    if ($('export-names').disabled) return;
    const files = recordsByFormat().map(({name, size}) => ({name, size}));
    const includeExtension = $('include-extension').checked;
    const layout = $('name-layout').value;
    return runExport('Đang xuất tên file…', async () => {
      const {filename} = await request('ZFM_EXPORT_NAMES', {files, includeExtension, layout});
      return `Đã xuất ${files.length} tên file · ${filename}`;
    });
  }

  function exportDownloadErrors() {
    if ($('export-errors').disabled) return;
    return runExport('Đang xuất nhật ký lỗi…', async () => {
      const result = await request('ZFM_EXPORT_ERRORS', {chat: context.chat, batchId: batch.id});
      applyBatch(result.batch);
      if (result.filename) return `Đã xuất ${batch.summary.failed} file lỗi · ${result.filename}`;
      return batch.summary.active ? 'Đợt tải vẫn đang xử lý.' : 'Đợt tải không có file lỗi.';
    });
  }

  $('toggle').onclick = () => {
    $('panel').hidden = !$('panel').hidden;
    if (!$('panel').hidden) observeVisibleReactions();
  };
  $('close').onclick = () => { $('panel').hidden = true; };
  $('stop').onclick = () => { stop = true; message('Đang dừng các thao tác tiếp theo.'); };
  $('scan').onclick = () => scan(true);
  $('visible').onclick = () => scan(false);
  function filterFiles() {
    selectionAnchor = null;
    render();
  }

  $('search').oninput = filterFiles;
  $('ext').onchange = filterFiles;
  $('select').onclick = () => {
    for (const file of visibleRecords()) selected.add(file.id);
    selectionAnchor = null;
    render();
  };
  $('retry').onclick = () => {
    selected.clear();
    for (const file of records.values()) if (canDownload(file) && C.isError(knownState(file))) selected.add(file.id);
    selectionAnchor = null;
    render();
  };
  $('clear').onclick = () => { selected.clear(); selectionAnchor = null; render(); };
  $('react-selected').onclick = () => toggleEmojiPicker('');
  emojiPicker.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    const trigger = shadow.querySelector('button[aria-expanded="true"]');
    toggleEmojiPicker(emojiTarget);
    trigger?.focus();
    event.stopPropagation();
  });
  $('download').onclick = downloadSelection;
  $('export-errors').onclick = exportDownloadErrors;
  $('export-names').onclick = exportFileNames;
  render();
})();
