/* AI娘图鉴 · ai-musume — 零依赖前端逻辑（浏览 + 投稿修改 + 审核台） */
import {
  MAX_REVIEW_ITEMS, CHAR_FIELDS, VARIANT_FIELDS,
  normalizeTags, validateChanges, buildSubmission, buildIssueTitle, buildIssueBody, buildIssueUrl,
  parseIssueBody, diffSubmission, applySubmission, utf8ToBase64, base64ToUtf8, characterLimit,
  validateNewCharacter, buildNewCharacterSubmission, buildNewCharacterIssueTitle, newCharacterToFile, diffNewCharacter
} from './review-core.js?v=1.5.3';
import { vendorIconHTML } from './vendor-icons.js?v=1.5.3';

const REPO = 'MARK-minecraft/ai-musume';
const REPO_URL = `https://github.com/${REPO}`;
const API = 'https://api.github.com';
const FAV_KEY = 'aimusume:favs';
const THEME_KEY = 'aimusume:theme';
const TOKEN_KEY = 'aimusume:token';
const ALL = '全部';

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

const state = { vendor: ALL, kind: ALL, favOnly: false, q: '' };
let manifest = null;
let items = [];        // [{ c, v }]
let favs = new Set(loadJSON(FAV_KEY, []));
let currentKey = null;
let editingKey = null;
let deferredPrompt = null;
let closingFromPop = false;
let toastTimer = 0;

const detail = $('#detail');
const detailBody = $('#detail-body');
const editorDlg = $('#editor');
const editorForm = $('#editor-form');
const creatorDlg = $('#creator');
const creatorForm = $('#creator-form');
const reviewDlg = $('#review');
const toastEl = $('#toast');

const reviewState = {
  items: [], total: 0, loading: false, loaded: false,
  error: '', notice: '', busy: 0, demo: false
};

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

function getToken() {
  try { return localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
}

function setToken(t) {
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  } catch { /* ignore */ }
}

function topLayerHost() {
  const open = [reviewDlg, creatorDlg, editorDlg, detail].find(d => d && d.open);
  return open || document.body;
}

