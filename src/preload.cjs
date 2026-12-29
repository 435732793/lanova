const { contextBridge, ipcRenderer, webUtils } = require('electron');

async function invoke(channel, ...args) {
  const result = await ipcRenderer.invoke(`xl:${channel}`, ...args);
  if (result.error) throw new Error(result.error);
  return result.value;
}

async function sendClipboard(id, text, files, progress) {
  if (files.some(file => file.size > 5 * 1024 ** 3)) throw new Error('单个文件不能超过 5 GB');
  const sources = [];
  const chunkSize = 2 * 1024 ** 2;
  const total = files.reduce((sum, file) => sum + file.size, 0);
  let written = 0;
  try {
    for (const file of files) {
      const path = webUtils.getPathForFile(file);
      if (path) {
        sources.push({ path });
        written += file.size;
        continue;
      }
      const upload = await invoke('begin-clipboard', file.name, file.size);
      sources.push({ upload });
      for (let offset = 0; offset < file.size; offset += chunkSize) {
        const chunk = new Uint8Array(await file.slice(offset, offset + chunkSize).arrayBuffer());
        await invoke('clipboard-chunk', upload, offset, chunk);
        written += chunk.byteLength;
        progress?.(written / total);
      }
    }
    return await invoke('send-clipboard', id, text, sources);
  } catch (error) {
    await invoke('abort-clipboard', sources.map(file => file.upload).filter(Boolean)).catch(() => {});
    throw error;
  }
}

contextBridge.exposeInMainWorld('xinglian', {
  systemInfo: () => invoke('system-info'), copySupport: value => invoke('copy-support', value),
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
