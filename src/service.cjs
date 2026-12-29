const { EventEmitter } = require('node:events');
const { randomUUID, X509Certificate } = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { Store } = require('./store.cjs');
const { Discovery } = require('./discovery.cjs');
const { groupDevices } = require('./devices.cjs');
const { inspectRoute } = require('./topology.cjs');
const { version: receivedVersion } = require('./received.cjs');
const { PORT, MAX_MESSAGE, ITEM, makeIdentity, fingerprint, interfaces, isLocal, nameOf, fileNameOf, parseAddress, validateProfile } = require('./protocol.cjs');
const { readJSON, sendJSON, request, requestJSON, sendFile } = require('./transport.cjs');

const ONLINE_MS = 22000;
const MAX_FILE_BYTES = 5 * 1024 ** 3;
const MAX_TEXT_FILE_BYTES = 8 * 1024 * 1024;
const MAX_INLINE_CHARS = 4000;
const MAX_INLINE_LINES = 40;

function textMessage(text) {
  return { id: randomUUID(), type: 'text', direction: 'out', text, at: Date.now(), status: 'sending' };
}

function checkSize(size) {
  if (!Number.isSafeInteger(size) || size < 0 || size > MAX_FILE_BYTES) throw new Error('单个文件不能超过 5 GB');
}

async function fileMessage(source, id = randomUUID(), name = path.basename(source)) {
  const stat = await fsp.stat(source);
  checkSize(stat.size);
  if (!stat.isFile()) throw new Error('仅支持发送文件。');
  return {
    id, type: 'file', direction: 'out', name: fileNameOf(name), size: stat.size,
    at: Date.now(), status: 'sending', source, sourceTime: stat.mtimeMs,
  };
}

