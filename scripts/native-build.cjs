const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { version, build } = require('../package.json');
const { publish } = require('./publish.cjs');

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
const dir = path.resolve(process.env.XINGLIAN_OUTPUT || 'release/native');
const bundle = path.resolve('src-tauri/target', target || '', 'release/bundle');
const crate = fs.readFileSync('src-tauri/Cargo.toml', 'utf8').match(/^version = "([^"]+)"/m);
if (crate?.[1] !== version) throw new Error('Cargo.toml 与 package.json 版本不一致');
const name = `Xinglian-${version}-${windows ? 'windows' : 'mac'}-${arch}.${windows ? 'exe' : 'dmg'}`;

async function macInstaller(stage, output) {
  const appPath = path.join(stage, '星联.app');
  run('ditto', [path.join(bundle, 'macos', '星联.app'), appPath]);
  if (!process.env.APPLE_SIGNING_IDENTITY) run('codesign', ['--force', '--sign', '-', appPath]);
  run('codesign', ['--verify', '--strict', appPath]);
  run('lipo', ['-verify_arch', arch === 'x64' ? 'x86_64' : arch, path.join(appPath, 'Contents/MacOS/xinglian')]);
  // Use the project's existing electron-builder DMG toolchain for both runtimes.
  const { customizeDmg } = require('dmg-builder/out/dmgUtil');
  const temp = suffix => path.join(stage, 'settings' + suffix);
  await customizeDmg({
    appPath, artifactPath: output, volumeName: '星联',
    specification: { ...build.dmg, background: path.resolve(build.dmg.background), format: 'UDZO' },
    packager: {
      getResource: file => path.resolve(file), getTempFile: temp, packagerOptions: {},
      info: { getWorkspaceRoot: () => process.cwd(), tempDirManager: { getTempFile: ({ suffix }) => temp(suffix) } },
    },
  });
  run('hdiutil', ['verify', output]);
}

function windowsInstaller(output) {
  const script = fs.readFileSync(path.join(bundle, '..', 'nsis', arch, 'installer.nsi'), 'utf8');
  if (script.includes('{{') || /RmShutdown|RmForceShutdown/.test(script) ||
      !script.includes('VersionCompare') || !script.includes('!insertmacro RequireClosed')) {
    throw new Error('NSIS 模板未展开或升级保护缺失');
  }
  const nsis = path.join(bundle, 'nsis', `星联_${version}_${arch}-setup.exe`);
  const exe = fs.readFileSync(path.join(bundle, '..', 'xinglian.exe'));
  const machine = exe.readUInt16LE(exe.readUInt32LE(60) + 4);
  if (machine !== (arch === 'x64' ? 0x8664 : 0xaa64)) throw new Error('主程序架构不匹配');
  const bytes = fs.readFileSync(nsis);
  if (bytes.toString('ascii', 0, 2) !== 'MZ' || !bytes.includes('NullsoftInst') ||
      !bytes.includes(Buffer.from('星联', 'utf16le')) || !bytes.includes(Buffer.from(version, 'utf16le'))) {
    throw new Error('NSIS 安装包校验失败');
  }
  fs.copyFileSync(nsis, output);
}

async function main() {
  run(process.execPath, [require.resolve('@tauri-apps/cli/tauri.js'), 'build', '--ci',
    '--bundles', windows ? 'nsis' : 'app', ...(target ? ['--target', target] : []), '--', '--locked']);
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'xinglian-build-'));
  try {
    const output = path.join(stage, name);
    if (windows) windowsInstaller(output);
    else await macInstaller(stage, output);
    console.log('内测包（未核验发行签名）', publish(output, dir));
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
