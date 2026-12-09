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
    #panel{width:min(460px,calc(100vw - 36px));background:white;border:1px solid #d4deec;border-radius:12px;overflow:hidden;margin-bottom:8px}
    #panel,#toggle{box-shadow:0 4px 20px #0002}header{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;background:#f0f5fc}
    header strong{font-size:16px}section{padding:8px 12px}.line{display:flex;gap:7px;align-items:center;flex-wrap:wrap;margin:6px 0}
    input[type=search]{flex:1;min-width:120px;border:1px solid #ccd6e3;border-radius:7px;padding:8px}
    #list{max-height:min(38vh,340px);overflow:auto;border-block:1px solid #e5eaf1}
    .file{display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid #eef1f5}
    .info{flex:1;min-width:0}.name{overflow-wrap:anywhere;font-weight:550}.meta,#counts,.summary{color:#536681;font-size:12px}
    #conversation{overflow-wrap:anywhere;font-weight:600}.state{font-size:11px;color:#536681;max-width:116px;text-align:right;overflow-wrap:anywhere}
    .state[data-error]{color:#a72525}#batch-stats{margin-top:4px}#batch-stats:empty{display:none}
    #status{white-space:pre-wrap;line-height:1.4;margin:6px 0 0}#empty{padding:16px;text-align:center;color:#63738a}
  </style>
  <div id="panel" hidden>
    <header><strong>Zalo File Manager</strong><button id="close" title="Thu gọn">✕</button></header>
    <section>
      <div class="line"><button id="scan">Quét toàn bộ</button><button id="visible">Quét đang hiện</button><button id="stop" disabled>Dừng</button></div>
      <div id="conversation"></div>
      <div id="scan-stats" class="summary"></div>
      <div id="batch-stats" class="summary"></div>
      <div class="line"><input id="search" type="search" placeholder="Tìm tên file"><select id="ext"><option value="">Mọi định dạng</option></select></div>
      <div class="line"><button id="select">Chọn kết quả lọc</button><button id="retry">Chọn file lỗi</button><button id="clear">Bỏ chọn</button><span id="counts"></span></div>
    </section>
    <div id="list"></div>
    <section>
      <div class="line"><label>Chờ nhận tải <select id="wait"><option value="30">30 giây</option><option value="120" selected>120 giây</option><option value="300">5 phút</option></select></label><button id="download" class="primary">Tải đã chọn</button><button id="export">Xuất lại log</button></div>
      <div id="status" role="status">Mở kho File của cuộc trò chuyện để bắt đầu.</div>
    </section>
  </div><button id="toggle" class="primary">↓ Tải file hàng loạt</button>`;

  const $ = id => shadow.getElementById(id);
  const records = new Map(), selected = new Set(), known = new Map();
  const statusLabels = {
    complete: 'Đã tải xong', in_progress: 'Edge đang tải', interrupted: 'Tải gián đoạn',
    unconfirmed: 'Chưa xác nhận', waiting: 'Chờ Edge nhận', unavailable: 'Nút tải không khả dụng',
    canceled: 'Đã hủy trong Edge', queued: 'Đang xếp hàng', not_started: 'Chưa bắt đầu',
  };
  let context, batch, monitorTimer, busy = false, exporting = false, stop = false, filter = '';
  const message = value => { $('status').textContent = value; };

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

  function assertContext(allowStopped = false) {
    if (stop && !allowStopped) throw Error('Đã dừng theo yêu cầu.');
    const current = C.conversationIdentity(document);
    const original = context.identity;
    const sameChat = original?.id && current?.id ? original.id === current.id
      : original?.fingerprint && current?.fingerprint ? original.fingerprint === current.fingerprint
      : (original?.name || '') === (current?.name || '');
    if (!sameChat || root() !== context.r || !context.r.isConnected) {
      throw Error('Cuộc trò chuyện hoặc kho File đã thay đổi.');
    }
  }

  function suffix(name) {
    const dot = name.lastIndexOf('.');
    return dot > 0 ? name.slice(dot + 1).toLowerCase() : 'khác';
  }

  function visibleRecords() {
    const query = $('search').value.trim().toLocaleLowerCase();
    const ext = $('ext').value;
    return C.ordered(records).filter(file => (!query || file.name.toLocaleLowerCase().includes(query)) &&
      (!ext || suffix(file.name) === ext));
  }

  function knownState(file) {
    return known.get(C.fileKey(file))?.state;
  }

  function canDownload(file) {
    return file.available && !['waiting', 'in_progress'].includes(knownState(file));
  }

  const number = new Intl.NumberFormat('vi-VN', {maximumFractionDigits: 2});
  function formatBytes(bytes) {
    const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
    let unit = 0;
    while (bytes >= 1024 && unit < units.length - 1) { bytes /= 1024; unit++; }
    return `${number.format(bytes)} ${units[unit]}`;
  }

  function formatDuration(ms) {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    return minutes ? `${minutes} phút ${seconds % 60} giây` : `${seconds} giây`;
  }

  function scanStats(mode, partial, started) {
    let knownBytes = 0, unknownSizes = 0;
    for (const file of records.values()) {
      const bytes = C.sizeInBytes(file.size);
      if (bytes === null) unknownSizes++;
      else knownBytes += bytes;
    }
    return {mode, partial, files: records.size, knownBytes, unknownSizes, durationMs: Date.now() - started};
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

  function render() {
    const previous = $('ext').value;
    const extensions = [...new Set([...records.values()].map(file => suffix(file.name)))].sort();
    if (filter !== extensions.join('|')) {
      filter = extensions.join('|');
      $('ext').replaceChildren(new Option('Mọi định dạng', ''), ...extensions.map(ext => new Option(ext.toUpperCase(), ext)));
      $('ext').value = extensions.includes(previous) ? previous : '';
    }
    const fragment = document.createDocumentFragment();
    const files = visibleRecords();
    if (!files.length) {
      const empty = document.createElement('div');
      empty.id = 'empty';
      empty.textContent = 'Chưa có file phù hợp';
      fragment.append(empty);
    }
    for (const file of files) {
      const row = document.createElement('label');
      row.className = 'file';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = selected.has(file.id);
      checkbox.disabled = busy || !canDownload(file);
      checkbox.addEventListener('change', () => {
        if (checkbox.checked) selected.add(file.id);
        else selected.delete(file.id);
        updateControls();
      });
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
      info.append(name, size);
      const status = document.createElement('span');
      status.className = 'state';
      status.textContent = statusLabels[entry?.state] || (file.available ? '' : statusLabels.unavailable);
      if (entry?.state === 'in_progress') {
        if (entry.paused) status.textContent = 'Edge đang tạm dừng';
        else if (entry.totalBytes > 0) status.textContent += ` ${Math.min(100, Math.floor((entry.bytesReceived || 0) / entry.totalBytes * 100))}%`;
      }
      if (entry?.verifiedOrigin === false) status.textContent += ' *';
      status.toggleAttribute('data-error', C.isError(entry?.state));
      status.title = [entry?.reason || entry?.savedAs, entry?.verifiedOrigin === false ? 'Khớp tên và thời điểm. Chưa xác minh nguồn.' : ''].filter(Boolean).join('\n');
      row.append(checkbox, info, status);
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
    $('download').disabled = busy || exporting || !context?.scan || !selected.size;
    $('export').disabled = busy || exporting || !batch;
    $('stop').disabled = !busy || exporting;
  }

  function setBusy(value) {
    busy = value;
    if (value) stop = false;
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

  function locate(file) {
    const row = document.getElementById(file.id);
    if (!row || !context.r.contains(row) || C.readRow(row)?.name !== file.name) return null;
    const button = row.querySelector(S.download);
    return button && button.getAttribute('data-disabled') !== 'true' &&
      button.getAttribute('aria-disabled') !== 'true' && !button.disabled ? button : null;
  }

  async function findButton(file) {
    const current = locate(file);
    if (current || !context.p) return current;
    for (const offset of [0, -.6, .6, -1.2, 1.2]) {
      await move(file.top + (offset - .25) * context.p.clientHeight);
      const button = locate(file);
      if (button) return button;
    }
    return null;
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
        assertContext(true);
        const latest = await request('ZFM_BATCH_LATEST', {chat});
        if (!busy && !exporting && batch?.id === id && latest.id === id) {
          applyBatch(latest);
          monitorBatch();
        }
      } catch { /* Scan or export again to refresh saved states after a context change. */ }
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
    if (!await findButton(file)) {
      await markAttempt(file, 'unavailable', 'Nút tải gốc của Zalo đang bị vô hiệu hóa hoặc không còn hiển thị.');
      return;
    }
    await request('ZFM_ATTEMPT_START', {...details, seconds});
    assertContext();
    const button = locate(file);
    if (!button) {
      await markAttempt(file, 'unavailable', 'Nút tải của file đã thay đổi.');
      return;
    }

    showFile({rowId: file.id, name: file.name, size: file.size, state: 'waiting'});
    button.click();
    const deadline = Date.now() + seconds * 1000;
    let nextRefresh = Date.now() + 2000;
    while (!stop && Date.now() < deadline) {
      const result = await request('ZFM_ATTEMPT_FIND', details);
      if (result.ambiguous) {
        const reason = 'Edge có nhiều lượt tải trùng tên trong cùng thời điểm.';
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
      : `Edge chưa xác nhận lượt tải của ${file.name}. Kiểm tra edge://downloads trước khi thử lại.`;
    await markAttempt(file, 'unconfirmed', reason);
    if (!stop) throw Error(reason);
  }

  async function exportLogs() {
    const result = await request('ZFM_BATCH_EXPORT', {chat: context.chat, batchId: batch.id});
    if (result.batch) applyBatch(result.batch);
    return [
      result.files?.length ? `Đã lưu ${result.files.length} file log trong Downloads.` : '',
      result.errors?.length ? `Lỗi lưu log\n${result.errors.join('\n')}` : '',
    ].filter(Boolean).join('\n');
  }

  async function runQueue(files) {
    const initial = await request('ZFM_BATCH_START', {chat: context.chat, scan: context.scan,
      files: files.map(file => ({rowId: file.id, name: file.name, size: file.size}))});
    applyBatch(initial);
    let problem = '';
    try {
      assertContext();
      if (context.p) await move(0);
      if (signature(context.r) !== context.first) throw Error('Danh sách đầu kho đã thay đổi. Hãy quét lại.');
      for (const [index, file] of files.entries()) {
        if (stop) break;
        assertContext();
        message(`Đang xử lý ${index + 1}/${files.length} · ${file.name}`);
        await performDownload(file);
        if (stop) break;
        applyBatch(await request('ZFM_BATCH_STATUS', {batchId: batch.id}));
        if (index + 1 < files.length) await sleep(850);
      }
    } catch (error) {
      if (!stop) problem = error.message;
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
    let logMessage;
    try {
      exporting = true;
      updateControls();
      message('Đang lưu nhật ký tải và nhật ký lỗi…');
      logMessage = await exportLogs();
    } catch (error) {
      logMessage = `Lỗi lưu log · ${error.message}`;
    } finally {
      exporting = false;
    }
    const totals = batch.summary;
    message([
      problem || (stop ? 'Đã dừng hàng đợi.' : ''),
      `Đã tải ${totals.complete} · Lỗi ${totals.failed} · Chưa bắt đầu ${totals.notStarted}` +
        (totals.active ? ` · Đang tải ${totals.active}` : ''),
      logMessage,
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
    context = null;
    batch = null;
    records.clear();
    selected.clear();
    known.clear();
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

  async function exportLatest() {
    if (busy || exporting || !batch) return;
    exporting = true;
    updateControls();
    try {
      assertContext(true);
      message('Đang xuất lại nhật ký…');
      message(await exportLogs());
    } catch (error) {
      message(`Lỗi lưu log · ${error.message}`);
    } finally {
      exporting = false;
      updateControls();
      monitorBatch();
    }
  }

  $('toggle').onclick = () => { $('panel').hidden = !$('panel').hidden; };
  $('close').onclick = () => { $('panel').hidden = true; };
  $('stop').onclick = () => { stop = true; message('Đang dừng các lượt tải tiếp theo.'); };
  $('scan').onclick = () => scan(true);
  $('visible').onclick = () => scan(false);
  $('search').oninput = render;
  $('ext').onchange = render;
  $('select').onclick = () => { for (const file of visibleRecords()) if (canDownload(file)) selected.add(file.id); render(); };
  $('retry').onclick = () => {
    selected.clear();
    for (const file of records.values()) if (canDownload(file) && C.isError(knownState(file))) selected.add(file.id);
    render();
  };
  $('clear').onclick = () => { selected.clear(); render(); };
  $('download').onclick = downloadSelection;
  $('export').onclick = exportLatest;
  render();
})();
