'use strict';

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.target !== 'zfm-journal' || sender.id !== chrome.runtime.id || sender.tab) return;
  const blob = new Blob([JSON.stringify(message.history, null, 2) + '\n'], {type: 'application/json'});
  reply({url: URL.createObjectURL(blob)});
});
