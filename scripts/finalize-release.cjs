const { execFile } = require('node:child_process');
const path = require('node:path');
const { promisify } = require('node:util');
const pruneRelease = require('./prune-release.cjs');

const run = promisify(execFile);
const finderIcons = `
ObjC.import('AppKit');
function run(args) {
  const icon = $.NSImage.alloc.initWithContentsOfFile(args[0]);
  for (const file of args.slice(1)) {
    if (!$.NSWorkspace.sharedWorkspace.setIconForFileOptions(icon, file, 0)) {
      throw Error('无法设置 Finder 图标: ' + file);
    }
  }
}`;

module.exports = async function finalizeRelease(result) {
  const installers = result.artifactPaths.filter(file => ['.dmg', '.exe'].includes(path.extname(file).toLowerCase()));
  if (process.platform === 'darwin' && installers.length) {
    const icon = path.join(__dirname, '..', 'assets', 'icon.icns');
    await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', finderIcons, icon, ...installers], { timeout: 15000 });
    console.log(`已为 ${installers.length} 个安装文件设置 Finder 图标。`);
  }
  return pruneRelease(result);
};
