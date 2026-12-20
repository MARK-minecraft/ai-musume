/* AI娘图鉴 · ai-musume — 零依赖前端逻辑 */
const REPO_URL = 'https://github.com/MARK-minecraft/ai-musume';
const FAV_KEY = 'aimusume:favs';
const THEME_KEY = 'aimusume:theme';
const ALL = '全部';

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

const state = { vendor: ALL, kind: ALL, favOnly: false, q: '' };
let manifest = null;
let items = [];        // [{ c, v }]
let favs = new Set(loadJSON(FAV_KEY, []));
let currentKey = null;
let deferredPrompt = null;
let closingFromPop = false;
let toastTimer = 0;

const detail = $('#detail');
const detailBody = $('#detail-body');
const toastEl = $('#toast');

/* ------------------------------ 工具函数 ------------------------------ */

function loadJSON(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}

function esc(s = '') {
  return String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function glyph(c) {
  return (c.name || '?').trim().charAt(0);
}

function saveFavs() {
  try { localStorage.setItem(FAV_KEY, JSON.stringify([...favs])); } catch { /* 忽略隐私模式写入失败 */ }
}

function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2000);
}

async function copyText(text, okMsg = '已复制到剪贴板') {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    toast(okMsg);
  } catch {
    toast('复制失败，请手动选择文本复制');
  }
}

/* ------------------------------ 主题 ------------------------------ */

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $('#btn-theme').textContent = theme === 'dark' ? '☀' : '☾';
}

function initTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  applyTheme(saved || (prefersDark ? 'dark' : 'light'));
  $('#btn-theme').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    try { localStorage.setItem(THEME_KEY, next); } catch { /* ignore */ }
  });
}

/* ------------------------------ 筛选与渲染 ------------------------------ */

