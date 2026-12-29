const os = require('node:os');
const fs = require('node:fs/promises');
const path = require('node:path');
const run = require('node:util').promisify(require('node:child_process').execFile);

async function read(program, ...args) {
  try {
    const result = await run(program, args, { windowsHide: true, timeout: 10000 });
    return result.stdout.trim();
  } catch { return null; }
}

async function systemInfo(app) {
  const win = process.platform === 'win32';
  const root = win ? path.parse(process.env.SystemRoot).root : '/';
  const disk = await fs.statfs(root).catch(() => null);
  let info = {};
  if (win) {
    const ps = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const script = await fs.readFile(path.join(__dirname, 'system.ps1'), 'utf8');
    const result = await read(ps, '-NoProfile', '-NonInteractive', '-Command', script);
    try { info = JSON.parse(result) || {}; } catch { /* Keep the available OS fields. */ }
    info.os ||= 'Windows ' + os.release();
    info.memory ||= os.totalmem();
  } else {
    const sysctl = key => read('/usr/sbin/sysctl', '-n', key);
    const [systemBuild, model, arm, cores] = await Promise.all([
      read('/usr/bin/sw_vers', '-buildVersion'), sysctl('hw.model'), sysctl('hw.optional.arm64'), sysctl('hw.logicalcpu'),
    ]);
    info = { systemBuild, model, hardware: arm === '1' ? 'arm64' : os.machine(), cores: Number(cores),
      processor: os.cpus()[0]?.model, memory: os.totalmem(), os: 'macOS ' + process.getSystemVersion() };
  }
  return { ...info, product: app.getName(), version: app.getVersion(), arch: process.arch,
    location: process.execPath, runtime: 'Electron', collected: Date.now(),
    total: disk && disk.blocks * disk.bsize, available: disk && disk.bavail * disk.bsize };
}

module.exports = { systemInfo };
