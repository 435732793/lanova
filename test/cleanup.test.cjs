const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const received = require('../src/received.cjs');

test('legacy records cannot authorize removing a same-size replacement', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xl-clean-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'report.txt');
  fs.writeFileSync(file, 'new');
  const item = { id: '1', direction: 'in', type: 'file', status: 'complete', at: 1, size: 3, savedPath: file };
  const data = { threads: { peer: [item] } };
  const request = { id: item.id, peerId: 'peer', version: received.version(fs.statSync(file)) };
  assert.deepEqual(received.list(data.threads), []);
  assert.equal(received.clear({ data, find: () => item, save() {} }, [request]).removed, 0);
  assert.equal(fs.readFileSync(file, 'utf8'), 'new');
});
