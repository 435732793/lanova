const assert = require('node:assert/strict');
const { test } = require('node:test');
const { groupDevices } = require('../src/devices.cjs');
const { parseHops } = require('../src/topology.cjs');

test('device grouping joins legacy duplicate macOS records and prefers the live endpoint', () => {
  const legacy = { name: 'MacBook-Pro', platform: 'darwin', ip: '192.168.3.1', online: false };
  const historical = [{ ...legacy, id: 'old-a' }, { ...legacy, id: 'old-b' }];
  assert.equal(groupDevices(historical).length, 1);
  const active = { ...legacy, id: 'connected', deviceKey: 'device-a', online: true, verified: true };
  const afterIpChange = { ...active, id: 'other-address', ip: '192.168.3.42', online: false };
  const distinct = { ...legacy, id: 'distinct', deviceKey: 'device-b', ip: '192.168.3.5' };
  const devices = groupDevices([...historical, active, afterIpChange, distinct]);
  assert.deepEqual(devices.map(peer => peer.id), ['connected', 'distinct']);
  assert.deepEqual(new Set(devices[0].ids), new Set(['old-a', 'old-b', 'connected', 'other-address']));
});

test('topology parser keeps real IPv4 hops and unanswered probes on macOS and Windows', () => {
  assert.deepEqual(parseHops('traceroute to 192.168.3.24, 8 hops max\n 1  192.168.3.1  0.402 ms\n 2  *\n 3  192.168.3.24  1.120 ms'), [
    { number: 1, ip: '192.168.3.1', latency: '0.402 ms' }, { number: 2, ip: null, latency: null },
    { number: 3, ip: '192.168.3.24', latency: '1.120 ms' },
  ]);
  assert.deepEqual(parseHops('Tracing route to 192.168.3.24\n\r\n  1   <1 ms    <1 ms    <1 ms  192.168.3.24\r\nTrace complete.'), [
    { number: 1, ip: '192.168.3.24', latency: '<1 ms' },
  ]);
});

test('local interface history is filtered without losing conversations or merging unrelated machines', () => {
  const old = { name: 'Mac', platform: 'darwin', ip: '192.168.3.1', online: false };
  const local = ['a', 'b', 'c', 'd', 'e'].map(id => ({ ...old, id }));
  const records = [...local, { ...old, id: 'real', ip: '192.168.0.104', online: true },
    { ...old, id: 'other', ip: '192.168.0.105' }];
  const options = { addresses: ['192.168.3.1:45832', '192.168.2.1:45832'] };
  assert.deepEqual(groupDevices(records, options).map(p => p.id), ['real', 'other']);
  const history = groupDevices(records, { ...options, threads: { b: [{}], c: [{}] } });
  assert.deepEqual(history[0].ids, ['b', 'c']);
  assert.equal(records.length, 7);
});
