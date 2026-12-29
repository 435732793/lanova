const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');

const limit = 5 * 1024 ** 3;
const chunkSize = 2 * 1024 ** 2;

for (const target of ['tauri', 'electron']) {
  test(`${target} streams pasted files independently, rejects oversized files and aborts failed reads`, async () => {
    const actions = [];
    let offset = 0;
    function invoke(op, ...args) {
      if (op === 'chunk') {
        const [id, start, data] = args;
        assert.equal(id, 'upload');
        assert.equal(start, offset);
        assert.ok(data.byteLength <= chunkSize);
        offset += data.byteLength;
        return;
      }
      actions.push(op);
      if (op === 'begin') {
        offset = 0;
        return 'upload';
      }
    }
    let api;
    if (target === 'tauri') {
      const core = {
        async invoke(command, payload, options) {
          if (command === 'clipboard_chunk') {
            return invoke('chunk', options.headers['x-upload'], Number(options.headers['x-offset']), payload);
          }
          return invoke(payload.op.replace('Clipboard', ''), ...payload.args);
        },
      };
      const window = { __TAURI__: { core } };
      vm.runInNewContext(readFileSync(require.resolve('../src-tauri/bridge.js'), 'utf8'), { window });
      api = window.xinglian;
    } else {
      const electron = {
        contextBridge: { exposeInMainWorld(_, value) { api = value; } },
        webUtils: { getPathForFile: () => '' },
        ipcRenderer: {
          async invoke(channel, ...args) {
            const op = channel.replace('xl:', '').replace('-clipboard', '').replace('clipboard-', '');
            return { value: invoke(op, ...args) };
          },
        },
      };
      vm.runInNewContext(readFileSync(require.resolve('../src/preload.cjs'), 'utf8'), { require: () => electron });
    }
    // Reuse a single buffer so the boundary test doesn't allocate a 5 GiB file.
    const buffer = new ArrayBuffer(chunkSize);
    const file = {
      name: 'fixture.bin', size: limit,
      slice(start, end) {
        assert.equal(start, offset);
        assert.equal(end - start, chunkSize);
        return { arrayBuffer: async () => buffer };
      },
    };
    await assert.rejects(api.sendClipboard('peer', '', [{ ...file, size: limit + 1 }]), /5 GB/);
    assert.deepEqual(actions, []);
    await api.sendClipboard('peer', '', [{ ...file, size: chunkSize }, file]);
    assert.equal(offset, limit);
    assert.deepEqual(actions, ['begin', 'begin', 'send']);
    const broken = { ...file, slice() { throw new Error('读取失败'); } };
    await assert.rejects(api.sendClipboard('peer', '草稿', [broken]), /读取失败/);
    assert.deepEqual(actions.slice(-2), ['begin', 'abort']);
  });
}
