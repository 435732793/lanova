const assert = require('node:assert/strict');
const { test } = require('node:test');
const { randomBytes } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { LanService } = require('../src/service.cjs');
const { request } = require('../src/transport.cjs');
const { interfaces, fileNameOf } = require('../src/protocol.cjs');
const received = require('../src/received.cjs');

const root = () => fs.mkdtemp(path.join(os.tmpdir(), 'xinglian-test-'));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function makePeer(directory, name, options) {
  const peer = new LanService({ dataDir: path.join(directory, name), downloadDir: path.join(directory, `${name}-downloads`), port: 0, deviceName: name, ...options });
  await peer.start();
  return peer;
}

test('discovers peers using the production UDP discovery path', async t => {
  if (interfaces().length === 0) return t.skip('No LAN interface');
  const directory = await root();
  let mac;
  let win;
  t.after(async () => {
    await Promise.all([mac?.stop(), win?.stop()]);
    await fs.rm(directory, { recursive: true, force: true });
  });
  const discoveryPort = 49000 + (process.pid % 1000);
  mac = await makePeer(directory, '设备甲', { discoveryPort });
  win = await makePeer(directory, '设备乙', { discoveryPort });
  for (let index = 0; index < 40 && (!mac.online(win.id) || !win.online(mac.id)); index += 1) {
    mac.discovery.announce(true);
    win.discovery.announce(true);
    await wait(150);
  }
  assert.equal(mac.snapshot().peers.find(peer => peer.id === win.id)?.online, true);
  assert.equal(win.snapshot().peers.find(peer => peer.id === mac.id)?.online, true);
});

test('manual connection, two-way messages, save collision, declining, retry and persistence', async t => {
  const directory = await root();
  let mac;
  let win;
  t.after(async () => {
    await Promise.all([mac?.stop(), win?.stop()]);
    await fs.rm(directory, { recursive: true, force: true });
  });
  const options = { host: '127.0.0.1', discovery: false };
  mac = await makePeer(directory, 'Mac', options);
  win = await makePeer(directory, 'Windows', options);
  const winId = win.id;
  await assert.rejects(request(mac.identity, { id: 'a'.repeat(64), ip: '127.0.0.1', port: win.port }, '/connect', mac.profile()), /身份/);
  assert.equal(win.snapshot().peers.length, 0);
  assert.equal(await mac.add(`127.0.0.1:${win.port}`), winId);
  assert.equal(win.snapshot().peers[0].id, mac.id);
  await Promise.all([mac.sendText(winId, '你好，世界！\n👋'), win.sendText(mac.id, '收到')]);
  assert.equal(win.thread(mac.id).find(item => item.direction === 'in').text, '你好，世界！\n👋');
  assert.equal(mac.thread(winId).find(item => item.direction === 'in').text, '收到');

  const [trace] = mac.snapshot().deliveries;
  assert.equal(trace.destination, `127.0.0.1:${win.port}`);
  assert.equal(trace.source, '127.0.0.1');
  assert.match(trace.protocol, /^TLS/);
  assert.ok(trace.tcp <= trace.tls && trace.tls <= trace.sent && trace.sent <= trace.ack);
  assert.ok(trace.bytes > 0);
  assert.doesNotMatch(JSON.stringify(trace), /你好/);

  const source = path.join(directory, '会议纪要 📎.bin');
  const contents = randomBytes(8 * 1024 * 1024);
  await fs.writeFile(source, contents);
  const downloads = win.data.settings.downloadDir;
  await fs.mkdir(downloads);
  await fs.writeFile(path.join(downloads, path.basename(source)), '已有文件');
  await mac.offerFiles(winId, [source]);
  const file = win.thread(mac.id).at(-1);
  assert.equal(file.status, 'offered');
  assert.equal((await fs.readdir(downloads)).length, 1);
  await win.accept(mac.id, file.id);
  assert.equal(file.status, 'complete');
  assert.equal(mac.find(winId, file.id).status, 'complete');
  assert.deepEqual(await fs.readFile(file.savedPath), contents);
  assert.equal(await fs.readFile(path.join(downloads, path.basename(source)), 'utf8'), '已有文件');
  assert.equal(path.basename(file.savedPath), '会议纪要 📎 (1).bin');

  const emptyFile = path.join(directory, 'empty.txt');
  await fs.writeFile(emptyFile, '');
  await mac.offerFiles(winId, [emptyFile, emptyFile]);
  const [empty, declined] = win.thread(mac.id).slice(-2);
  const saveAs = path.join(directory, '另存为');
  await win.accept(mac.id, empty.id, saveAs);
  assert.equal((await fs.stat(empty.savedPath)).size, 0);
  await win.decline(mac.id, declined.id);
  assert.equal(mac.find(winId, declined.id).status, 'declined');

  await win.stop();
  await mac.sendText(winId, '重连后发送');
  const failed = mac.thread(winId).at(-1);
  assert.equal(failed.status, 'failed');
  assert.ok(mac.snapshot().deliveries[0].failed >= 0);
  assert.equal(mac.snapshot().deliveries[0].ack, undefined);
  win = await makePeer(directory, 'Windows', options);
  assert.equal(win.id, winId);
  assert.equal(win.find(mac.id, file.id).savedPath, file.savedPath);
  await mac.add(`127.0.0.1:${win.port}`);
  await mac.retry(winId, failed.id);
  assert.equal(failed.status, 'sent');
  assert.equal(win.thread(mac.id).filter(item => item.id === failed.id).length, 1);

  const saved = received.list(win.data.threads);
  assert.equal(saved.length, 2);
  const collision = saved.find(entry => entry.id === file.id);
  const zeroBytes = saved.find(entry => entry.id === empty.id);
  assert.equal(collision.name, '会议纪要 📎 (1).bin');
  assert.equal(collision.size, contents.length);
  assert.equal(path.dirname(zeroBytes.path), saveAs);
  assert.equal(received.locate(win.find(mac.id, file.id)), file.savedPath);
  assert.deepEqual(received.clear(win, [zeroBytes]), { removed: 1, bytes: 0, skipped: 0 });
  assert.equal(win.find(mac.id, empty.id).fileRemoved, true);
  await assert.rejects(fs.access(zeroBytes.path), { code: 'ENOENT' });
  await fs.writeFile(collision.path, '后来放入的文件');
  assert.deepEqual(received.clear(win, [collision]), { removed: 0, bytes: 0, skipped: 1 });
  assert.equal(await fs.readFile(collision.path, 'utf8'), '后来放入的文件');
  assert.equal(await fs.readFile(path.join(downloads, path.basename(source)), 'utf8'), '已有文件');
  assert.equal(fileNameOf('../CON.txt'), '.._CON.txt');
  assert.equal(fileNameOf('CON.txt'), '_CON.txt');
});

