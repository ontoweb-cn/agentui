#!/usr/bin/env node
/**
 * check-skins — 皮肤变量包校验(P0 内置多套配色)。
 *
 * T6 改造后(2026-12-11):根层 = shadcn 官方变量,皮肤只覆盖官方根层子集加项目
 * 扩展变量,全部完整色值;品牌色/状态色等由 tailwind.css 与 less/variable.less
 * 从根层别名或派生。本脚本把这些约束固化:
 *
 *   1. manifest:id 唯一且为小写短横线,defaultSkinId 必须存在,preview 为 2 个色值;
 *   2. 结构:每个非默认皮肤必须有 <id>.css,且同时含
 *        :root[data-skin='id'] 与 :root[data-skin='id'].dark 两个块;
 *   3. 完整:两块都必须覆盖 L1_REQUIRED 全部键(缺键 = 该区域回落到别的配色);
 *   4. 格式:取值必须是完整色值;
 *   5. 死键:禁止覆盖 DEAD_KEYS —— 别名/派生变量,覆盖会破坏跟随链;
 *   6. 装配:src/skins/index.ts 必须静态 import 每个皮肤 CSS,否则样式不被打包;
 *   7. 孤儿:src/skins 下不允许多余的 .css(未在 manifest 注册);
 *   8. 色板:manifest.palette 若声明,必须 light/dark 两段齐全、四色合法,且与皮肤
 *      CSS 的 --background / --bg-component / --primary / --foreground 一致
 *      (缩略图色值不能与真实皮肤脱节)。
 *
 * 新增/修改皮肤后运行:node scripts/check-skins.mjs
 * 变量清单见脚本内 L1_REQUIRED,取值示例见 src/skins/tgc.css。
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SKIN_DIR = path.join(ROOT, 'src', 'skins');
const MANIFEST_FILE = path.join(SKIN_DIR, 'manifest.json');
const INDEX_FILE = path.join(SKIN_DIR, 'index.ts');
const TAILWIND_CSS = path.join(ROOT, 'tailwind.css');

const COLOR = 'color';

/**
 * L1 必填变量（T6 改造后）：官方根层子集 + 项目扩展变量。
 * 全部完整色值；皮肤只覆盖这些，其余经 tailwind.css 的别名/派生自动跟随。
 */
const L1_REQUIRED = {
  '--background': COLOR,
  '--foreground': COLOR,
  '--popover': COLOR,
  '--primary': COLOR,
  '--primary-foreground': COLOR,
  '--muted': COLOR,
  '--muted-foreground': COLOR,
  '--accent': COLOR,
  '--destructive': COLOR,
  '--state-error': COLOR,
  '--sidebar': COLOR,
  '--sidebar-foreground': COLOR,
  '--background-inverse-standard': COLOR,
  '--background-inverse-strong': COLOR,
  '--bg-component': COLOR,
  '--bg-canvas': COLOR,
  '--bg-list': COLOR,
  '--text-disabled': COLOR,
  '--border-accent': COLOR,
  '--border-button': COLOR,
  '--accent-primary-text': COLOR,
};

/** 死键：皮肤里覆盖了也不生效或破坏派生链，禁止覆盖。 */
const DEAD_KEYS = new Map([
  ['--bg-base', 'T6 别名:等于 --background,改 --background'],
  ['--bg-card', 'T6 别名:等于 --muted,改 --muted'],
  ['--text-primary', 'T6 别名:等于 --foreground,改 --foreground'],
  ['--text-secondary', 'T6 别名:等于 --muted-foreground,改 --muted-foreground'],
  ['--border-default', 'T6 别名:等于 --border,改 --border'],
  ['--accent-primary', 'T7 别名:等于 --primary,改 --primary'],
  ['--trae-green', '品牌派生:由 --primary 经 color-mix 派生(less/variable.less),不要手写'],
  ['--trae-green-bright', '品牌派生:由 --primary 经 color-mix 派生(less/variable.less),不要手写'],
  ['--trae-green-glow', '品牌派生:由 --primary 经 color-mix 派生(less/variable.less),不要手写'],
  ['--trae-green-soft', '品牌派生:由 --primary 经 color-mix 派生(less/variable.less),不要手写'],
  ['--card', '经 --background-inverse-standard 跟随,改 --background-inverse-standard'],
  ['--secondary', '经 --background-inverse-strong 跟随,改 --background-inverse-strong'],
  ['--sidebar-background', '已更名 --sidebar(T6),改 --sidebar'],
]);

