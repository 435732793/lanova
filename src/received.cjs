const fs = require('node:fs');
const path = require('node:path');

function version(stat) {
  return { modified: Math.trunc(stat.mtimeMs), created: stat.birthtimeMs ? Math.trunc(stat.birthtimeMs) : null };
}

function sameVersion(a, b) {
  return a && b && a.modified === b.modified && a.created === b.created;
}

function savedPath(item) {
  if (item?.direction === 'in' && item.type === 'file' && item.status === 'complete' &&
      typeof item.savedPath === 'string' && path.isAbsolute(item.savedPath)) return item.savedPath;
}

function inspect(item, file) {
  let stat;
  try { stat = fs.lstatSync(file); }
  catch { throw new Error(`无法找到接收文件：${file}`); }
  const current = version(stat);
  const matches = item.savedVersion ? sameVersion(item.savedVersion, current) : current.modified + 2000 >= (item.at || 0);
  if (!stat.isFile() || item.size !== stat.size || !matches) throw new Error(`接收文件已更改或被替换：${file}`);
  return { size: stat.size, version: current };
}

function locate(item) {
  const file = savedPath(item);
  if (!file) throw new Error('此传输没有可显示的本地文件');
  inspect(item, file);
  return file;
}

function list(threads) {
  const entries = new Map();
  for (const [peerId, rows] of Object.entries(threads)) {
    for (const item of rows) {
      if (!item.savedVersion) continue;
      const file = savedPath(item);
      if (!file) continue;
      try {
        const current = inspect(item, file);
        const key = fs.realpathSync.native(file);
        if (!entries.has(key) || item.at > entries.get(key).offered) {
          entries.set(key, { peerId, id: item.id, name: path.basename(file), path: file,
            at: current.version.modified, offered: item.at, ...current });
        }
      } catch { /* The recorded file is unavailable. */ }
    }
  }
  return [...entries.values()];
}

function clear(service, selected) {
  if (!Array.isArray(selected)) throw new Error('文件列表无效');
  let removed = 0;
  let bytes = 0;
  for (const entry of selected) {
    if (typeof entry?.peerId !== 'string' || !Object.hasOwn(service.data.threads, entry.peerId)) continue;
    const item = service.find(entry.peerId, entry.id);
    if (!item?.savedVersion) continue;
    const file = savedPath(item);
    if (!file) continue;
    try {
      const current = inspect(item, file);
      if (!sameVersion(current.version, entry.version)) continue;
      fs.unlinkSync(file);
      bytes += current.size;
    } catch { continue; }
    removed++;
    delete item.savedPath;
    delete item.savedVersion;
    item.fileRemoved = true;
  }
  if (removed) {
    try { service.save(); }
    catch {
      service.changed();
      throw new Error('文件已清理，但无法保存传输记录');
    }
  }
  return { removed, bytes, skipped: selected.length - removed };
}

module.exports = { version, locate, list, clear };
