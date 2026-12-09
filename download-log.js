'use strict';

const ZFMLogs = (() => {
  let database;

  function open() {
    database ??= new Promise((resolve, reject) => {
      const request = indexedDB.open('zfm-download-logs', 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        const batches = db.createObjectStore('batches', {keyPath: 'id'});
        batches.createIndex('conversation', ['scope', 'startedAt']);
        batches.createIndex('tab', 'tabId');
        const files = db.createObjectStore('files', {keyPath: ['batchId', 'rowId']});
        files.createIndex('batch', 'batchId');
        files.createIndex('download', 'downloadId', {unique: true});
        files.createIndex('state', 'state');
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return database;
  }

  async function transaction(tables, mode, action) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(tables, mode);
      const request = action(tx);
      tx.oncomplete = () => resolve(request?.result);
      tx.onabort = () => reject(tx.error || request?.error || Error('Không ghi được nhật ký.'));
    });
  }

  function access(table, mode, action) {
    return transaction([table], mode, tx => action(tx.objectStore(table)));
  }

  return {
    start: (batch, files) => transaction(['batches', 'files'], 'readwrite', tx => {
      tx.objectStore('batches').add(batch);
      const store = tx.objectStore('files');
      for (const file of files) store.add(file);
    }),
    finish: (batch, files) => transaction(['batches', 'files'], 'readwrite', tx => {
      tx.objectStore('batches').put(batch);
      const store = tx.objectStore('files');
      for (const file of files) store.put(file);
    }),
    batch: id => access('batches', 'readonly', store => store.get(id)),
    batchesForTab: id => access('batches', 'readonly', store => store.index('tab').getAll(id)),
    async latest(scope) {
      const range = IDBKeyRange.bound([scope, ''], [scope, '\uffff']);
      const cursor = await access('batches', 'readonly', store => store.index('conversation').openCursor(range, 'prev'));
      return cursor?.value;
    },
    file: (batch, row) => access('files', 'readonly', store => store.get([batch, row])),
    files: batch => access('files', 'readonly', store => store.index('batch').getAll(batch)),
    download: id => access('files', 'readonly', store => store.index('download').get(id)),
    waiting: () => access('files', 'readonly', store => store.index('state').getAll('waiting')),
    putFiles: files => access('files', 'readwrite', store => { for (const file of files) store.put(file); }),
  };
})();