const FORMAT_TEST = {
  [COLOR]: (value) =>
    /^(#[0-9a-f]{3,8}|(?:rgb|rgba|hsl|hsla)\(.*\)|transparent|color-mix\(.*\)|var\(--[\w-]+\))$/i.test(
      value,
    ),
};

const FORMAT_HINT = {
  [COLOR]: '完整色值,如 #ffffff / rgba(0,0,0,.2)',
};

const errors = [];
const warnings = [];

function fail(message) {
  errors.push(message);
}

function warn(message) {
  warnings.push(message);
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    fail(`manifest.json 解析失败: ${err.message}`);
    return null;
  }
}

/** 解析本文件中的两段皮肤块(light 段允许带 :not(.dark)) */
function parseSkinBlocks(css) {
  const blocks = [];
  const blockRe =
    /:root\[data-skin=['"]?([a-zA-Z0-9-]+)['"]?\](:not\(\s*\.dark\s*\))?(\.dark)?\s*\{([^}]*)\}/g;
  for (const match of css.matchAll(blockRe)) {
    const decls = new Map();
    for (const decl of match[4].matchAll(/(--[a-zA-Z0-9-]+)\s*:\s*([^;]+);/g)) {
      decls.set(decl[1], decl[2].trim());
    }
    blocks.push({
      id: match[1],
      mode: match[3] ? 'dark' : 'light',
      guard: Boolean(match[2]),
      decls,
    });
  }
  return blocks;
}

const PALETTE_KEYS = ['base', 'surface', 'accent', 'text'];

/**
 * palette 与皮肤 CSS 变量的一致性对照:缩略图色值若与真实皮肤脱钩,
 * 用户看到的预览就是假的,因此逐模式比对(仅对可归一化的取值生效)。
 */
const PALETTE_SOURCES = {
  base: '--background',
  surface: '--bg-component',
  accent: '--primary',
  text: '--foreground',
};

/**
 * 个别皮肤/模式的内容块实际取自别的 token(默认皮肤浅色缩略图用列表底做内容块),
 * 这里显式登记,而不是为了通过校验去改缩略图的真实取值。
 */
const PALETTE_TOKEN_OVERRIDES = {
  default: { light: { surface: '--bg-list' } },
};

function paletteSourceFor(skinId, mode, key) {
  return PALETTE_TOKEN_OVERRIDES[skinId]?.[mode]?.[key] ?? PALETTE_SOURCES[key];
}

/** 归一化成 #rrggbb 便于比对;rgba 等无法可靠归一的值返回 null */
function normalizeColor(value) {
  const raw = String(value ?? '').trim();
  const hex = raw.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hex) {
    const body =
      hex[1].length === 3
        ? hex[1]
            .split('')
            .map((c) => c + c)
            .join('')
        : hex[1];
    return `#${body.toLowerCase()}`;
  }
  const rgb = raw.match(/^(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})$/);
  if (rgb) {
    return `#${rgb
      .slice(1)
      .map((n) => Number(n).toString(16).padStart(2, '0'))
      .join('')}`;
  }
  return null;
}

