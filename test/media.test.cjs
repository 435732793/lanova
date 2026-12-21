const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { previewChunk } = require('../src/media.cjs');
const { version } = require('../src/received.cjs');

test('preview reads bounded chunks of a recorded local file and rejects stale or unavailable items', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'xl-preview-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const source = path.join(dir, 'video.MP4');
  const chunk = 1024 * 1024;
  await fs.writeFile(source, Buffer.alloc(chunk + 1, 42));
  const stat = await fs.stat(source);
  const item = { type: 'file', name: 'video.MP4', direction: 'out', source, sourceTime: stat.mtimeMs, size: stat.size };
  assert.equal(Buffer.from(await previewChunk(item, 0), 'base64').length, chunk);
  const received = { ...item, direction: 'in', status: 'complete', savedPath: source, savedVersion: version(stat) };
  assert.equal(await previewChunk(received, chunk), 'Kg==');
  for (const offset of [-1, 1.5, stat.size]) await assert.rejects(previewChunk(item, offset));
  for (const patch of [{ name: 'x.html' }, { sourceTime: 0 }, { size: 67108865 }, { direction: 'in', status: 'offered' }]) {
    await assert.rejects(previewChunk({ ...item, ...patch }, 0));
  }
  await fs.appendFile(source, 'x');
  await assert.rejects(previewChunk(received, 0));
});
