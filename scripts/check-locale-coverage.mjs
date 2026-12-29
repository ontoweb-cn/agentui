#!/usr/bin/env node
/**
 * check-locale-coverage — 画布 i18n 裸键守卫（0.8.20 遗留清偿）。
 *
 * 背景：flow 画布（packages/canvas-plugin）存在「界面直接显示 key 名」的裸键：
 *   代码用了 t('key') 但 zh/en 语言包都没有该键（i18next 回退链尽头原样返回 key）；
 *   或仅一种语言缺失（中文界面显示英文/反之）。既有 check-locale-en.mjs 只守卫
 *   「en 不含中文值」，不校验「代码用键 ⊆ 语言包键集」，裸键因此持续累积。
 *
 * 不变量（本脚本固化）：
 *   1. canvas 源码静态 t('literal') 的每个键，在 zh 与 en 合并键集中都必须存在；
 *   2. zh 与 en 的键集必须一致（缺一边=另一语言用户看到异语言文案）。
 * 动态模板键（t(`flow.${x}`)）无法静态解析，只列清单供人工核对，不阻断。
 *
 * 范围：packages/canvas-plugin/src 与 src/features/canvas（主应用大包另案）。
 * 用法：node scripts/check-locale-coverage.mjs
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// ---- 1. 语言包键集（esbuild 转译直取 .ts 源，不依赖构建产物）----
// 不用 Node 原生类型剥离：CI 与本地 node 版本不一致（Jenkins v20 无
// --experimental-strip-types），静默 import 失败会把键集置空、守卫全量假阳
// （v0.8.20 首次 tag 出图被此阻断）。
async function loadLocale(rel) {
  const src = readFileSync(path.join(ROOT, rel), 'utf8');
  const out = await esbuild.transform(src, { loader: 'ts', format: 'esm' });
  const url = 'data:text/javascript;base64,' + Buffer.from(out.code).toString('base64');
  const mod = await import(url);
  return mod.default ?? mod;
}
const deepMerge = (target, src) => {
  for (const [k, v] of Object.entries(src)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      target[k] = deepMerge(target[k] && typeof target[k] === 'object' ? target[k] : {}, v);
    } else {
      target[k] = v;
    }
  }
  return target;
};
const flatten = (o, p = '') =>
  Object.entries(o).flatMap(([k, v]) =>
    v && typeof v === 'object' && !Array.isArray(v) ? flatten(v, `${p}${k}.`) : [`${p}${k}`],
  );

const packs = { zh: {}, en: {} };
for (const [lng, merged] of Object.entries(packs)) {
  // 同 namespace 合并序与运行时一致：canvas 插件词条 + 主应用（必需源，失败即退）
  // + ee overlay（可选源，不存在才跳）。必需源加载失败绝不可静默——键集置空会让
  // 守卫全量假阳/假阴。
  // 注意主应用/ee 的 default export 多包一层 `translation` 键（addResourceBundle
  // 时才归位），canvas 插件不包——此处统一解包归一。
  const required = [
    `packages/canvas-plugin/src/i18n/${lng}.ts`,
    `src/locales/${lng}.ts`,
  ];
  const optional = [`src/ee/locales/${lng}-private.ts`];
  for (const [rels, isOptional] of [
    [required, false],
    [optional, true],
  ]) {
    for (const rel of rels) {
      let raw;
      try {
        raw = await loadLocale(rel);
      } catch (e) {
        if (isOptional && /ERR_MODULE_NOT_FOUND|ENOENT|Cannot find module/.test(String(e?.message ?? e))) {
          continue;
        }
        console.error(`[locale-coverage] ❌ 语言包加载失败 ${rel}: ${e?.message ?? e}`);
        process.exit(1);
      }
      deepMerge(merged, raw.translation && typeof raw.translation === 'object' ? raw.translation : raw);
    }
  }
}
const keysets = Object.fromEntries(
  Object.entries(packs).map(([lng, obj]) => [lng, new Set(flatten(obj))]),
);

// ---- 2. 扫描 canvas 源码的 t() 用法 ----
const SCAN_DIRS = ['packages/canvas-plugin/src', 'src/features/canvas'];
const EXTS = ['.ts', '.tsx'];
const walk = (dir) =>
  readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = path.posix.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'node_modules' ? [] : walk(rel);
    return EXTS.includes(path.extname(e.name)) ? [rel] : [];
  });

const files = SCAN_DIRS.flatMap(walk);
const staticRe = /\bt\(\s*(['"])([^'"`\n]+)\1/g;
const dynamicRe = /\bt\(\s*`([^`]+)`/g;
const prefixRes = [
  /useTranslate\(\s*['"]([^'"]+)['"]/g,
  /useTranslation\(\s*['"][^'"]*['"]\s*,\s*\{\s*keyPrefix\s*:\s*['"]([^'"]+)['"]/g,
];

const missing = { zh: [], en: [] };
const dynamic = [];
for (const rel of files) {
  const raw = readFileSync(path.join(ROOT, rel), 'utf8');
  // 剥注释：整行 // 与 /* */ 块（值内 '//' 仅在字符串里出现，不影响 t( 抽取）。
  const text = raw
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  const prefixes = new Set(['']);
  for (const re of prefixRes) {
    for (const m of text.matchAll(re)) prefixes.add(m[1]);
  }
  for (const m of text.matchAll(staticRe)) {
    const lit = m[2];
    // 拼接片段（t('flow.' + x)）静态不可解析，归入动态清单。
    if (lit.endsWith('.')) {
      dynamic.push(`${rel}: [concat] ${lit}`);
      continue;
    }
    // i18next 语义：keyPrefix 前缀拼接，或字面量本身就是全路径——任一命中即算覆盖。
    const covered = (lng) =>
      [...prefixes].some((p) => keysets[lng].has(p ? `${p}.${lit}` : lit));
    if (!covered('zh')) missing.zh.push(`${rel}: ${lit}`);
    if (!covered('en')) missing.en.push(`${rel}: ${lit}`);
  }
  for (const m of text.matchAll(dynamicRe)) dynamic.push(`${rel}: ${m[1]}`);
}

