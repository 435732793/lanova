const fs = require('node:fs');
const path = require('node:path');

function readJSON(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

function writeJSON(file, value) {
  const temp = `${file}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(value), { mode: 0o600 });
  fs.renameSync(temp, file);
}

class Store {
  constructor(directory, defaults, makeIdentity) {
    fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
    const identityFile = path.join(directory, 'identity.json');
    this.identity = readJSON(identityFile, null);
    if (!this.identity) {
      this.identity = makeIdentity();
      writeJSON(identityFile, this.identity);
    }
    this.file = path.join(directory, 'state.json');
    this.data = readJSON(this.file, { settings: defaults, peers: {}, threads: {} });
    this.data.settings = { ...defaults, ...this.data.settings };
    for (const thread of Object.values(this.data.threads)) {
      for (const item of thread) {
        if (item.status === 'sending' || item.status === 'downloading') {
          item.status = 'failed';
          item.error = '上次操作在退出时中断。';
        }
      }
    }
  }

  save() {
    writeJSON(this.file, this.data);
  }
}

module.exports = { Store };
