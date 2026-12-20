#!/usr/bin/env node
/** review-core.js 的零依赖断言测试：node scripts/test_review_core.mjs */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MAX_CHARACTERS, normalizeTags, validateChanges, buildSubmission, buildIssueTitle, buildIssueBody,
  buildIssueUrl, parseIssueBody, diffSubmission, applySubmission, utf8ToBase64, base64ToUtf8, characterLimit,
  validateNewCharacter, buildNewCharacterSubmission, buildNewCharacterIssueTitle, newCharacterToFile, diffNewCharacter
} from '../assets/review-core.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const claude = JSON.parse(readFileSync(join(ROOT, 'characters', 'claude.json'), 'utf8'));
const jk = claude.variants.find(v => v.id === 'jk');

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

test('normalizeTags 支持中英文逗号、顿号与去重', () => {
  assert.deepEqual(normalizeTags('JK, 校园，日常、JK #特别装'), ['JK', '校园', '日常', '特别装']);
  assert.deepEqual(normalizeTags([' 日常 ', '日常', '']), ['日常']);
});

test('validateChanges 合法修改通过', () => {
  const r = validateChanges({ character: { tagline: '新的印象' }, variant: { name: 'JK 制服', tags: ['JK'], prompt: '新的描述' } });
  assert.equal(r.ok, true);
});

test('validateChanges 拦截空必填、超长与过多标签', () => {
  assert.equal(validateChanges({ variant: { prompt: '   ' } }).ok, false);
  assert.equal(validateChanges({ character: { name: 'x'.repeat(31) } }).ok, false);
  assert.equal(validateChanges({ variant: { tags: [] } }).ok, false);
  assert.equal(validateChanges({ variant: { tags: ['1', '2', '3', '4', '5', '6', '7'] } }).ok, false);
  assert.equal(validateChanges({ variant: { tags: ['这个标签实在是太长了超过十二个字'] } }).ok, false);
});

test('buildSubmission → buildIssueBody → parseIssueBody 往返一致', () => {
  const payload = buildSubmission({
    charId: 'claude', variantId: 'jk',
    changes: { character: { tagline: '更温柔的文学少女' }, variant: { prompt: '米色西装外套，橙色格纹领结' } },
    submitter: '测试员', note: '微调描述'
  });
  const body = buildIssueBody(payload);
  assert.ok(body.includes('ai-musume-submission'));
  const parsed = parseIssueBody(body);
  assert.equal(parsed.charId, 'claude');
  assert.equal(parsed.variantId, 'jk');
  assert.equal(parsed.submitter, '测试员');
  assert.equal(parsed.note, '微调描述');
  assert.equal(parsed.changes.variant.prompt, '米色西装外套，橙色格纹领结');
  assert.equal(parsed.changes.variant.tags, undefined); // 未提交的字段不会被凭空补上
});

test('parseIssueBody 拒绝普通 Issue、坏 JSON 与非法字段', () => {
  assert.equal(parseIssueBody('随便写点什么'), null);
  assert.equal(parseIssueBody('<!-- ai-musume-submission\n{坏json}\n-->'), null);
  const bad = { schema: 1, type: 'edit', charId: 'claude', variantId: 'jk', changes: { variant: { prompt: '' } } };
  assert.equal(parseIssueBody(`<!-- ai-musume-submission\n${JSON.stringify(bad)}\n-->`), null);
  const wrongType = { schema: 1, type: 'delete', charId: 'claude', variantId: 'jk', changes: {} };
  assert.equal(parseIssueBody(`<!-- ai-musume-submission\n${JSON.stringify(wrongType)}\n-->`), null);
});

test('diffSubmission 只列出真正变化的字段', () => {
  const payload = buildSubmission({
    charId: 'claude', variantId: 'jk',
    changes: {
      character: { name: claude.name, tagline: '全新的一句话印象' },
      variant: { name: jk.name, tags: jk.tags, prompt: jk.prompt }
    }
  });
  const diffs = diffSubmission(claude, jk, payload);
  assert.equal(diffs.length, 1);
  assert.equal(diffs[0].label, '一句话印象');
  assert.equal(diffs[0].before, claude.tagline);
  assert.equal(diffs[0].after, '全新的一句话印象');
});

