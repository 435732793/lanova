const { contextBridge, ipcRenderer, webUtils } = require('electron');

async function invoke(channel, ...args) {
  const result = await ipcRenderer.invoke(`xl:${channel}`, ...args);
  if (result.error) throw new Error(result.error);
  return result.value;
}

async function sendClipboard(id, text, files) {
  const sources = [];
  let bytes = 0;
  for (const file of files) {
    const path = webUtils.getPathForFile(file);
    if (path) {
      sources.push({ path });
      continue;
    }
    bytes += file.size;
    if (bytes > 64 * 1024 * 1024) throw new Error('剪贴板附件超过 64 MB，请先保存为文件再发送。');
    sources.push({ name: file.name, data: new Uint8Array(await file.arrayBuffer()) });
  }
  return invoke('send-clipboard', id, text, sources);
}

contextBridge.exposeInMainWorld('xinglian', {
  get: () => invoke('get'), refresh: () => invoke('refresh'), add: address => invoke('add', address),
  topology: id => invoke('topology', id),
  view: id => invoke('view', id), send: (id, text) => invoke('send', id, text),
  sendClipboard,
  chooseFiles: id => invoke('choose-files', id),
  dropFiles: (id, files) => invoke('drop-files', id, files.map(file => webUtils.getPathForFile(file)).filter(Boolean)),
  accept: (peer, id, choose) => invoke('accept', peer, id, choose), decline: (peer, id) => invoke('decline', peer, id),
  retry: (peer, id) => invoke('retry', peer, id), reveal: (peer, id) => invoke('reveal', peer, id),
  rename: name => invoke('rename', name), directory: () => invoke('directory'), copy: address => invoke('copy', address),
  openDirectory: () => invoke('open-directory'), uninstall: () => invoke('uninstall'),
  previewChunk: (peer, id, offset) => invoke('previewChunk', peer, id, offset),
  receivedFiles: () => invoke('received-files'), clearReceived: selected => invoke('clear-received', selected),
  copyMessage: (peer, id) => invoke('copy-message', peer, id),
  notificationSound: enabled => invoke('notification-sound', enabled),
  onState: listener => { ipcRenderer.on('xl:state', (_event, state, alerts) => listener(state, alerts)); },
  onNotice: listener => { ipcRenderer.on('xl:notice', (_event, notice) => listener(notice)); },
});
