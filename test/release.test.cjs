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
  assert.deepEqual((await fs.readdir(outDir)).sort(), [mac, win, 'Xinglian-1.0.0-windows-setup.exe',
    'xinglian-1.0.0-x64.nsis.7z', 'notes.txt', 'win-unpacked', 'win-x64-unpacked'].sort());

  await pruneRelease({ outDir, artifactPaths: [path.join(outDir, win)] });
  assert.deepEqual((await fs.readdir(outDir)).sort(), [mac, win, 'notes.txt', 'win-x64-unpacked'].sort());
});
