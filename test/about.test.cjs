const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

function fixture(systemInfo) {
  const nodes = new Map();
  function element(id) {
    if (!nodes.has(id)) nodes.set(id, {
      focus() {}, setAttribute() {}, addEventListener() {}, querySelector: element,
      showModal() { this.open = true; },
    });
    return nodes.get(id);
  }
  const copied = [];
  const window = { xinglian: { systemInfo, copy: text => copied.push(text) } };
  const document = { querySelector: () => null, getElementById: element };
  vm.runInNewContext(fs.readFileSync(require.resolve('../src/ui/about.js'), 'utf8'), { window, document });
  return { window, copied, element };
}

const flush = () => new Promise(resolve => setImmediate(resolve));

test('about reads fresh native results, ignores late responses and only copies support fields', async () => {
  let calls = 0;
  let finish;
  const info = { product: '星联', version: '1.0.0', os: 'macOS', arch: 'arm64', location: '/private/confidential',
    processor: 'Private CPU', collected: 10000, memory: 32 * 1024 ** 3 };
  const { window, copied, element } = fixture(async () => {
    calls++;
    if (calls === 1) return new Promise(resolve => { finish = resolve; });
    return { ...info, cores: calls, total: 1024, available: 256 };
  });
  assert.equal(window.openAbout(), true);
  assert.equal(window.openAbout(), true);
  assert.equal(calls, 1);
  element('system-open').onclick();
  await flush();
  assert.equal(element('system-cores').textContent, 2);
  assert.match(element('system-disk').textContent, /75.0%/);
  await element('system-refresh').onclick();
  assert.equal(calls, 3);
  assert.equal(element('system-cores').textContent, 3);
  finish({ ...info, cores: 1 });
  await flush();
  assert.equal(element('system-cores').textContent, 3);
  element('about-back').onclick();
  assert.equal(element('about-page').hidden, false);
  await element('support-copy').onclick();
  assert.deepEqual(copied, ['星联 · 1.0.0 · macOS · arm64']);
  element('update-check').onclick();
  assert.match(element('about-status').textContent, /未配置/);
});

test('system page retries failed reads and degrades per field', async () => {
  let fail = true;
  const { window, element } = fixture(async () => {
    if (fail) throw new Error('offline');
    return { os: 'Windows', cores: 128 };
  });
  window.openAbout();
  element('system-open').onclick();
  await flush();
  assert.match(element('system-stamp').textContent, /读取失败/);
  assert.equal(element('system-refresh').disabled, false);
  fail = false;
  await element('system-refresh').onclick();
  assert.equal(element('system-cores').textContent, 128);
  assert.equal(element('system-memory').textContent, '暂不可用');
  assert.equal(element('disk-usage').hidden, true);
});
