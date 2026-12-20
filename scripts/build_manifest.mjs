#!/usr/bin/env node
/**
 * 读取 characters/*.json + prompts/*，校验字段、拼装最终提示词、生成 data/manifest.json。
 * 零依赖，Node 18+ 即可运行：node scripts/build_manifest.mjs
 */
import { readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CHAR_DIR = join(ROOT, 'characters');
const OUT_FILE = join(ROOT, 'data', 'manifest.json');
const MAX_CHARACTERS = 120;  // 图鉴最多收录 120 位角色
const MAX_REVIEW_ITEMS = 30; // 审核台单次最多展示 30 条投稿

const errors = [];
const warnings = [];

function fail(msg) { errors.push(msg); }
function warn(msg) { warnings.push(msg); }

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    fail(`JSON 解析失败 ${file}: ${e.message}`);
    return null;
  }
}

const styles = readJson(join(ROOT, 'prompts', 'styles.json')) ?? {};
const negative = readFileSync(join(ROOT, 'prompts', 'negative.txt'), 'utf8').trim();

const REQUIRED_CHAR = ['id', 'name', 'vendor', 'accent', 'tagline', 'identity', 'style', 'variants'];
const REQUIRED_VARIANT = ['id', 'name', 'prompt'];

const characters = [];
const seenIds = new Set();
const seenVariantKeys = new Set();

for (const file of readdirSync(CHAR_DIR).filter(f => f.endsWith('.json')).sort()) {
  const raw = readJson(join(CHAR_DIR, file));
  if (!raw) continue;

  for (const key of REQUIRED_CHAR) {
    if (raw[key] === undefined || raw[key] === null || raw[key] === '') {
      fail(`${file}: 缺少必填字段 "${key}"`);
    }
  }
  if (raw.id && seenIds.has(raw.id)) fail(`${file}: 角色 id 重复 "${raw.id}"`);
  seenIds.add(raw.id);

  if (raw.style && !styles[raw.style]) fail(`${file}: 引用了不存在的风格 "${raw.style}"`);
  if (raw.accent && !/^#[0-9a-fA-F]{6}$/.test(raw.accent)) warn(`${file}: accent 不是 6 位十六进制颜色`);

  const variants = [];
  for (const v of raw.variants ?? []) {
    for (const key of REQUIRED_VARIANT) {
      if (!v[key]) fail(`${file}: 形象缺少必填字段 "${key}"`);
    }
    const key = `${raw.id}-${v.id}`;
    if (seenVariantKeys.has(key)) fail(`${file}: 形象 key 重复 "${key}"`);
    seenVariantKeys.add(key);

    let image = v.image ?? null;
    if (image && !existsSync(join(ROOT, image))) {
      warn(`${key}: 图片文件不存在 ${image}，将按“待生成”展示`);
      image = null;
    }
    if (!image) warn(`${key}: 尚未提供图片（${v.name}）`);

    const stylePrompt = styles[raw.style]?.prompt ?? '';
    const finalPrompt = `${raw.identity}。${v.prompt}。${stylePrompt}。全年龄向。`;

    variants.push({
      id: v.id,
      key,
      name: v.name,
      tags: v.tags ?? [],
      prompt: v.prompt,
      finalPrompt,
      negative,
      image,
      imageMeta: v.imageMeta ?? null
    });
  }

  if (!variants.length) fail(`${file}: 至少需要一个形象`);

  characters.push({
    id: raw.id,
    order: raw.order ?? 999,
    name: raw.name,
    alias: raw.alias ?? '',
    vendor: raw.vendor,
    product: raw.product ?? '',
    homepage: raw.homepage ?? '',
    accent: raw.accent,
    tagline: raw.tagline,
    personality: raw.personality ?? '',
    palette: raw.palette ?? [],
    identity: raw.identity,
    style: raw.style,
    styleName: styles[raw.style]?.name ?? raw.style,
    variants
  });
}

characters.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

if (characters.length > MAX_CHARACTERS) {
  fail(`角色数量 ${characters.length} 超过上限 ${MAX_CHARACTERS}，请先删减或合并后再提交`);
}

const allVariants = characters.flatMap(c => c.variants);
const manifest = {
  version: 1,
  site: {
    title: 'AI娘图鉴',
    subtitle: 'ai-musume · 各家 AI 同人拟人设定集',
    description: '统一提示词模板 + 可安装的离线图鉴，收录各家 AI 娘的不同形象。',
    license: 'CC BY-NC-SA 4.0',
    disclaimer: '非官方同人作品，与各厂商无关；角色均为成年人设定，全年龄向。'
  },
  limits: {
    maxCharacters: MAX_CHARACTERS,
    maxReviewItems: MAX_REVIEW_ITEMS
  },
  stats: {
    characters: characters.length,
    variants: allVariants.length,
    images: allVariants.filter(v => v.image).length
  },
  styles,
  negative,
  characters
};

if (errors.length) {
  console.error('✗ 校验失败：');
  for (const e of errors) console.error('  - ' + e);
  process.exit(1);
}

mkdirSync(dirname(OUT_FILE), { recursive: true });
writeFileSync(OUT_FILE, JSON.stringify(manifest, null, 2) + '\n', 'utf8');

for (const w of warnings) console.warn('  ! ' + w);
console.log(`✓ 已生成 data/manifest.json：${manifest.stats.characters} 位角色，${manifest.stats.variants} 套形象，${manifest.stats.images} 张图片`);