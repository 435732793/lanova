'use strict';

(() => {
  const host = window.xinglian;
  const dialog = document.getElementById('about-dialog');
  const about = document.getElementById('about-page');
  const system = document.getElementById('system-page');
  const refresh = document.getElementById('system-refresh');
  const copy = document.getElementById('support-copy');
  const status = document.getElementById('about-status');
  const stamp = document.getElementById('system-stamp');
  const missing = '暂不可用';
  let request = 0;
  let current;
  const capacity = n => Number.isFinite(n) && n >= 0 ? (n / 1024 ** 3).toLocaleString('zh-CN', { maximumFractionDigits: 1 }) + ' GiB' : missing;
  const label = (id, value) => { document.getElementById(id).textContent = value || missing; };

  function render(info) {
    label('about-version', [info.product, info.version, info.runtime].filter(Boolean).join(' · '));
    label('about-path', info.location);
    label('about-os', info.os);
    label('about-arch', info.arch);
    label('system-model', info.model || info.processor);
    label('system-os', info.os);
    label('system-cpu', info.processor);
    label('system-build', info.systemBuild);
    label('system-arch', info.hardware);
    label('process-arch', info.arch);
    label('system-cores', info.cores);
    label('system-memory', info.memory ? capacity(info.memory) : missing);
    const bar = document.getElementById('disk-usage');
    bar.hidden = !(info.total > 0 && Number.isFinite(info.available) && info.available >= 0 && info.available <= info.total);
    if (!bar.hidden) bar.value = (1 - info.available / info.total) * 100;
    label('system-disk', bar.hidden ? missing :
      `可用 ${capacity(info.available)} / 共 ${capacity(info.total)} · 已用 ${bar.value.toFixed(1)}%`);
    stamp.textContent = info.collected ? '采集于 ' + new Date(info.collected).toLocaleTimeString('zh-CN') : missing;
  }

  async function load() {
    const id = ++request;
    refresh.disabled = copy.disabled = true;
    stamp.textContent = '正在读取本机信息…';
    status.textContent = '';
    try {
      const info = await host.systemInfo();
      if (id !== request) return;
      render(info);
      current = info;
      copy.disabled = false;
    } catch {
      if (id !== request) return;
      stamp.textContent = status.textContent = '读取失败，请刷新重试';
    } finally {
      if (id === request) refresh.disabled = false;
    }
  }

  function showSystem(active) {
    about.hidden = active;
    system.hidden = !active;
    dialog.setAttribute('aria-labelledby', active ? 'system-title' : 'about-title');
    dialog.scrollTop = 0;
    document.getElementById(active ? 'about-back' : 'system-open').focus();
    if (active) void load();
  }

  window.openAbout = () => {
    if (dialog.open) return true;
    if (document.querySelector('dialog[open]') || !dialog.showModal) return false;
    dialog.showModal();
    showSystem(false);
    void load();
    return dialog.open;
  };
  document.getElementById('system-open').onclick = () => showSystem(true);
  document.getElementById('about-back').onclick = () => showSystem(false);
  refresh.onclick = load;
  dialog.querySelector('.about-close').onclick = () => dialog.close();
  dialog.addEventListener('close', () => { request++; });
  copy.onclick = async () => {
    // Deliberately omit paths, host name, identifiers and hardware details.
    const text = [current.product, current.version, current.os, current.arch].filter(Boolean).join(' · ');
    try {
      await (host.copySupport || host.copy)(text);
      status.textContent = '已复制产品、版本、系统和进程架构';
    } catch { status.textContent = '复制失败，请重试'; }
  };
  // No trusted update endpoint has been provisioned. Never contact a guessed URL.
  document.getElementById('update-check').onclick = () => {
    status.textContent = '更新服务未配置，无法在线检查。可继续使用本地功能。';
  };
})();
