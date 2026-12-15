const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { version } = require('../package.json');

const run = (command, args) => execFileSync(command, args, { stdio: 'inherit' });
const requested = process.argv[2];
if (requested === 'mac' && process.platform !== 'darwin') throw new Error('macOS 打包需要 Mac');
const target = requested === 'win' && process.platform !== 'win32'
  ? 'x86_64-pc-windows-gnu'
  : ['win', 'mac'].includes(requested) ? undefined : requested;
if (target && !/^(x86_64|aarch64)-(apple-darwin|pc-windows-(gnu|msvc))$/.test(target)) {
  throw new Error('请指定有效的 macOS 或 Windows Rust 编译目标');
}
const windows = target ? target.includes('windows') : process.platform === 'win32';
const arch = target ? target.startsWith('aarch64') ? 'arm64' : 'x64' : process.arch;
const dir = path.resolve('release/native');
const bundle = path.resolve('src-tauri/target', target || '', 'release/bundle');
fs.mkdirSync(dir, { recursive: true });
run(process.execPath, [require.resolve('@tauri-apps/cli/tauri.js'), 'build', '--ci',
  '--bundles', windows ? 'nsis' : 'app', ...(target ? ['--target', target] : [])]);
const output = path.join(dir, `Xinglian-${version}-${windows ? 'windows' : 'mac'}-${arch}.${windows ? 'exe' : 'dmg'}`);
if (windows) {
  const nsis = path.join(bundle, 'nsis');
  const installer = fs.readdirSync(nsis).find(name => name.endsWith(`_${version}_${arch}-setup.exe`));
  if (!installer) throw new Error('未找到当前版本 NSIS 安装程序');
  fs.copyFileSync(path.join(nsis, installer), output);
} else {
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'xinglian-dmg-'));
  try {
    const app = path.join(stage, '星联.app');
    run('ditto', [path.join(bundle, 'macos', '星联.app'), app]);
    if (!process.env.APPLE_SIGNING_IDENTITY) run('codesign', ['--force', '--sign', '-', app]);
    run('codesign', ['--verify', '--strict', app]);
    fs.symlinkSync('/Applications', path.join(stage, 'Applications'));
    run('hdiutil', ['create', '-ov', '-volname', '星联', '-srcfolder', stage, '-format', 'UDZO', output]);
    run('hdiutil', ['verify', output]);
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}
console.log(output, (fs.statSync(output).size / 1048576).toFixed(2), 'MiB');