test('applySubmission 应用修改且不破坏入参与其他内容', () => {
  const before = JSON.stringify(claude);
  const payload = buildSubmission({
    charId: 'claude', variantId: 'jk',
    changes: { character: { personality: '新性格' }, variant: { name: 'JK 制服 · 改', tags: ['JK', '校园', '新标签'], prompt: '新服装描述' } }
  });
  const updated = applySubmission(claude, payload);
  assert.equal(JSON.stringify(claude), before); // 原对象不被修改
  assert.equal(updated.personality, '新性格');
  const uv = updated.variants.find(v => v.id === 'jk');
  assert.equal(uv.name, 'JK 制服 · 改');
  assert.deepEqual(uv.tags, ['JK', '校园', '新标签']);
  assert.equal(uv.prompt, '新服装描述');
  assert.equal(uv.image, jk.image); // 图片等未提交字段保留
  assert.equal(updated.variants.find(v => v.id === 'default').name, '基础装');
  assert.equal(applySubmission(claude, { ...payload, variantId: 'nope' }), null);
});

test('applySubmission 忽略白名单以外的字段（防注入）', () => {
  const payload = { schema: 1, type: 'edit', charId: 'claude', variantId: 'jk', changes: { character: { id: 'hacked', style: 'evil' }, variant: { image: '../../etc/passwd' } } };
  const updated = applySubmission(claude, { ...payload, changes: { ...payload.changes } });
  assert.equal(updated.id, 'claude');
  assert.equal(updated.style, claude.style);
  assert.equal(updated.variants.find(v => v.id === 'jk').image, jk.image);
});

test('base64 编解码支持中文与换行', () => {
  const text = '成年女性，暖棕色长卷发 🌙\n第二行';
  assert.equal(base64ToUtf8(utf8ToBase64(text)), text);
});

test('characterLimit 计算 120 位上限', () => {
  assert.equal(MAX_CHARACTERS, 120);
  const lim = characterLimit(new Array(120).fill({}));
  assert.deepEqual(lim, { count: 120, max: 120, ok: true, remaining: 0 });
  assert.equal(characterLimit(new Array(121).fill({})).ok, false);
});

test('buildIssueUrl / buildIssueTitle 正确编码', () => {
  const payload = buildSubmission({ charId: 'claude', variantId: 'jk', changes: { variant: { prompt: 'x' } } });
  const title = buildIssueTitle(payload, 'Claude 娘', 'JK 制服');
  assert.equal(title, '[投稿] 修改 Claude 娘 · JK 制服');
  const url = buildIssueUrl('MARK-minecraft/ai-musume', title, buildIssueBody(payload));
  assert.ok(url.startsWith('https://github.com/MARK-minecraft/ai-musume/issues/new?title='));
  assert.ok(!url.includes(' '));
});

const NEW_CHAR = {
  id: 'qwen', name: 'Qwen 娘', alias: '小千', vendor: '阿里巴巴', product: '通义千问',
  homepage: 'https://tongyi.aliyun.com', accent: '#615CED',
  palette: [{ name: '主色', hex: '#615CED' }, { name: '雾白', hex: '#F5EFE6' }],
  tagline: '热心肠的万能学姐', personality: '乐于助人', identity: '成年女性，黑色长直发',
  style: 'anime-clean',
  variants: [{ id: 'default', name: '基础装', tags: ['日常'], prompt: '蓝紫色衬衫，抱着书挥手' }]
};

test('validateNewCharacter 合法新角色通过', () => {
  const r = validateNewCharacter({ character: NEW_CHAR }, { styles: { 'anime-clean': {} }, existingIds: ['claude'] });
  assert.deepEqual(r, { ok: true, errors: [] });
});

