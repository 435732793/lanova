'use strict';

function groupDevices(records, { addresses = [], threads = {}, self = {} } = {}) {
  const local = new Set(addresses.map(address => address.split(':')[0]));
  // A reassigned local address must never hide an existing conversation.
  const peers = records.filter(peer => peer.id !== self.id &&
    (!local.has(peer.ip) || peer.online || threads[peer.id]?.length));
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

if (typeof module !== 'undefined') module.exports = { groupDevices };
