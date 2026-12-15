// Loopback fixture for the Rust compatibility test. Never announce on the LAN.
const { LanService } = require('../src/service.cjs');
const path = require('node:path');
const fs = require('node:fs/promises');
const readline = require('node:readline');
async function main() {
  const dir = process.argv[2];
  const old = new LanService({dataDir: dir, downloadDir: dir, discovery: false, host: '127.0.0.1', port: 0});
  await old.start();
  console.log(old.port);
  for await (const peer of readline.createInterface({input:process.stdin})) {
    const items = old.thread(peer);
    const text = items.find(x => x.type === 'text');
    const file = items.find(x => x.type === 'file');
    if (text?.text !== '轻量版' || !file) throw Error('missing messages');
    await old.accept(peer, file.id);
    if (file.status !== 'complete') throw Error(file.error);
    await old.sendText(peer, '旧版');
    await old.offerFiles(peer, [file.savedPath]);
    console.log('ready');
  }
  await old.stop();
}
main().catch(e => { console.error(e); process.exit(1); });