test('validateNewCharacter 拦截非法 ID、重复 ID、坏链接、未知画风与空形象', () => {
  assert.equal(validateNewCharacter({ character: { ...NEW_CHAR, id: 'qwen_x' } }).ok, false);
  assert.equal(validateNewCharacter({ character: { ...NEW_CHAR, id: '1qwen' } }).ok, false);
  assert.equal(validateNewCharacter({ character: { ...NEW_CHAR, id: 'a' } }).ok, false);
  assert.equal(validateNewCharacter({ character: { ...NEW_CHAR, id: 'Qwen' } }).ok, true); // 自动转小写
  assert.equal(validateNewCharacter({ character: NEW_CHAR }, { existingIds: ['qwen'] }).ok, false);
  assert.equal(validateNewCharacter({ character: { ...NEW_CHAR, homepage: 'ftp://x' } }).ok, false);
  assert.equal(validateNewCharacter({ character: { ...NEW_CHAR, accent: 'red' } }).ok, false);
  assert.equal(validateNewCharacter({ character: NEW_CHAR }, { styles: { other: {} } }).ok, false);
  assert.equal(validateNewCharacter({ character: { ...NEW_CHAR, variants: [] } }).ok, false);
  assert.equal(validateNewCharacter({ character: { ...NEW_CHAR, variants: [{ id: 'default', name: '基础装', tags: [], prompt: 'x' }] } }).ok, false);
  assert.equal(validateNewCharacter({ character: { ...NEW_CHAR, name: '' } }).ok, false);
});

test('新增角色投稿 build → parse 往返一致', () => {
  const payload = buildNewCharacterSubmission({ character: NEW_CHAR, submitter: '千问同学', note: '想加通义千问' });
  assert.equal(payload.type, 'new-character');
  assert.equal(buildNewCharacterIssueTitle(payload), '[投稿] 新增角色 Qwen 娘');
  const parsed = parseIssueBody(buildIssueBody(payload));
  assert.equal(parsed.type, 'new-character');
  assert.equal(parsed.character.id, 'qwen');
  assert.equal(parsed.character.accent, '#615ced');
  assert.deepEqual(parsed.character.variants[0].tags, ['日常']);
  assert.equal(parsed.submitter, '千问同学');
  assert.equal(parseIssueBody(buildIssueBody({ ...payload, character: { ...NEW_CHAR, id: 'bad_id' } })), null);
});

test('newCharacterToFile 生成符合 build_manifest 的 characters/<id>.json', () => {
  const payload = buildNewCharacterSubmission({ character: NEW_CHAR });
  const file = newCharacterToFile(payload);
  assert.equal(file.id, 'qwen');
  assert.equal(file.order, 999);
  assert.equal(file.name, 'Qwen 娘');
  assert.equal(file.homepage, 'https://tongyi.aliyun.com');
  assert.equal(file.variants.length, 1);
  assert.equal(file.variants[0].image, null);
  assert.equal(file.variants[0].id, 'default');
});

test('diffNewCharacter 列出新增角色与非空字段', () => {
  const rows = diffNewCharacter(buildNewCharacterSubmission({ character: NEW_CHAR }));
  const labels = rows.map(r => `${r.scope}·${r.label}`);
  assert.ok(labels.includes('角色·角色 ID'));
  assert.ok(labels.includes('角色·配色'));
  assert.ok(labels.includes('初始形象 · 基础装·标签'));
  assert.ok(rows.every(r => r.before === ''));
  // 未填写的可选字段不出现
  const sparse = diffNewCharacter(buildNewCharacterSubmission({ character: { ...NEW_CHAR, alias: '', product: '', homepage: '', personality: '', palette: [] } }));
  assert.ok(!sparse.some(r => r.label === '别名' || r.label === '主页' || r.label === '配色'));
});

console.log(`\n全部通过：${passed} 个用例`);