test('long pasted text is sent as a file and can be copied intact after receipt', async t => {
  const directory = await root();
  const options = { host: '127.0.0.1', discovery: false };
  let sender = await makePeer(directory, 'sender', options);
  const receiver = await makePeer(directory, 'receiver', options);
  t.after(async () => {
    await Promise.all([sender.stop(), receiver.stop()]);
    await fs.rm(directory, { recursive: true, force: true });
  });

  await sender.add(`127.0.0.1:${receiver.port}`);
  const text = '  中文🙂\r\n\t{"code": "<原文>"}\n'.repeat(800) + '  结尾  ';
  await sender.sendClipboard(receiver.id, text, []);
  const [outgoing] = sender.thread(receiver.id);
  for (let attempt = 0; attempt < 100 && outgoing.status === 'sending'; attempt += 1) await wait(20);
  assert.equal(outgoing.status, 'offered');
  const incoming = receiver.find(sender.id, outgoing.id);
  assert.equal(incoming.name, '长消息.txt');
  assert.equal(incoming.textAttachment, true);
  assert.equal(incoming.text, undefined);
  await assert.rejects(receiver.messageText(sender.id, incoming.id), /先接收/);

  await receiver.accept(sender.id, incoming.id);
  assert.equal(await fs.readFile(incoming.savedPath, 'utf8'), text);
  assert.equal(await receiver.messageText(sender.id, incoming.id), text);
  assert.equal(outgoing.status, 'complete');
  await sender.stop();
  sender = await makePeer(directory, 'sender', options);
  assert.equal(await sender.messageText(receiver.id, outgoing.id), text);

  await sender.add(`127.0.0.1:${receiver.port}`);
  const shortText = '  正常聊天🙂\n  ';
  await sender.sendText(receiver.id, shortText);
  assert.equal(await receiver.messageText(sender.id, receiver.thread(sender.id).at(-1).id), shortText);

  const manyLines = '短行\n'.repeat(41);
  await sender.sendText(receiver.id, manyLines);
  const lineAttachment = receiver.thread(sender.id).at(-1);
  assert.equal(lineAttachment.textAttachment, true);
  assert.equal(await sender.messageText(receiver.id, lineAttachment.id), manyLines);

  await assert.rejects(sender.sendClipboard(receiver.id, 'x'.repeat(8 * 1024 * 1024 + 1), []), /超过 8 MB/);
  assert.equal(sender.thread(receiver.id).length, 3);
  assert.equal(receiver.thread(sender.id).length, 3);
});

