const path = require('node:path');
const fs = require('node:fs/promises');
const { app, BrowserWindow, Menu, dialog, shell, clipboard, ipcMain, Notification } = require('electron');
const { LanService } = require('./service.cjs');
const { machineKey } = require('./devices.cjs');
const received = require('./received.cjs');
const appIcon = path.join(__dirname, '..', 'assets', 'icon.png');

let mainWindow;
let service;
let startupError;
let updateTimer;
const unread = new Map();
const pendingAlerts = [];
let focusedPeer;

app.setName('星联');
if (process.platform === 'win32') app.setAppUserModelId('local.xinglian.desktop');
app.commandLine.appendSwitch('disable-background-networking');

function snapshot() {
  if (startupError) throw startupError;
  return { ...service.snapshot(), unread: Object.fromEntries(unread) };
}

function scheduleUpdate() {
  if (updateTimer) return;
  updateTimer = setTimeout(() => {
    updateTimer = undefined;
    const alerts = pendingAlerts.splice(0);
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('xl:state', snapshot(), alerts);
  }, 24);
}

function clearRead(id) {
  const group = service.devices().find(peer => peer.ids.includes(id));
  for (const peerId of group?.ids || [id]) unread.delete(peerId);
}

function remindIncoming({ peerId, item }) {
  const focused = mainWindow?.isFocused() === true;
  const systemReminder = !focused && Notification.isSupported();
  const sound = service.data.settings.notificationSound;
  const active = focused && focusedPeer && service.devices().some(peer => peer.ids.includes(focusedPeer) && peer.ids.includes(peerId));
  if (!active) unread.set(peerId, (unread.get(peerId) || 0) + 1);
  if (mainWindow) pendingAlerts.push({ peerId, itemId: item.id, playSound: sound && !systemReminder });
  scheduleUpdate();

  if (!systemReminder) return;
  const notice = new Notification({
    title: service.data.peers[peerId].name,
    body: item.type === 'file' ? `发来文件 · ${item.name}` : '发来一条新消息',
    silent: !sound,
  });
  notice.on('click', () => {
    if (!mainWindow) makeWindow();
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
  notice.show();
}

function makeWindow() {
  mainWindow = new BrowserWindow({
    width: 1220, height: 800, minWidth: 820, minHeight: 620,
    title: '星联', backgroundColor: '#080c11', show: false,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    trafficLightPosition: process.platform === 'darwin' ? { x: 19, y: 27 } : undefined,
    titleBarOverlay: process.platform === 'win32' ? { color: '#080c11', symbolColor: '#e5e8ee', height: 66 } : false,
    icon: appIcon,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false, autoplayPolicy: 'no-user-gesture-required' },
  });
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', event => event.preventDefault());
  mainWindow.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => { mainWindow = undefined; focusedPeer = undefined; });
  mainWindow.on('focus', () => {
    if (focusedPeer) {
      clearRead(focusedPeer);
      scheduleUpdate();
    }
  });
  mainWindow.loadFile(path.join(__dirname, 'ui', 'index.html'));
}

function handle(name, action) {
  ipcMain.handle(`xl:${name}`, async (event, ...args) => {
    if (!mainWindow || event.sender !== mainWindow.webContents || event.senderFrame !== mainWindow.webContents.mainFrame) return { error: '此窗口无法执行该操作。' };
    try {
      if (startupError) throw startupError;
      return { value: await action(...args) };
    } catch (error) {
      return { error: error.message || '操作失败。' };
    }
  });
}

