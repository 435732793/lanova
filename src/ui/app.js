'use strict';

const paths = {
  package: '<path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5"/>',
  picture: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="9" r="1.5"/><path d="m4 17 5-4 3 2 4-5 5 6"/>',
  play: '<circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4z"/>',
  pin: '<path d="M14 3l7 7-3 1-4 5v3l-9-9h3l5-4zM3 21l6-6"/>',
  chat: '<path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l1.6-3.4A8.5 8.5 0 1 1 21 11.5Z"/><path d="M9 11.5h.01m3.5 0h.01m3.5 0h.01" stroke-width="2.7"/>',
  transfer: '<path d="M4 8h15m-4-4 4 4-4 4M20 16H5m4-4-4 4 4 4"/>',
  settings: '<path d="M10 3h4l.7 2.4 2 .9L19 5.2l2 3.5-1.8 1.7v2.3l1.8 1.7-2 3.5-2.3-.9-2 .9L14 21h-4l-.7-2.3-2-.9-2.3.9-2-3.5 1.8-1.7v-2.3L3 8.7l2-3.5 2.3 1.1 2-.9z"/><circle cx="12" cy="12" r="3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="10.7" cy="10.7" r="5.8"/><path d="m15 15 4.2 4.2"/>',
  laptop: '<rect x="5" y="4" width="14" height="12" rx="1.8"/><path d="M2.5 19h19M9 19h6"/>',
  monitor: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 17v4m-4 0h8"/>',
  refresh: '<path d="M20 8a8.5 8.5 0 0 0-14-2L3 9m0-5v5h5m-4 7a8.5 8.5 0 0 0 14 2l3-3m0 5v-5h-5"/>',
  network: '<path d="M12 13v-4m-7 6v-2h14v2"/><rect x="9" y="3" width="6" height="6" rx="1.1"/><rect x="2" y="15" width="6" height="6" rx="1.1"/><rect x="16" y="15" width="6" height="6" rx="1.1"/>',
  scan: '<circle cx="12" cy="12" r="2"/><path d="M8 7a6.5 6.5 0 0 0 0 10m8-10a6.5 6.5 0 0 1 0 10M5 4a10.5 10.5 0 0 0 0 16M19 4a10.5 10.5 0 0 1 0 16"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  attachment: '<path d="m9 13 5.5-5.5a2.4 2.4 0 1 1 3.4 3.4L10 18.8a4 4 0 0 1-5.7-5.7l8.1-8.1a5.5 5.5 0 0 1 7.8 7.8l-7.7 7.7"/>',
  send: '<path d="m21 3-7 18-3.5-7.5L3 10l18-7Zm0 0L10.5 13.5"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  file: '<path d="M7 3h6l5 5v12a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z"/><path d="M13 3v5h5m-9 5h6m-6 4h6"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4m-12 5v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 4h.01"/>',
};

const api = window.xinglian;
const $ = id => document.getElementById(id);
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
const safe = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const platform = value => ({ darwin: 'macOS', win32: 'Windows', linux: 'Linux' })[value] || '设备';
const deviceIcon = value => value === 'darwin' ? 'laptop' : 'monitor';
const workspace = $('workspace');
const drafts = new Map();
const notificationChime = new Audio('message-chime.wav');
notificationChime.preload = 'auto';
notificationChime.volume = 0.65;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let state;
let page = 'home';
let selected;
let filter = 'all';
let viewKey;
let refreshing = false;
let connecting = false;
let routeTarget;
let routeAttempt;
let receivedFiles = [];
let receivedSort = 'newest';
let receivedRequest = 0;
let receivedLoading = false;
let receivedError = '';
let receivedHistory;
let clearingFiles = false;
let cleanupTargets = [];
const receivedSelection = new Set();

for (const slot of document.querySelectorAll('[data-icon]')) slot.innerHTML = icon(slot.dataset.icon);

function update(element, html) {
  if (!element || element.rendered === html) return;
  element.innerHTML = html;
  element.rendered = html;
}

function notice(message, isError = false) {
  const toast = document.createElement('div');
  toast.className = `toast ${isError ? 'toast-error' : ''}`;
  toast.innerHTML = `${icon(isError ? 'alert' : 'check')}<span>${safe(message)}</span>`;
  $('toasts').append(toast);
  setTimeout(() => toast.remove(), 4200);
}

function findDevice(id) {
  return state?.peers.find(peer => peer.ids.includes(id));
}

function deviceMessages(peer) {
  return peer.ids.flatMap(owner => (state.threads[owner] || []).map(item => ({ owner, item })));
}

