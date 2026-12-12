(function (g) {
  'use strict';
  const SELECTORS = { root: '#innerScrollContainer', row: '[id^="item_"]', item: '.cb-info-file-item', name: '.cb-info-file-item__file-name[title]', size: '.cb-info-file-item__file-size span', download: '[icon="icon-solid-download"]' };
  function readRow(row) {
    if (!row || !row.querySelector(SELECTORS.item)) return null;
    const name = row.querySelector(SELECTORS.name)?.getAttribute('title')?.trim();
    if (!name || !row.id) return null;
    return {id: row.id, name, size: row.querySelector(SELECTORS.size)?.textContent?.trim() || '', top: Number.parseFloat(row.style.top) || 0, available: !!row.querySelector(SELECTORS.download)};
  }
  function readRows(root) { return Array.from(root?.querySelectorAll(SELECTORS.row) || [], readRow).filter(Boolean); }
  function conversationIdentity(doc) {
    const thread = doc.querySelector('#chatViewContainer #header .threadChat, #header .threadChat');
    const title = thread?.querySelector('.header-title');
    const active = doc.querySelector('#conversationList .conv-item.selected, #conversationListId .conv-item.selected');
    const declaredId = doc.querySelector('#chatView[data-conversation-id]')?.getAttribute('data-conversation-id');
    const id = declaredId || active?.closest('[anim-data-id]')?.getAttribute('anim-data-id') || '';
    const name = (title?.textContent || active?.querySelector('.conv-item-title__name')?.textContent || '')
      .replace(/\s+/g, ' ').trim().normalize('NFC').slice(0, 250);
    const avatars = [...(thread?.querySelectorAll('.threadChat__avatar img[src]') || [])].flatMap(img => {
      try {
        const url = new URL(img.src);
        return url.protocol === 'https:' ? [url.hostname + url.pathname] : [];
      } catch { return []; }
    });
    const fingerprint = avatars.length && name ? JSON.stringify([name, [...new Set(avatars)].sort()]) : '';
    if (/^[a-zA-Z0-9_-]{1,80}$/.test(id)) return {id, name: name || id, fingerprint};
    return name ? {id: '', name, fingerprint} : null;
  }
  const fileKey = file => JSON.stringify([file.rowId || file.id, file.name.normalize('NFC')]);
  function basename(path) { return (path || '').split(/[\\/]/).pop(); }
  function filenameMatches(path, expected) {
    const base = basename(path).normalize('NFC');
    expected = expected.normalize('NFC');
    if (base === expected) return true;
    const dot = expected.lastIndexOf('.');
    const stem = dot > 0 ? expected.slice(0,dot) : expected;
    const ext = dot > 0 ? expected.slice(dot) : '';
    const escaped = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('^' + escaped(stem) + ' \\(\\d+\\)' + escaped(ext) + '$').test(base);
  }
  function filenameMatchesAddedExtension(path, expected) {
    const base = basename(path);
    const dot = base.lastIndexOf('.');
    return expected.lastIndexOf('.') <= 0 && dot > 0 && dot < base.length - 1 &&
      filenameMatches(base.slice(0, dot), expected);
  }
  function extensionIndex(name) {
    const dot = name.lastIndexOf('.');
    return dot > 0 && dot < name.length - 1 ? dot : -1;
  }
  function extension(name) {
    const dot = extensionIndex(name);
    return dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
  }
  function mergeRows(map, rows) { for (const row of rows) map.set(row.id, row); return map; }
  function scrollStep(height) { return Math.max(1, Math.floor(height * .70)); }
  function ordered(map) { return Array.from(map.values()).sort((a,b)=>a.top-b.top || a.id.localeCompare(b.id)); }
  function sizeInBytes(label) {
    const match = /^([\d.,\s]+)\s*(bytes?|b|[kmgtp]i?b)$/i.exec(label.trim());
    if (!match) return null;
    const unit = match[2].toLowerCase();
    let value = match[1].replace(/\s/g, '');
    if (/^\d{1,3}([.,]\d{3})+$/.test(value) && (unit.startsWith('b') || /[.,].*[.,]/.test(value))) {
      value = value.replace(/[.,]/g, '');
    } else if (value.includes('.') || value.includes(',')) {
      const decimal = Math.max(value.lastIndexOf('.'), value.lastIndexOf(','));
      value = value.slice(0, decimal).replace(/[.,]/g, '') + '.' + value.slice(decimal + 1);
    }
    if (!/^\d+(?:\.\d+)?$/.test(value)) return null;
    const bytes = Math.round(Number(value) * 1024 ** 'bkmgtp'.indexOf(unit[0]));
    return Number.isSafeInteger(bytes) ? bytes : null;
  }
  function sumSizes(files) {
    let knownBytes = 0, unknownSizes = 0;
    for (const file of files) {
      const bytes = sizeInBytes(file.size);
      if (bytes === null) unknownSizes++;
      else knownBytes += bytes;
    }
    return {knownBytes, unknownSizes};
  }
  function formatBytes(bytes, number) {
    const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
    let unit = 0;
    while (bytes >= 1024 && unit < units.length - 1) { bytes /= 1024; unit++; }
    return `${number.format(bytes)} ${units[unit]}`;
  }
  const listNumber = new Intl.NumberFormat('en', {maximumFractionDigits: 3, useGrouping: false});
  function formatFileList(files, {includeExtension, layout}) {
    const names = files.map(({name}) => {
      const dot = extensionIndex(name);
      return includeExtension || dot < 0 ? name : name.slice(0, dot);
    });
    const {knownBytes, unknownSizes} = sumSizes(files);
    const totals = [`- ${files.length} file`];
    if (unknownSizes < files.length) totals.push(formatBytes(knownBytes, listNumber));
    if (unknownSizes) totals.push(`${unknownSizes} file chưa rõ dung lượng`);
    const separator = layout === 'inline' ? ', ' : '\n';
    return `${names.join(separator)}\n${totals.join(', ')}\n`;
  }
  function isError(state) {
    return ['interrupted', 'unavailable', 'unconfirmed', 'canceled'].includes(state);
  }
  function summarize(files) {
    const totals = {selected: files.length, complete: 0, failed: 0, active: 0, pending: 0, notStarted: 0, receivedBytes: 0};
    for (const file of files) {
      if (file.state === 'complete') totals.complete++;
      else if (isError(file.state)) totals.failed++;
      else if (file.state === 'waiting' || file.state === 'in_progress') totals.active++;
      else if (file.state === 'not_started') totals.notStarted++;
      else totals.pending++;
      totals.receivedBytes += file.bytesReceived || 0;
    }
    return totals;
  }
  const api = {SELECTORS, readRow, readRows, conversationIdentity, fileKey, basename, filenameMatches,
    filenameMatchesAddedExtension, extension, mergeRows, scrollStep, ordered, sizeInBytes, sumSizes,
    formatBytes, formatFileList, isError, summarize};
  if (typeof module !== 'undefined') module.exports = api; else g.ZFMCore = api;
})(globalThis);
