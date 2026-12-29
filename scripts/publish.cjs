const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { olderInstaller, pattern } = require('./installers.cjs');

const sums = 'SHA256SUMS.txt';
const lock = '.installer-publish.lock';

function digest(file) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || !stat.size) throw new Error('安装包必须为非空普通文件');
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function readSums(dir) {
  const file = path.join(dir, sums);
  const entries = new Map();
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return entries;
  if (!stat.isFile()) throw new Error('校验清单必须为普通文件');
  for (const row of fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean)) {
    const match = /^([a-f0-9]{64}) [ *]([^/\\]+)$/.exec(row);
    if (!match || entries.has(match[2])) throw new Error('校验清单格式错误或重复');
    entries.set(match[2], match[1]);
  }
  return entries;
}

// Commit the manifest last. Leave the lock with backups intact if recovery fails.
function publish(source, dir) {
  const name = path.basename(source);
  if (!pattern.test(name)) throw new Error('安装包名称无效');
  const hash = digest(source);
  fs.mkdirSync(dir, { recursive: true });
  if (!fs.lstatSync(dir).isDirectory()) throw new Error('输出目录无效');
  const work = path.join(dir, lock);
  fs.mkdirSync(work, { mode: 0o700 });
  const target = path.join(dir, name);
  const backup = path.join(work, 'previous');
  const moved = [];
  let replaced = false;
  let recovered = true;
  try {
    const entries = readSums(dir);
    const files = fs.readdirSync(dir, { withFileTypes: true });
    for (const file of files) {
      for (const reserved of [name, sums]) {
        if (file.name.toLowerCase() === reserved.toLowerCase() && (file.name !== reserved || !file.isFile())) {
          throw new Error('目标文件类型或大小写冲突');
        }
      }
    }
    const staged = path.join(work, 'payload');
    fs.copyFileSync(source, staged);
    if (digest(staged) !== hash) throw new Error('复制校验失败');
    if (fs.existsSync(target)) {
      fs.copyFileSync(target, backup);
      if (digest(backup) !== digest(target)) throw new Error('备份校验失败');
    }
    const obsolete = files.filter(f => f.isFile() && olderInstaller(f.name, name));
    for (const file of obsolete) entries.delete(file.name);
    entries.set(name, hash);
    fs.writeFileSync(path.join(work, sums), [...entries].map(([key, value]) => value + '  ' + key + '\n').join(''));
    for (const file of obsolete) {
      fs.renameSync(path.join(dir, file.name), path.join(work, file.name));
      moved.push(file.name);
    }
    fs.renameSync(staged, target);
    replaced = true;
    fs.renameSync(path.join(work, sums), path.join(dir, sums));
  } catch (error) {
    recovered = false;
    if (replaced) {
      if (fs.existsSync(backup)) fs.renameSync(backup, target);
      else fs.unlinkSync(target);
    }
    for (const old of moved) fs.renameSync(path.join(work, old), path.join(dir, old));
    recovered = true;
    throw error;
  } finally {
    if (recovered) fs.rmSync(work, { recursive: true, force: true });
  }
  return target;
}

function verify(dir, names) {
  if (fs.existsSync(path.join(dir, lock))) throw new Error('发布尚未完成，请核对发布锁和备份');
  const entries = readSums(dir);
  for (const name of names) {
    if (!pattern.test(name) || entries.get(name) !== digest(path.join(dir, name))) throw new Error('校验失败 ' + name);
  }
}

module.exports = { publish, verify };
if (require.main === module) verify(process.argv[2], process.argv.slice(3).map(file => path.basename(file)));