function showIncoming(alerts) {
  if (state.settings.notificationSound && alerts.some(alert => alert.playSound) && (notificationChime.paused || notificationChime.ended)) {
    notificationChime.currentTime = 0;
    void notificationChime.play().catch(() => {});
  }
  if (document.hidden || reducedMotion.matches) return;

  const animatedBadges = new Set();
  for (const { peerId, itemId } of alerts) {
    const device = findDevice(peerId);
    if (!device) continue;
    const message = page === 'chat' && device.ids.includes(selected) && $('messages')?.querySelector(`[data-owner="${CSS.escape(peerId)}"][data-message="${CSS.escape(itemId)}"] .message-content`);
    if (message) {
      message.animate([
        { opacity: 0.45, transform: 'translateY(9px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ], { duration: 420, easing: 'ease-out' });
      continue;
    }
    const badge = $('peers').querySelector(`[data-peer="${CSS.escape(device.id)}"] .unread`);
    if (!badge || animatedBadges.has(badge)) continue;
    animatedBadges.add(badge);
    badge.animate([
      { transform: 'scale(0.85)', boxShadow: '0 0 0 0 #f3c89155' },
      { transform: 'scale(1.18)', offset: 0.35 },
      { transform: 'scale(1)', boxShadow: '0 0 0 7px #f3c89100' },
    ], { duration: 580, easing: 'ease-out' });
  }
}

async function act(action) {
  try { return await action(); } catch (error) { notice(error.message, true); }
}

function head(title, description, right = '') {
  return `<div class="work-head"><div><h2>${title}</h2><p>${description}</p></div>${right}</div>`;
}

function changePage(next, id = selected) {
  launch.finish();
  const changed = page !== next || selected !== id;
  page = next;
  selected = id;
  render();
  if (changed && !reducedMotion.matches) {
    workspace.animate([{ opacity: .45, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }],
      { duration: 320, easing: 'cubic-bezier(.2,.7,.2,1)' });
  }
  if (next === 'chat') $('message')?.focus({ preventScroll: true });
}

let offlineFolded = false;
let viewedGroup = '';
const pinned = new Set();
try {
  for (const id of JSON.parse(localStorage.getItem('pinnedPeers') || '[]')) pinned.add(id);
} catch { /* Preferences are optional when storage is unavailable. */ }

function avatar(peer, extra = '') {
  const initial = Array.from(peer.name.trim())[0]?.toUpperCase() || '?';
  const tone = Array.from(peer.id || peer.name).reduce((hash, c) => (hash * 31 + c.codePointAt(0)) % 6, 0);
  return `<span class="avatar contact-avatar tone-${tone} ${extra}" aria-hidden="true">${safe(initial)}<i class="avatar-dot ${peer.online ? 'online' : ''}"></i></span>`;
}

function contactInfo(peer) {
  let latest;
  let unread = 0;
  for (const id of peer.ids) {
    const last = state.threads[id]?.at(-1);
    if (last && (!latest || last.at > latest.at)) latest = last;
    unread += state.unread[id] || 0;
  }
  return { peer, latest, unread, pinned: peer.ids.some(id => pinned.has(id)) };
}

function contactPreview(item, peer) {
  if (!item) return peer.online ? '点击开始聊天' : '暂无会话';
  const prefix = item.direction === 'out' ? '我：' : '';
  if (item.type === 'file') return `${statusOf(item)} · ${item.name}`;
  return (item.status === 'failed' ? '发送失败 · ' : prefix) + item.text.slice(0, 100).replace(/\s+/g, ' ');
}

function drawSidebar() {
  const term = $('search').value.trim().toLocaleLowerCase();
  const peers = state.peers.filter(peer => `${peer.name} ${peer.ip} ${platform(peer.platform)}`.toLocaleLowerCase().includes(term))
    .map(contactInfo).sort((a, b) => Number(b.pinned) - Number(a.pinned) ||
      (b.latest?.at || 0) - (a.latest?.at || 0) || a.peer.name.localeCompare(b.peer.name, 'zh-CN'));
  const row = ({peer, latest, unread, pinned: isPinned}) => {
    const active = (page === 'chat' && peer.ids.includes(selected)) || (page === 'topology' && peer.ids.includes(routeTarget));
    const stamp = latest && new Date(latest.at);
    const when = stamp && (stamp.toDateString() === new Date().toDateString() ? time.format(stamp) : `${stamp.getMonth()+1}/${stamp.getDate()}`);
    return `<div class="contact ${active ? 'active' : ''} ${isPinned ? 'pinned' : ''}">
      <button class="peer-row" data-action="peer" data-peer="${safe(peer.id)}" aria-current="${active}" title="${safe(peer.name)} · ${safe(peer.ip)}">
        ${avatar(peer)}
        <span class="peer-meta">
          <span class="contact-title"><strong>${safe(peer.name)}</strong>${when ? `<time>${when}</time>` : ''}</span>
          <span class="contact-preview">${latest?.type === 'file' ? icon('file') : ''}<small>${safe(contactPreview(latest,peer))}</small>${unread ? `<span class="unread">${unread > 99 ? '99+' : unread}</span>` : ''}</span>
          <span class="contact-address">${icon(deviceIcon(peer.platform))}${platform(peer.platform)} · ${safe(peer.ip)}</span>
        </span>
      </button>
      <button class="contact-pin" data-action="pin" data-peer="${safe(peer.id)}" aria-pressed="${isPinned}" title="${isPinned ? '取消置顶' : '置顶设备'}" aria-label="${isPinned ? '取消置顶' : '置顶'} ${safe(peer.name)}">${icon('pin')}</button>
    </div>`;
  };
  const online = peers.filter(({peer}) => peer.online);
  const offline = peers.filter(({peer}) => !peer.online);
  const expanded = !offlineFolded || Boolean(term);
  update($('peers'), `<div class="section-label"><span>在线设备</span><span class="count">${online.length}</span></div>
    ${online.length ? online.map(row).join('') : term && offline.length ? '' : `<div class="side-empty"><span class="side-empty-icon">${icon(term ? 'search' : 'scan')}</span><div><strong>${term ? '未找到匹配设备' : '暂无在线设备'}</strong><small>${term ? '试试其他名称或 IP 地址' : '等待同一局域网的设备上线'}</small></div></div>`}
    ${offline.length ? `<button class="section-label offline" data-action="fold" aria-expanded="${expanded}" ${term ? 'disabled' : ''}><span>${icon('chevron')}离线设备</span><span class="count">${offline.length}</span></button>${expanded ? offline.map(row).join('') : ''}` : ''}`);
  const connected = Boolean(state.addresses.length);
  const unread = Object.values(state.unread).reduce((sum, n) => sum + n, 0);
  $('chat-badge').hidden = !unread;
  $('chat-badge').textContent = unread > 99 ? '99+' : unread;
  update($('self'), `${avatar({...state.self,online:connected},'self-avatar')}<span class="peer-meta"><strong>${safe(state.self.name)}</strong><small>${platform(state.self.platform)} · ${connected ? '在线' : '未连接'}</small></span>${icon('settings')}`);
  document.body.classList.toggle('mac', state.self.platform === 'darwin');
  document.body.classList.toggle('win-overlay', !window.__TAURI__ && state.self.platform === 'win32');
  $('discover').disabled = refreshing;
  $('search').nextElementSibling.textContent = state.self.platform === 'darwin' ? '⌘ K' : 'Ctrl K';
}

function addressRow(address) {
  return `<div class="address-row"><code>${safe(address)}</code><button class="icon-button" data-action="copy" data-address="${safe(address)}" title="复制连接地址" aria-label="复制连接地址 ${safe(address)}">${icon('copy')}</button></div>`;
}

function constellation(peers) {
  // Schematic orbital paths. These represent live peers, not geographic locations.
  const routes = ['M57 70 Q38 14 13 49', 'M57 70 Q66 38 49 17', 'M57 70 Q80 24 85 43'];
  const shown = peers.slice(0, routes.length);
  if (!shown.length) return '';
  return `<div class="constellation">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" fill="none" aria-hidden="true">
      ${shown.map((_, i) => `<path d="${routes[i]}" pathLength="100" vector-effect="non-scaling-stroke"/>
        <path class="signal" d="${routes[i]}" pathLength="100" vector-effect="non-scaling-stroke"/>`).join('')}
    </svg>
    ${shown.map((peer, i) => `<button class="satellite slot-${i}" data-action="peer" data-peer="${safe(peer.id)}"
      title="${safe(peer.name)} · ${safe(peer.ip)}" aria-label="打开与 ${safe(peer.name)} 的会话">
      <span>${icon(deviceIcon(peer.platform))}</span><strong>${safe(peer.name)}</strong></button>`).join('')}
  </div>`;
}

function overview() {
  const primary = state.addresses[0];
  const listening = primary && state.status !== 'limited';
  const online = state.peers.filter(p => p.online).sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
  const recent = [];
  let pending = 0, completed = 0;
  for (const peer of state.peers) {
    let last;
    for (const id of peer.ids) {
      const rows = state.threads[id] || [];
      if (rows.length && (!last || rows.at(-1).at > last.at)) last = rows.at(-1);
      for (const item of rows) {
        if (item.type !== 'file') continue;
        if (item.status === 'complete') completed++;
        if (item.direction === 'in' && item.status === 'offered') pending++;
      }
    }
    if (last) recent.push({ peer, last });
  }
  recent.sort((a, b) => b.last.at - a.last.at);
  const unread = Object.values(state.unread).reduce((sum, count) => sum + count, 0);
  const firstUnread = state.peers.find(p => p.ids.some(id => state.unread[id]));
  const activity = recent.slice(0, 3).map(({peer, last}) => `
    <button class="overview-row" data-action="peer" data-peer="${safe(peer.id)}">
      ${avatar(peer)}
      <span class="peer-meta"><strong>${safe(peer.name)}</strong><small>${safe(contactPreview(last,peer))}</small></span>
      <time>${new Date(last.at).toDateString() === new Date().toDateString() ? time.format(last.at) : date.format(last.at)}</time>
    </button>`).join('');
  const steps = [
    ['scan','重新发现设备','在另一台电脑上打开星联', 'refresh'],
    ['plus','通过 IP 添加','输入对方的连接地址', 'add'],
    ['network','检查连接路径','查看跳点和连接耗时', 'topology'],
  ].map(([symbol,label,hint,action]) => `<button class="overview-row" data-action="${action}"><span class="avatar">${icon(symbol)}</span><span class="peer-meta"><strong>${label}</strong><small>${hint}</small></span>${icon('chevron')}</button>`).join('');
  const shortcuts = online.filter(peer => !recent.some(entry => entry.peer === peer)).slice(0, Math.max(0, 3 - recent.length))
    .map(peer => `<button class="overview-row" data-action="peer" data-peer="${safe(peer.id)}">
      <span class="avatar">${icon(deviceIcon(peer.platform))}</span>
      <span class="peer-meta"><strong>${safe(peer.name)}</strong><small>在线 · ${safe(peer.ip)}</small></span>${icon('chat')}</button>`).join('');
  const scroll = workspace.querySelector('.overview')?.scrollTop || 0;
  update(workspace, `<div class="overview">
      <section class="network-hero">
        <div class="hero-main">
          <div class="hero-info">
            <div class="hero-status"><i class="status-dot ${listening ? '' : 'muted'}"></i>${!primary ? '等待网络连接' : listening ? '已连接局域网' : '自动发现受限'}</div>
            <h1><b>${online.length}</b> 台设备在线</h1>
            <div class="host-address">${icon(deviceIcon(state.self.platform))}<span title="${safe(state.self.name)}">${safe(state.self.name)}</span>
              ${primary ? addressRow(primary) : '<small>请连接 Wi-Fi 或有线网络</small>'}</div>
            <div class="action-row">
              <button class="button primary" data-action="add">${icon('plus')}添加设备</button>
              <button class="button secondary" data-action="refresh" ${refreshing ? 'disabled' : ''}>${icon('refresh')}${refreshing ? '刷新中…' : '刷新设备'}</button>
            </div>
          </div>
          ${constellation(online)}
        </div>
        <div class="hero-stats">
          <button ${firstUnread ? `data-action="peer" data-peer="${safe(firstUnread.id)}"` : 'disabled'}>${icon('chat')}未读消息<b>${unread}</b></button>
          <button data-action="view-files" data-filter="pending">${icon('download')}待接收<b>${pending}</b></button>
          <button data-action="view-files" data-filter="complete">${icon('check')}已传输<b>${completed}</b></button>
        </div>
      </section>
      <div class="overview-panels">
        <section><h3>${shortcuts ? '会话与设备' : activity ? '最近会话' : '快速连接'}<button class="link-button" data-action="devices">全部设备 ${icon('chevron')}</button></h3>${activity + shortcuts || steps}</section>
        <section class="network-details"><h3>网络详情<button class="link-button" data-action="topology">查看拓扑 ${icon('chevron')}</button></h3>
          <dl><div><dt>在线设备</dt><dd>${online.length} / ${state.peers.length}</dd></div>
          <div><dt>设备发现</dt><dd>${listening ? 'UDP · 45832' : '暂不可用'}</dd></div>
          <div><dt>消息端口</dt><dd>TCP · ${safe(state.self.port)}</dd></div>
          <div><dt>传输加密</dt><dd>${icon('lock')}TLS</dd></div></dl>
          <button class="all-interfaces" data-action="settings">本机地址（${state.addresses.length}）${icon('chevron')}</button>
        </section>
      </div>
    </div>`);
  workspace.querySelector('.overview').scrollTop = scroll;
}
function sizeOf(bytes) {
  const index = bytes ? Math.min(4, Math.floor(Math.log(bytes) / Math.log(1024))) : 0;
  return `${new Intl.NumberFormat('zh-CN', { maximumFractionDigits: index ? 1 : 0 }).format(bytes / (1024 ** index))} ${['B', 'KB', 'MB', 'GB', 'TB'][index]}`;
}

const time = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
const date = new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric', weekday: 'short' });

function statusOf(item) {
  if (item.fileRemoved) return '本地文件已清理';
  return { sending: '正在发送', sent: '已送达', offered: item.direction === 'in' ? '待接收' : '等待对方接收', downloading: '正在接收', complete: '已完成', declined: item.direction === 'in' ? '已拒绝' : '对方已拒绝', failed: item.direction === 'in' ? '接收失败' : '发送失败' }[item.status] || '';
}

function copyMessageButton(peerId, id) {
  return `<button class="icon-button copy-message" type="button" data-action="copy-message" data-peer="${safe(peerId)}" data-item="${safe(id)}" title="复制整条消息" aria-label="复制整条消息">${icon('copy')}</button>`;
}

const mediaTypes = new Map(Object.entries({
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif',
  mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4',
  aac: 'audio/aac', flac: 'audio/flac',
}));

function mediaType(file) {
  return mediaTypes.get(/\.([a-z0-9]+)$/i.exec(file.name)?.[1].toLowerCase()) ||
    (file instanceof File && [...mediaTypes.values()].includes(file.type) ? file.type : '');
}

function previewButton(file, data, thumbnail = '') {
  const type = mediaType(file);
  if (!type || file.size > 64 * 1024 ** 2 || !file.size) return '';
  const label = type.startsWith('image/') ? '预览' : '播放';
  return `<button type="button" class="media-button" data-action="preview" ${data}
    title="${label} ${safe(file.name)}" aria-label="${label} ${safe(file.name)}">${thumbnail
      ? `<img class="draft-preview" src="${safe(thumbnail)}" alt="">`
      : icon(label === '预览' ? 'picture' : 'play') + label}</button>`;
}

const viewer = $('media-dialog');
const stage = $('media-stage');
let previewUrl;
let previewRequest = 0;

function releasePreview() {
  previewRequest++;
  const player = stage.querySelector('audio,video');
  if (player) {
    player.pause();
    player.removeAttribute('src');
    player.load();
  }
  stage.replaceChildren();
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = null;
}

viewer.addEventListener('close', () => {
  if (!viewer.open) releasePreview();
});
viewer.addEventListener('click', event => {
  if (event.target === viewer || event.target === stage) viewer.close();
});

async function showPreview({ dataset: { peer, item, index } }) {
  const draft = index !== undefined;
  const file = draft ? drafts.get(selected)?.files[index]?.file :
    state.threads[peer]?.find(row => row.id === item);
  if (!file || !mediaType(file)) return notice('文件已不可用', true);
  const type = mediaType(file);
  const kind = type.split('/')[0];
  releasePreview();
  const request = previewRequest;
  const active = () => viewer.open && request === previewRequest;
  $('media-name').textContent = file.name;
  $('media-size').textContent = sizeOf(file.size);
  viewer.dataset.kind = kind;
  stage.textContent = '正在加载…';
  viewer.showModal();
  if (!file.size || file.size > 64 * 1024 * 1024) {
    stage.textContent = file.size ? '仅支持预览 64 MB 以内的文件' : '文件为空，无法预览';
    return;
  }
  try {
    const parts = [];
    if (!draft) {
      let offset = 0;
      while (offset < file.size) {
        const encoded = await api.previewChunk(peer, item, offset);
        if (!active()) return;
        const raw = atob(encoded);
        if (!raw.length || offset + raw.length > file.size) throw new Error('文件大小不匹配');
        const bytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
        parts.push(bytes);
        offset += bytes.length;
        stage.textContent = `正在加载 ${Math.floor(offset / file.size * 100)}%`;
      }
    }
    const media = document.createElement(kind === 'image' ? 'img' : kind);
    if (kind === 'image') {
      media.alt = file.name;
      media.title = '点击切换原始尺寸与适应窗口';
      media.onclick = () => media.classList.toggle('original');
    } else {
      media.controls = true;
      media.playsInline = true;
    }
    media.onerror = () => {
      if (active()) stage.textContent = '无法预览，文件可能已损坏或当前系统不支持此格式';
    };
    previewUrl = URL.createObjectURL(draft ? file : new Blob(parts, { type }));
    media.src = previewUrl;
    stage.replaceChildren(media);
    if (kind !== 'image') void media.play().catch(() => {});
  } catch {
    if (active()) stage.textContent = '无法读取文件，请检查文件是否已移动、修改或删除';
  }
}

function fileControls(peerId, item) {
  const data = `data-peer="${safe(peerId)}" data-item="${safe(item.id)}"`;
  const preview = (item.direction === 'out' && !item.sourceReleased) || item.saved ? previewButton(item, data) : '';
  const copy = item.textAttachment && (item.direction === 'out' || item.saved) ? copyMessageButton(peerId, item.id) : '';
  if (item.direction === 'in' && item.status === 'offered') return `<div class="file-actions"><button class="button primary small" data-action="accept" ${data}>${icon('download')}接收</button><button class="button secondary small" data-action="save-as" ${data}>另存为</button><button class="link-button" data-action="decline" ${data}>拒绝</button></div>`;
  if (item.status === 'failed') return `<div class="file-actions"><button class="button secondary small" data-action="retry" ${data}>重试</button>${item.direction === 'in' ? `<button class="button secondary small" data-action="save-as" ${data}>另存为</button><button class="link-button" data-action="decline" ${data}>拒绝</button>` : ''}${preview}${copy}</div>`;
  if (item.saved) return `<div class="file-actions"><button class="button secondary small" data-action="reveal" ${data}>${icon('folder')}显示文件</button>${preview}${copy}</div>`;
  return preview || copy ? `<div class="file-actions">${preview}${copy}</div>` : '';
}

function fileIcon(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  const kind = ['dmg', 'exe', 'pkg', 'zip', 'rar', 'gz', '7z'].includes(ext) ? 'package'
    : mediaType(file) ? (mediaType(file).startsWith('image/') ? 'picture' : 'play') : 'file';
  return `<span class="file-icon ${ext === 'pdf' ? 'pdf' : kind}">${icon(kind)}</span>`;
}

function fileCard(peerId, item, extra = '') {
  const progress = Math.round(100 * (item.progress || 0));
  return `<article class="file-card"><div class="file-top">${fileIcon(item)}<div class="file-info"><strong title="${safe(item.name)}">${safe(item.name)}</strong><small>${sizeOf(item.size)}${extra}</small></div><span class="file-status ${item.status}">${item.status === 'complete' ? icon('check') : ''}${statusOf(item)}</span></div>
    ${item.status === 'downloading' ? `<div class="file-progress"><progress value="${progress}" max="100" aria-label="接收进度"></progress><span>${progress}%</span></div>` : ''}
    ${item.error ? `<p class="file-error">${safe(item.error)}</p>` : ''}${fileControls(peerId, item)}</article>`;
}

function draftFor(id) {
  if (!drafts.has(id)) drafts.set(id, { text: '', files: [], sending: false });
  return drafts.get(id);
}

function drawComposer(peer) {
  const draft = draftFor(selected);
  const list = $('draft-files');
  list.hidden = draft.files.length === 0;
  update(list, draft.files.map(({ file, preview }, index) => `<li class="draft-file">
    ${previewButton(file, `data-index="${index}"`, preview) || fileIcon(file)}
    <span class="file-info"><strong title="${safe(file.name)}">${safe(file.name)}</strong><small>${sizeOf(file.size)}</small></span>
    <button class="icon-button" type="button" data-action="remove-paste" data-index="${index}" aria-label="移除 ${safe(file.name)}" ${draft.sending ? 'disabled' : ''}>${icon('close')}</button>
  </li>`).join(''));
  $('message').readOnly = draft.sending;
  $('compose-hint').textContent = draft.sending ? draft.progress || '正在发送…'
    : !peer.online ? '设备离线，等待重新上线' : draft.files.length
      ? `已添加 ${draft.files.length} 个文件 · ${sizeOf(draft.files.reduce((sum, entry) => sum + entry.file.size, 0))}`
      : 'Enter 发送 · Shift + Enter 换行';
  $('compose-error').hidden = !draft.error;
  $('compose-error').textContent = draft.error || '';
  $('send').disabled = !peer.online || draft.sending || !(draft.text.trim() || draft.files.length);
  $('compose').querySelector('.attach').disabled = !peer.online || draft.sending;
}

function updateComposer(id) {
  if (viewKey !== `thread-${id}`) return;
  const peer = findDevice(id);
  if (peer) drawComposer(peer);
}

async function submitDraft(id) {
  const draft = draftFor(id);
  if ($('send').disabled) return;
  const peer = findDevice(id);
  if (!peer?.online) return;
  draft.error = '';
  draft.progress = '';
  draft.sending = true;
  updateComposer(id);
  try {
    await api.sendClipboard(peer.id, draft.text, draft.files.map(attachment => attachment.file), fraction => {
      const label = fraction >= 1 ? '正在发送…' : `正在准备附件 · ${Math.floor(fraction * 100)}%`;
      if (draft.progress === label) return;
      draft.progress = label;
      if (viewKey === `thread-${id}`) $('compose-hint').textContent = label;
    });
    for (const { preview } of draft.files) if (preview) URL.revokeObjectURL(preview);
    draft.files = [];
    draft.text = '';
    if (viewKey === `thread-${id}`) $('message').value = '';
  } catch (error) {
    draft.error = error.message;
  } finally {
    draft.sending = false;
    updateComposer(id);
  }
}

function showThread(peer) {
  if (viewKey !== `thread-${selected}`) {
    viewKey = `thread-${selected}`;
    update(workspace, `<header class="thread-head" id="thread-head"></header><div id="messages" class="messages" role="log" aria-label="聊天记录"></div>
      <div class="composer-wrap"><p id="compose-error" role="alert" hidden></p><form id="compose" class="composer"><ul id="draft-files" class="draft-files" aria-label="待发送附件" hidden></ul><textarea id="message" aria-label="输入消息" rows="2" placeholder="输入消息，或粘贴文件和截图…"></textarea>
        <div class="composer-actions"><button type="button" class="button attach" data-action="attach" title="选择并发送文件，每个文件最大 5 GB" aria-label="发送文件">${icon('attachment')}发送文件</button><span class="compose-hint" id="compose-hint"></span><button id="send" class="button primary send" type="submit">发送${icon('send')}</button></div>
      </form><div class="drop-indicator" aria-hidden="true">${icon('download')}松开即可发送文件</div></div>`);
    $('message').value = draftFor(selected).text;
  }
  update($('thread-head'), `${avatar(peer,'thread-avatar')}<div class="thread-profile"><h2>${safe(peer.name)}</h2><p><span class="status-dot ${peer.online ? '' : 'muted'}"></span>${peer.online ? '在线' : '离线'}<span class="middot">·</span>${platform(peer.platform)}<span class="middot">·</span>${safe(peer.ip)}</p></div><button class="button secondary" data-action="topology" title="查看路径和消息投递">${icon('network')}网络拓扑</button>`);
  const messages = $('messages');
  const atBottom = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 90;
  let previous;
  const thread = deviceMessages(peer).sort((a, b) => a.item.at - b.item.at);
  const today = new Date().toDateString();
  const items = thread.map(({ owner, item }) => {
    const day = new Date(item.at).toDateString() === today ? '今天' : date.format(item.at);
    const divider = day !== previous ? `<div class="date-divider">${safe(day)}</div>` : '';
    previous = day;
    const content = item.type === 'file' ? fileCard(owner, item) : `<div class="bubble">
      <div class="bubble-text">${safe(item.text)}</div>
    </div>`;
    return `${divider}<div class="message-row ${item.direction}" data-owner="${safe(owner)}" data-message="${safe(item.id)}"><div class="message-content">${content}
      <div class="message-time">${item.type === 'text' ? copyMessageButton(owner, item.id) : ''}<span>${time.format(item.at)}</span>${item.direction === 'out' && item.type === 'text' ? `<span class="${item.status}">${item.status === 'sent' ? icon('check') : statusOf(item)}</span>` : ''}${item.error && item.type === 'text' ? `<button class="link-button" data-action="retry" data-peer="${owner}" data-item="${item.id}" title="${safe(item.error)}">重试</button>` : ''}</div></div></div>`;
  });
  update(messages, items.length ? items.join('') : `<div class="thread-empty"><span>${icon('chat')}</span><h3>和 ${safe(peer.name)} 开始聊天</h3><p>输入消息，或将文件拖放到下方。</p><div class="action-row"><button class="button secondary" data-action="attach" ${peer.online ? '' : 'disabled'}>${icon('file')}发送文件</button><button class="button secondary" data-action="topology">${icon('network')}查看路径</button></div></div>`);
  drawComposer(peer);
  if (atBottom) messages.scrollTop = messages.scrollHeight;
}

function showTransfers() {
  const files = state.peers.flatMap(peer => deviceMessages(peer).filter(({ item }) => item.type === 'file').map(message => ({ peer, ...message }))).sort((a, b) => b.item.at - a.item.at);
  const groups = {
    all: files,
    pending: files.filter(({ item }) => item.direction === 'in' && item.status === 'offered'),
    active: files.filter(({ item }) => item.status === 'sending' || item.status === 'downloading' ||
      (item.direction === 'out' && item.status === 'offered')),
    complete: files.filter(({ item }) => item.status === 'complete'),
  };
  const matched = groups[filter];
  const filters = [['all', '全部'], ['pending', '待接收'], ['active', '进行中'], ['complete', '已完成']];
  const scrollTop = workspace.querySelector('.transfer-body')?.scrollTop || 0;
  update(workspace, `${head('文件传输', '局域网直传 · 每个文件最大 5 GB', `<button class="button secondary" data-action="open-directory">${icon('folder')}打开接收目录</button>`)}
    <div class="transfer-body"><div class="tabs" aria-label="筛选传输记录">${filters.map(([key, label]) => `<button class="tab ${filter === key ? 'active' : ''}" data-action="filter" data-filter="${key}" aria-pressed="${filter === key}">${label} · ${groups[key].length}</button>`).join('')}</div>
    ${matched.length ? `<div class="transfer-list">${matched.map(({ peer, owner, item }) => fileCard(owner, item, ` · ${item.direction === 'in' ? '来自' : '发给'} ${safe(peer.name)} · ${date.format(item.at)} ${time.format(item.at)}`)).join('')}</div>` : `<div class="thread-empty"><span>${icon('transfer')}</span><h3>${files.length ? '没有匹配的传输记录' : '暂无传输记录'}</h3><p>${files.length ? '切换筛选查看其他传输。' : '在任意设备会话中选择或拖入要发送的文件。'}</p></div>`}</div>`);
  workspace.querySelector('.transfer-body').scrollTop = scrollTop;
}

function matchesRoute(target) {
  return routeAttempt?.id === target.id && routeAttempt.ip === target.ip && routeAttempt.port === target.port;
}

async function probeRoute(id) {
  const target = findDevice(id);
  if (!target) return;
  if (routeAttempt?.pending && matchesRoute(target)) return;
  routeTarget = id;
  const attempt = { id: target.id, ip: target.ip, port: target.port, pending: true };
  routeAttempt = attempt;
  render();
  try { attempt.result = await api.topology(target.id); }
  catch (error) { attempt.error = error.message; }
  finally {
    attempt.pending = false;
    attempt.finished = Date.now();
    if (routeAttempt === attempt && page === 'topology') render();
  }
}

function routeNode({ label, name, address, symbol, unconfirmed = false }) {
  return `<li class="route-node ${unconfirmed ? 'unconfirmed' : ''}"><span class="route-tile">${icon(symbol)}</span><small>${safe(label)}</small><strong title="${safe(name)}">${safe(name)}</strong><code>${safe(address)}</code></li>`;
}

const clock = new Intl.DateTimeFormat('zh-CN', { timeStyle: 'medium', hour12: false });

function deliveryPanel(target) {
  const entries = state.deliveries.filter(entry => target?.ids.includes(entry.peerId));
  const steps = [['tcp', 'TCP 连接'], ['tls', 'TLS 指纹校验'], ['sent', '本机发出'], ['ack', '对端确认']];
  const row = (entry, index) => {
    const failed = entry.failed != null;
    const label = failed ? '未确认' : entry.ack != null ? '已确认' : '投递中';
    const total = entry.ack ?? entry.failed;
    return `<details ${index === 0 ? 'open' : ''}><summary>
      <time>${clock.format(entry.at)}</time><strong>${entry.type === 'text' ? '文本消息' : '文件邀请'}</strong>
      <span class="delivery-result ${failed ? 'failed' : ''}">${label} · ${total == null ? '…' : total + ' ms'}</span></summary>
      <div class="delivery-meta">${entry.ack != null && !reducedMotion.matches ? '<button data-action="replay" class="link-button">▷ 回放投递</button>' : ''}${safe(entry.source || '本机')} → ${safe(entry.destination || '地址不可用')} ${entry.protocol ? ' · ' + safe(entry.protocol) + ' · JSON ' + sizeOf(entry.bytes) : ''}</div>
      <ol class="delivery-steps">${steps.map(([key, title]) => `<li data-ms="${entry[key] ?? 0}" class="${entry[key] == null ? '' : 'done'}">${title}<code>${entry[key] == null ? '—' : '+' + entry[key] + ' ms'}</code></li>`).join('')}</ol>
      </details>`;
  };
  return `<section class="delivery"><header><h3>消息投递</h3><small>本次运行 · 发送记录</small></header>
    ${entries.length ? entries.map(row).join('') : `<ol class="delivery-steps">${steps.map(([, title], i) => `<li>${title}<code>0${i + 1}</code></li>`).join('')}</ol>
      <p>向${target ? safe(target.name) : '局域网设备'}发送一条消息后，这里会显示投递过程。</p>`}
    <p>时间为从发起请求算起的累计值。UDP 发现设备，HTTPS 直发消息。对端确认表示应用已收到消息，文件需对方接受后另行下载。</p></section>`;
}

function showTopology() {
  const target = findDevice(routeTarget) || state.peers.find(peer => peer.online) || state.peers[0];
  const title = head('网络拓扑', '查看局域网路径与消息投递耗时', target ?
    '<button class="button secondary" data-action="route-chat">打开会话</button>' :
    '<button class="button secondary" data-action="add">通过 IP 添加</button>');
  routeTarget = target?.id;
  const attempt = target && matchesRoute(target) ? routeAttempt : undefined;
  const result = attempt?.result;
  const hops = result?.hops || [];
  const reached = hops.some(hop => hop.ip === target?.ip);
  const connected = result?.latency != null;
  const nodes = [routeNode({ label: '本机', name: state.self.name, address: result?.source || (target ? '出口待确认' : state.addresses[0] || '等待网络'), symbol: deviceIcon(state.self.platform) })];
  for (const hop of hops) {
    if (hop.ip === target.ip) break;
    nodes.push(routeNode({ label: `第 ${hop.number} 跳 · ${hop.latency || '—'}`, name: hop.ip ? '路由节点' : '未应答', address: hop.ip || '未知地址', symbol: hop.ip ? 'network' : 'scan', unconfirmed: !hop.ip }));
  }
  nodes.push(routeNode(target ? { label: '目标设备', name: target.name, address: `${target.ip}:${target.port}`, symbol: deviceIcon(target.platform), unconfirmed: !reached } :
    { label: 'UDP 发现', name: '等待设备', address: '239.255.76.32:45832', symbol: 'scan', unconfirmed: true }));
  const status = !target ? '连接同一局域网的设备后可探测路径。' : attempt?.pending ? '正在探测 IPv4 路径与 HTTPS 连接…' : attempt?.error ||
    (result?.outsideLan ? '目标地址超出局域网范围。' : !result ? '点击开始探测，查看当前路径。' :
      !result.available ? '系统未返回路径信息。' : reached ? '目标已响应路径探测。' : '目标未响应路径探测。');
  const options = state.peers.map(peer => `<option value="${peer.id}" ${peer.id === target.id ? 'selected' : ''}>${safe(peer.name)} · ${safe(peer.ip)}</option>`).join('');
  const scroll = workspace.querySelector('.topology-body')?.scrollTop || 0;
  update(workspace, `${title}<div class="topology-body">
    ${target ? `<div class="topology-control"><label for="route-target">目标设备</label><select class="text-field" id="route-target">${options}</select>
      <button class="button primary" data-action="probe-route" ${attempt?.pending ? 'disabled' : ''}>${icon('refresh')}${attempt?.pending ? '探测中…' : result ? '重新探测' : '开始探测'}</button></div>` : ''}
    <section class="route-card ${attempt?.pending ? 'probing' : ''}">
      <header><h3>IPv4 路径</h3><span>${attempt?.finished ? clock.format(attempt.finished) : 'LAN'} &nbsp; / &nbsp; ${state.peers.filter(peer => peer.online).length} 台在线</span></header>
      <ol class="route-nodes" aria-label="当前探测路径">${nodes.join('')}</ol>
      <dl class="route-stats"><div><dt>出口网卡</dt><dd>${safe(result?.adapter || '—')}</dd></div>
      <div><dt>应答跳点</dt><dd>${result?.available ? hops.filter(hop => hop.ip).length : '—'}</dd></div>
      <div><dt>HTTPS 往返</dt><dd>${connected ? result.latency + ' ms' : result && !result.outsideLan ? '未连接' : '—'}</dd></div></dl>
    </section>
    <p class="route-note" role="status">${safe(status)}${target ? ' 探测仅显示 IP 跳点，无法还原每条消息经过的交换机或无线接入点。' : ''}</p>
    ${deliveryPanel(target)}</div>`);
  workspace.querySelector('.topology-body').scrollTop = scroll;
}

const receivedTime = new Intl.DateTimeFormat('zh-CN', { dateStyle: 'short', timeStyle: 'short' });
const fileOrder = new Intl.Collator('zh-CN', { numeric: true });
const receivedKey = file => JSON.stringify([file.peerId, file.id, file.version.modified, file.version.created]);
const totalBytes = files => files.reduce((sum, file) => sum + file.size, 0);

function updateCleanupControls() {
  const unavailable = receivedLoading || clearingFiles || Boolean(receivedError);
  const count = receivedSelection.size;
  $('received-select-all').disabled = unavailable || !receivedFiles.length;
  $('received-select-all').checked = count > 0 && count === receivedFiles.length;
  $('received-select-all').indeterminate = count > 0 && count < receivedFiles.length;
  $('clear-selected').disabled = unavailable || !count;
  $('clear-selected').textContent = count ? `清理所选（${count}）` : '清理所选';
  $('clear-all').disabled = unavailable || !receivedFiles.length;
  $('refresh-received').disabled = receivedLoading || clearingFiles;
}

function showReceivedFiles() {
  if (page !== 'settings' || !$('received-files')) return;
  const unavailable = receivedLoading || clearingFiles || Boolean(receivedError);
  const files = [...receivedFiles].sort((a, b) => {
    if (receivedSort === 'largest') return b.size - a.size || b.at - a.at;
    if (receivedSort === 'smallest') return a.size - b.size || b.at - a.at;
    if (receivedSort === 'name') return fileOrder.compare(a.name, b.name) || b.at - a.at;
    if (receivedSort === 'oldest') return a.at - b.at;
    return b.at - a.at;
  });
  $('received-total').textContent = receivedError || (clearingFiles ? '正在清理…' : receivedLoading ? '正在统计…' :
    `总占用 ${sizeOf(totalBytes(files))} · ${files.length} 个文件`);
  update($('received-files'), files.map(file => {
    const key = safe(receivedKey(file));
    return `<li class="received-row">
      <input type="checkbox" data-received-key="${key}" aria-label="选择 ${safe(file.name)}"${unavailable ? ' disabled' : ''}>
      <div class="received-info"><strong title="${safe(file.name)}">${safe(file.name)}</strong><small title="${safe(file.path)}">${safe(file.path)}</small>
        <small>${sizeOf(file.size)} · ${receivedTime.format(file.at)}</small></div>
      <div class="action-row">${previewButton(file, `data-peer="${safe(file.peerId)}" data-item="${safe(file.id)}"`)}
      <button class="icon-button" data-action="reveal" data-peer="${safe(file.peerId)}" data-item="${safe(file.id)}" title="显示文件" aria-label="显示 ${safe(file.name)}">${icon('folder')}</button></div>
    </li>`;
  }).join(''));
  for (const box of $('received-files').querySelectorAll('input')) box.checked = receivedSelection.has(box.dataset.receivedKey);
  $('received-empty').hidden = files.length > 0 || unavailable;
  updateCleanupControls();
}

async function loadReceivedFiles() {
  const request = ++receivedRequest;
  receivedLoading = true;
  receivedError = '';
  showReceivedFiles();
  try {
    const files = await api.receivedFiles();
    if (request !== receivedRequest) return;
    receivedFiles = files;
    const keys = new Set(files.map(receivedKey));
    for (const key of receivedSelection) if (!keys.has(key)) receivedSelection.delete(key);
  } catch (error) {
    if (request === receivedRequest) receivedError = error.message;
  } finally {
    if (request === receivedRequest) {
      receivedLoading = false;
      showReceivedFiles();
    }
  }
}

function confirmCleanup(all) {
  cleanupTargets = all ? receivedFiles : receivedFiles.filter(file => receivedSelection.has(receivedKey(file)));
  if (!cleanupTargets.length || clearingFiles) return;
  $('cleanup-title').textContent = all ? '清理全部接收文件' : '清理所选接收文件';
  $('cleanup-detail').textContent = `将永久删除 ${cleanupTargets.length} 个文件（${sizeOf(totalBytes(cleanupTargets))}）。传输记录会保留。`;
  $('cleanup-dialog').showModal();
}

async function clearReceivedFiles() {
  if (clearingFiles || !cleanupTargets.length) return;
  const targets = cleanupTargets.map(({ peerId, id, version }) => ({ peerId, id, version }));
  $('cleanup-dialog').close();
  clearingFiles = true;
  showReceivedFiles();
  await act(async () => {
    const { removed, bytes, skipped } = await api.clearReceived(targets);
    const summary = `已清理 ${removed} 个文件，释放 ${sizeOf(bytes)}`;
    notice(skipped ? `${summary}。${skipped} 个文件已变化或无法删除。` : summary, Boolean(skipped));
  });
  clearingFiles = false;
  await loadReceivedFiles();
}

function showSettings() {
  if (viewKey !== 'settings') {
    viewKey = 'settings';
    receivedHistory = undefined;
    receivedSelection.clear();
    update(workspace, `${head('设置', '管理本机、消息提醒和接收文件。', '<button class="button secondary" data-action="about">关于星联</button>')}
      <div class="settings-body"><section id="my-profile" class="my-profile"></section><section class="settings-card"><div class="settings-heading"><i>${icon('laptop')}</i><h3>设备名称</h3></div>
        <p>其他星联设备将看到此名称。</p><form id="rename-form" class="name-form"><input id="device-name" type="text" maxlength="48" required aria-label="设备名称" autocomplete="off" class="text-field"><button class="button primary" type="submit">保存</button></form></section>
      <section class="settings-card"><div class="settings-heading"><i>${icon('folder')}</i><h3>默认接收目录</h3></div>
        <p>点击接收后，文件将保存到此目录。</p><div class="directory-row"><span id="directory-path"></span><button class="button secondary" data-action="open-directory">${icon('folder')}打开目录</button><button class="button secondary" data-action="directory">更改目录</button></div></section>
      <section class="settings-card"><div class="settings-heading"><i>${icon('file')}</i><h3>传输文件管理</h3></div>
        <p>仅列出可核对保存记录的接收文件，旧版缺少记录的文件需手动管理。</p>
        <div class="received-toolbar"><strong id="received-total" role="status"></strong><div class="received-sort">
          <select class="text-field" id="received-sort" aria-label="文件排序"><option value="newest">最新优先</option><option value="oldest">最早优先</option><option value="largest">从大到小</option><option value="smallest">从小到大</option><option value="name">按文件名</option></select>
          <button class="icon-button" id="refresh-received" data-action="refresh-received" title="刷新文件列表" aria-label="刷新文件列表">${icon('refresh')}</button></div></div>
        <div class="received-toolbar received-actions"><label><input type="checkbox" id="received-select-all">全选</label><div>
          <button class="button secondary small" id="clear-selected" data-action="clear-selected">清理所选</button>
          <button class="button danger small" id="clear-all" data-action="clear-all">一键清理</button></div></div>
        <ul class="received-files" id="received-files" aria-label="本地接收文件"></ul><p id="received-empty" hidden>暂无可清理的接收文件。</p></section>
      <section class="settings-card setting-toggle"><div><div class="settings-heading"><i>${icon('bell')}</i><h3><label for="notification-sound">消息提示音</label></h3></div>
        <p id="notification-sound-help">收到消息或文件时播放提示音。</p></div><input type="checkbox" role="switch" class="switch" id="notification-sound" aria-describedby="notification-sound-help"></section>
      <section class="settings-card"><div class="settings-heading"><i>${icon('network')}</i><h3>本机连接地址</h3></div><p>对方可以用下方地址手动连接本机。</p><div id="all-addresses" class="settings-addresses"></div></section>
      <section class="settings-card setting-toggle"><div><div class="settings-heading"><i>${icon('trash')}</i><h3>卸载星联</h3></div>
        <p>${state.self.platform === 'win32' ? '打开 Windows 已安装的应用，在列表中卸载星联。' : '在 Finder 中定位星联，退出应用后将其移到废纸篓。'}</p></div>
        <button class="button danger" data-action="uninstall">手动卸载</button></section></div>`);
    $('device-name').value = state.settings.name;
    $('received-sort').value = receivedSort;
  }
  let sent = 0, received = 0, files = 0;
  const localFiles = [];
  for (const [peer, rows] of Object.entries(state.threads)) {
    for (const item of rows) {
      if (item.type === 'file' && item.status === 'complete') files++;
      if (item.saved) localFiles.push([peer, item.id]);
      if (item.type !== 'text' || item.status !== 'sent') continue;
      if (item.direction === 'in') received++;
      else sent++;
    }
  }
  update($('my-profile'), `<div class="identity">
    ${avatar({ ...state.self, online: Boolean(state.addresses.length) }, 'self-avatar')}
    <div><h3 title="${safe(state.self.name)}">${safe(state.self.name)}</h3>
    <p>${platform(state.self.platform)} · ${state.addresses.length ? state.addresses.length + ' 个本机地址' : '未连接局域网'}</p></div></div>
    <dl><div><dt>发出消息</dt><dd>${sent}</dd></div><div><dt>收到消息</dt><dd>${received}</dd></div><div><dt>已传文件</dt><dd>${files}</dd></div></dl>`);
  $('directory-path').textContent = state.settings.downloadDir;
  $('notification-sound').checked = state.settings.notificationSound;
  update($('all-addresses'), state.addresses.length ? state.addresses.map(addressRow).join('') : '<p>当前没有可用的局域网地址。</p>');
  const history = JSON.stringify(localFiles);
  if (receivedHistory !== history) {
    receivedHistory = history;
    if (!clearingFiles) void loadReceivedFiles();
  }
}

function render() {
  if (!state) return;
  if (document.body.dataset.page !== page) document.body.dataset.page = page;
  const brand = document.querySelector('.brand');
  brand.title = page === 'home' && !reducedMotion.matches ? '重播启动动画' : '星联首页';
  brand.setAttribute('aria-label', brand.title);
  document.querySelector('.sidebar').hidden = page !== 'chat';
  const ids = page === 'chat' ? findDevice(selected)?.ids || [] : [];
  const group = ids.join(',');
  if (group !== viewedGroup) {
    viewedGroup = group;
    void act(() => api.view(ids[0] || null, ids));
  }
  drawSidebar();
  for (const node of document.querySelectorAll('[data-nav]')) {
    node.classList.toggle('active', node.dataset.nav === page);
    node.setAttribute('aria-current', node.dataset.nav === page ? 'page' : 'false');
  }
  if (page === 'settings') return showSettings();
  if (page === 'topology') {
    viewKey = 'topology';
    return showTopology();
  }
  if (page === 'transfers') {
    viewKey = 'transfers';
    return showTransfers();
  }
  if (page === 'chat') {
    const peer = findDevice(selected);
    if (peer) return showThread(peer);
    viewKey = 'devices';
    return update(workspace, `<div class="thread-empty"><span>${icon('scan')}</span>
      <h3>${state.peers.length ? '选择设备开始会话' : '等待设备上线'}</h3>
      <p>${state.peers.length ? '选择左侧设备，发送消息或文件。' : '在同一局域网的另一台电脑上打开星联。'}</p>
      <button class="button primary" data-action="add">${icon('plus')}通过 IP 添加</button></div>`);
  }
  viewKey = 'home';
  overview();
}

const actions = {
  fold: () => {
    offlineFolded = !offlineFolded;
    drawSidebar();
    $('peers').querySelector('[data-action="fold"]')?.focus({ preventScroll: true });
  },
  pin: node => {
    const peer = findDevice(node.dataset.peer);
    if (!peer) return;
    const remove = peer.ids.some(id => pinned.has(id));
    for (const id of peer.ids) remove ? pinned.delete(id) : pinned.add(id);
    try { localStorage.setItem('pinnedPeers', JSON.stringify([...pinned])); }
    catch { notice('本次置顶仅在当前窗口生效'); }
    drawSidebar();
    $('peers').querySelector(`[data-action="pin"][data-peer="${CSS.escape(peer.id)}"]`)?.focus();
  },
  home: node => {
    if (page === 'home' && node.matches('.brand') && !reducedMotion.matches) return launch.play();
    changePage('home');
  },
  devices: () => {
    $('search').value = '';
    changePage('chat', null);
    $('search').focus();
  },
  chat: () => {
    const target = findDevice(selected) || state.peers.find(peer => peer.ids.some(id => state.unread[id]))
      || state.peers.find(peer => peer.online) || state.peers[0];
    if (target) changePage('chat', target.id);
    else actions.devices();
  },
  transfers: () => changePage('transfers'),
  'view-files': node => { filter = node.dataset.filter; changePage('transfers'); },
  topology: () => {
    const target = findDevice(selected) || findDevice(routeTarget) || state.peers.find(peer => peer.online) || state.peers[0];
    routeTarget = target?.id;
    changePage('topology');
    if (target && !matchesRoute(target)) void probeRoute(target.id);
  },
  replay: async button => {
    const steps = [...button.closest('details').querySelectorAll('[data-ms]')];
    const total = Number(steps.at(-1).dataset.ms) || 1;
    button.disabled = true;
    button.textContent = '回放中…';
    try {
      // Stretch the measured timeline to three seconds without issuing network requests.
      await Promise.all(steps.map(step => step.animate([
        { opacity: 0.32 }, { opacity: 1, color: '#f3c891', transform: 'translateY(-4px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ], { duration: 420, delay: 3000 * Number(step.dataset.ms) / total, fill: 'backwards' }).finished));
    } finally {
      button.disabled = false;
      button.textContent = '▷ 回放投递';
    }
  },
  'route-chat': () => changePage('chat', routeTarget),
  'probe-route': () => { void probeRoute($('route-target').value); },
  settings: () => changePage('settings'),
  about: () => window.openAbout(),
  peer: node => {
    const id = node.dataset.peer;
    if (page === 'topology') return void probeRoute(id);
    changePage('chat', findDevice(selected)?.id === id ? selected : id);
  },
  filter: node => {
    filter = node.dataset.filter;
    workspace.querySelector('.transfer-body').scrollTop = 0;
    render();
    workspace.querySelector('.tab.active')?.focus();
  },
  add: () => { $('add-error').hidden = true; $('add-dialog').showModal(); $('address').focus(); },
  'close-dialog': () => $('add-dialog').close(),
  refresh: async () => {
    if (refreshing) return;
    refreshing = true;
    render();
    await act(() => api.refresh());
    setTimeout(() => { refreshing = false; render(); }, 900);
  },
  copy: node => act(async () => { await api.copy(node.dataset.address); notice('已复制连接地址'); }),
  'copy-message': node => act(async () => {
    await api.copyMessage(node.dataset.peer, node.dataset.item);
    notice('已复制消息');
  }),
  attach: () => act(() => api.chooseFiles(findDevice(selected).id)),
  'remove-paste': node => {
    draftFor(selected).error = '';
    const [attachment] = draftFor(selected).files.splice(Number(node.dataset.index), 1);
    if (attachment?.preview) URL.revokeObjectURL(attachment.preview);
    updateComposer(selected);
    $('message').focus();
  },
  accept: node => act(() => api.accept(node.dataset.peer, node.dataset.item, false)),
  'save-as': node => act(() => api.accept(node.dataset.peer, node.dataset.item, true)),
  decline: node => act(() => api.decline(node.dataset.peer, node.dataset.item)),
  retry: node => act(() => api.retry(node.dataset.peer, node.dataset.item)),
  preview: showPreview,
  'close-preview': () => viewer.close(),
  reveal: node => act(() => api.reveal(node.dataset.peer, node.dataset.item)),
  directory: () => act(() => api.directory()),
  'open-directory': () => act(() => api.openDirectory()),
  uninstall: () => act(() => api.uninstall()),
  'refresh-received': loadReceivedFiles,
  'clear-selected': () => confirmCleanup(false),
  'clear-all': () => confirmCleanup(true),
  'cancel-cleanup': () => $('cleanup-dialog').close(),
};

document.addEventListener('click', event => {
  const target = event.target.closest('[data-action]');
  if (target?.matches('a.brand')) event.preventDefault();
  if (target && state && !target.disabled) actions[target.dataset.action]?.(target);
});

document.addEventListener('submit', event => {
  event.preventDefault();
  if (event.target.id === 'add-form') {
    if (connecting) return;
    connecting = true;
    $('connect').disabled = true;
    $('connect').textContent = '正在连接…';
    $('add-error').hidden = true;
    api.add($('address').value).then(async id => {
      state = await api.get();
      $('add-dialog').close();
      $('address').value = '';
      $('search').value = '';
      if (page === 'topology') void probeRoute(id);
      else changePage('chat', id);
    }).catch(error => {
      $('add-error').textContent = error.message;
      $('add-error').hidden = false;
    }).finally(() => {
      connecting = false;
      $('connect').disabled = false;
      $('connect').textContent = '连接设备';
    });
  } else if (event.target.id === 'compose') {
    void submitDraft(selected);
  } else if (event.target.id === 'cleanup-form') {
    void clearReceivedFiles();
  } else if (event.target.id === 'rename-form') {
    void act(async () => {
      const input = $('device-name');
      const save = event.target.querySelector('button');
      if (save.disabled) return;
      save.disabled = true;
      const name = input.value;
      try {
        await api.rename(name);
        state = await api.get();
        if (input.value === name) input.value = state.settings.name;
        render();
        notice('设备名称已保存');
      } finally {
        save.disabled = false;
      }
    });
  }
});

document.addEventListener('input', event => {
  if (event.target.id === 'search' && state) drawSidebar();
  if (event.target.id === 'message') {
    draftFor(selected).error = '';
    draftFor(selected).text = event.target.value;
    updateComposer(selected);
  }
});

document.addEventListener('change', event => {
  const toggle = event.target;
  if (toggle.id === 'route-target') return void probeRoute(toggle.value);
  if (toggle.id === 'received-sort') {
    receivedSort = toggle.value;
    return showReceivedFiles();
  }
  if (toggle.id === 'received-select-all') {
    receivedSelection.clear();
    if (toggle.checked) for (const file of receivedFiles) receivedSelection.add(receivedKey(file));
    return showReceivedFiles();
  }
  if (toggle.dataset.receivedKey) {
    const key = toggle.dataset.receivedKey;
    if (toggle.checked) receivedSelection.add(key);
    else receivedSelection.delete(key);
    return updateCleanupControls();
  }
  if (toggle.id !== 'notification-sound') return;
  const enabled = toggle.checked;
  toggle.disabled = true;
  void act(async () => {
    try {
      await api.notificationSound(enabled);
      if (!enabled) notificationChime.pause();
    } catch (error) {
      toggle.checked = state.settings.notificationSound;
      throw error;
    } finally {
      toggle.disabled = false;
    }
  });
});

document.addEventListener('paste', event => {
  if (event.target.id !== 'message' || !event.clipboardData?.files.length) return;
  event.preventDefault();
  const draft = draftFor(selected);
  if (draft.sending) return;
  const files = [...event.clipboardData.files];
  if (files.some(file => file.size > 5 * 1024 ** 3)) {
    notice('未添加附件，单个文件不能超过 5 GB', true);
    return;
  }
  draft.error = '';
  const log = $('messages');
  const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 90;
  for (const file of files) {
    const preview = mediaType(file).startsWith('image/') && file.size <= 64 * 1024 * 1024 ? URL.createObjectURL(file) : '';
    draft.files.push({ file, preview });
  }
  updateComposer(selected);
  if (atBottom) log.scrollTop = log.scrollHeight;
});

document.addEventListener('keydown', event => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) {
    event.preventDefault();
    if (page !== 'chat') changePage('chat', null);
    $('search').focus();
    $('search').select();
  }
  if (event.target.id === 'message' && event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
    event.preventDefault();
    $('compose').requestSubmit();
  }
});

function canDrop(event) {
  return viewKey?.startsWith('thread-') && findDevice(selected)?.online && event.dataTransfer.types.includes('Files');
}

window.addEventListener('dragover', event => {
  event.preventDefault();
  const allowed = canDrop(event);
  event.dataTransfer.dropEffect = allowed ? 'copy' : 'none';
  workspace.classList.toggle('dragging', allowed);
});
window.addEventListener('dragleave', event => {
  if (!event.relatedTarget) workspace.classList.remove('dragging');
});
window.addEventListener('drop', event => {
  event.preventDefault();
  workspace.classList.remove('dragging');
  if (api?.dropFiles && canDrop(event)) void act(() => api.dropFiles(findDevice(selected).id, [...event.dataTransfer.files]));
});

if (api) {
  launch.play();
  api.onNotice(message => notice(message, true));
  api.onState((value, alerts = []) => {
    state = value;
    render();
    if (alerts.length) showIncoming(alerts);
  });
  api.get().then(value => { state = value; render(); }).catch(error => {
    launch.finish();
    update(workspace, `${head('无法启动', safe(error.message))}<div class="thread-empty"><span>${icon('alert')}</span><p>请重新打开星联。</p></div>`);
  });
} else {
  update(workspace, `${head('星联桌面应用', '请从桌面应用打开星联。')}`);
}
