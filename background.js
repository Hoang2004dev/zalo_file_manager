'use strict';
importScripts('core.js', 'download-log.js');

const C = ZFMCore;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const interruptReasons = {
  FILE_FAILED: 'Edge không ghi được file vào thư mục tải xuống.',
  FILE_ACCESS_DENIED: 'Edge không có quyền ghi vào vị trí lưu file.',
  FILE_NO_SPACE: 'Ổ đĩa đích không đủ dung lượng trống.',
  FILE_NAME_TOO_LONG: 'Tên hoặc đường dẫn lưu file quá dài.',
  FILE_TOO_LARGE: 'File vượt quá giới hạn dung lượng tại vị trí lưu.',
  FILE_VIRUS_INFECTED: 'Phần mềm bảo mật báo file có mã độc.',
  FILE_TRANSIENT_ERROR: 'Edge gặp lỗi tạm thời khi ghi file.',
  FILE_BLOCKED: 'File bị chặn theo cài đặt bảo mật.',
  FILE_SECURITY_CHECK_FAILED: 'Edge không hoàn tất kiểm tra bảo mật của file.',
  FILE_TOO_SHORT: 'Dữ liệu file ngắn hơn kích thước cần có.',
  FILE_HASH_MISMATCH: 'Mã kiểm tra của dữ liệu nhận được không khớp.',
  FILE_SAME_AS_SOURCE: 'Đường dẫn lưu trùng với đường dẫn file nguồn.',
  NETWORK_FAILED: 'Kết nối mạng gặp lỗi trong lúc tải.',
  NETWORK_TIMEOUT: 'Kết nối mạng hết thời gian chờ.',
  NETWORK_DISCONNECTED: 'Kết nối mạng bị ngắt trong lúc tải.',
  NETWORK_SERVER_DOWN: 'Máy chủ tải xuống đang ngừng hoạt động.',
  NETWORK_INVALID_REQUEST: 'Yêu cầu tải xuống không hợp lệ.',
  SERVER_FAILED: 'Máy chủ báo lỗi khi cung cấp file.',
  SERVER_NO_RANGE: 'Máy chủ không hỗ trợ tải tiếp từ vị trí đã dừng.',
  SERVER_BAD_CONTENT: 'Máy chủ trả về nội dung không hợp lệ.',
  SERVER_UNAUTHORIZED: 'Máy chủ yêu cầu xác thực để tải file.',
  SERVER_CERT_PROBLEM: 'Chứng chỉ bảo mật của máy chủ gặp lỗi.',
  SERVER_FORBIDDEN: 'Máy chủ từ chối quyền tải file.',
  SERVER_UNREACHABLE: 'Edge không kết nối được với máy chủ tải xuống.',
  SERVER_CONTENT_LENGTH_MISMATCH: 'Dung lượng dữ liệu nhận được khác với dung lượng máy chủ công bố.',
  SERVER_CROSS_ORIGIN_REDIRECT: 'Lượt tải bị chuyển hướng sang một nguồn khác.',
  USER_CANCELED: 'Lượt tải đã bị hủy trong Edge.',
  USER_SHUTDOWN: 'Edge đã đóng khi file đang tải.',
  CRASH: 'Edge gặp sự cố khi file đang tải.',
};
let operations = Promise.resolve();
let exportQueue = Promise.resolve();

function serialize(task) {
  const result = operations.then(task);
  operations = result.catch(() => {});
  return result;
}

function fromZalo(item) {
  const zaloUrl = /^(?:blob:)?https:\/\/(?:[a-z0-9-]+\.)*(?:zalo\.me|zadn\.vn|zaloapp\.com)(?:\/|$)/i;
  return zaloUrl.test(item.referrer || '') || zaloUrl.test(item.url || '');
}

function validateConversation(chat) {
  if (!chat || !/^(?:id-[a-zA-Z0-9_-]{1,80}|chat-[a-f0-9]{32}|view-[a-f0-9-]{36})$/.test(chat.key) ||
      typeof chat.name !== 'string' || !chat.name || chat.name.length > 250 ||
      typeof chat.id !== 'string' || chat.id.length > 80 || (chat.id && chat.key !== 'id-' + chat.id)) {
    throw Error('Thông tin cuộc trò chuyện không hợp lệ.');
  }
  return {key: chat.key, id: chat.id, name: chat.name};
}

function scope(chat, tab) {
  return tab.incognito ? 'private:' + chat.key : chat.key;
}

function validFileDetails(file) {
  return file && typeof file.name === 'string' && file.name.length > 0 && file.name.length <= 1024 &&
    typeof file.size === 'string' && file.size.length <= 100;
}

function validFile(file) {
  return validFileDetails(file) && typeof file.rowId === 'string' && file.rowId.startsWith('item_') && file.rowId.length <= 220;
}

