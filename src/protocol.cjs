const { createHash, generateKeyPairSync, randomBytes } = require('node:crypto');
const { networkInterfaces } = require('node:os');
const { BlockList, isIPv4 } = require('node:net');
const forge = require('node-forge');

const PORT = 45832;
const GROUP = '239.255.76.32';
const MAGIC = 'xinglian/1';
const MAX_MESSAGE = 8000;
const ID = /^[a-f0-9]{64}$/;
const ITEM = /^[a-f0-9-]{36}$/;
const platforms = new Set(['darwin', 'win32', 'linux']);

function makeIdentity() {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { format: 'pem', type: 'pkcs1' },
    publicKeyEncoding: { format: 'pem', type: 'spki' },
  });
  const cert = forge.pki.createCertificate();
  cert.publicKey = forge.pki.publicKeyFromPem(publicKey);
  cert.serialNumber = `01${randomBytes(15).toString('hex')}`;
  cert.validity.notBefore = new Date(Date.now() - 86400000);
  cert.validity.notAfter = new Date(Date.now() + 3650 * 86400000);
  cert.setSubject([{ name: 'commonName', value: 'Xinglian Device' }]);
  cert.setIssuer(cert.subject.attributes);
  cert.sign(forge.pki.privateKeyFromPem(privateKey), forge.md.sha256.create());
  return { key: privateKey, cert: forge.pki.certificateToPem(cert) };
}

function fingerprint(raw) {
  return createHash('sha256').update(raw).digest('hex');
}

function interfaces() {
  return Object.values(networkInterfaces()).flat().filter(entry => entry.family === 'IPv4' && !entry.internal && entry.cidr);
}

function isLocal(address) {
  if (!isIPv4(address)) return false;
  const local = new BlockList();
  local.addSubnet('127.0.0.0', 8);
  for (const entry of interfaces()) {
    const [ip, prefix] = entry.cidr.split('/');
    if (+prefix > 0) local.addSubnet(ip, +prefix);
  }
  return local.check(address);
}

function broadcastAddresses() {
  return [...new Set(['255.255.255.255', ...interfaces().map(({ address, netmask }) => {
    const mask = netmask.split('.').map(Number);
    return address.split('.').map((part, index) => (Number(part) | (255 - mask[index]))).join('.');
  })])];
}

function nameOf(value) {
  return String(typeof value === 'string' ? value : '').replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, '').trim().slice(0, 48);
}

function fileNameOf(value) {
  let name = String(value).replace(/[<>:"/\\|?*\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, '_').trim().replace(/[. ]+$/, '');
  if (/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(name)) name = `_${name}`;
  name = [...name].slice(0, 175).join('');
  while (Buffer.byteLength(name) > 180) name = [...name].slice(0, -1).join('');
  return name.replace(/[. ]+$/, '') || '文件';
}

function parseAddress(value) {
  const [ip, port = String(PORT), ...rest] = String(value).trim().split(':');
  if (rest.length || !isLocal(ip) || !/^\d{1,5}$/.test(port) || +port < 1 || +port > 65535) {
    throw new Error('请输入本机所在局域网的 IPv4 地址，可附带端口。');
  }
  return { ip, port: +port };
}

function validateProfile(profile) {
  return profile && typeof profile.id === 'string' && ID.test(profile.id) && nameOf(profile.name) &&
    (profile.deviceKey === undefined || (typeof profile.deviceKey === 'string' && ID.test(profile.deviceKey))) &&
    platforms.has(profile.platform) && Number.isInteger(profile.port) && profile.port > 0 && profile.port <= 65535;
}

module.exports = { PORT, GROUP, MAGIC, MAX_MESSAGE, ITEM, makeIdentity, fingerprint, interfaces, isLocal, broadcastAddresses, nameOf, fileNameOf, parseAddress, validateProfile };