/** 取 tailwind.css 的 :root(浅色)与 .dark(深色)变量块 */
function parseTailwindBlocks(source) {
  const clean = source.replace(/\/\*[\s\S]*?\*\//g, '');
  const pick = (selector) => {
    const start = clean.indexOf(selector);
    if (start < 0) return null;
    const open = clean.indexOf('{', start);
    const close = clean.indexOf('}', open);
    if (open < 0 || close < 0) return null;
    const decls = new Map();
    for (const chunk of clean.slice(open + 1, close).split(';')) {
      const decl = chunk.match(/(--[\w-]+)\s*:\s*([\s\S]+)/);
      if (decl) decls.set(decl[1], decl[2].trim());
    }
    return decls;
  };
  return { light: pick(':root'), dark: pick('.dark') };
}

/**
 * 默认皮肤没有独立 CSS 文件,缩略图色板直接对应 tailwind.css 的内置 token,
 * 因此单独与 tailwind.css 比对,避免"改了内置值忘了改 palette"的漂移。
 */
function checkPaletteAgainstTailwind(skin, tailwindSource) {
  const blocks = parseTailwindBlocks(tailwindSource);
  for (const mode of ['light', 'dark']) {
    const decls = blocks[mode];
    const palette = skin.palette?.[mode];
    if (!decls || !palette) continue;
    for (const key of PALETTE_KEYS) {
      const token = paletteSourceFor(skin.id, mode, key);
      const expected = normalizeColor(decls.get(token));
      if (expected === null) continue;
      if (normalizeColor(palette[key]) !== expected) {
        fail(
          `manifest.skins[${skin.id}].palette.${mode}.${key}=${palette[key]} 与 tailwind.css ${token}=${decls.get(token)} 不一致`,
        );
      }
    }
  }
}

function checkManifest(manifest) {
  if (!manifest || !Array.isArray(manifest.skins)) {
    fail('manifest.json 缺少 skins 数组');
    return [];
  }
  const ids = new Set();
  const usable = [];
  for (const [i, skin] of manifest.skins.entries()) {
    const at = `manifest.skins[${i}]`;
    if (!skin || typeof skin.id !== 'string') {
      fail(`${at} 缺少 id`);
      continue;
    }
    // id 非法时不再进入后续流程:后续会用它拼文件路径,必须先拦下。
    if (!/^[a-z][a-z0-9-]*$/.test(skin.id)) {
      fail(`${at}.id 必须是小写字母开头的短横线命名: ${skin.id}`);
      continue;
    }
    if (ids.has(skin.id)) {
      fail(`${at}.id 重复: ${skin.id}`);
      continue;
    }
    ids.add(skin.id);
    usable.push(skin);
    if (!skin.name) {
      fail(`${at}.name 不能为空(skin id: ${skin.id})`);
    }
    if (!Array.isArray(skin.preview) || skin.preview.length !== 2) {
      fail(`${at}.preview 必须是 [浅色, 深色] 两个色值(skin id: ${skin.id})`);
    } else if (!skin.preview.every((c) => FORMAT_TEST[COLOR](String(c)))) {
      fail(`${at}.preview 含非法色值(skin id: ${skin.id})`);
    }
    if (skin.modes !== undefined) {
      if (!Array.isArray(skin.modes) || skin.modes.length === 0) {
        fail(`${at}.modes 非空数组或省略(skin id: ${skin.id})`);
      } else if (!skin.modes.every((m) => m === 'light' || m === 'dark')) {
        fail(`${at}.modes 只允许 light/dark(skin id: ${skin.id})`);
      }
    }
    // palette 可选;声明了就必须明暗两段齐全且为完整色值,否则缩略图会缺色
    if (skin.palette !== undefined) {
      if (!skin.palette || typeof skin.palette !== 'object') {
        fail(`${at}.palette 必须是 { light, dark } 对象(skin id: ${skin.id})`);
      } else {
        for (const mode of ['light', 'dark']) {
          const segment = skin.palette[mode];
          if (!segment || typeof segment !== 'object') {
            fail(`${at}.palette.${mode} 缺失(skin id: ${skin.id})`);
            continue;
          }
          for (const key of PALETTE_KEYS) {
            if (!FORMAT_TEST[COLOR](String(segment[key] ?? ''))) {
              fail(
                `${at}.palette.${mode}.${key} 必须是完整色值(skin id: ${skin.id})`,
              );
            }
          }
        }
      }
    }
  }
  if (!ids.has(manifest.defaultSkinId)) {
    fail(`defaultSkinId 未在 skins 中注册: ${manifest.defaultSkinId}`);
  }
  return usable;
}

/**
 * 与 tailwind.css 交叉校验:防止 L1 清单漂移(变量被改名/删除后脚本仍然通过)。
 * 单次出现只提示:正常情况下 L1 变量应在 :root 与 .dark 各声明一次以便阅读时自洽;
 * 若确有"深色沿用浅色值"的设计,也应在 .dark 显式写上同值声明,而不是依赖继承。
 */
function checkTailwindAlignment(source) {
  for (const key of Object.keys(L1_REQUIRED)) {
    const hits = source.match(new RegExp(`^\\s*${key}\\s*:`, 'gm')) ?? [];
    if (hits.length === 0) {
      fail(`L1 变量 ${key} 在 tailwind.css 中不存在(清单已漂移,请同步清单或变量名)`);
    } else if (hits.length === 1) {
      warn(`L1 变量 ${key} 在 tailwind.css 中只出现一次(无深色覆盖,确认是否符合预期)`);
    }
  }
}


function checkSkinFile(skin, css, indexSource) {
  const id = skin.id;
  const at = `src/skins/${id}.css`;

  if (!indexSource.includes(`'./${id}.css'`)) {
    fail(`${at} 未被 src/skins/index.ts 静态 import,样式不会打包`);
  }

  const blocks = parseSkinBlocks(css);
  const lightBlocks = blocks.filter((b) => b.mode === 'light');
  const darkBlocks = blocks.filter((b) => b.mode === 'dark');

  if (lightBlocks.length !== 1) {
    fail(
      `${at} 需要且仅需要一个 :root[data-skin='${id}'] 块(实际 ${lightBlocks.length})`,
    );
  }
  if (darkBlocks.length !== 1) {
    fail(
      `${at} 需要且仅需要一个 :root[data-skin='${id}'].dark 块(实际 ${darkBlocks.length})`,
    );
  }
  for (const block of blocks) {
    if (block.id !== id) {
      fail(`${at} 块内 id 与文件名不一致: ${block.id}`);
    }
  }
  if (lightBlocks.length === 1 && !lightBlocks[0].guard) {
    fail(
      `${at} light 段选择器必须带 :not(.dark):否则深色下仍命中,特异性(0,3,0)会压过 tailwind.css 的 .dark(0,1,0)`,
    );
  }
  if (lightBlocks.length !== 1 || darkBlocks.length !== 1) {
    return;
  }

  const light = lightBlocks[0].decls;
  const dark = darkBlocks[0].decls;

  // light 段选择器带 :not(.dark),两段本应互斥;但深色下 light 段若多声明了
  // 某个变量,该变量的特异性仍高于 tailwind.css 的 .dark,会静默压掉默认值。
  // 因此非 L1 变量必须两段同时声明。
  for (const [key, from, to] of [
    ...Array.from(light.keys()).map((k) => [k, 'light', 'dark']),
    ...Array.from(dark.keys()).map((k) => [k, 'dark', 'light']),
  ]) {
    if (from === 'light' && dark.has(key)) continue;
    if (from === 'dark' && light.has(key)) continue;
    fail(`${at} ${key} 只在 ${from} 段声明,两段必须同时覆盖(否则会压掉 ${to} 侧默认值)`);
  }

  for (const [mode, decls] of [
    ['light', light],
    ['dark', dark],
  ]) {
    const label = `${at} [${mode}]`;

    // 3. 完整性 + 4. 格式
    for (const [key, format] of Object.entries(L1_REQUIRED)) {
      const value = decls.get(key);
      if (value === undefined) {
        fail(`${label} 缺少 L1 变量 ${key}`);
        continue;
      }
      if (!FORMAT_TEST[format](value)) {
        fail(`${label} ${key} 格式应为${FORMAT_HINT[format]},实际 "${value}"`);
      }
    }

    // 9. palette 与 CSS 同源:缩略图色值必须等于该皮肤的真实 token 值
    const palette = skin.palette?.[mode];
    if (palette) {
      for (const key of PALETTE_KEYS) {
        const token = paletteSourceFor(skin.id, mode, key);
        const raw = decls.get(token);
        const expected = normalizeColor(raw);
        // rgba / 简写等无法归一化的取值跳过比对,避免误报
        if (expected === null) continue;
        if (normalizeColor(palette[key]) !== expected) {
          fail(
            `${at} manifest.palette.${mode}.${key}=${palette[key]} 与 ${token}=${raw} 不一致(缩略图会与真实皮肤脱节)`,
          );
        }
      }
    }

    // 5. 死键
    for (const key of decls.keys()) {
      if (DEAD_KEYS.has(key)) {
        fail(`${label} 覆盖了无效变量 ${key}: ${DEAD_KEYS.get(key)}`);
      }
    }

    // 6. 未在白名单内的键只提示,便于皮肤扩展图表/状态色
    for (const key of decls.keys()) {
      if (L1_REQUIRED[key] || DEAD_KEYS.has(key)) continue;
      warn(`${label} 覆盖了非白名单变量 ${key}(确认确有必要)`);
    }
  }
}

const manifest = readJson(MANIFEST_FILE);
if (!manifest) {
  console.error('skin check failed: manifest.json 不可用');
  process.exit(1);
}

const skins = checkManifest(manifest);
const indexSource = existsSync(INDEX_FILE)
  ? readFileSync(INDEX_FILE, 'utf8')
  : '';
if (!indexSource) {
  fail('src/skins/index.ts 不存在');
}

// L1 清单以 tailwind.css 为权威源,漂移即失败。
let tailwindSource = '';
if (existsSync(TAILWIND_CSS)) {
  tailwindSource = readFileSync(TAILWIND_CSS, 'utf8');
  checkTailwindAlignment(tailwindSource);
} else {
  fail('tailwind.css 不存在,无法校验 L1 清单是否漂移');
}

const cssFiles = existsSync(SKIN_DIR)
  ? readdirSync(SKIN_DIR).filter((f) => f.endsWith('.css'))
  : [];

for (const skin of skins) {
  if (skin.id === manifest.defaultSkinId) {
    // 默认皮肤直接使用 tailwind.css 内置取值,不应有独立 CSS
    if (cssFiles.includes(`${skin.id}.css`)) {
      fail(`默认皮肤不应有独立 CSS(src/skins/${skin.id}.css),其取值即 tailwind.css 内置值`);
    }
    // 无独立 CSS 也不能漏校验:缩略图色板直接对应内置 token
    checkPaletteAgainstTailwind(skin, tailwindSource);
    continue;
  }
  const file = path.join(SKIN_DIR, `${skin.id}.css`);
  if (!existsSync(file)) {
    fail(`缺少皮肤样式文件 src/skins/${skin.id}.css`);
    continue;
  }
  checkSkinFile(skin, readFileSync(file, 'utf8'), indexSource);
}

// 8. 孤儿 CSS
for (const file of cssFiles) {
  const id = file.replace(/\.css$/, '');
  if (!skins.some((s) => s.id === id)) {
    fail(`src/skins/${file} 未在 manifest.json 注册(孤儿样式)`);
  }
}

if (warnings.length > 0) {
  console.warn('\n皮肤校验提醒(不阻断):\n');
  for (const w of warnings) console.warn(`  - ${w}`);
}

if (errors.length > 0) {
  console.error('\n皮肤校验失败:\n');
  for (const e of errors) console.error(`  - ${e}`);
  console.error(
    '\n变量清单与格式示例见 src/skins/ocean.css 顶部注释;死键与 L1 清单见 scripts/check-skins.mjs。\n',
  );
  process.exit(1);
}

console.log(
  `skins ok: ${skins.length} 套皮肤(${skins.filter((s) => s.id !== manifest.defaultSkinId).length} 套自定义 CSS)通过校验`,
);
