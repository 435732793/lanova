const dgram = require('node:dgram');
const { PORT, GROUP, MAGIC, broadcastAddresses, interfaces, isLocal, validateProfile } = require('./protocol.cjs');

class Discovery {
  constructor({ port = PORT, profile, onPeer, onStatus }) {
    this.port = port;
    this.profile = profile;
    this.onPeer = onPeer;
    this.onStatus = onStatus;
    this.memberships = new Set();
  }

  async start() {
    const socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    this.socket = socket;
    socket.on('message', (bytes, source) => {
      if (bytes.length > 2048 || !isLocal(source.address)) return;
      let packet;
      try { packet = JSON.parse(bytes); } catch { return; }
      if (packet?.magic !== MAGIC || !validateProfile(packet.profile) || packet.profile.id === this.profile().id) return;
      this.onPeer(packet.profile, source.address);
      if (packet.query === true) this.send(false, source.address, source.port);
    });
    await new Promise(resolve => {
      socket.on('error', () => {
        this.onStatus('limited');
        resolve();
      });
      socket.bind(this.port, () => {
        this.bound = true;
        try {
          socket.setBroadcast(true);
          socket.setMulticastTTL(1);
        } catch {
          this.onStatus('limited');
        }
        this.announce(true);
        this.timer = setInterval(() => this.announce(), 5500);
        resolve();
      });
    });
  }

  announce(query = false) {
    if (!this.bound) return;
    const active = new Set(interfaces().map(({ address }) => address));
    for (const address of this.memberships) {
      if (active.has(address)) continue;
      try { this.socket.dropMembership(GROUP, address); } catch {}
      this.memberships.delete(address);
    }
    for (const address of active) {
      if (!this.memberships.has(address)) {
        try {
          this.socket.addMembership(GROUP, address);
          this.memberships.add(address);
        } catch {}
      }
      try {
        this.socket.setMulticastInterface(address);
        this.send(query, GROUP, this.port);
      } catch {}
    }
    for (const address of broadcastAddresses()) this.send(query, address, this.port);
  }

  send(query, address, port) {
    const bytes = Buffer.from(JSON.stringify({ magic: MAGIC, profile: this.profile(), query }));
    this.socket.send(bytes, port, address, () => {});
  }

  close() {
    clearInterval(this.timer);
    try { this.socket?.close(); } catch {}
  }
}

module.exports = { Discovery };
