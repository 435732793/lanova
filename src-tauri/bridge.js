(() => {
  const { core, event } = window.__TAURI__;
  const call = (op, ...args) => core.invoke('invoke', { op, args }).catch(error => {
    throw new Error(String(error));
  });
  const api = {};
  for (const op of ['view', 'refresh', 'add', 'topology', 'chooseFiles', 'accept',
    'decline', 'retry', 'previewChunk', 'reveal', 'rename', 'directory', 'openDirectory', 'receivedFiles',
    'clearReceived', 'uninstall', 'copy', 'copyMessage', 'notificationSound']) {
    api[op] = (...args) => call(op, ...args);
  }
  const grouped = snapshot => ({ ...snapshot, peers: groupDevices(snapshot.peers, snapshot) });
  api.get = async () => grouped(await call('get'));
  api.onState = listener => event.listen('state', ({ payload: [snapshot, alerts] }) =>
    listener(grouped(snapshot), alerts));
  api.onNotice = listener => event.listen('notice', ({ payload }) => listener(payload));
  api.sendClipboard = async (peer, text, files) => {
    if (files.reduce((sum, file) => sum + file.size, 0) > 64 * 1024 * 1024) {
      throw new Error('剪贴板附件超过 64 MB，请使用回形针选择文件。');
    }
    const parts = [];
    for (const file of files) {
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      parts.push({ name: file.name, data });
    }
    return call('sendClipboard', peer, text, parts);
  };
  window.xinglian = api;
})();