function toast(msg) {
  const host = topLayerHost();
  if (toastEl.parentElement !== host) host.appendChild(toastEl);
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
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

/** GitHub REST API 薄封装 */
async function gh(path, { method = 'GET', body, token = getToken() } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  let data = null;
  try { data = await res.json(); } catch { /* 204 等无响应体 */ }
  if (!res.ok) {
    const err = new Error(data?.message || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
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

function rebuildItems() {
  items = manifest.characters.flatMap(c => c.variants.map(v => ({ c, v })));
  // 有立绘的形象优先展示，其余占位卡片排在后面（sort 稳定，同组内保持原顺序）
  items.sort((a, b) => Number(Boolean(b.v.image)) - Number(Boolean(a.v.image)));
}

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
  const lim = characterLimit(manifest.characters);
  const vendors = new Set(manifest.characters.map(c => c.vendor)).size;
  const styles = Object.keys(manifest.styles || {}).length;
  $('#hero-stats').innerHTML = `
    <span class="stat"><b>${lim.count} / ${lim.max}</b> 位 AI 娘</span>
    <span class="stat"><b>${vendors}</b> 家厂商</span>
    <span class="stat"><b>${s.variants}</b> 套形象</span>
    <span class="stat"><b>${s.images}</b> 张立绘</span>
    <span class="stat"><b>${styles}</b> 种画风</span>`;

  const btnNew = $('#btn-new');
  if (btnNew) {
    const full = lim.count >= lim.max;
    btnNew.disabled = full;
    btnNew.textContent = full ? `已满 ${lim.max} 位` : '＋ 新增角色';
  }
}

/* ------------------------------ 首页随机三张立绘翻牌 ------------------------------ */

const heroFan = { current: [], busy: false };

function heroImageGroups() {
  const groups = new Map();
  for (const { c, v } of items) {
    if (!v.image) continue;
    if (!groups.has(c.id)) groups.set(c.id, { c, vs: [] });
    groups.get(c.id).vs.push(v);
  }
  return [...groups.values()];
}

function pickHeroFans(exclude = []) {
  const groups = heroImageGroups();
  const excludeKeys = new Set(exclude.map(x => x.v.key));
  for (let attempt = 0; attempt < 12; attempt++) {
    const shuffled = [...groups].sort(() => Math.random() - 0.5);
    const picked = shuffled.slice(0, 3).map(g => {
      const fresh = g.vs.filter(v => !excludeKeys.has(v.key));
      const pool = fresh.length ? fresh : g.vs;
      return { c: g.c, v: pool[Math.floor(Math.random() * pool.length)] };
    });
    const same = picked.length === exclude.length &&
      picked.every((p, i) => p.v.key === exclude[i].v.key);
    if (!same) return picked;
  }
  return [...groups].slice(0, 3).map(g => ({ c: g.c, v: g.vs[0] }));
}

function heroFaceHTML({ c, v }) {
  const focus = esc(v.imageMeta?.focus || '50% 50%');
  return `<img src="./${esc(v.image)}" alt="${esc(c.name)} ${esc(v.name)}" draggable="false" style="object-position:${focus}">
    <span class="fan-label"><b>${esc(c.name)}</b><small>${esc(v.name)}</small></span>`;
}

function initHeroFan() {
  const cards = [...document.querySelectorAll('#hero-art .fan')];
  if (!cards.length) return;
  const picked = pickHeroFans();
  heroFan.current = picked;
  cards.forEach((el, i) => {
    if (!picked[i]) { el.hidden = true; return; }
    el.style.setProperty('--accent', picked[i].c.accent || '#d97757');
    el.querySelector('.fan-front').innerHTML = heroFaceHTML(picked[i]);
    el.addEventListener('click', flipHeroFans);
  });
}

function flipHeroFans() {
  if (heroFan.busy) return;
  const cards = [...document.querySelectorAll('#hero-art .fan')].filter(el => !el.hidden);
  if (cards.length < 3) return;
  const next = pickHeroFans(heroFan.current);
  if (next.length < 3) return;
  heroFan.busy = true;

  cards.forEach((el, i) => {
    el.style.setProperty('--accent', next[i].c.accent || '#d97757');
    el.querySelector('.fan-back').innerHTML = heroFaceHTML(next[i]);
    el.style.setProperty('--flip-delay', `${i * 90}ms`);
    el.classList.remove('no-flip');
  });

  requestAnimationFrame(() => requestAnimationFrame(() => {
    cards.forEach(el => el.classList.add('is-flipping'));
  }));

  const wait = 600 + 180 + 90;
  setTimeout(() => {
    cards.forEach((el, i) => {
      el.querySelector('.fan-front').innerHTML = heroFaceHTML(next[i]);
      el.classList.add('no-flip');
      el.classList.remove('is-flipping');
      el.style.removeProperty('--flip-delay');
    });
    void cards[0].offsetWidth;
    requestAnimationFrame(() => {
      cards.forEach(el => el.classList.remove('no-flip'));
      heroFan.current = next;
      heroFan.busy = false;
      cards[0].focus({ preventScroll: true });
    });
  }, wait);
}

function renderChips() {
  const vendorBox = $('#vendor-chips');
  const vendors = [];
  for (const c of manifest.characters) {
    if (!vendors.some(x => x.name === c.vendor)) vendors.push({ name: c.vendor, accent: c.accent });
  }
  vendorBox.innerHTML = [
    `<button class="chip" type="button" data-vendor="${ALL}" aria-pressed="${state.vendor === ALL}">${ALL}</button>`,
    ...vendors.map(x => `<button class="chip" type="button" data-vendor="${esc(x.name)}" aria-pressed="${state.vendor === x.name}">${vendorIconHTML(x.name, x.accent)}${esc(x.name)}</button>`)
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
    ? `<img src="./${esc(v.image)}" alt="${esc(c.name)} ${esc(v.name)}" loading="lazy" decoding="async" style="object-position:${esc(v.imageMeta?.focus || '50% 50%')}">`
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
  const m = location.hash.match(/^#\/([a-z0-9-]+)\/([a-z0-9-]+)$/i);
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
    ? `<img src="./${esc(v.image)}" alt="${esc(c.name)} ${esc(v.name)}" style="object-position:${esc(v.imageMeta?.focus || '50% 50%')}">`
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
        <span class="pill">${vendorIconHTML(c.vendor, c.accent)}${esc(c.vendor)}</span>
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
        <button class="btn btn-soft" type="button" data-edit="1">✎ 修改此形象</button>
        <button class="btn btn-soft" type="button" data-copy="negative">复制负面提示词</button>
        <button class="btn btn-soft" type="button" data-gacha="1">✦ 再抽一张</button>
      </div>
    </div>`;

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

/* ------------------------------ 修改表单 ------------------------------ */

function openEditor(key) {
  const item = findItem(key);
  if (!item) return;
  editingKey = key;
  const { c, v } = item;
  const f = editorForm.elements;
  f.c_name.value = c.name;
  f.c_alias.value = c.alias ?? '';
  f.c_tagline.value = c.tagline ?? '';
  f.c_personality.value = c.personality ?? '';
  f.c_identity.value = c.identity ?? '';
  f.v_name.value = v.name;
  f.v_tags.value = (v.tags || []).join('、');
  f.v_prompt.value = v.prompt;
  f.submitter.value = '';
  f.note.value = '';
  $('#editor-variant-name').textContent = v.name;
  $('#editor-title').textContent = `修改 · ${c.name}`;
  const errEl = $('#editor-error');
  errEl.hidden = true;
  errEl.textContent = '';
  $('#editor-direct').hidden = !getToken();
  if (!editorDlg.open) editorDlg.showModal();
}

function collectEditorPayload() {
  const item = findItem(editingKey);
  if (!item) return null;
  const f = editorForm.elements;
  const val = n => f[n].value.trim();
  const changes = {
    character: {
      name: val('c_name'), alias: val('c_alias'), tagline: val('c_tagline'),
      personality: val('c_personality'), identity: val('c_identity')
    },
    variant: { name: val('v_name'), tags: normalizeTags(val('v_tags')), prompt: val('v_prompt') }
  };
  const payload = buildSubmission({
    charId: item.c.id, variantId: item.v.id, changes,
    submitter: f.submitter.value, note: f.note.value
  });
  return { item, payload };
}

function validateEditor() {
  const collected = collectEditorPayload();
  if (!collected) return null;
  const errEl = $('#editor-error');
  const { ok, errors } = validateChanges(collected.payload.changes);
  const diffs = diffSubmission(collected.item.c, collected.item.v, collected.payload);
  const errs = [...errors];
  if (ok && !diffs.length) errs.push('还没有做任何修改');
  if (errs.length) {
    errEl.textContent = errs[0];
    errEl.hidden = false;
    return null;
  }
  errEl.hidden = true;
  return { ...collected, diffs };
}

function applyLocally(payload) {
  const c = manifest.characters.find(x => x.id === payload.charId);
  if (!c) return;
  const v = c.variants.find(x => x.id === payload.variantId);
  if (!v) return;
  const ch = payload.changes?.character ?? {};
  for (const f of CHAR_FIELDS) if (f.key in ch) c[f.key] = String(ch[f.key]).trim();
  const vv = payload.changes?.variant ?? {};
  for (const f of VARIANT_FIELDS) {
    if (!(f.key in vv)) continue;
    v[f.key] = f.key === 'tags' ? normalizeTags(vv[f.key]) : String(vv[f.key]).trim();
  }
  v.finalPrompt = `${c.identity}。${v.prompt}。${manifest.styles?.[c.style]?.prompt ?? ''}。全年龄向。`;
  rebuildItems();
  renderHeroStats();
  renderChips();
  render();
  if (detail.open && currentKey) openDetail(currentKey, { push: false });
}

async function adminSaveDirect() {
  const res = validateEditor();
  if (!res) return;
  if (!getToken()) {
    toast('需要先在审核台连接 GitHub 才能直接发布');
    return;
  }
  const btn = $('#editor-direct');
  const errEl = $('#editor-error');
  btn.disabled = true;
  btn.textContent = '发布中…';
  try {
    const filePath = `characters/${res.payload.charId}.json`;
    const file = await gh(`/repos/${REPO}/contents/${filePath}?ref=main`);
    const current = JSON.parse(base64ToUtf8(file.content));
    const updated = applySubmission(current, res.payload);
    if (!updated) throw new Error('目标形象不存在');
    await gh(`/repos/${REPO}/contents/${filePath}`, {
      method: 'PUT',
      body: {
        message: `feat: 直接修改 ${res.item.c.name} · ${res.item.v.name}（${res.diffs.map(d => d.label).join('、')}）`,
        content: utf8ToBase64(JSON.stringify(updated, null, 2) + '\n'),
        sha: file.sha,
        branch: 'main'
      }
    });
    editorDlg.close();
    applyLocally(res.payload);
    toast('已发布，GitHub Pages 约 1 分钟后生效');
  } catch (e) {
    errEl.textContent = `发布失败：${e.message}`;
    errEl.hidden = false;
  } finally {
    btn.disabled = false;
    btn.textContent = '直接保存并发布';
  }
}

/* ------------------------------ 新增角色 ------------------------------ */

function syncVendorNew() {
  const f = creatorForm.elements;
  if (!f.vendor_pick) return;
  const isNew = f.vendor_pick.value === '__new__';
  const wrap = $('#vendor-new-wrap');
  if (wrap) wrap.hidden = !isNew;
  if (f.vendor_new) f.vendor_new.required = isNew;
  const preview = $('#vendor-preview');
  if (preview) {
    const vendor = isNew ? f.vendor_new.value.trim() : f.vendor_pick.value;
    preview.innerHTML = vendorIconHTML(vendor, f.accent?.value || '#D97757');
  }
}

function fillCreatorOptions() {
  const sel = creatorForm.elements.style;
  const cur = sel.value;
  sel.innerHTML = Object.entries(manifest.styles)
    .map(([id, s]) => `<option value="${esc(id)}">${esc(s.name)}</option>`)
    .join('');
  if (cur && manifest.styles[cur]) sel.value = cur;

  const vsel = creatorForm.elements.vendor_pick;
  const vendors = [...new Set(manifest.characters.map(c => c.vendor).filter(Boolean))];
  const prev = vsel.value;
  vsel.innerHTML = vendors.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join('')
    + '<option value="__new__">＋ 新建厂商…</option>';
  vsel.value = vendors.includes(prev) ? prev : (vendors[0] || '__new__');
  syncVendorNew();
}

function openCreator() {
  try {
    const lim = characterLimit(manifest.characters);
    if (lim.count >= lim.max) {
      toast(`图鉴已收录 ${lim.max} 位角色，暂时无法新增`);
      return;
    }
    creatorForm.reset();
    fillCreatorOptions();
    const errEl = $('#creator-error');
    errEl.hidden = true;
    errEl.textContent = '';
    $('#creator-direct').hidden = !getToken();
    if (typeof creatorDlg.showModal === 'function') {
      if (!creatorDlg.open) creatorDlg.showModal();
    } else {
      creatorDlg.setAttribute('open', '');
      creatorDlg.classList.add('dialog-fallback');
    }
  } catch (err) {
    console.error('打开新增角色表单失败：', err);
    toast(`打开表单失败：${err.message}，请刷新页面后重试`);
  }
}

function collectNewPayload() {
  const f = creatorForm.elements;
  const val = n => f[n].value.trim();
  const vendor = f.vendor_pick.value === '__new__' ? val('vendor_new') : f.vendor_pick.value;
  const character = {
    id: val('id').toLowerCase(),
    name: val('name'),
    alias: val('alias'),
    vendor,
    product: val('product'),
    homepage: val('homepage'),
    accent: f.accent.value.toLowerCase(),
    tagline: val('tagline'),
    personality: val('personality'),
    identity: val('identity'),
    style: val('style'),
    palette: [
      { name: '主色', hex: f.accent.value.toLowerCase() },
      { name: '辅色', hex: f.color2.value.toLowerCase() },
      { name: '点缀色', hex: f.color3.value.toLowerCase() }
    ],
    variants: [{
      id: 'default',
      name: val('v_name'),
      tags: normalizeTags(val('v_tags')),
      prompt: val('v_prompt')
    }]
  };
  return buildNewCharacterSubmission({ character, submitter: val('submitter'), note: val('note') });
}

function validateCreator() {
  const payload = collectNewPayload();
  const errEl = $('#creator-error');
  const { ok, errors } = validateNewCharacter(payload, {
    styles: manifest.styles,
    existingIds: manifest.characters.map(c => c.id)
  });
  if (!ok) {
    errEl.textContent = errors[0];
    errEl.hidden = false;
    return null;
  }
  errEl.hidden = true;
  return payload;
}

function submitCreatorIssue() {
  const payload = validateCreator();
  if (!payload) return;
  const title = buildNewCharacterIssueTitle(payload);
  const body = buildIssueBody(payload);
  window.open(buildIssueUrl(REPO, title, body), '_blank', 'noopener');
  toast('已打开发布页：确认标题后点 Submit new issue 即可');
}

function copyCreatorPayload() {
  const payload = validateCreator();
  if (!payload) return;
  const title = buildNewCharacterIssueTitle(payload);
  copyText(`${title}\n\n${buildIssueBody(payload)}`, '已复制投稿内容，可粘贴到 GitHub Issue');
}

function manifestCharFromFile(file) {
  const stylePrompt = manifest.styles?.[file.style]?.prompt ?? '';
  return {
    ...file,
    styleName: manifest.styles?.[file.style]?.name ?? file.style,
    variants: file.variants.map(v => ({
      id: v.id,
      key: `${file.id}-${v.id}`,
      name: v.name,
      tags: v.tags,
      prompt: v.prompt,
      finalPrompt: `${file.identity}。${v.prompt}。${stylePrompt}。全年龄向。`,
      negative: manifest.negative,
      image: null,
      imageMeta: null
    }))
  };
}

function addCharacterLocally(file) {
  manifest.characters.push(manifestCharFromFile(file));
  manifest.stats.characters = manifest.characters.length;
  manifest.stats.variants = manifest.characters.reduce((n, c) => n + c.variants.length, 0);
  manifest.stats.images = manifest.characters.reduce((n, c) => n + c.variants.filter(v => v.image).length, 0);
  rebuildItems();
  renderHeroStats();
  renderChips();
  render();
}

async function adminCreateDirect() {
  const payload = validateCreator();
  if (!payload) return;
  if (!getToken()) {
    toast('需要先在审核台连接 GitHub 才能直接发布');
    return;
  }
  const errEl = $('#creator-error');
  const btn = $('#creator-direct');
  btn.disabled = true;
  btn.textContent = '发布中…';
  try {
    const file = newCharacterToFile(payload);
    const filePath = `characters/${file.id}.json`;
    await gh(`/repos/${REPO}/contents/${filePath}`, {
      method: 'PUT',
      body: {
        message: `feat: 直接新增角色 ${file.name}（${file.id}）`,
        content: utf8ToBase64(JSON.stringify(file, null, 2) + '\n'),
        branch: 'main'
      }
    });
    creatorDlg.close();
    addCharacterLocally(file);
    toast(`已新增 ${file.name}，GitHub Pages 约 1 分钟后生效`);
  } catch (e) {
    errEl.textContent = `发布失败：${e.status === 422 ? `文件 characters/${payload.character.id}.json 已存在` : e.message}`;
    errEl.hidden = false;
  } finally {
    btn.disabled = false;
    btn.textContent = '直接保存并发布';
  }
}

/* ------------------------------ 审核台 ------------------------------ */

function tokenSetupHTML(errorMsg = '') {
  const newTokenUrl = 'https://github.com/settings/personal-access-tokens/new';
  return `
  <div class="review-head">
    <div>
      <p class="eyebrow">MODERATION</p>
      <h2>投稿审核台</h2>
      <p class="review-desc">审核台直接调用 GitHub REST API 读写仓库，不需要服务器。令牌只保存在你当前浏览器的 localStorage 里，不会上传到任何第三方。</p>
    </div>
  </div>
  <div class="token-box">
    <h3>连接 GitHub 仓库 <code>${REPO}</code></h3>
    <ol>
      <li>打开 <a href="${newTokenUrl}" target="_blank" rel="noopener">Fine-grained personal access token</a>，点 Generate new token。</li>
      <li>Repository access 选择 <b>Only select repositories</b>，勾选 <code>${REPO}</code>。</li>
      <li>Repository permissions：<code>Contents</code> 设为 <b>Read and write</b>，<code>Issues</code> 设为 <b>Read and write</b>（Metadata 会自动变为 Read-only）。</li>
      <li>生成后复制 <code>github_pat_…</code> 开头的令牌，粘贴到下面。</li>
    </ol>
    <div class="token-row">
      <input id="token-input" type="password" placeholder="github_pat_…" autocomplete="off" spellcheck="false">
      <button class="btn btn-primary" id="token-save" type="button">保存并验证</button>
      <button class="btn btn-soft" id="review-demo" type="button">看演示界面</button>
    </div>
    <p class="form-error" id="token-error" ${errorMsg ? '' : 'hidden'}>${esc(errorMsg)}</p>
    <p class="token-hint">提示：令牌相当于仓库的钥匙，请勿分享给他人；在公共电脑上用完后点“退出审核”清除。</p>
  </div>`;
}

function buildDemoReview() {
  const now = new Date().toISOString();
  const c1 = manifest.characters[0];
  const v1 = c1?.variants.find(v => v.image) ?? c1?.variants[0];
  const c2 = manifest.characters[2];
  const v2 = c2?.variants.find(v => v.image) ?? c2?.variants[0];
  const list = [];
  if (c1 && v1) {
    list.push({
      issue: { number: 128, html_url: `${REPO_URL}/issues/128`, created_at: now, user: { login: 'paint-koi' } },
      payload: buildSubmission({
        charId: c1.id, variantId: v1.id,
        changes: { character: {}, variant: { name: v1.name, tags: v1.tags, prompt: `${v1.prompt}，阳光从侧面洒下，微微侧身看向镜头` } },
        submitter: '路过的美术生', note: '补充一个更自然的姿势与光线'
      })
    });
  }
  if (c2 && v2) {
    list.push({
      issue: { number: 127, html_url: `${REPO_URL}/issues/127`, created_at: now, user: { login: 'redbean-fan' } },
      payload: buildSubmission({
        charId: c2.id, variantId: v2.id,
        changes: { character: { personality: `${c2.personality} 紧张时会不自觉地捏衣角。` }, variant: {} },
        submitter: '豆沙包爱好者', note: '补充一个性格小细节'
      })
    });
  }
  list.push({
    issue: { number: 126, html_url: `${REPO_URL}/issues/126`, created_at: now, user: { login: 'qwen-fan' } },
    payload: buildNewCharacterSubmission({
      character: {
        id: 'qwen',
        name: 'Qwen 娘',
        alias: '小千',
        vendor: '阿里巴巴',
        product: '通义千问',
        homepage: 'https://tongyi.aliyun.com',
        accent: '#615ced',
        palette: [{ name: '主色', hex: '#615ced' }, { name: '雾白', hex: '#f5efe6' }, { name: '点缀色', hex: '#1f2328' }],
        tagline: '热心肠的万能学姐',
        personality: '乐于助人，擅长把复杂的事情讲得通俗易懂；被夸奖时会不好意思地摆摆手。',
        identity: '成年女性，乌黑及腰长直发，深紫色眼睛，温柔又元气的笑容',
        style: Object.keys(manifest.styles)[0] ?? 'anime-clean',
        variants: [{
          id: 'default', name: '基础装', tags: ['日常'],
          prompt: '穿着蓝紫色渐变衬衫和白色长裙，怀里抱着一摞书，向你挥手打招呼'
        }]
      },
      submitter: '千问同学',
      note: '希望图鉴里也有通义千问的拟人形象'
    })
  });
  return list;
}

function reviewItemHTML({ issue, payload }) {
  const isNew = payload.type === 'new-character';
  const who = payload.submitter || issue.user?.login || '匿名';
  const when = issue.created_at
    ? new Date(issue.created_at).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    : '';
  const busy = reviewState.busy === issue.number;

  let title, diffHTML, canApprove;
  if (isNew) {
    const nc = payload.character;
    const exists = manifest.characters.some(c => c.id === nc.id);
    const lim = characterLimit(manifest.characters);
    let warn = '';
    if (exists) warn = `角色 ID「${esc(nc.id)}」已存在于图鉴，无法重复新增。`;
    else if (lim.count >= lim.max) warn = `已达到 ${lim.max} 位角色收录上限，无法新增。`;
    canApprove = !warn;
    title = `${esc(nc.name)} <span class="pill plain">${esc(nc.id)}</span>`;
    diffHTML = diffNewCharacter(payload)
      .map(d => {
        const after = d.scope === '角色' && d.field === 'style'
          ? `${manifest.styles?.[d.after]?.name ?? d.after}（${d.after}）`
          : (d.after || '（空）');
        return `<div class="diff diff-add"><span class="diff-field">${esc(d.scope)} · ${esc(d.label)}</span><ins>${esc(after)}</ins></div>`;
      })
      .join('') + (warn ? `<p class="ri-warn">${warn}</p>` : '');
  } else {
    const char = manifest.characters.find(c => c.id === payload.charId);
    const variant = char?.variants.find(v => v.id === payload.variantId);
    const diffs = char && variant ? diffSubmission(char, variant, payload) : [];
    canApprove = Boolean(char && variant && diffs.length);
    title = char && variant ? `${esc(char.name)} · ${esc(variant.name)}` : `${esc(payload.charId)} · ${esc(payload.variantId)}`;
    diffHTML = !char || !variant
      ? `<p class="ri-warn">目标角色或形象在当前图鉴里不存在，无法发布。</p>`
      : diffs.length
        ? diffs.map(d => `<div class="diff"><span class="diff-field">${esc(d.scope)} · ${esc(d.label)}</span><del>${esc(d.before || '（空）')}</del><ins>${esc(d.after || '（空）')}</ins></div>`).join('')
        : `<p class="ri-warn">该投稿与当前线上内容完全一致，没有可发布的改动。</p>`;
  }

  return `<article class="review-item" data-issue="${issue.number}">
    <div class="ri-head">
      <span class="pill">${isNew ? '新增角色' : '修改'}</span>
      <a href="${esc(issue.html_url || '#')}" target="_blank" rel="noopener">#${issue.number}</a>
      <strong>${title}</strong>
      <span>by ${esc(who)}${when ? ' · ' + esc(when) : ''}</span>
    </div>
    ${payload.note ? `<p class="ri-note"><b>${isNew ? '新增理由：' : '修改说明：'}</b>${esc(payload.note)}</p>` : ''}
    ${diffHTML}
    <div class="ri-actions">
      <button class="btn btn-sm btn-approve" type="button" data-approve="${issue.number}" ${(!canApprove || busy) ? 'disabled' : ''}>${busy ? '发布中…' : '✓ 通过并发布'}</button>
      <button class="btn btn-sm btn-reject" type="button" data-reject="${issue.number}" ${busy ? 'disabled' : ''}>✕ 驳回并关闭</button>
    </div>
  </article>`;
}

function reviewListHTML() {
  const notice = reviewState.notice ? `<p class="ri-warn">⚠ ${esc(reviewState.notice)}</p>` : '';
  if (reviewState.error) {
    return `${notice}<div class="review-empty"><p class="empty-icon">⚠</p><p>读取投稿失败：${esc(reviewState.error)}</p></div>`;
  }
  if (reviewState.loading) {
    return `${notice}<div class="review-empty"><p>正在读取投稿…</p></div>`;
  }
  if (!reviewState.items.length) {
    return `${notice}<div class="review-empty"><p class="empty-icon">✿</p><p>暂时没有待审核的投稿。<br>访客在任意形象详情里点“修改此形象”，或在首页点“＋ 新增角色”提交后会出现在这里。</p></div>`;
  }
  return notice + reviewState.items.map(reviewItemHTML).join('');
}

function renderReviewShell() {
  const body = $('#review-body');
  const top = body.scrollTop;
  const lim = characterLimit(manifest.characters);
  body.innerHTML = `
    <div class="review-head">
      <div>
        <p class="eyebrow">MODERATION</p>
        <h2>投稿审核台${reviewState.demo ? ' <span class="pill plain">演示数据</span>' : ''}</h2>
        <p class="review-desc">点“通过并发布”会直接提交到 <code>main</code> 分支并关闭 Issue，GitHub Actions 会自动重建清单并发布。每次最多显示 ${MAX_REVIEW_ITEMS} 条待审核投稿。</p>
      </div>
      <div class="review-actions">
        <button class="btn btn-soft btn-sm" id="review-refresh" type="button">刷新</button>
        ${reviewState.demo
          ? '<button class="btn btn-soft btn-sm" id="review-exit-demo" type="button">退出演示</button>'
          : '<button class="btn btn-ghost btn-sm" id="token-logout" type="button">退出审核</button>'}
      </div>
    </div>
    <div class="review-stats">
      <span class="stat"><b>${reviewState.loading ? '…' : reviewState.total}</b> 条待审核</span>
      <span class="stat"><b>${lim.count} / ${lim.max}</b> 位角色已收录</span>
      <span class="stat"><b>${lim.remaining}</b> 个收录名额</span>
    </div>
    <div id="review-list">${reviewListHTML()}</div>`;
  body.scrollTop = top;
}

function renderReview() {
  if (!manifest) return;
  const token = getToken();
  if (!token && !reviewState.demo) {
    $('#review-body').innerHTML = tokenSetupHTML();
    return;
  }
  if (reviewState.demo) {
    if (!reviewState.items.length) {
      reviewState.items = buildDemoReview();
      reviewState.total = reviewState.items.length;
      reviewState.loading = false;
    }
    renderReviewShell();
    return;
  }
  renderReviewShell();
  if (!reviewState.loaded && !reviewState.loading) {
    reviewState.loaded = true;
    loadSubmissions();
  }
}

function openReview() {
  if (!reviewDlg.open) reviewDlg.showModal();
  renderReview();
}

async function loadSubmissions() {
  reviewState.loading = true;
  reviewState.error = '';
  reviewState.notice = '';
  renderReviewShell();
  try {
    const issues = await gh(`/repos/${REPO}/issues?state=open&per_page=100&sort=created&direction=desc`);
    const parsed = [];
    for (const issue of issues) {
      if (issue.pull_request) continue;
      const payload = parseIssueBody(issue.body);
      if (payload) parsed.push({ issue, payload });
    }
    reviewState.total = parsed.length;
    reviewState.items = parsed.slice(0, MAX_REVIEW_ITEMS);
  } catch (e) {
    reviewState.error = e.status === 404 ? '仓库不存在，或令牌无权访问该仓库' : e.message;
    reviewState.items = [];
    reviewState.total = 0;
  }
  reviewState.loading = false;
  renderReviewShell();
}

async function saveTokenFlow() {
  const input = $('#token-input');
  const errEl = $('#token-error');
  const btn = $('#token-save');
  const show = m => { if (errEl) { errEl.textContent = m; errEl.hidden = false; } };
  const t = input.value.trim();
  if (!t) { show('请先粘贴令牌'); return; }
  btn.disabled = true;
  btn.textContent = '验证中…';
  try {
    await gh(`/repos/${REPO}`, { token: t });
    const me = await gh('/user', { token: t }).catch(() => null);
    setToken(t);
    reviewState.demo = false;
    reviewState.items = [];
    reviewState.total = 0;
    reviewState.error = '';
    reviewState.notice = '';
    reviewState.loaded = false;
    reviewState.loading = false;
    toast(`已连接 ${REPO}${me?.login ? '（@' + me.login + '）' : ''}`);
    renderReview();
  } catch (e) {
    btn.disabled = false;
    btn.textContent = '保存并验证';
    const msg = e.status === 401 ? '令牌无效或已过期'
      : e.status === 404 ? `令牌无权访问 ${REPO}，请确认生成时已勾选该仓库`
      : e.message;
    show(`验证失败：${msg}`);
  }
}

async function approveSubmission(number) {
  if (reviewState.demo) { toast('演示模式：不会真的调用 GitHub API'); return; }
  const entry = reviewState.items.find(x => x.issue.number === number);
  if (!entry) return;
  const { issue, payload } = entry;
  if (payload.type === 'new-character') {
    approveNewCharacter(entry);
    return;
  }
  const char = manifest.characters.find(c => c.id === payload.charId);
  const variant = char?.variants.find(v => v.id === payload.variantId);
  if (!char || !variant) { toast('目标角色或形象已不存在'); return; }
  const diffs = diffSubmission(char, variant, payload);
  if (!diffs.length) { toast('内容与线上一致，无需发布'); return; }

  reviewState.busy = number;
  reviewState.notice = '';
  renderReviewShell();
  try {
    const filePath = `characters/${payload.charId}.json`;
    const file = await gh(`/repos/${REPO}/contents/${filePath}?ref=main`);
    const current = JSON.parse(base64ToUtf8(file.content));
    const updated = applySubmission(current, payload);
    if (!updated) throw new Error('目标形象不存在于仓库文件中');
    await gh(`/repos/${REPO}/contents/${filePath}`, {
      method: 'PUT',
      body: {
        message: `feat(review): 通过 #${issue.number} 的投稿（${char.name} · ${variant.name}）`,
        content: utf8ToBase64(JSON.stringify(updated, null, 2) + '\n'),
        sha: file.sha,
        branch: 'main'
      }
    });
    let closeWarn = '';
    try {
      const lines = diffs.map(d => `- **${d.label}**：${d.before || '（空）'} → ${d.after}`).join('\n');
      await gh(`/repos/${REPO}/issues/${issue.number}/comments`, {
        method: 'POST',
        body: { body: `✅ 已通过审核并发布，GitHub Pages 稍后自动更新，感谢投稿！\n\n${lines}` }
      });
      await gh(`/repos/${REPO}/issues/${issue.number}`, {
        method: 'PATCH',
        body: { state: 'closed', state_reason: 'completed' }
      });
    } catch (e) {
      closeWarn = `（已发布，但关闭 Issue 失败：${e.message}）`;
    }
    reviewState.items = reviewState.items.filter(x => x.issue.number !== number);
    reviewState.total = Math.max(0, reviewState.total - 1);
    reviewState.busy = 0;
    applyLocally(payload);
    renderReviewShell();
    toast(`已发布 #${issue.number}${closeWarn}`);
  } catch (e) {
    reviewState.busy = 0;
    reviewState.notice = `发布 #${number} 失败：${e.message}`;
    renderReviewShell();
  }
}

async function approveNewCharacter(entry) {
  const { issue, payload } = entry;
  const nc = payload.character;
  if (manifest.characters.some(c => c.id === nc.id)) { toast(`角色 ID「${nc.id}」已存在，无法新增`); return; }
  const lim = characterLimit(manifest.characters);
  if (lim.count >= lim.max) { toast(`已达到 ${lim.max} 位角色上限，无法新增`); return; }

  reviewState.busy = issue.number;
  reviewState.notice = '';
  renderReviewShell();
  try {
    const file = newCharacterToFile(payload);
    const filePath = `characters/${file.id}.json`;
    await gh(`/repos/${REPO}/contents/${filePath}`, {
      method: 'PUT',
      body: {
        message: `feat(review): 通过 #${issue.number} 的投稿，新增角色 ${file.name}（${file.id}）`,
        content: utf8ToBase64(JSON.stringify(file, null, 2) + '\n'),
        branch: 'main'
      }
    });
    let closeWarn = '';
    try {
      const lines = diffNewCharacter(payload).map(d => `- **${d.scope} · ${d.label}**：${d.after}`).join('\n');
      await gh(`/repos/${REPO}/issues/${issue.number}/comments`, {
        method: 'POST',
        body: { body: `✅ 已通过审核，新角色「${file.name}」已上线，GitHub Pages 稍后自动更新，感谢投稿！\n\n${lines}` }
      });
      await gh(`/repos/${REPO}/issues/${issue.number}`, {
        method: 'PATCH',
        body: { state: 'closed', state_reason: 'completed' }
      });
    } catch (e) {
      closeWarn = `（已发布，但关闭 Issue 失败：${e.message}）`;
    }
    reviewState.items = reviewState.items.filter(x => x.issue.number !== issue.number);
    reviewState.total = Math.max(0, reviewState.total - 1);
    reviewState.busy = 0;
    addCharacterLocally(file);
    renderReviewShell();
    toast(`已新增角色 ${file.name}${closeWarn}`);
  } catch (e) {
    reviewState.busy = 0;
    reviewState.notice = `发布 #${issue.number} 失败：${e.status === 422 ? `文件 characters/${nc.id}.json 已存在` : e.message}`;
    renderReviewShell();
  }
}

async function rejectSubmission(number) {
  if (reviewState.demo) { toast('演示模式：不会真的调用 GitHub API'); return; }
  const reason = window.prompt('驳回原因（会评论在投稿 Issue 里，可留空）', '暂不符合收录规范');
  if (reason === null) return;
  reviewState.busy = number;
  reviewState.notice = '';
  renderReviewShell();
  try {
    await gh(`/repos/${REPO}/issues/${number}/comments`, {
      method: 'POST',
      body: { body: `❌ 未通过审核：${reason.trim() || '暂不符合收录规范'}` }
    });
    await gh(`/repos/${REPO}/issues/${number}`, {
      method: 'PATCH',
      body: { state: 'closed', state_reason: 'not_planned' }
    });
    reviewState.items = reviewState.items.filter(x => x.issue.number !== number);
    reviewState.total = Math.max(0, reviewState.total - 1);
    reviewState.busy = 0;
    renderReviewShell();
    toast(`已驳回 #${number}`);
  } catch (e) {
    reviewState.busy = 0;
    reviewState.notice = `驳回 #${number} 失败：${e.message}`;
    renderReviewShell();
  }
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
  $('#btn-review').addEventListener('click', openReview);
  $('#btn-reset').addEventListener('click', () => {
    Object.assign(state, { vendor: ALL, kind: ALL, favOnly: false, q: '' });
    search.value = '';
    refreshChipStates();
    render();
  });

  $('#detail-close').addEventListener('click', () => detail.close());
  detail.addEventListener('click', e => {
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
    if (e.target.closest('[data-edit]')) { if (currentKey) openEditor(currentKey); return; }
    if (e.target.closest('[data-gacha]')) gacha();
  });

  detail.addEventListener('keydown', e => {
    if (!currentKey) return;
    const idx = items.findIndex(x => x.v.key === currentKey);
    if (e.key === 'ArrowLeft') openDetail(items[(idx - 1 + items.length) % items.length].v.key);
    if (e.key === 'ArrowRight') openDetail(items[(idx + 1) % items.length].v.key);
  });

  // 修改表单
  $('#editor-close').addEventListener('click', () => editorDlg.close());
  $('#editor-cancel').addEventListener('click', () => editorDlg.close());
  $('#editor-direct').addEventListener('click', adminSaveDirect);
  $('#editor-copy').addEventListener('click', () => {
    const res = validateEditor();
    if (!res) return;
    const title = buildIssueTitle(res.payload, res.item.c.name, res.item.v.name);
    copyText(`${title}\n\n${buildIssueBody(res.payload)}`, '已复制投稿内容，可粘贴到 Issue 或发给审核者');
  });
  editorForm.addEventListener('submit', e => {
    e.preventDefault();
    const res = validateEditor();
    if (!res) return;
    const title = buildIssueTitle(res.payload, res.item.c.name, res.item.v.name);
    const body = buildIssueBody(res.payload);
    window.open(buildIssueUrl(REPO, title, body), '_blank', 'noopener');
    toast('已打开 GitHub 投稿页：登录后点 Create 提交，等待审核');
  });

  // 新增角色
  $('#btn-new').addEventListener('click', openCreator);
  $('#creator-close').addEventListener('click', () => creatorDlg.close());
  $('#creator-cancel').addEventListener('click', () => creatorDlg.close());
  $('#creator-direct').addEventListener('click', adminCreateDirect);
  $('#creator-copy').addEventListener('click', copyCreatorPayload);
  creatorForm.elements.vendor_pick.addEventListener('change', syncVendorNew);
  creatorForm.elements.vendor_new.addEventListener('input', syncVendorNew);
  creatorForm.elements.accent.addEventListener('input', syncVendorNew);
  creatorForm.addEventListener('submit', e => {
    e.preventDefault();
    submitCreatorIssue();
  });

  // 审核台
  $('#review-close').addEventListener('click', () => reviewDlg.close());
  $('#review-body').addEventListener('click', e => {
    if (e.target.closest('#token-save')) { saveTokenFlow(); return; }
    if (e.target.closest('#review-demo')) {
      reviewState.demo = true;
      reviewState.error = '';
      reviewState.notice = '';
      reviewState.loading = false;
      reviewState.items = [];
      reviewState.total = 0;
      renderReview();
      return;
    }
    if (e.target.closest('#review-exit-demo')) {
      reviewState.demo = false;
      reviewState.items = [];
      reviewState.total = 0;
      renderReview();
      return;
    }
    if (e.target.closest('#review-refresh')) {
      if (reviewState.demo) {
        reviewState.items = buildDemoReview();
        reviewState.total = reviewState.items.length;
        renderReviewShell();
      } else {
        loadSubmissions();
      }
      return;
    }
    if (e.target.closest('#token-logout')) {
      setToken('');
      reviewState.items = [];
      reviewState.total = 0;
      reviewState.loaded = false;
      reviewState.error = '';
      toast('已清除本机令牌');
      renderReview();
      return;
    }
    const ap = e.target.closest('[data-approve]');
    if (ap) { approveSubmission(Number(ap.dataset.approve)); return; }
    const rj = e.target.closest('[data-reject]');
    if (rj) { rejectSubmission(Number(rj.dataset.reject)); return; }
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
    // 新版本 Service Worker 接管后自动刷新一次，避免旧缓存导致按钮无响应
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && !reloaded) { reloaded = true; location.reload(); }
    });
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
      .then(reg => reg.update().catch(() => {}))
      .catch(err => console.warn('Service Worker 注册失败：', err));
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
  rebuildItems();

  renderHeroStats();
  renderChips();
  render();
  initHeroFan();

  const key = keyFromHash();
  if (key) openDetail(key, { push: false });

  // 调试 / 直达入口：?open=review[&demo=1] 或 ?open=edit&key=claude-jk
  const params = new URLSearchParams(location.search);
  if (params.get('open') === 'review') {
    reviewState.demo = params.get('demo') === '1';
    openReview();
  } else if (params.get('open') === 'edit') {
    const k = params.get('key');
    if (k && findItem(k)) openEditor(k);
  } else if (params.get('open') === 'new') {
    openCreator();
  }
}

init();