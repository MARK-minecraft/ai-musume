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
    if (!p || p.schema !== 1 || p.type !== 'edit' || !p.charId || !p.variantId) return null;
    if (!p.changes || typeof p.changes !== 'object') return null;
    if (!validateChanges(p.changes).ok) return null;
    return { ...p, changes: cleanChanges(p.changes) };
  } catch {
    return null;
  }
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