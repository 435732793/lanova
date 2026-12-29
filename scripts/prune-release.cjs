const fs = require('node:fs/promises');
const path = require('node:path');
const { olderInstaller } = require('./installers.cjs');

const version = String.raw`\d+\.\d+\.\d+`;
const platforms = [
  {
    installer: new RegExp(`^Xinglian-${version}-mac-(?:arm64|x64|universal)\\.dmg$`, 'i'),
    unpacked: /^mac(?:-arm64|-x64|-universal)?$/,
    markers: ['星联.app/Contents/Resources/app.asar'],
  },
  {
    installer: new RegExp(`^Xinglian-${version}-windows-setup\\.exe$`, 'i'),
    intermediate: new RegExp(`^Xinglian-(${version})-(?:(?:x64|arm64)\\.nsis\\.(?:7z|zip)|windows-setup\\.__uninstaller\\.exe)$`, 'i'),
    unpacked: /^win(?:-x64|-arm64)?-unpacked$/,
    markers: ['resources/app.asar', '星联.exe'],
  },
];

module.exports = async function pruneRelease({ outDir, artifactPaths }) {
  const latest = new Set(artifactPaths.map(file => path.relative(outDir, file)));
  const built = platforms.filter(({ installer }) => [...latest].some(file => installer.test(file)));
  if (!built.length) return [];

  let removed = 0;
  for (const entry of await fs.readdir(outDir, { withFileTypes: true })) {
    if (latest.has(entry.name)) continue;
    const target = path.join(outDir, entry.name);
    const base = entry.name.replace(/\.blockmap$/i, '');
    const intermediate = built.find(platform => platform.intermediate)?.intermediate?.exec(entry.name);
    const associated = intermediate ? `Xinglian-${intermediate[1]}-windows-setup.exe` : base;
    const obsolete = latest.has(associated) || [...latest].some(current => olderInstaller(associated, current));
    if (entry.isFile() && (obsolete || /^builder-(?:debug\.yml|effective-config\.yaml)$/.test(entry.name))) {
      await fs.rm(target, { force: true });
      removed += 1;
    } else if (entry.isDirectory()) {
      const platform = built.find(({ unpacked }) => unpacked.test(entry.name));
      if (!platform) continue;
      if (entry.name.startsWith('mac-') && ![...latest].some(file => file.endsWith(`-${entry.name}.dmg`))) continue;
      const markers = await Promise.all(platform.markers.map(marker => fs.lstat(path.join(target, marker)).catch(() => null)));
      if (!markers.every(marker => marker?.isFile())) continue;
      await fs.rm(target, { recursive: true, force: true, maxRetries: 3 });
      removed += 1;
    }
  }
  if (removed) console.log(`已清理 ${removed} 项旧安装包和构建中间产物。`);
  return [];
};
