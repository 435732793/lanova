const https = require('node:https');
const { pipeline } = require('node:stream/promises');
const { fingerprint } = require('./protocol.cjs');

const MAX_JSON = 64 * 1024;

async function readJSON(stream) {
  const chunks = [];
  let length = 0;
  for await (const part of stream) {
    length += part.length;
    if (length > MAX_JSON) throw new Error('请求内容过大。');
    chunks.push(part);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function sendJSON(response, body, status = 200) {
  const bytes = JSON.stringify(body);
  response.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(bytes) });
  response.end(bytes);
}

function request(identity, peer, endpoint, payload, trace) {
  const data = payload === undefined ? null : JSON.stringify(payload);
  return new Promise((resolve, reject) => {
    let id;
    const start = trace?.start ?? performance.now();
    const elapsed = () => Math.round((performance.now() - start) * 10) / 10;
    const client = https.request({
      host: peer.ip, port: peer.port, path: endpoint, method: data === null ? 'GET' : 'POST',
      ...identity, rejectUnauthorized: false, minVersion: 'TLSv1.2', agent: false,
      headers: data === null ? {} : { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) },
    }, response => {
      response.on('error', reject);
      if (response.statusCode !== 200) {
        readJSON(response).then(result => reject(new Error(result.error || '对方设备拒绝了请求。')), reject);
        return;
      }
      resolve({ response, id });
    });
    const handshake = setTimeout(() => client.destroy(new Error('连接设备超时。')), 6500);
    client.setTimeout(20000, () => client.destroy(new Error('连接中断或设备超时。')));
    client.on('error', error => {
      const messages = {
        ECONNREFUSED: '对方未接受连接，请确认星联已打开且连接地址正确。',
        ECONNRESET: '连接已中断，请重试。',
        EHOSTUNREACH: '无法访问对方设备，请确认两台电脑在同一局域网。',
        ENETUNREACH: '当前网络无法访问对方设备。',
      };
      reject(messages[error.code] ? new Error(messages[error.code]) : error);
    });
    client.on('close', () => clearTimeout(handshake));
    if (trace) {
      client.once('socket', socket => socket.once('connect', () => {
        trace.tcp = elapsed();
        trace.source = socket.localAddress;
      }));
      client.once('finish', () => { trace.sent = elapsed(); });
    }
    client.on('socket', socket => socket.once('secureConnect', () => {
      clearTimeout(handshake);
      const cert = socket.getPeerCertificate();
      id = cert.raw && fingerprint(cert.raw);
      if (!id || (peer.id && id !== peer.id)) {
        client.destroy(new Error('对方设备的身份与记录不匹配。'));
        return;
      }
      if (trace) {
        trace.tls = elapsed();
        trace.protocol = socket.getProtocol();
        trace.bytes = Buffer.byteLength(data || '');
      }
      client.end(data ?? undefined);
    }));
  });
}

async function requestJSON(identity, peer, endpoint, payload, trace) {
  const { response, id } = await request(identity, peer, endpoint, payload, trace);
  return { body: await readJSON(response), id };
}

async function sendFile(handle, response, size) {
  response.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': size });
  await pipeline(handle.createReadStream(), response);
}

module.exports = { readJSON, sendJSON, request, requestJSON, sendFile };
