const { execFile } = require('node:child_process');
const dgram = require('node:dgram');
const { isIPv4 } = require('node:net');
const { networkInterfaces } = require('node:os');
const { promisify } = require('node:util');
const { isLocal } = require('./protocol.cjs');

const run = promisify(execFile);
const MAX_HOPS = 8;

function parseHops(output) {
  const hops = [];
  for (const line of output.split(/\r?\n/)) {
    const row = line.match(/^\s*(\d+)\s+(.*)$/);
    if (!row || Number(row[1]) < 1 || Number(row[1]) > MAX_HOPS) continue;
    const ip = (row[2].match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g) || []).find(isIPv4) || null;
    const latency = ip && row[2].match(/(?:<\s*)?\d+(?:[.,]\d+)?\s*ms\b/i)?.[0];
    hops.push({ number: Number(row[1]), ip, latency: latency || null });
  }
  return hops;
}

function sourceAddress(peer) {
  return new Promise(resolve => {
    const socket = dgram.createSocket('udp4');
    function finish(address) {
      socket.close();
      resolve(address === '0.0.0.0' ? null : address);
    }
    socket.once('error', () => finish(null));
    socket.connect(peer.port, peer.ip, error => finish(error ? null : socket.address().address));
  });
}

async function traceroute(ip) {
  const windows = process.platform === 'win32';
  const executable = windows ? 'tracert.exe' : process.platform === 'darwin' ? '/usr/sbin/traceroute' : 'traceroute';
  const args = windows ? ['-d', '-h', String(MAX_HOPS), '-w', '400', ip] : ['-n', '-m', String(MAX_HOPS), '-q', '1', '-w', '1', ip];
  try {
    const { stdout } = await run(executable, args, { timeout: 12000, maxBuffer: 65536, windowsHide: true });
    return { hops: parseHops(stdout), available: true };
  } catch (error) {
    const hops = parseHops(error.stdout || '');
    return { hops, available: hops.length > 0 };
  }
}

async function inspectRoute(peer, ping) {
  if (!isLocal(peer.ip)) return { available: false, outsideLan: true, hops: [] };
  const [source, trace, latency] = await Promise.all([
    sourceAddress(peer), traceroute(peer.ip), ping().catch(() => null),
  ]);
  const adapter = Object.entries(networkInterfaces()).find(([, addresses]) => addresses.some(address => address.address === source))?.[0];
  return { ...trace, source, adapter, latency, destination: peer.ip };
}

module.exports = { inspectRoute, parseHops };