function validScan(scan, selected) {
  return scan && ['all', 'visible'].includes(scan.mode) && typeof scan.partial === 'boolean' &&
    [scan.files, scan.knownBytes, scan.unknownSizes, scan.durationMs].every(value => Number.isSafeInteger(value) && value >= 0) &&
    scan.files >= selected && scan.unknownSizes <= scan.files;
}

function startBatch(message, sender) {
  const conversation = validateConversation(message.chat);
  const {files, scan} = message;
  if (!Array.isArray(files) || !files.length || !files.every(validFile) ||
      new Set(files.map(file => file.rowId)).size !== files.length || !validScan(scan, files.length)) {
    throw Error('Danh sách file cần tải không hợp lệ.');
  }
  return serialize(async () => {
    const batch = {
      id: crypto.randomUUID(), conversation, scope: scope(conversation, sender.tab), scan,
      startedAt: new Date().toISOString(), tabId: sender.tab.id, documentId: sender.documentId,
    };
    const records = files.map(({rowId, name, size}) => ({
      batchId: batch.id, rowId, name, size, estimatedBytes: C.sizeInBytes(size), state: 'queued',
    }));
    await ZFMLogs.start(batch, records);
    return snapshot(batch, records);
  });
}

async function ownedBatch(id, sender) {
  const batch = await ZFMLogs.batch(id);
  if (!batch || batch.tabId !== sender.tab.id || batch.documentId !== sender.documentId) {
    throw Error('Đợt tải đã hết hiệu lực trong tab này.');
  }
  return batch;
}

async function conversationBatch(message, sender) {
  const chat = validateConversation(message.chat);
  const batch = await ZFMLogs.batch(message.batchId);
  if (!batch || batch.scope !== scope(chat, sender.tab)) throw Error('Không tìm thấy nhật ký cuộc trò chuyện.');
  return batch;
}

async function currentFile(message, sender) {
  const batch = await ownedBatch(message.batchId, sender);
  const file = await ZFMLogs.file(batch.id, message.rowId);
  if (!file || batch.endedAt) throw Error('File không còn trong hàng đợi.');
  return file;
}

function prepareFile(message, sender) {
  if (![30, 120, 300].includes(message.seconds)) throw Error('Thời gian chờ không hợp lệ.');
  return serialize(async () => {
    const file = await currentFile(message, sender);
    if (file.state !== 'queued') throw Error('File đã được xử lý trong đợt này.');
    const now = Date.now();
    const other = (await ZFMLogs.waiting()).find(entry => entry.recognitionDeadline > now &&
      (C.filenameMatches(entry.name, file.name) || C.filenameMatches(file.name, entry.name)));
    if (other) throw Error('Một lượt tải khác đang chờ đối chiếu file trùng tên.');
    await ZFMLogs.putFiles([{...file, state: 'waiting', requestedAt: new Date(now).toISOString(),
      recognitionDeadline: now + message.seconds * 1000 + 5000}]);
    return {};
  });
}

function duration(startedAt, endedAt) {
  const elapsed = Date.parse(endedAt) - Date.parse(startedAt);
  return Number.isFinite(elapsed) ? Math.max(0, elapsed) : undefined;
}

function downloadError(reasonCode) {
  const reason = Object.hasOwn(interruptReasons, reasonCode) ? interruptReasons[reasonCode]
    : reasonCode ? 'Edge báo lượt tải bị gián đoạn.' : 'Edge báo lượt tải bị gián đoạn mà không cung cấp mã lỗi.';
  return {reason, reasonCode};
}

function fromDownload(file, item) {
  const state = item.state === 'interrupted' && item.error === 'USER_CANCELED' ? 'canceled' : item.state;
  const startedAt = item.startTime || file.requestedAt;
  const endedAt = state === 'in_progress' ? undefined : item.endTime || file.endedAt || new Date().toISOString();
  const {reason, reasonCode} = C.isError(state) ? downloadError(item.error) : {};
  return {
    ...file, state, downloadId: item.id, verifiedOrigin: fromZalo(item), startedAt, endedAt,
    durationMs: duration(startedAt, endedAt), savedAs: C.basename(item.filename) || undefined,
    bytesReceived: Number.isFinite(item.bytesReceived) && item.bytesReceived >= 0 ? item.bytesReceived : undefined,
    totalBytes: item.totalBytes >= 0 ? item.totalBytes : undefined,
    fileSize: item.fileSize >= 0 ? item.fileSize : undefined,
    reason, reasonCode, paused: item.paused || undefined,
    danger: item.danger && item.danger !== 'safe' ? item.danger : undefined,
  };
}