function installHandlers() {
  handle('get', snapshot);
  handle('system-info', () => require('./system.cjs').systemInfo(app));
  handle('copy-support', value => clipboard.writeText(value));
  handle('refresh', () => { void service.refresh(true); });
  handle('add', address => service.add(address));
  handle('topology', id => service.topology(id));
  handle('view', id => {
    focusedPeer = typeof id === 'string' ? id : undefined;
    if (focusedPeer && mainWindow.isFocused()) clearRead(focusedPeer);
    scheduleUpdate();
  });
  handle('send', (id, text) => service.sendText(id, text));
  handle('begin-clipboard', (name, size) => service.beginClipboard(name, size));
  handle('clipboard-chunk', (id, offset, data) => service.writeClipboard(id, offset, data));
  handle('abort-clipboard', ids => service.abortClipboard(ids));
  handle('send-clipboard', (id, text, files) => service.sendClipboard(id, text, files));
  handle('choose-files', async id => {
    const result = await dialog.showOpenDialog(mainWindow, { properties: ['openFile', 'multiSelections'], title: '选择要发送的文件' });
    if (!result.canceled) await service.offerFiles(id, result.filePaths);
  });
  handle('drop-files', (id, files) => service.offerFiles(id, files));
  handle('accept', async (peer, id, choose) => {
    let directory;
    if (choose) {
      const result = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory', 'createDirectory'], title: '选择保存位置' });
      if (result.canceled) return;
      [directory] = result.filePaths;
    }
    return service.accept(peer, id, directory);
  });
  handle('decline', (peer, id) => service.decline(peer, id));
  handle('retry', (peer, id) => service.retry(peer, id));
  handle('previewChunk', (peer, id, offset) => require('./media.cjs').previewChunk(service.find(peer, id), offset));
  handle('reveal', (peer, id) => shell.showItemInFolder(received.locate(service.find(peer, id))));
  handle('received-files', () => received.list(service.data.threads));
  handle('clear-received', selected => received.clear(service, selected));
  handle('open-directory', async () => {
    const directory = service.data.settings.downloadDir;
    await fs.mkdir(directory, { recursive: true });
    const error = await shell.openPath(directory);
    if (error) throw new Error(`无法打开接收目录：${error}`);
  });
  handle('uninstall', async () => {
    if (process.platform === 'win32') return shell.openExternal('ms-settings:appsfeatures');
    if (!app.isPackaged || process.platform !== 'darwin') throw new Error('请在已安装的星联应用中使用手动卸载');
    shell.showItemInFolder(path.resolve(process.execPath, '../../..'));
  });
  handle('rename', name => service.setName(name));
  handle('notification-sound', enabled => service.setNotificationSound(enabled));
  handle('directory', async () => {
    const result = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory', 'createDirectory'], title: '选择默认接收目录' });
    if (!result.canceled) service.setDirectory(result.filePaths[0]);
  });
  handle('copy', address => { if (service.snapshot().addresses.includes(address)) clipboard.writeText(address); });
  handle('copy-message', async (peer, id) => clipboard.writeText(await service.messageText(peer, id)));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
  app.whenReady().then(async () => {
    if (!app.isPackaged) app.dock?.setIcon(appIcon);
    Menu.setApplicationMenu(process.platform === 'darwin' ? Menu.buildFromTemplate([
      { label: '星联', submenu: [{ label: '关于星联', click: async () => {
        const opened = await mainWindow?.webContents.executeJavaScript('Boolean(window.openAbout?.())').catch(() => false);
        if (!opened) app.showAboutPanel();
      } }, { type: 'separator' }, { label: '退出星联', role: 'quit' }] },
      { label: '编辑', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
      { label: '窗口', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'close' }] },
    ]) : null);
    try {
      service = new LanService({ dataDir: app.getPath('userData'), downloadDir: path.join(app.getPath('downloads'), '星联'), deviceKey: await machineKey() });
      await service.start();
      service.on('change', scheduleUpdate);
      service.on('notice', message => mainWindow?.webContents.send('xl:notice', message));
      service.on('incoming', remindIncoming);
    } catch (error) {
      startupError = new Error(`无法启动星联服务。${error.message}`);
    }
    installHandlers();
    makeWindow();
    app.on('activate', () => { if (!mainWindow) makeWindow(); });
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
  app.on('before-quit', () => { void service?.stop(); });
}
