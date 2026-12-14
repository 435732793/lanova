const { execFile } = require('node:child_process');
const { networkInterfaces } = require('node:os');
const { promisify } = require('node:util');
const { fingerprint } = require('./protocol.cjs');

const run = promisify(execFile);

async function machineKey() {
  let identifier;
  try {
    const options = { timeout: 2500, windowsHide: true };
    if (process.platform === 'darwin') {
      const { stdout } = await run('/usr/sbin/ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice'], options);
      identifier = stdout.match(/"IOPlatformUUID"\s*=\s*"([a-f0-9-]+)"/i)?.[1];
    } else if (process.platform === 'win32') {
      const { stdout } = await run('reg.exe', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid', '/reg:64'], options);
      identifier = stdout.match(/\bMachineGuid\s+REG_SZ\s+([a-f0-9-]+)/i)?.[1];
    }
  } catch {}
  if (!identifier) {
    const physical = Object.entries(networkInterfaces()).filter(([name]) => !/virtual|vpn|tunnel|wsl|vmware|hyper-v|docker|bridge|utun/i.test(name));
    identifier = physical.flatMap(([, addresses]) => addresses).map(address => address.mac)
      .filter(mac => mac && /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(mac) && mac !== '00:00:00:00:00:00').sort()[0];
  }
  return identifier && fingerprint(`xinglian-device/${process.platform}/${identifier.toLowerCase()}`);
}

function groupDevices(peers) {
  // Old clients only advertised a certificate, name and IP. Keep legacy matches local to that exact address.
  const legacyKey = peer => JSON.stringify([peer.platform, peer.name.normalize('NFC').toLowerCase(), peer.ip]);
  const known = new Map();
  for (const peer of peers) {
    if (!peer.deviceKey) continue;
    const key = legacyKey(peer);
    if (!known.has(key)) known.set(key, new Set());
    known.get(key).add(`${peer.platform}:${peer.deviceKey}`);
  }

  const groups = new Map();
  for (const peer of peers) {
    const legacy = legacyKey(peer);
    const matches = known.get(legacy);
    const group = peer.deviceKey ? `${peer.platform}:${peer.deviceKey}` : matches?.size === 1 ? [...matches][0] : legacy;
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group).push(peer);
  }

  return [...groups.values()].map(members => {
    members.sort((a, b) => Number(b.online) - Number(a.online) || Number(Boolean(b.verified)) - Number(Boolean(a.verified)) ||
      Number(Boolean(b.deviceKey)) - Number(Boolean(a.deviceKey)));
    return { ...members[0], ids: members.map(peer => peer.id) };
  });
}

module.exports = { machineKey, groupDevices };