function identifyFile(message, sender) {
  return serialize(async () => {
    const file = await currentFile(message, sender);
    if (file.state !== 'waiting') return {file};
    const startedAfter = new Date(Date.parse(file.requestedAt) - 100).toISOString();
    const results = await chrome.downloads.search({startedAfter, orderBy: ['-startTime'], limit: 100});
    const matches = [];
    const addedExtensions = [];
    for (const item of results) {
      if (Boolean(item.incognito) !== Boolean(sender.tab.incognito) || item.byExtensionId === chrome.runtime.id) continue;
      const exactName = C.filenameMatches(item.filename, file.name);
      const addedExtension = !exactName && fromZalo(item) && C.filenameMatchesAddedExtension(item.filename, file.name);
      if ((!exactName && !addedExtension) || await ZFMLogs.download(item.id)) continue;
      (exactName ? matches : addedExtensions).push(item);
    }
    const confirmed = matches.filter(fromZalo);
    // An added suffix is only a fallback when Edge identifies Zalo as the source.
    const candidates = confirmed.length ? confirmed : addedExtensions.length ? addedExtensions : matches.filter(item => !item.referrer);
    if (candidates.length !== 1) return {matches: candidates.length};
    const result = fromDownload(file, candidates[0]);
    await ZFMLogs.putFiles([result]);
    return {file: result};
  });
}

function markFile(message, sender) {
  return serialize(async () => {
    const file = await currentFile(message, sender);
    if (!['queued', 'waiting'].includes(file.state) ||
        !['unconfirmed', 'unavailable', 'not_started'].includes(message.state)) return {file};
    const endedAt = new Date().toISOString();
    const result = {...file, state: message.state, endedAt, durationMs: duration(file.requestedAt, endedAt),
      reason: String(message.reason || '').slice(0, 1000)};
    await ZFMLogs.putFiles([result]);
    return {file: result};
  });
}

function snapshot(batch, files) {
  return {
    id: batch.id, conversation: batch.conversation, scan: batch.scan, startedAt: batch.startedAt,
    endedAt: batch.endedAt, durationMs: duration(batch.startedAt, batch.endedAt || new Date().toISOString()),
    outcome: batch.outcome, problem: batch.problem, summary: C.summarize(files),
    files: files.map(({batchId, recognitionDeadline, ...file}) => {
      if (['interrupted', 'canceled'].includes(file.state) && !file.reasonCode) {
        // Older records stored the Edge code in the reason field.
        const code = /^[A-Z][A-Z_]+$/.test(file.reason || '') ? file.reason : undefined;
        if (code || !file.reason) return {...file, ...downloadError(code)};
      }
      return file;
    }),
  };
}

async function refreshBatch(batch) {
  const files = await ZFMLogs.files(batch.id);
  const active = files.filter(file => file.state === 'in_progress');
  if (!active.length) return snapshot(batch, files);
  const updated = new Map();
  for (let offset = 0; offset < active.length; offset += 50) {
    await Promise.all(active.slice(offset, offset + 50).map(async file => {
      const [item] = await chrome.downloads.search({id: file.downloadId});
      const endedAt = new Date().toISOString();
      const latest = item ? fromDownload(file, item) : {
        ...file, state: 'unconfirmed', reason: 'Không còn lượt tải trong lịch sử Edge.',
        endedAt, durationMs: duration(file.startedAt, endedAt),
      };
      updated.set(file.rowId, latest);
    }));
  }
  // Edge progress is read from the browser. Persist it on state changes rather than every poll.
  const changed = active.map(file => updated.get(file.rowId)).filter(file => file.state !== 'in_progress');
  if (changed.length) await ZFMLogs.putFiles(changed);
  return snapshot(batch, files.map(file => updated.get(file.rowId) || file));
}

async function finishBatch(batch, outcome, problem) {
  if (batch.endedAt) return refreshBatch(batch);
  const endedAt = new Date().toISOString();
  const files = await ZFMLogs.files(batch.id);
  const remaining = files.filter(file => file.state === 'queued' || file.state === 'waiting');
  const finalized = {...batch, endedAt, outcome, problem};
  await ZFMLogs.finish(finalized, remaining.map(file => ({
    ...file, endedAt, state: file.state === 'queued' ? 'not_started' : 'unconfirmed',
    durationMs: duration(file.requestedAt, endedAt), reason: problem || (file.state === 'waiting'
      ? 'Đợt tải kết thúc trước khi Edge xác nhận lượt tải của file này.'
      : 'Đợt tải kết thúc trước khi xử lý xong file này.'),
  })));
  return refreshBatch(finalized);
}

function latestBatch(message, sender) {
  const chat = validateConversation(message.chat);
  return serialize(async () => {
    const batch = await ZFMLogs.latest(scope(chat, sender.tab));
    if (!batch) return null;
    if (!batch.endedAt && batch.tabId === sender.tab.id && batch.documentId !== sender.documentId) {
      return finishBatch(batch, 'stopped', 'Tab Zalo đã được tải lại.');
    }
    return refreshBatch(batch);
  });
}

