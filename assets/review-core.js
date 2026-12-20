/* 投稿、审核与发布相关的纯函数：浏览器与 Node 共用，不依赖 DOM */

export const MAX_CHARACTERS = 120;
export const MAX_REVIEW_ITEMS = 30;

export const CHAR_FIELDS = [
  { key: 'name', label: '名称', max: 30, required: true },
  { key: 'alias', label: '别名', max: 20, required: false },
  { key: 'tagline', label: '一句话印象', max: 60, required: true },
  { key: 'personality', label: '性格设定', max: 300, required: false },
  { key: 'identity', label: '身份锚点', max: 200, required: true }
];

export const VARIANT_FIELDS = [
  { key: 'name', label: '形象名称', max: 30, required: true },
  { key: 'tags', label: '标签', max: 6, itemMax: 12, required: true },
  { key: 'prompt', label: '服装与动作描述', max: 300, required: true }
];

const MARKER_RE = /<!--\s*ai-musume-submission\s*([\s\S]*?)-->/;
const REQUIRED_CHAR_IF_PRESENT = CHAR_FIELDS;
const REQUIRED_VARIANT_IF_PRESENT = VARIANT_FIELDS;

export function normalizeTags(input) {
  const arr = Array.isArray(input) ? input : String(input ?? '').split(/[,，、\s]+/);
  const out = [];
  for (const raw of arr) {
    const t = String(raw).trim().replace(/^#+/, '');
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

/** 只校验 changes 里出现的字段（编辑表单会提交全部字段） */
export function validateChanges(changes) {
  const errors = [];
  const ch = changes?.character ?? {};
  const va = changes?.variant ?? {};

  for (const f of REQUIRED_CHAR_IF_PRESENT) {
    if (!(f.key in ch)) continue;
    const v = String(ch[f.key] ?? '').trim();
    if (f.required && !v) errors.push(`角色「${f.label}」不能为空`);
    if (v.length > f.max) errors.push(`角色「${f.label}」不能超过 ${f.max} 字`);
  }

  for (const f of REQUIRED_VARIANT_IF_PRESENT) {
    if (!(f.key in va)) continue;
    if (f.key === 'tags') {
      const tags = normalizeTags(va.tags);
      if (f.required && !tags.length) errors.push('形象「标签」至少填写一个');
      if (tags.length > f.max) errors.push(`形象「标签」最多 ${f.max} 个`);
      if (tags.some(t => t.length > f.itemMax)) errors.push(`每个标签最多 ${f.itemMax} 个字`);
    } else {
      const v = String(va[f.key] ?? '').trim();
      if (f.required && !v) errors.push(`形象「${f.label}」不能为空`);
      if (v.length > f.max) errors.push(`形象「${f.label}」不能超过 ${f.max} 字`);
    }
  }

  return { ok: errors.length === 0, errors };
}

export function cleanChanges(changes) {
  const out = { character: {}, variant: {} };
  for (const f of CHAR_FIELDS) {
    if (changes?.character && f.key in changes.character) {
      out.character[f.key] = String(changes.character[f.key] ?? '').trim();
    }
  }
  for (const f of VARIANT_FIELDS) {
    if (changes?.variant && f.key in changes.variant) {
      out.variant[f.key] = f.key === 'tags'
        ? normalizeTags(changes.variant.tags)
        : String(changes.variant[f.key] ?? '').trim();
    }
  }
  return out;
}

export function buildSubmission({ charId, variantId, changes, submitter = '', note = '' }) {
  return {
    schema: 1,
    type: 'edit',
    charId,
    variantId,
    changes: cleanChanges(changes),
    submitter: String(submitter).trim().slice(0, 30),
    note: String(note).trim().slice(0, 200),
    createdAt: new Date().toISOString()
  };
}

export function buildIssueTitle(payload, charName, variantName) {
  return `[投稿] 修改 ${charName} · ${variantName}`;
}

export function buildIssueBody(payload) {
  const parts = [];
  if (payload.note) parts.push(`### 修改说明\n${payload.note}`);
  if (payload.submitter) parts.push(`### 投稿人\n${payload.submitter}`);
  parts.push(`<!-- ai-musume-submission\n${JSON.stringify(payload, null, 2)}\n-->`);
  return parts.join('\n\n') + '\n';
}

export function buildIssueUrl(repo, title, body) {
  return `https://github.com/${repo}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
}

export function parseIssueBody(body) {
  const m = MARKER_RE.exec(String(body ?? ''));
  if (!m) return null;
  try {
    const p = JSON.parse(m[1].trim());
    if (!p || p.schema !== 1 || typeof p.type !== 'string') return null;

    if (p.type === 'edit') {
      if (!p.charId || !p.variantId) return null;
      if (!p.changes || typeof p.changes !== 'object') return null;
      if (!validateChanges(p.changes).ok) return null;
      return { ...p, changes: cleanChanges(p.changes) };
    }

    if (p.type === 'new-character') {
      if (!validateNewCharacter(p).ok) return null;
      return {
        ...p,
        character: cleanNewCharacter(p.character),
        submitter: String(p.submitter ?? '').trim().slice(0, 30),
        note: String(p.note ?? '').trim().slice(0, 200)
      };
    }

    return null;
  } catch {
    return null;
  }
}

/* ------------------------------ 新增角色 ------------------------------ */

export const NEW_CHAR_FIELDS = [
  { key: 'id', label: '角色 ID', max: 20, required: true },
  { key: 'name', label: '名称', max: 30, required: true },
  { key: 'alias', label: '别名', max: 20, required: false },
  { key: 'vendor', label: '厂商', max: 30, required: true },
  { key: 'product', label: '产品', max: 30, required: false },
  { key: 'homepage', label: '主页', max: 200, required: false },
  { key: 'tagline', label: '一句话印象', max: 60, required: true },
  { key: 'personality', label: '性格设定', max: 300, required: false },
  { key: 'identity', label: '身份锚点', max: 200, required: true },
  { key: 'style', label: '画风', max: 40, required: true }
];

export const CHAR_ID_RE = /^[a-z][a-z0-9-]{1,19}$/;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const URL_RE = /^https?:\/\/[^\s]+$/i;

export function cleanNewCharacter(input) {
  const c = input ?? {};
  const out = {};
  for (const f of NEW_CHAR_FIELDS) out[f.key] = String(c[f.key] ?? '').trim();
  out.id = out.id.toLowerCase();
  out.accent = String(c.accent ?? '').trim().toLowerCase();
  out.palette = [];
  for (const p of Array.isArray(c.palette) ? c.palette.slice(0, 5) : []) {
    const name = String(p?.name ?? '').trim().slice(0, 10);
    const hex = String(p?.hex ?? '').trim().toLowerCase();
    if (HEX_RE.test(hex)) out.palette.push({ name: name || '颜色', hex });
  }
  out.variants = (Array.isArray(c.variants) ? c.variants : []).map(v => ({
    id: String(v?.id ?? '').trim().toLowerCase(),
    name: String(v?.name ?? '').trim(),
    tags: normalizeTags(v?.tags),
    prompt: String(v?.prompt ?? '').trim()
  }));
  return out;
}

export function validateNewCharacter(payload, { styles = null, existingIds = [] } = {}) {
  const errors = [];
  const raw = payload?.character ?? {};
  const c = cleanNewCharacter(raw);

  for (const f of NEW_CHAR_FIELDS) {
    const v = c[f.key] ?? '';
    if (f.required && !v) errors.push(`新增角色「${f.label}」不能为空`);
    if (v.length > f.max) errors.push(`新增角色「${f.label}」不能超过 ${f.max} 字`);
  }
  if (c.id && !CHAR_ID_RE.test(c.id)) errors.push('角色 ID 需为 2–20 位小写字母/数字/连字符，且以字母开头');
  if (c.id && existingIds.includes(c.id)) errors.push(`角色 ID「${c.id}」已存在`);
  if (!HEX_RE.test(c.accent)) errors.push('主色需为 #RRGGBB 格式');
  if (c.homepage && !URL_RE.test(c.homepage)) errors.push('主页需为 http(s):// 开头的链接');
  if ((raw.palette?.length ?? 0) > 5) errors.push('配色最多 5 个');
  if (styles) {
    const ids = Array.isArray(styles) ? styles : Object.keys(styles);
    if (c.style && !ids.includes(c.style)) errors.push(`画风「${c.style}」不在 prompts/styles.json 中`);
  }

  if (!c.variants.length) errors.push('至少需要一个初始形象');
  for (const [i, v] of c.variants.entries()) {
    const label = c.variants.length > 1 ? `形象 ${i + 1}` : '初始形象';
    if (!/^[a-z][a-z0-9-]{0,19}$/.test(v.id)) errors.push(`${label}的 id 需为小写字母/数字/连字符`);
    if (!v.name) errors.push(`${label}「形象名称」不能为空`);
    if (v.name.length > 30) errors.push(`${label}「形象名称」不能超过 30 字`);
    if (!v.tags.length) errors.push(`${label}「标签」至少填写一个`);
    if (v.tags.length > 6) errors.push(`${label}「标签」最多 6 个`);
    if (v.tags.some(t => t.length > 12)) errors.push(`${label}每个标签最多 12 个字`);
    if (!v.prompt) errors.push(`${label}「服装与动作描述」不能为空`);
    if (v.prompt.length > 300) errors.push(`${label}「服装与动作描述」不能超过 300 字`);
  }

  return { ok: errors.length === 0, errors };
}

export function buildNewCharacterSubmission({ character, submitter = '', note = '' }) {
  return {
    schema: 1,
    type: 'new-character',
    character: cleanNewCharacter(character),
    submitter: String(submitter).trim().slice(0, 30),
    note: String(note).trim().slice(0, 200),
    createdAt: new Date().toISOString()
  };
}

export function buildNewCharacterIssueTitle(payload) {
  return `[投稿] 新增角色 ${payload.character?.name ?? ''}`.trim();
}

/** 把通过审核的新角色投稿转成 characters/<id>.json 的文件内容 */
export function newCharacterToFile(payload) {
  const c = payload.character;
  return {
    id: c.id,
    order: 999,
    name: c.name,
    alias: c.alias,
    vendor: c.vendor,
    product: c.product ?? '',
    homepage: c.homepage ?? '',
    accent: c.accent,
    tagline: c.tagline,
    personality: c.personality ?? '',
    palette: c.palette ?? [],
    identity: c.identity,
    style: c.style,
    variants: c.variants.map(v => ({
      id: v.id, name: v.name, tags: normalizeTags(v.tags), prompt: v.prompt, image: null
    }))
  };
}

/** 审核台预览：把新增角色的字段整理成逐行清单 */
export function diffNewCharacter(payload) {
  const c = payload.character ?? {};
  const rows = [];
  const add = (scope, field, label, after) => {
    if (after === '' || after === undefined || after === null) return;
    rows.push({ scope, field, label, before: '', after: String(after) });
  };
  add('角色', 'id', '角色 ID', c.id);
  add('角色', 'name', '名称', c.name);
  add('角色', 'alias', '别名', c.alias);
  add('角色', 'vendor', '厂商', c.vendor);
  add('角色', 'product', '产品', c.product);
  add('角色', 'homepage', '主页', c.homepage);
  add('角色', 'accent', '主色', c.accent);
  if (c.palette?.length) add('角色', 'palette', '配色', c.palette.map(p => `${p.name} ${p.hex}`).join('、'));
  add('角色', 'tagline', '一句话印象', c.tagline);
  add('角色', 'personality', '性格设定', c.personality);
  add('角色', 'identity', '身份锚点', c.identity);
  add('角色', 'style', '画风', c.style);
  for (const v of c.variants ?? []) {
    const scope = `初始形象 · ${v.name || v.id}`;
    add(scope, 'tags', '标签', (v.tags ?? []).join('、'));
    add(scope, 'prompt', '服装与动作描述', v.prompt);
  }
  return rows;
}

/** 计算投稿与当前线上内容的差异，只返回真正有变化的字段 */
export function diffSubmission(character, variant, payload) {
  const diffs = [];
  const ch = payload.changes?.character ?? {};
  const vv = payload.changes?.variant ?? {};

  for (const f of CHAR_FIELDS) {
    if (!(f.key in ch)) continue;
    const before = String(character?.[f.key] ?? '');
    const after = String(ch[f.key] ?? '').trim();
    if (before !== after) diffs.push({ scope: '角色', field: f.key, label: f.label, before, after });
  }
  for (const f of VARIANT_FIELDS) {
    if (!(f.key in vv)) continue;
    const before = f.key === 'tags'
      ? normalizeTags(variant?.[f.key]).join('、')
      : String(variant?.[f.key] ?? '');
    const after = f.key === 'tags'
      ? normalizeTags(vv[f.key]).join('、')
      : String(vv[f.key] ?? '').trim();
    if (before !== after) diffs.push({ scope: '形象', field: f.key, label: f.label, before, after });
  }
  return diffs;
}

/** 把通过审核的修改应用到角色 JSON（返回新对象，不修改入参） */
export function applySubmission(character, payload) {
  const next = structuredClone(character);
  const variant = (next.variants ?? []).find(v => v.id === payload.variantId);
  if (!variant) return null;

  const ch = payload.changes?.character ?? {};
  for (const f of CHAR_FIELDS) {
    if (f.key in ch) next[f.key] = String(ch[f.key]).trim();
  }
  const vv = payload.changes?.variant ?? {};
  for (const f of VARIANT_FIELDS) {
    if (!(f.key in vv)) continue;
    variant[f.key] = f.key === 'tags' ? normalizeTags(vv[f.key]) : String(vv[f.key]).trim();
  }
  return next;
}

export function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function base64ToUtf8(b64) {
  const bin = atob(String(b64).replace(/\s+/g, ''));
  const bytes = Uint8Array.from(bin, c => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function characterLimit(characters) {
  const count = characters.length;
  return { count, max: MAX_CHARACTERS, ok: count <= MAX_CHARACTERS, remaining: Math.max(0, MAX_CHARACTERS - count) };
}