function filteredItems() {
  const q = state.q.trim().toLowerCase();
  return items.filter(({ c, v }) => {
    if (state.vendor !== ALL && c.vendor !== state.vendor) return false;
    if (state.kind !== ALL && (v.tags[0] ?? '其他') !== state.kind) return false;
    if (state.favOnly && !favs.has(v.key)) return false;
    if (q) {
      const hay = [
        c.name, c.alias, c.vendor, c.product, c.tagline, c.personality, c.identity,
        v.name, v.tags.join(' '), v.prompt, c.styleName
      ].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function renderHeroStats() {
  const s = manifest.stats;
  const vendors = new Set(manifest.characters.map(c => c.vendor)).size;
  const styles = Object.keys(manifest.styles || {}).length;
  $('#hero-stats').innerHTML = `
    <span class="stat"><b>${s.characters}</b> 位 AI 娘</span>
    <span class="stat"><b>${vendors}</b> 家厂商</span>
    <span class="stat"><b>${s.variants}</b> 套形象</span>
    <span class="stat"><b>${s.images}</b> 张立绘</span>
    <span class="stat"><b>${styles}</b> 种画风</span>`;
}

function renderChips() {
  const vendorBox = $('#vendor-chips');
  const vendors = [];
  for (const c of manifest.characters) {
    if (!vendors.some(x => x.name === c.vendor)) vendors.push({ name: c.vendor, accent: c.accent });
  }
  vendorBox.innerHTML = [
    `<button class="chip" type="button" data-vendor="${ALL}" aria-pressed="${state.vendor === ALL}">${ALL}</button>`,
    ...vendors.map(x => `<button class="chip" type="button" data-vendor="${esc(x.name)}" aria-pressed="${state.vendor === x.name}"><span class="dot" style="background:${esc(x.accent)}"></span>${esc(x.name)}</button>`)
  ].join('');

  const kindBox = $('#kind-chips');
  const kinds = [];
  for (const { v } of items) {
    const k = v.tags[0] ?? '其他';
    if (!kinds.includes(k)) kinds.push(k);
  }
  kindBox.innerHTML = [
    `<button class="chip" type="button" data-kind="${ALL}" aria-pressed="${state.kind === ALL}">${ALL}</button>`,
    ...kinds.map(k => `<button class="chip" type="button" data-kind="${esc(k)}" aria-pressed="${state.kind === k}">${esc(k)}</button>`),
    `<button class="chip" type="button" data-favonly="1" aria-pressed="${state.favOnly}">♥ 我的收藏</button>`
  ].join('');
}

function cardHTML({ c, v }) {
  const fav = favs.has(v.key);
  const media = v.image
    ? `<img src="./${esc(v.image)}" alt="${esc(c.name)} ${esc(v.name)}" loading="lazy" decoding="async">`
    : `<div class="ph-glyph">${esc(glyph(c))}</div><span class="ph-note">立绘待生成</span>`;
  return `<article class="card" data-key="${esc(v.key)}">
    <button class="card-hit" type="button" aria-label="查看 ${esc(c.name)} ${esc(v.name)}">
      <div class="thumb${v.image ? '' : ' placeholder'}" style="--accent:${esc(c.accent)}">
        ${media}
        <span class="badge">${esc(v.name)}</span>
      </div>
      <div class="card-meta">
        <div>
          <h3>${esc(c.name)} <span>· ${esc(v.name)}</span></h3>
          <p>${esc(c.tagline)}</p>
        </div>
      </div>
    </button>
    <button class="fav-btn" type="button" data-fav-key="${esc(v.key)}" aria-pressed="${fav}" aria-label="收藏 ${esc(c.name)} ${esc(v.name)}">${fav ? '♥' : '♡'}</button>
  </article>`;
}

function render() {
  const list = filteredItems();
  $('#count').textContent = list.length;
  const grid = $('#grid');
  const empty = $('#empty');
  if (!list.length) {
    grid.innerHTML = '';
    empty.hidden = false;
    return;
  }
  empty.hidden = true;
  grid.innerHTML = list.map(cardHTML).join('');
}

function refreshChipStates() {
  $$('#vendor-chips .chip').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.vendor === state.vendor)));
  $$('#kind-chips .chip[data-kind]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.kind === state.kind)));
  const favChip = $('#kind-chips .chip[data-favonly]');
  if (favChip) favChip.setAttribute('aria-pressed', String(state.favOnly));
}

/* ------------------------------ 收藏 ------------------------------ */

function toggleFav(key) {
  if (favs.has(key)) {
    favs.delete(key);
    toast('已取消收藏');
  } else {
    favs.add(key);
    toast('已加入收藏 ♥');
  }
  saveFavs();
  $$(`[data-fav-key="${CSS.escape(key)}"]`).forEach(btn => {
    const on = favs.has(key);
    btn.setAttribute('aria-pressed', String(on));
    if (btn.classList.contains('fav-btn')) {
      btn.textContent = on ? '♥' : '♡';
    } else {
      btn.textContent = on ? '♥ 已收藏' : '♡ 收藏';
    }
  });
  if (state.favOnly) render();
}

/* ------------------------------ 详情弹窗 ------------------------------ */

function findItem(key) {
  return items.find(x => x.v.key === key);
}

function keyFromHash() {
  const m = location.hash.match(/^#\/([a-z0-9]+)\/([a-z0-9-]+)$/i);
  if (!m) return null;
  const key = `${m[1]}-${m[2]}`;
  return items.some(x => x.v.key === key) ? key : null;
}

function openDetail(key, { push = true } = {}) {
  const item = findItem(key);
  if (!item) return;
  const { c, v } = item;
  const prevItem = items[(items.indexOf(item) - 1 + items.length) % items.length];
  const nextItem = items[(items.indexOf(item) + 1) % items.length];
  const fav = favs.has(v.key);
  const stylePrompt = manifest.styles?.[c.style]?.prompt ?? '';
  const media = v.image
    ? `<img src="./${esc(v.image)}" alt="${esc(c.name)} ${esc(v.name)}">`
    : `<div class="placeholder"><div class="ph-glyph">${esc(glyph(c))}</div><span class="ph-note">立绘待生成</span></div>`;

  detailBody.innerHTML = `
    <div class="detail-media" style="--accent:${esc(c.accent)}">
      ${media}
      <div class="media-nav">
        <button type="button" data-nav="${esc(prevItem.v.key)}">← 上一个</button>
        <span style="font-size:12px;color:var(--muted)">${items.indexOf(item) + 1} / ${items.length}</span>
        <button type="button" data-nav="${esc(nextItem.v.key)}">下一个 →</button>
      </div>
    </div>
    <div class="detail-info">
      <div class="pill-row">
        <span class="pill">${esc(c.vendor)}</span>
        ${c.product ? `<span class="pill plain">${esc(c.product)}</span>` : ''}
        <span class="pill plain">${esc(v.name)}</span>
        ${v.tags.map(t => `<span class="pill plain">#${esc(t)}</span>`).join('')}
      </div>
      <h2>${esc(c.name)}${c.alias ? `<small>${esc(c.alias)}</small>` : ''}</h2>
      <p class="tagline">${esc(c.tagline)}</p>
      <div class="swatches">
        ${(c.palette || []).map(p => `<span class="swatch"><i style="background:${esc(p.hex)}"></i>${esc(p.name)} ${esc(p.hex)}</span>`).join('')}
      </div>
      <p class="personality">${esc(c.personality)}</p>

      <div class="block">
        <div class="block-head"><span>完整提示词</span><button class="copy-btn" type="button" data-copy="final">复制</button></div>
        <pre class="prompt">${esc(v.finalPrompt)}</pre>
      </div>

      <details class="layers">
        <summary>查看分层与负面提示词</summary>
        <dl>
          <dt>身份层（所有形象共用）</dt><dd>${esc(c.identity)}</dd>
          <dt>形象层（当前形象）</dt><dd>${esc(v.prompt)}</dd>
          <dt>风格层 · ${esc(c.styleName)}</dt><dd>${esc(stylePrompt)}</dd>
          <dt>负面提示词</dt><dd>${esc(v.negative)}</dd>
        </dl>
      </details>

      <p class="detail-meta">${v.image
        ? `立绘信息：${esc(v.imageMeta?.model ?? '未知模型')}${v.imageMeta?.method ? ' · ' + esc(v.imageMeta.method) : ''}`
        : '这一套形象还没有立绘，欢迎按提示词生成后提交 PR。'}</p>

      <div class="detail-actions">
        <button class="btn btn-soft" type="button" data-fav-key="${esc(v.key)}" aria-pressed="${fav}">${fav ? '♥ 已收藏' : '♡ 收藏'}</button>
        <button class="btn btn-soft" type="button" data-copy="negative">复制负面提示词</button>
        <button class="btn btn-soft" type="button" data-gacha="1">✦ 再抽一张</button>
      </div>
    </div>`;

  // 把 toast 移进 dialog，避免被模态层遮挡
  detail.appendChild(toastEl);

  currentKey = key;
  if (!detail.open) detail.showModal();
  detailBody.scrollTop = 0;
  if (push) history.pushState({ detail: key }, '', `#/${c.id}/${v.id}`);
}

detail.addEventListener('close', () => {
  if (!closingFromPop && keyFromHash()) {
    history.pushState(null, '', location.pathname + location.search);
  }
  closingFromPop = false;
  currentKey = null;
  document.body.appendChild(toastEl);
});

window.addEventListener('popstate', () => {
  const key = keyFromHash();
  if (key) {
    openDetail(key, { push: false });
  } else if (detail.open) {
    closingFromPop = true;
    detail.close();
  }
});

/* ------------------------------ 随机抽卡 ------------------------------ */

function gacha() {
  const pool = items.filter(x => x.v.image);
  const list = pool.length ? pool : items;
  if (!list.length) return;
  const pick = list[Math.floor(Math.random() * list.length)];
  openDetail(pick.v.key);
}

/* ------------------------------ 事件绑定 ------------------------------ */

function bindEvents() {
  const search = $('#search');
  let searchTimer = 0;
  search.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.q = search.value;
      render();
    }, 120);
  });
  search.addEventListener('keydown', e => {
    if (e.key === 'Escape') { search.value = ''; state.q = ''; render(); }
  });

  $('#vendor-chips').addEventListener('click', e => {
    const btn = e.target.closest('[data-vendor]');
    if (!btn) return;
    state.vendor = btn.dataset.vendor;
    refreshChipStates();
    render();
  });

  $('#kind-chips').addEventListener('click', e => {
    const favBtn = e.target.closest('[data-favonly]');
    if (favBtn) {
      state.favOnly = !state.favOnly;
      refreshChipStates();
      render();
      return;
    }
    const btn = e.target.closest('[data-kind]');
    if (!btn) return;
    state.kind = btn.dataset.kind;
    refreshChipStates();
    render();
  });

  $('#grid').addEventListener('click', e => {
    const favBtn = e.target.closest('.fav-btn');
    if (favBtn) {
      toggleFav(favBtn.dataset.favKey);
      return;
    }
    const hit = e.target.closest('.card-hit');
    if (hit) openDetail(hit.closest('.card').dataset.key);
  });

  $('#btn-gacha').addEventListener('click', gacha);
  $('#btn-reset').addEventListener('click', () => {
    Object.assign(state, { vendor: ALL, kind: ALL, favOnly: false, q: '' });
    search.value = '';
    refreshChipStates();
    render();
  });

  $('#detail-close').addEventListener('click', () => detail.close());
  detail.addEventListener('click', e => {
    // 点击遮罩关闭
    if (e.target === detail) { detail.close(); return; }
    const nav = e.target.closest('[data-nav]');
    if (nav) { openDetail(nav.dataset.nav); return; }
    const copyBtn = e.target.closest('[data-copy]');
    if (copyBtn) {
      const item = findItem(currentKey);
      if (!item) return;
      if (copyBtn.dataset.copy === 'final') copyText(item.v.finalPrompt, '已复制完整提示词');
      else copyText(item.v.negative, '已复制负面提示词');
      return;
    }
    const favBtn = e.target.closest('[data-fav-key]');
    if (favBtn) { toggleFav(favBtn.dataset.favKey); return; }
    if (e.target.closest('[data-gacha]')) gacha();
  });

  detail.addEventListener('keydown', e => {
    if (!currentKey) return;
    const idx = items.findIndex(x => x.v.key === currentKey);
    if (e.key === 'ArrowLeft') openDetail(items[(idx - 1 + items.length) % items.length].v.key);
    if (e.key === 'ArrowRight') openDetail(items[(idx + 1) % items.length].v.key);
  });
}