chrome.downloads.onChanged.addListener(delta => {
  if (!delta.state && !delta.error && !delta.paused && !delta.danger) return;
  serialize(async () => {
    const file = await ZFMLogs.download(delta.id);
    if (!file) return;
    const [item] = await chrome.downloads.search({id: delta.id});
    if (item) await ZFMLogs.putFiles([fromDownload(file, item)]);
  }).catch(() => {});
});

chrome.tabs.onRemoved.addListener(tabId => {
  serialize(async () => {
    for (const batch of await ZFMLogs.batchesForTab(tabId)) {
      if (!batch.endedAt) await finishBatch(batch, 'stopped', 'Tab Zalo đã đóng.');
    }
  }).catch(() => {});
});

function saveExport(filename, content, mimeType, conflictAction = 'uniquify') {
  const result = exportQueue.then(async () => {
    if (!await chrome.offscreen.hasDocument()) {
      await chrome.offscreen.createDocument({
        url: 'journal.html', reasons: ['BLOBS'], justification: 'Create local file list and error report downloads.',
      });
    }
    try {
      const response = await chrome.runtime.sendMessage({target: 'zfm-journal', content, mimeType});
      if (!response?.url) throw Error('Không tạo được nội dung file xuất.');
      const id = await chrome.downloads.download({url: response.url, filename, conflictAction, saveAs: false});
      const deadline = Date.now() + 20000;
      while (Date.now() < deadline) {
        const [item] = await chrome.downloads.search({id});
        if (item?.state === 'interrupted') {
          const {reason, reasonCode} = downloadError(item.error);
          throw Error(reasonCode ? `${reason} (${reasonCode})` : reason);
        }
        if (item?.state === 'complete') return C.basename(item.filename);
        await sleep(250);
      }
      throw Error('Edge chưa xác nhận đã lưu file xuất.');
    } finally {
      await chrome.offscreen.closeDocument().catch(() => {});
    }
  });
  exportQueue = result.catch(() => {});
  return result;
}

async function exportErrors(message, sender) {
  const batch = await serialize(async () => refreshBatch(await conversationBatch(message, sender)));
  if (!batch.endedAt || batch.summary.active || !batch.summary.failed) return {batch};
  const report = {...batch, version: 1, generatedAt: new Date().toISOString(),
    files: batch.files.filter(file => C.isError(file.state))};
  const stamp = batch.startedAt.replace(/[.:]/g, '-') + '-' + batch.id.slice(0, 8);
  const filename = await saveExport('zalo-download-errors-' + stamp + '.json',
    JSON.stringify(report, null, 2) + '\n', 'application/json', 'overwrite');
  return {filename, batch};
}

async function exportNames({files, includeExtension, layout}) {
  if (!Array.isArray(files) || !files.length || !files.every(validFileDetails) ||
      typeof includeExtension !== 'boolean' || !['lines', 'inline'].includes(layout)) {
    throw Error('Danh sách tên file hoặc tùy chọn xuất không hợp lệ.');
  }
  const stamp = new Date().toISOString().replace(/[.:]/g, '-');
  const filename = await saveExport('zalo-file-names-' + stamp + '.txt',
    C.formatFileList(files, {includeExtension, layout}), 'text/plain;charset=utf-8');
  return {filename};
}

async function handleMessage(message, sender) {
  switch (message?.type) {
    case 'ZFM_BATCH_START': return startBatch(message, sender);
    case 'ZFM_BATCH_LATEST': return latestBatch(message, sender);
    case 'ZFM_BATCH_STATUS':
      return serialize(async () => {
        const batch = message.chat ? await conversationBatch(message, sender) : await ownedBatch(message.batchId, sender);
        return refreshBatch(batch);
      });
    case 'ZFM_ATTEMPT_START': return prepareFile(message, sender);
    case 'ZFM_ATTEMPT_FIND': return identifyFile(message, sender);
    case 'ZFM_ATTEMPT_ERROR': return markFile(message, sender);
    case 'ZFM_BATCH_FINISH':
      return serialize(async () => finishBatch(await ownedBatch(message.batchId, sender),
        ['completed', 'stopped', 'attention'].includes(message.outcome) ? message.outcome : 'stopped',
        String(message.problem || '').slice(0, 1000)));
    case 'ZFM_EXPORT_ERRORS': return exportErrors(message, sender);
    case 'ZFM_EXPORT_NAMES': return exportNames(message);
    default: return {};
  }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (!sender.url?.startsWith('https://chat.zalo.me/') || sender.frameId !== 0 || !sender.tab) return;
  handleMessage(message, sender).then(reply, error => reply({error: error.message || String(error)}));
  return true;
});
