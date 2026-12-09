#!/usr/bin/env node
/**
 * check-theme-tokens — Tailwind v4 @theme 令牌完整性守卫(spec 015 §6,评审跟进)。
 *
 * tailwind.config.js 已删除,tailwind.css 的 `@theme inline` 是唯一令牌源。
 * 编辑失误(误删令牌、引用了不存在的变量)不会产生构建错误,只会**静默丢样式**;
 * 皮肤守卫(check-skins)只覆盖 L1 变量清单,本脚本把升级评审时的「令牌完整性
 * 人工核查」固化为两类常驻检查:
 *
 *   1. 悬空引用:@theme 内每个令牌引用的 var(--x) 必须在某处有定义
 *      (tailwind.css 的 :root/.dark、src/global.less、src/less/*.less、
 *      src/skins/*.css);否则令牌运行时解析为空,样式静默失效。
 *   2. 令牌棘轮(ratchet):令牌键集合记录在 theme-token-baseline.json,
 *      只增不减;删除/改名令牌需显式 --update 并在 PR 说明理由。
 *
 * 另检查:同名令牌重复声明(后者静默覆盖前者)。
 *
 * 用法:node scripts/check-theme-tokens.mjs [--update]
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const TAILWIND_CSS = path.join(ROOT, 'tailwind.css');
const BASELINE_FILE = path.join(__dirname, 'theme-token-baseline.json');

/** 提供运行时 CSS 变量定义的文件(悬空引用检查的「定义面」)。 */
const DEFINITION_FILES = [
  'tailwind.css',
  'src/global.less',
  'src/less/variable.less',
  'src/less/index.less',
  'src/less/mixins.less',
  'src/inter.less',
];

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** 从 source 提取全部 `--x:` 变量定义名(含 CSS/LESS 内定义)。 */
function collectDefinedVars(source, into) {
  const re = /(--[A-Za-z0-9-]+)\s*:/g;
  let m;
  while ((m = re.exec(source))) {
    into.add(m[1]);
  }
}

/** 提取 @theme inline 平衡块体;未找到返回 null。 */
function extractThemeBlock(source) {
  const start = source.search(/@theme\s+inline\s*\{/);
  if (start < 0) return null;
  const open = source.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    if (source[i] === '}') {
      depth--;
      if (depth === 0) {
        return source.slice(open + 1, i);
      }
    }
  }
  return null;
}

const update = process.argv.includes('--update');
const errors = [];

const css = stripComments(readFileSync(TAILWIND_CSS, 'utf8'));
const themeBlock = extractThemeBlock(css);
if (themeBlock === null) {
  console.error('[theme-tokens] tailwind.css 未找到 @theme inline 块(v4 假设被破坏?)');
  process.exit(2);
}

// ── 采集令牌:声明按 `;` 分隔,`--x: value` 形态 ────────────────────────────
const tokens = new Map(); // key -> value(用于悬空引用与重复检查)
for (const decl of themeBlock.split(';')) {
  const m = decl.match(/(--[A-Za-z0-9-]+)\s*:\s*([\s\S]+)$/);
  if (m) {
    const key = m[1];
    if (tokens.has(key)) {
      errors.push(`令牌重复声明(后者静默覆盖前者): ${key}`);
    }
    tokens.set(key, m[2]);
  }
}
if (tokens.size === 0) {
  errors.push('@theme inline 块内未解析到任何令牌声明');
}

// ── 定义面:所有可能定义运行时变量的文件 + 皮肤 CSS ───────────────────────
const defined = new Set();
for (const rel of DEFINITION_FILES) {
  const file = path.join(ROOT, rel);
  if (existsSync(file)) {
    collectDefinedVars(stripComments(readFileSync(file, 'utf8')), defined);
  }
}
const skinsDir = path.join(ROOT, 'src', 'skins');
if (existsSync(skinsDir)) {
  for (const f of readdirSync(skinsDir).filter((f) => f.endsWith('.css'))) {
    collectDefinedVars(readFileSync(path.join(skinsDir, f), 'utf8'), defined);
  }
}

// ── 1. 悬空引用检查 ───────────────────────────────────────────────────────
const dangling = [];
for (const [key, value] of tokens) {
  const re = /var\(\s*--([A-Za-z0-9-]+)/g;
  let m;
  while ((m = re.exec(value))) {
    const name = `--${m[1]}`;
    if (!defined.has(name)) {
      dangling.push(`${key} → ${name}`);
    }
  }
}
if (dangling.length > 0) {
  errors.push(
    `悬空 var() 引用 ${dangling.length} 个(令牌引用的变量无任何定义,运行时静默失效):\n    ${dangling.join('\n    ')}`,
  );
}

// ── 2. 令牌棘轮 ───────────────────────────────────────────────────────────
const currentKeys = [...tokens.keys()].sort();
let baseline;
if (existsSync(BASELINE_FILE)) {
  baseline = JSON.parse(readFileSync(BASELINE_FILE, 'utf8'));
} else if (!update) {
  console.error('[theme-tokens] 基线缺失,生成初始基线。');
}
if (update || !baseline) {
  writeFileSync(
    BASELINE_FILE,
    JSON.stringify(
      {
        _comment:
          '@theme inline 令牌键清单。棘轮:只增不减。删除/改名令牌需 --update 并在 PR 说明。生成:node scripts/check-theme-tokens.mjs --update',
        keys: currentKeys,
        total: currentKeys.length,
      },
      null,
      2,
    ) + '\n',
  );
  console.log(`theme-token baseline ${baseline ? 'updated' : 'created'}: ${currentKeys.length} 个令牌`);
} else {
  const baselineKeys = new Set(baseline.keys ?? []);
  const shrunk = [...baselineKeys].filter((k) => !tokens.has(k));
  if (shrunk.length > 0) {
    errors.push(
      `令牌较基线减少 ${shrunk.length} 个(棘轮只增不减;确认删除意图后执行 node scripts/check-theme-tokens.mjs --update):\n    ${shrunk.join('\n    ')}`,
    );
  }
}

// ── 输出 ──────────────────────────────────────────────────────────────────
if (errors.length > 0) {
  console.error('\ntheme tokens 校验失败:\n');
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(
  `theme tokens ok: ${tokens.size} 个令牌,悬空引用 0,棘轮基线 ${baseline?.total ?? currentKeys.length}`,
);