function bindPWA() {
  const installBtn = $('#btn-install');
  if (window.matchMedia?.('(display-mode: standalone)').matches) installBtn.hidden = true;
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredPrompt = e;
    installBtn.hidden = false;
  });
  installBtn.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    installBtn.hidden = true;
  });
  window.addEventListener('appinstalled', () => {
    installBtn.hidden = true;
    toast('已安装到桌面');
  });

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(err => console.warn('Service Worker 注册失败：', err));
  }
}

/* ------------------------------ 启动 ------------------------------ */

async function init() {
  initTheme();
  bindEvents();
  bindPWA();
  $('#repo-link').href = REPO_URL;

  try {
    const res = await fetch('./data/manifest.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    manifest = await res.json();
  } catch (err) {
    $('#grid').innerHTML = `<div class="empty" style="grid-column:1/-1">
      <p class="empty-icon">⚠</p>
      <p>读取 data/manifest.json 失败（${esc(err.message)}）</p>
      <p>请通过本地服务器或 GitHub Pages 访问，不要直接双击打开 index.html。</p>
    </div>`;
    return;
  }

  $('#footer-disclaimer').textContent = manifest.site?.disclaimer ?? '';
  items = manifest.characters.flatMap(c => c.variants.map(v => ({ c, v })));

  renderHeroStats();
  renderChips();
  render();

  const key = keyFromHash();
  if (key) openDetail(key, { push: false });
}

init();