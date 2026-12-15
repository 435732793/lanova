const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { LanService } = require('../src/service.cjs');

test('delivery history is bounded, session-only and omits payloads', async t => {
  const dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'xinglian-trace-'));
  t.after(() => fs.rm(dataDir, { recursive: true, force: true }));
  const service = new LanService({ dataDir, discovery: false });
  for (let i = 0; i < 34; i++) {
    await service.deliver(String(i), { id: String(i), type: 'text', text: 'private' });
  }
  const { deliveries } = service.snapshot();
  assert.equal(deliveries.length, 32);
  assert.equal(deliveries.at(-1).peerId, '2');
  assert.doesNotMatch(JSON.stringify(deliveries), /private/);
  assert.deepEqual(new LanService({ dataDir, discovery: false }).snapshot().deliveries, []);
  assert.doesNotMatch(await fs.readFile(path.join(dataDir, 'state.json'), 'utf8'), /deliveries/);
});
