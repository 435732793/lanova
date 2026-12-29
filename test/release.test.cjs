const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const pruneRelease = require('../scripts/prune-release.cjs');

test('release cleanup keeps new installers, unrelated files and the other platform', async t => {
  const outDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xinglian-release-test-'));
  t.after(() => fs.rm(outDir, { recursive: true, force: true }));
  const mac = 'Xinglian-2.0.0-mac-arm64.dmg';
  const win = 'Xinglian-2.0.0-windows-setup.exe';
  const files = [mac, win, 'Xinglian-1.0.0-mac-x64.dmg', `${mac}.blockmap`,
    'Xinglian-1.0.0-windows-setup.exe', 'xinglian-1.0.0-x64.nsis.7z', 'notes.txt',
    'mac-arm64/星联.app/Contents/Resources/app.asar', 'win-unpacked/resources/app.asar',
    'win-unpacked/星联.exe', 'win-x64-unpacked/manual.txt'];
  for (const name of files) {
    const file = path.join(outDir, name);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, 'fixture');
  }

  await pruneRelease({ outDir, artifactPaths: [] });
  await fs.access(path.join(outDir, 'Xinglian-1.0.0-mac-x64.dmg'));
  await pruneRelease({ outDir, artifactPaths: [path.join(outDir, mac)] });
  assert.deepEqual((await fs.readdir(outDir)).sort(), [mac, win, 'Xinglian-1.0.0-mac-x64.dmg', 'Xinglian-1.0.0-windows-setup.exe',
    'xinglian-1.0.0-x64.nsis.7z', 'notes.txt', 'win-unpacked', 'win-x64-unpacked'].sort());

  await pruneRelease({ outDir, artifactPaths: [path.join(outDir, win)] });
  assert.deepEqual((await fs.readdir(outDir)).sort(), [mac, win, 'Xinglian-1.0.0-mac-x64.dmg', 'notes.txt', 'win-x64-unpacked'].sort());
});

test('rebuilding an older version preserves higher, equal, other architectures and nonstandard names', async t => {
  const outDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xl-prune-'));
  t.after(() => fs.rm(outDir, { recursive: true, force: true }));
  const keep = ['1.10.0-mac-arm64', '2.0.0-mac-arm64', '1.9.9-mac-x64', '1.0.0-beta-mac-arm64',
    '1.10.0-mac-x64', '1.0.0-backup-mac-arm64'].map(s => 'Xinglian-' + s + '.dmg');
  for (const name of [...keep, 'Xinglian-1.9.9-mac-arm64.dmg']) await fs.writeFile(path.join(outDir, name), 'fixture');
  await pruneRelease({ outDir, artifactPaths: [path.join(outDir, keep[0])] });
  assert.deepEqual((await fs.readdir(outDir)).sort(), keep.sort());
});

test('native publishing rolls back failed manifest commits, verifies hashes and preserves other builds', async t => {
  const sync = require('node:fs');
  const { publish, verify } = require('../scripts/publish.cjs');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), '星联 发布-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const out = path.join(dir, 'out');
  const name = 'Xinglian-1.10.0-mac-arm64.dmg';
  const old = 'Xinglian-1.9.9-mac-arm64.dmg';
  const keep = ['Xinglian-1.0.0-windows-x64.exe', 'Xinglian-2.0.0-mac-arm64.dmg', 'Xinglian-1.0.0-mac-x64.dmg'];
  for (const file of [...keep, name, old]) {
    await fs.writeFile(path.join(dir, file), file);
    publish(path.join(dir, file), out);
  }
  await fs.writeFile(path.join(dir, name), 'replacement');
  const rename = sync.renameSync;
  const mock = t.mock.method(sync, 'renameSync', (src, dst) => {
    if (dst === path.join(out, 'SHA256SUMS.txt')) throw new Error('simulated full disk');
    rename(src, dst);
  });
  assert.throws(() => publish(path.join(dir, name), out), /full disk/);
  mock.mock.restore();
  verify(out, [...keep, name, old]);
  assert.equal(await fs.readFile(path.join(out, name), 'utf8'), name);
  publish(path.join(dir, name), out);
  verify(out, [...keep, name]);
  assert.equal(await fs.readFile(path.join(out, name), 'utf8'), 'replacement');
  assert.deepEqual((await fs.readdir(out)).sort(), [...keep, name, 'SHA256SUMS.txt'].sort());
  await fs.writeFile(path.join(out, name), 'changed');
  assert.throws(() => verify(out, [name]), /校验失败/);
});