// ---- 3. 裁决 ----
const dedup = (a) => [...new Set(a)].sort();
const missZh = dedup(missing.zh);
const missEn = dedup(missing.en);
if (missZh.length || missEn.length) {
  console.error(`[locale-coverage] ❌ 静态键缺失（界面会显示裸键/异语言文案）`);
  if (missZh.length) console.error(`  zh 缺 ${missZh.length} 个:\n    ${missZh.join('\n    ')}`);
  if (missEn.length) console.error(`  en 缺 ${missEn.length} 个:\n    ${missEn.join('\n    ')}`);
  process.exit(1);
}

// 键集一致性与代码无关，但同样造成「缺一边=异语言文案」；这里对 canvas 插件包内部做对齐检查。
const cz = flatten(await loadLocale(`packages/canvas-plugin/src/i18n/zh.ts`));
const ce = flatten(await loadLocale(`packages/canvas-plugin/src/i18n/en.ts`));
const sz = new Set(cz);
const se = new Set(ce);
const onlyZh = [...sz].filter((k) => !se.has(k)).sort();
const onlyEn = [...se].filter((k) => !sz.has(k)).sort();
if (onlyZh.length || onlyEn.length) {
  console.error(`[locale-coverage] ❌ canvas 插件 zh/en 键集不对齐`);
  if (onlyZh.length) console.error(`  仅 zh 有 ${onlyZh.length} 个:\n    ${onlyZh.join('\n    ')}`);
  if (onlyEn.length) console.error(`  仅 en 有 ${onlyEn.length} 个:\n    ${onlyEn.join('\n    ')}`);
  process.exit(1);
}

console.log(
  `[locale-coverage] ✅ 静态键全覆盖（扫描 ${files.length} 文件）；` +
    `动态模板 ${dynamic.length} 处（人工核对清单见下，不阻断）` +
    (dynamic.length ? `:\n  ${dedup(dynamic).join('\n  ')}` : ''),
);