test('clipboard images survive a restart and copied originals remain untouched', async t => {
  const directory = await root();
  const options = { host: '127.0.0.1', discovery: false };
  let sender = await makePeer(directory, 'sender', options);
  const receiver = await makePeer(directory, 'receiver', options);
  t.after(async () => {
    await Promise.all([sender.stop(), receiver.stop()]);
    await fs.rm(directory, { recursive: true, force: true });
  });

  await sender.add(`127.0.0.1:${receiver.port}`);
  const original = path.join(directory, '原件.txt');
  const image = randomBytes(4096);
  await fs.writeFile(original, '原件保留');
  await sender.sendClipboard(receiver.id, '说明文字', [
    { name: '截图.png', data: image }, { path: original },
  ]);
  const [text, screenshot, copied] = sender.thread(receiver.id);
  for (let attempt = 0; attempt < 100 && copied.status === 'sending'; attempt += 1) await wait(20);
  assert.equal(copied.status, 'offered');
  assert.equal(receiver.find(sender.id, text.id).text, '说明文字');
  assert.equal(receiver.find(sender.id, screenshot.id).name, '截图.png');
  const stored = screenshot.source;

  await sender.stop();
  sender = await makePeer(directory, 'sender', options);
  await receiver.add(`127.0.0.1:${sender.port}`);
  await receiver.accept(sender.id, screenshot.id);
  assert.deepEqual(await fs.readFile(receiver.find(sender.id, screenshot.id).savedPath), image);
  await assert.rejects(fs.stat(stored), { code: 'ENOENT' });
  await receiver.decline(sender.id, copied.id);
  assert.equal(await fs.readFile(original, 'utf8'), '原件保留');
});

test('clipboard chunks round-trip above 64 MB and file limits include exactly 5 GB', async t => {
  const directory = await root();
  const options = { host: '127.0.0.1', discovery: false };
  const sender = await makePeer(directory, 'sender', options);
  const receiver = await makePeer(directory, 'receiver', options);
  t.after(async () => {
    await Promise.all([sender.stop(), receiver.stop()]);
    await fs.rm(directory, { recursive: true, force: true });
  });
  await sender.add(`127.0.0.1:${receiver.port}`);
  const limit = 5 * 1024 ** 3;
  await assert.rejects(sender.beginClipboard('bad', limit + 1), /5 GB/);
  const cancelled = await sender.beginClipboard('cancel', limit);
  await assert.rejects(sender.writeClipboard(cancelled, 1, Buffer.from('x')), /位置/);
  await assert.rejects(sender.queueClipboard(receiver.id, '', [{ upload: cancelled }]), /不完整/);
  await sender.abortClipboard([cancelled]);
  assert.deepEqual(await fs.readdir(sender.clipboardDir), []);

  const size = Math.round(68.4 * 1024 ** 2);
  const upload = await sender.beginClipboard('测试.dmg', size);
  const chunk = randomBytes(2 * 1024 ** 2);
  for (let offset = 0; offset < size; offset += chunk.length) {
    await sender.writeClipboard(upload, offset, chunk.subarray(0, size - offset));
  }
  const items = await sender.queueClipboard(receiver.id, '', [{ upload }]);
  await sender.deliverClipboard(receiver.id, items);
  await receiver.accept(sender.id, upload);
  const saved = receiver.find(sender.id, upload);
  assert.equal(saved.status, 'complete', saved.error);
  const handle = await fs.open(saved.savedPath);
  try {
    assert.equal((await handle.stat()).size, size);
    const buffer = Buffer.alloc(chunk.length);
    for (let offset = 0; offset < size; offset += chunk.length) {
      const length = Math.min(chunk.length, size - offset);
      assert.equal((await handle.read(buffer, 0, length, offset)).bytesRead, length);
      assert.ok(buffer.subarray(0, length).equals(chunk.subarray(0, length)));
    }
  } finally { await handle.close(); }
  assert.deepEqual(await fs.readdir(sender.clipboardDir), []);
});
