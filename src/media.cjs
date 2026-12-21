const fs = require('node:fs/promises');
const received = require('./received.cjs');

async function previewChunk(item, offset) {
  if (item?.type !== 'file' || !/\.(png|jpe?g|gif|webp|bmp|avif|mp4|m4v|webm|mov|mp3|wav|ogg|m4a|aac|flac)$/i.test(item.name)) {
    throw new Error('不支持预览此文件');
  }
  if (!Number.isSafeInteger(offset) || offset < 0 || offset >= item.size || item.size > 64 * 1024 * 1024) {
    throw new Error('预览文件大小或位置无效');
  }
  const outgoing = item.direction === 'out';
  const file = await fs.open(outgoing ? item.source : received.locate(item), 'r');
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size !== item.size || (outgoing && stat.mtimeMs !== item.sourceTime)) {
      throw new Error('文件已更改');
    }
    const buffer = Buffer.alloc(Math.min(1024 * 1024, item.size - offset));
    const { bytesRead } = await file.read(buffer, 0, buffer.length, offset);
    if (bytesRead !== buffer.length) throw new Error('文件读取不完整');
    return buffer.toString('base64');
  } finally {
    await file.close();
  }
}

module.exports = { previewChunk };