async function commitFile(temp, directory, name) {
  const { name: base, ext } = path.parse(name);
  for (let index = 0; index < 10000; index += 1) {
    const target = path.join(directory, index ? `${base} (${index})${ext}` : name);
    try {
      try {
        await fsp.link(temp, target);
      } catch (error) {
        if (!['EXDEV', 'EPERM', 'ENOTSUP', 'EOPNOTSUPP', 'ENOSYS'].includes(error.code)) throw error;
        await fsp.copyFile(temp, target, fs.constants.COPYFILE_EXCL);
      }
      return target;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
  throw new Error('接收目录中同名文件过多。');
}

class LanService extends EventEmitter {
  constructor({ dataDir, downloadDir, port = PORT, discoveryPort = PORT, discovery = true, host = '0.0.0.0', deviceName = os.hostname(), deviceKey }) {
    super();
    this.host = host;
    this.deviceKey = deviceKey;
    this.preferredPort = port;
    this.status = 'starting';
    this.discover = discovery;
    this.store = new Store(dataDir, {
      name: nameOf(deviceName.replace(/\.local$/i, '')) || '我的设备', downloadDir, notificationSound: true,
    }, makeIdentity);
    this.uploads = new Map();
    this.clipboardDir = path.join(dataDir, 'clipboard-files');
    this.identity = this.store.identity;
    this.id = fingerprint(new X509Certificate(this.identity.cert).raw);
    this.data = this.store.data;
    this.presence = new Map();
    this.progress = new Map();
    this.deliveries = [];
    this.polling = false;
    this.connections = new Set();
    this.discovery = new Discovery({
      port: discoveryPort,
      profile: () => this.profile(),
      onPeer: (profile, ip) => {
        try { this.register(profile, ip); } catch (error) { this.emit('notice', error.message); }
      },
      onStatus: status => { this.status = status; this.changed(); },
    });
  }

  profile() {
    return { id: this.id, deviceKey: this.deviceKey, name: this.data.settings.name, platform: process.platform, port: this.port };
  }

  online(id) {
    return Date.now() - (this.presence.get(id) || 0) < ONLINE_MS;
  }

  devices() {
    return groupDevices(Object.values(this.data.peers).map(peer => ({ ...peer, online: this.online(peer.id) })), {
      addresses: interfaces().map(i => i.address), self: this.profile(), threads: this.data.threads,
    });
  }

  snapshot() {
    const threads = Object.fromEntries(Object.entries(this.data.threads).map(([peerId, entries]) => [peerId, entries.map(item => {
      const { source, sourceTime, savedPath, savedVersion, receipt, ...display } = item;
      if (source && ['complete', 'declined'].includes(item.status) && !item.textAttachment &&
          source === path.join(this.clipboardDir, item.id)) display.sourceReleased = true;
      return { ...display, saved: Boolean(savedPath), progress: this.progress.get(item.id) ?? null };
    })]));
    return {
      self: this.profile(), status: this.status, settings: { ...this.data.settings },
      addresses: [...new Set(interfaces().map(({ address }) => address))].map(address => `${address}:${this.port}`),
      peers: this.devices(), threads, deliveries: this.deliveries.map(({ start, ...entry }) => entry),
    };
  }

  changed() { this.emit('change'); }
  save() { this.store.save(); this.changed(); }

  async start() {
    await this.pruneClipboardFiles();
    this.server = https.createServer({
      ...this.identity, requestCert: true, rejectUnauthorized: false, minVersion: 'TLSv1.2',
      headersTimeout: 10000, requestTimeout: 20000, maxHeaderSize: 8192,
    }, (req, res) => {
      res.on('error', () => {});
      this.handle(req, res).catch(error => {
        if (!res.headersSent && !res.destroyed) sendJSON(res, { error: error.userMessage || '请求无法处理，请重试。' }, error.status || 400);
        else res.destroy();
      });
    });
    this.server.setTimeout(25000, socket => socket.destroy());
    this.server.on('connection', socket => {
      this.connections.add(socket);
      socket.once('close', () => this.connections.delete(socket));
    });
    const listen = port => new Promise((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(port, this.host, () => {
        this.server.off('error', reject);
        resolve();
      });
    });
    try { await listen(this.preferredPort); } catch (error) {
      if (error.code !== 'EADDRINUSE') throw error;
      await listen(0);
    }
    this.port = this.server.address().port;
    this.status = 'ready';
    if (this.discover) await this.discovery.start();
    this.tick = setInterval(() => this.refresh(), 8000);
    this.changed();
  }

  async stop() {
    clearInterval(this.tick);
    this.discovery.close();
    for (const socket of this.connections) socket.destroy();
    if (this.server?.listening) await new Promise(resolve => this.server.close(resolve));
  }

  async refresh(query = false) {
    if (query) this.discovery.announce(true);
    this.changed();
    if (this.polling) return;
    this.polling = true;
    try {
      const peers = Object.values(this.data.peers);
      await Promise.allSettled(peers.filter(peer => peer.manual).map(peer => this.connect(peer)));
      await Promise.allSettled(peers.filter(peer => this.online(peer.id)).map(peer => this.flushReceipts(peer)));
    } finally {
      this.polling = false;
    }
  }

  register(profile, ip, { manual = false, verified = false } = {}) {
    const current = this.data.peers[profile.id];
    const wasOnline = this.online(profile.id);
    this.presence.set(profile.id, Date.now());
    const deviceKey = current?.verified && !verified ? current.deviceKey : profile.deviceKey || current?.deviceKey;
    const peer = {
      id: profile.id, name: nameOf(profile.name), platform: profile.platform, port: profile.port, ip, deviceKey,
      manual: manual || Boolean(current?.manual), verified: verified || Boolean(current?.verified),
    };
    if (!current || Object.keys(peer).some(key => peer[key] !== current[key])) {
      this.data.peers[profile.id] = peer;
      this.save();
    } else if (!wasOnline) {
      this.changed();
    }
    return peer;
  }

  async connect(peer) {
    const { body, id } = await requestJSON(this.identity, peer, '/connect', this.profile());
    if (!validateProfile(body) || body.id !== id) throw new Error('对方不是可连接的星联设备。');
    if (id === this.id) throw new Error('这是本机的连接地址。');
    return this.register({ ...body, port: peer.port }, peer.ip, { manual: true, verified: true });
  }

  async add(value) {
    return (await this.connect(parseAddress(value))).id;
  }

  async topology(id) {
    const peer = this.data.peers[id];
    if (!peer) throw new Error('找不到此设备。');
    return inspectRoute(peer, async () => {
      const start = performance.now();
      const { body, id: remoteId } = await requestJSON(this.identity, peer, '/connect', this.profile());
      if (!validateProfile(body) || body.id !== remoteId) throw new Error('设备身份无效。');
      this.register({ ...body, port: peer.port }, peer.ip, { verified: true });
      return Math.max(1, Math.round(performance.now() - start));
    });
  }

  setName(value) {
    const name = nameOf(value);
    if (!name) throw new Error('请输入设备名称。');
    this.data.settings.name = name;
    this.save();
    this.discovery.announce(true);
    void this.refresh();
  }

  setDirectory(directory) {
    this.data.settings.downloadDir = directory;
    this.save();
  }

  setNotificationSound(enabled) {
    this.data.settings.notificationSound = enabled === true;
    this.save();
  }

  thread(id) { return this.data.threads[id] || []; }

  find(peerId, id) { return this.thread(peerId).find(item => item.id === id); }

  append(peerId, ...items) {
    const thread = this.data.threads[peerId] ??= [];
    thread.push(...items);
    try { this.store.save(); } catch (error) {
      thread.length -= items.length;
      throw error;
    }
    this.changed();
    for (const item of items) {
      if (item.direction === 'in') this.emit('incoming', { peerId, item });
    }
  }

  requirePeer(id) {
    const peer = this.data.peers[id];
    if (!peer || !isLocal(peer.ip)) throw new Error('找不到此设备的局域网地址。');
    return peer;
  }

  async sendText(peerId, text) {
    if (typeof text !== 'string' || !text.trim()) throw new Error('请输入消息内容。');
    const items = await this.queueClipboard(peerId, text, []);
    await this.deliverClipboard(peerId, items);
  }

  async offerFiles(peerId, sources) {
    this.requirePeer(peerId);
    const errors = [];
    for (const source of sources) {
      try {
        const item = await fileMessage(source);
        this.append(peerId, item);
        await this.deliver(peerId, item);
      } catch (error) {
        errors.push(`${path.basename(source)} · ${error.message}`);
      }
    }
    if (errors.length > 0) throw new Error(errors.join('\n'));
  }

  async beginClipboard(name, size) {
    checkSize(size);
    const id = randomUUID();
    const source = path.join(this.clipboardDir, id);
    await fsp.mkdir(this.clipboardDir, { recursive: true, mode: 0o700 });
    await fsp.writeFile(source, '', { flag: 'wx', mode: 0o600 });
    this.uploads.set(id, { source, name, size, written: 0 });
    return id;
  }

  async writeClipboard(id, offset, data) {
    const file = this.uploads.get(id);
    if (!file || file.written !== offset || !(data instanceof Uint8Array) ||
        data.byteLength > 2 * 1024 ** 2 || offset + data.byteLength > file.size) {
      throw new Error('附件分块位置或大小无效');
    }
    await fsp.appendFile(file.source, data);
    file.written += data.byteLength;
  }

  async abortClipboard(ids) {
    for (const id of ids) {
      const file = this.uploads.get(id);
      if (file) {
        this.uploads.delete(id);
        await fsp.unlink(file.source).catch(() => {});
      }
    }
  }

  async stageClipboardFile(name, data, staged) {
    const id = randomUUID();
    const source = path.join(this.clipboardDir, id);
    await fsp.mkdir(this.clipboardDir, { recursive: true, mode: 0o700 });
    const handle = await fsp.open(source, 'wx', 0o600);
    staged.push(source);
    try { await handle.writeFile(data); } finally { await handle.close(); }
    return fileMessage(source, id, name);
  }

  async queueClipboard(peerId, text, files) {
    this.requirePeer(peerId);
    if (typeof text !== 'string') throw new Error('消息内容无效。');
    const items = [];
    const staged = [];
    try {
      if (text.trim()) {
        if (text.length > MAX_INLINE_CHARS || text.split(/\r\n?|\n/, MAX_INLINE_LINES + 1).length > MAX_INLINE_LINES) {
          if (Buffer.byteLength(text) > MAX_TEXT_FILE_BYTES) throw new Error('长消息超过 8 MB，请先保存为 .txt 文件再发送。');
          const item = await this.stageClipboardFile('长消息.txt', text, staged);
          item.textAttachment = true;
          items.push(item);
        } else {
          items.push(textMessage(text));
        }
      }
      for (const file of files) {
        if (file.upload) {
          const upload = this.uploads.get(file.upload);
          if (!upload || upload.written !== upload.size) throw new Error('附件读取不完整');
          this.uploads.delete(file.upload);
          staged.push(upload.source);
          const item = await fileMessage(upload.source, file.upload, upload.name);
          if (item.size !== upload.size) throw new Error('附件大小已更改');
          items.push(item);
          continue;
        }
        if (typeof file.path === 'string' && path.isAbsolute(file.path)) {
          items.push(await fileMessage(file.path));
          continue;
        }
        if (!(file.data instanceof Uint8Array) || typeof file.name !== 'string') throw new Error('剪贴板中的附件无法读取。');
        checkSize(file.data.byteLength);
        items.push(await this.stageClipboardFile(file.name, file.data, staged));
      }
      if (items.length) this.append(peerId, ...items);
    } catch (error) {
      await Promise.allSettled(staged.map(source => fsp.unlink(source)));
      if (error.code === 'ENOENT') throw new Error('原文件已移动或删除，请移除该附件后重试。');
      throw error;
    }
    return items;
  }

  async sendClipboard(peerId, text, files) {
    const items = await this.queueClipboard(peerId, text, files);
    void this.deliverClipboard(peerId, items).catch(error => this.emit('notice', error.message));
  }

  async deliverClipboard(peerId, items) {
    for (const item of items) await this.deliver(peerId, item);
  }

  async pruneClipboardFiles() {
    const retained = new Set(Object.values(this.data.threads).flat()
      .filter(item => item.source && (item.textAttachment || !['complete', 'declined'].includes(item.status)))
      .map(item => item.source));
    const files = await fsp.readdir(this.clipboardDir, { withFileTypes: true }).catch(() => []);
    await Promise.allSettled(files.filter(file => file.isFile() && ITEM.test(file.name))
      .map(file => path.join(this.clipboardDir, file.name))
      .filter(source => !retained.has(source))
      .map(source => fsp.unlink(source)));
  }

  async releaseClipboardSource(item) {
    if (!item.textAttachment && item.source === path.join(this.clipboardDir, item.id) && ['complete', 'declined'].includes(item.status)) {
      await fsp.unlink(item.source).catch(() => {});
    }
  }

  async messageText(peerId, id) {
    const item = typeof peerId === 'string' && Object.hasOwn(this.data.threads, peerId)
      ? this.find(peerId, id) : undefined;
    if (item?.type === 'text' && typeof item.text === 'string') return item.text;
    if (item?.type !== 'file' || !item.textAttachment || !Number.isSafeInteger(item.size) || item.size <= 0 || item.size > MAX_TEXT_FILE_BYTES) {
      throw new Error('找不到可复制的文本消息。');
    }
    const source = item.direction === 'out' ? item.source : item.savedPath;
    if (!source) throw new Error('请先接收文本文件。');
    const handle = await fsp.open(source, 'r').catch(() => { throw new Error('文本文件已移动或无法读取。'); });
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size !== item.size) throw new Error('文本文件已更改，无法复制原文。');
      const chunks = [];
      for await (const chunk of handle.createReadStream({ start: 0, end: item.size - 1, autoClose: false })) chunks.push(chunk);
      const data = Buffer.concat(chunks);
      if (data.length !== item.size) throw new Error('文本文件已更改，无法复制原文。');
      return data.toString('utf8');
    } finally {
      await handle.close();
    }
  }

  async deliver(peerId, item) {
    item.status = 'sending';
    delete item.error;
    // Bounded session diagnostics. Keep message content and filenames out of the trace.
    const trace = { peerId, type: item.type, at: Date.now() };
    this.deliveries.unshift(trace);
    this.deliveries.length = Math.min(32, this.deliveries.length);
    this.save();
    trace.start = performance.now();
    try {
      const peer = this.requirePeer(peerId);
      trace.destination = `${peer.ip}:${peer.port}`;
      const { id, type, text, name, size, textAttachment } = item;
      const { body } = await requestJSON(this.identity, peer, '/message', { profile: this.profile(), item: { id, type, text, name, size, textAttachment } }, trace);
      const valid = type === 'text' ? body?.status === 'sent' :
        ['offered', 'downloading', 'failed', 'complete', 'declined'].includes(body?.status);
      if (!valid) throw new Error('未收到有效的投递确认。');
      trace.ack = Math.round((performance.now() - trace.start) * 10) / 10;
      if (item.status !== 'sending') return;
      item.status = type === 'text' ? 'sent' : ['complete', 'declined'].includes(body.status) ? body.status : 'offered';
    } catch (error) {
      trace.failed = Math.round((performance.now() - trace.start) * 10) / 10;
      if (item.status !== 'sending') return;
      item.status = 'failed';
      item.error = error.message;
    }
    this.save();
    await this.releaseClipboardSource(item);
  }

  async retry(peerId, id) {
    const item = this.find(peerId, id);
    if (item?.status !== 'failed') return;
    if (item.type === 'file') checkSize(item.size);
    if (item.direction === 'out') await this.deliver(peerId, item);
    else await this.accept(peerId, id);
  }

  async accept(peerId, id, destination) {
    const item = this.find(peerId, id);
    if (item?.type !== 'file' || item.direction !== 'in' || !['offered', 'failed'].includes(item.status)) return;
    const peer = this.requirePeer(peerId);
    checkSize(item.size);
    const directory = destination || this.data.settings.downloadDir;
    const temp = path.join(directory, `.xinglian-${randomUUID()}.part`);
    let stream;
    item.status = 'downloading';
    delete item.error;
    this.progress.set(id, 0);
    this.save();
    try {
      await fsp.mkdir(directory, { recursive: true });
      const { response } = await request(this.identity, peer, `/file/${id}`);
      stream = response;
      if (Number(response.headers['content-length']) !== item.size) throw new Error('文件大小与发送记录不一致。');
      let received = 0;
      let nextProgress = 0;
      const counter = new Transform({ transform: (chunk, encoding, callback) => {
        received += chunk.length;
        if (received > item.size) return callback(new Error('收到的数据超出文件大小。'));
        if (Date.now() >= nextProgress) {
          nextProgress = Date.now() + 120;
          this.progress.set(id, item.size ? received / item.size : 1);
          this.changed();
        }
        callback(null, chunk);
      } });
      await pipeline(response, counter, fs.createWriteStream(temp, { flags: 'wx', mode: 0o600 }));
      if (received !== item.size) throw new Error('文件未完整接收。');
      const savedPath = await commitFile(temp, directory, item.name);
      item.savedVersion = receivedVersion(await fsp.lstat(savedPath));
      item.savedPath = savedPath;
      item.status = 'complete';
      item.receipt = 'complete';
    } catch (error) {
      item.status = 'failed';
      item.error = error.message;
    } finally {
      stream?.destroy();
      this.progress.delete(id);
      await fsp.unlink(temp).catch(() => {});
      this.save();
    }
    if (item.status === 'complete') await this.flushReceipts(peer);
  }

  async decline(peerId, id) {
    const item = this.find(peerId, id);
    if (item?.type !== 'file' || item.direction !== 'in' || !['offered', 'failed'].includes(item.status)) return;
    item.status = 'declined';
    item.receipt = 'declined';
    this.save();
    const peer = this.data.peers[peerId];
    if (peer && isLocal(peer.ip)) await this.flushReceipts(peer);
  }

  async flushReceipts(peer) {
    for (const item of this.thread(peer.id)) {
      if (!item.receipt) continue;
      try {
        await requestJSON(this.identity, peer, '/receipt', { id: item.id, status: item.receipt });
        delete item.receipt;
        this.save();
      } catch { break; }
    }
  }

  async handle(req, res) {
    const ip = req.socket.remoteAddress;
    const cert = req.socket.getPeerCertificate();
    if (!isLocal(ip) || !cert.raw) return sendJSON(res, { error: '仅接受局域网星联设备。' }, 403);
    const peerId = fingerprint(cert.raw);
    if (peerId === this.id) return sendJSON(res, { error: '这是本机的连接地址。' }, 400);
    if (req.method === 'POST' && req.url === '/connect') {
      const profile = await readJSON(req);
      if (!validateProfile(profile) || profile.id !== peerId) return sendJSON(res, { error: '设备身份无效。' }, 400);
      this.register(profile, ip, { verified: true });
      return sendJSON(res, this.profile());
    }
    if (req.method === 'POST' && req.url === '/message') {
      const { profile, item } = await readJSON(req);
      if (!validateProfile(profile) || profile.id !== peerId || typeof item?.id !== 'string' || !ITEM.test(item.id)) {
        return sendJSON(res, { error: '消息格式无效。' }, 400);
      }
      let entry;
      if (item.type === 'text' && typeof item.text === 'string' && item.text.trim() && item.text.length <= MAX_MESSAGE) {
        entry = { type: 'text', text: item.text, status: 'sent' };
      } else if (item.type === 'file' && typeof item.name === 'string' && Number.isSafeInteger(item.size) && item.size >= 0) {
        checkSize(item.size);
        entry = { type: 'file', name: fileNameOf(item.name), size: item.size, status: 'offered' };
        if (item.textAttachment === true && item.size > 0 && item.size <= MAX_TEXT_FILE_BYTES && /\.txt$/i.test(entry.name)) {
          entry.textAttachment = true;
        }
      } else {
        return sendJSON(res, { error: '消息内容无效。' }, 400);
      }
      this.register(profile, ip, { verified: true });
      const existing = this.find(peerId, item.id);
      if (existing) return sendJSON(res, { status: existing.status });
      this.append(peerId, { ...entry, id: item.id, at: Date.now(), direction: 'in' });
      return sendJSON(res, { status: entry.status });
    }
    if (req.method === 'POST' && req.url === '/receipt') {
      const { id, status } = await readJSON(req);
      const item = this.find(peerId, id);
      if (item?.type !== 'file' || item.direction !== 'out' || !['complete', 'declined'].includes(status)) {
        return sendJSON(res, { error: '找不到这条传输记录。' }, 404);
      }
      if (!['complete', 'declined'].includes(item.status)) {
        item.status = status;
        delete item.error;
        this.save();
      }
      await this.releaseClipboardSource(item);
      return sendJSON(res, { ok: true });
    }
    if (req.method === 'GET' && req.url?.startsWith('/file/')) {
      const id = req.url.slice('/file/'.length);
      const item = ITEM.test(id) && this.find(peerId, id);
      if (item?.type !== 'file' || item.direction !== 'out' || !['sending', 'offered', 'failed'].includes(item.status)) {
        return sendJSON(res, { error: '找不到可接收的文件。' }, 404);
      }
      const handle = await fsp.open(item.source, 'r').catch(() => null);
      if (!handle) return sendJSON(res, { error: '发送方的原文件已移动或删除。' }, 410);
      try {
        const stat = await handle.stat();
        if (!stat.isFile() || stat.size !== item.size || stat.mtimeMs !== item.sourceTime) {
          return sendJSON(res, { error: '发送方的原文件已变更，请对方重新发送。' }, 409);
        }
        checkSize(item.size);
        await sendFile(handle, res, item.size);
      } finally {
        await handle.close();
      }
      return;
    }
    sendJSON(res, { error: '找不到请求。' }, 404);
  }
}

module.exports = { LanService };
