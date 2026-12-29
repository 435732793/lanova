(() => {
  const { core, event } = window.__TAURI__;
  const call = (op, ...args) => core.invoke('invoke', { op, args }).catch(error => {
    throw new Error(String(error));
  });
  const api = {};
  for (const op of ['systemInfo', 'view', 'refresh', 'add', 'topology', 'chooseFiles', 'accept',
    'decline', 'retry', 'previewChunk', 'reveal', 'rename', 'directory', 'openDirectory', 'receivedFiles',
    'clearReceived', 'uninstall', 'copy', 'copyMessage', 'notificationSound']) {
    api[op] = (...args) => call(op, ...args);
  }
  const grouped = snapshot => ({ ...snapshot, peers: groupDevices(snapshot.peers, snapshot) });
  api.get = async () => grouped(await call('get'));
  api.onState = listener => event.listen('state', ({ payload: [snapshot, alerts] }) =>
    listener(grouped(snapshot), alerts));
  api.onNotice = listener => event.listen('notice', ({ payload }) => listener(payload));
  api.sendClipboard = async (peer, text, files, progress) => {
    if (files.some(file => file.size > 5 * 1024 ** 3)) throw new Error('单个文件不能超过 5 GB');
    const ids = [];
    const total = files.reduce((sum, file) => sum + file.size, 0);
    const chunkSize = 2 * 1024 ** 2;
    let written = 0;
    try {
      for (const file of files) {
        const id = await call('beginClipboard', file.name, file.size);
        ids.push(id);
        for (let offset = 0; offset < file.size; offset += chunkSize) {
          const chunk = await file.slice(offset, offset + chunkSize).arrayBuffer();
          await core.invoke('clipboard_chunk', chunk, {
            headers: { 'x-upload': id, 'x-offset': String(offset) },
          });
          written += chunk.byteLength;
          progress?.(written / total);
        }
      }
      await call('sendClipboard', peer, text, ids);
    } catch (error) {
      if (ids.length) await call('abortClipboard', ids).catch(() => {});
      throw error instanceof Error ? error : new Error(String(error));
    }
  };
  window.xinglian = api;
})();
