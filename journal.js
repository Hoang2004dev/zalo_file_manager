'use strict';

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.target !== 'zfm-journal' || sender.id !== chrome.runtime.id || sender.tab) return;
  const blob = new Blob([message.content], {type: message.mimeType});
  reply({url: URL.createObjectURL(blob)});
});
