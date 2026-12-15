(() => {
  const { core, event } = window.__TAURI__;
  const call = (op, ...args) => core.invoke('invoke', { op, args }).catch(error => {
    throw new Error(String(error));
  });
  const api = {};
  for (const op of ['get', 'view', 'refresh', 'add', 'topology', 'chooseFiles', 'accept',
    'decline', 'retry', 'reveal', 'rename', 'directory', 'copy', 'copyMessage', 'notificationSound']) {
    api[op] = (...args) => call(op, ...args);
  }
  api.onState = listener => event.listen('state', ({ payload }) => listener(...payload));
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
