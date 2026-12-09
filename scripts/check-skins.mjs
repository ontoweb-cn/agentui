#!/usr/bin/env node
/**
 * check-skins — 皮肤变量包校验(P0 内置多套配色)。
 *
 * 皮肤只通过 CSS 变量覆盖实现、不触碰 Tailwind class,但变量有三层名称空间,
 * 且消费侧取值格式不一致(--bg-base 是完整色值、--text-primary 是 rgb 三元组、
 * --primary 是 hsl 三元组),靠人工评审极易漏改或写错格式。本脚本把这些约束固化:
 *
 *   1. manifest:id 唯一且为小写短横线,defaultSkinId 必须存在,preview 为 2 个色值;
 *   2. 结构:每个非默认皮肤必须有 <id>.css,且同时含
 *        :root[data-skin='id'] 与 :root[data-skin='id'].dark 两个块;
 *   3. 完整:两块都必须覆盖 L1_REQUIRED 全部键(缺键 = 该区域回落到别的配色);
 *   4. 格式:取值必须匹配声明格式(color / rgb / hsl),禁止混用;
 *   5. 死键:禁止覆盖 DEAD_KEYS —— 它们在 tailwind.css `@theme inline` 中被映射到别的变量,覆盖不生效;
 *   6. 品牌镜像:覆盖 --accent-primary 就必须同时覆盖 --trae-green 系列
 *      (TRAE 组件读 --trae-*,不读 accent,漏改会残留绿色);
 *   7. 装配:src/skins/index.ts 必须静态 import 每个皮肤 CSS,否则样式不被打包
 *      (入口模块 main.tsx 再引入一次 index.ts,皮肤样式才会进首屏样式包);
 *   8. 孤儿:src/skins 下不允许多余的 .css(未在 manifest 注册);
 *   9. 色板:manifest.palette 若声明,必须 light/dark 两段齐全、四色合法,且与皮肤
 *      CSS 的 --bg-base / --bg-input / --accent-primary / --text-primary 一致
 *      (缩略图色值不能与真实皮肤脱节);可选的 nav(侧栏面色)同理对应 --bg-nav;
 *  10. 色点:manifest.preview 必须等于对应明暗的强调色——入口色点在浅色下取底色会看不见;
 *  11. 生成物:皮肤 CSS 由 scripts/gen-skin-css.mjs 从种子色生成,手改会被这里拦下;
 *  12. 可辨度:非默认皮肤与 Default 同明暗下的色差要达到目标(侧栏面、页面底、强调色),
 *      否则"换了皮肤却看不出变化"(《皮肤切换效果审计》R-1);
 *  13. 可读性:强调色上的文字、正文、侧栏选中项等关键搭配的对比度 ≥ 4.5:1;
 *  14. --background:必须是能被 var() 直接消费的取值(bg-background 直接取它)。
 *
 * 新增/修改皮肤后运行:node scripts/check-skins.mjs
 * 变量清单与格式示例见 src/skins/ocean.css 顶部注释;种子色见 scripts/gen-skin-css.mjs。
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  contrast,
  deltaE,
  parseTailwindBlocks,
  renderSkin,
  toRgb,
} from './gen-skin-css.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SKIN_DIR = path.join(ROOT, 'src', 'skins');
const MANIFEST_FILE = path.join(SKIN_DIR, 'manifest.json');
const INDEX_FILE = path.join(SKIN_DIR, 'index.ts');
const TAILWIND_CSS = path.join(ROOT, 'tailwind.css');

const COLOR = 'color';
const RGB = 'rgb';
const HSL = 'hsl';

/** 两段都必须覆盖的中性 token。取值来源为 tailwind.css 的 :root 与 .dark */
const L1_REQUIRED = {
  // 背景
  '--bg-base': COLOR,
  '--bg-nav': COLOR,
  '--bg-component': COLOR,
  '--bg-card': COLOR,
  '--bg-canvas': RGB,
  '--bg-list': RGB,
  '--bg-input': COLOR,
  '--bg-title': COLOR,
  '--bg-accent': COLOR,
  '--background-inverse-standard': COLOR,
  '--background-inverse-strong': COLOR,
  '--background-header-bar': COLOR,
  '--background-card': COLOR,
  '--background-highlight': COLOR,
  // 文本
  '--text-primary': RGB,
  '--text-secondary': RGB,
  '--text-disabled': COLOR,
  '--colors-text-neutral-strong': COLOR,
  '--text-title': COLOR,
  '--text-sub-title': COLOR,
  '--text-sub-title-invert': COLOR,
  '--text-title-invert': COLOR,
  '--text-primary-inverse': RGB,
  '--text-secondary-inverse': RGB,
  // 描边
  '--border-default': COLOR,
  '--border-accent': COLOR,
  '--border-button': COLOR,
  '--input-border': COLOR,
  '--input': HSL,
  // 强调色
  '--accent-primary': RGB,
  '--accent-primary-text': RGB,
  // shadcn 兼容层(只列仍然生效的键)
  '--primary': HSL,
  '--primary-foreground': HSL,
  '--muted': HSL,
  '--muted-foreground': HSL,
  '--accent': HSL,
  '--accent-foreground': HSL,
  '--popover': HSL,
  '--popover-foreground': HSL,
  '--destructive': HSL,
  '--sidebar-background': HSL,
  '--sidebar-foreground': HSL,
  '--sidebar-accent': HSL,
  '--sidebar-accent-foreground': HSL,
  '--sidebar-border': HSL,
  '--sidebar-ring': HSL,
  '--ring': HSL,
  '--background-inverse-standard-foreground': COLOR,
  '--background-inverse-strong-foreground': COLOR,
  // TRAE 中性色
  '--trae-ink': COLOR,
  '--trae-grey': COLOR,
  '--trae-grey-2': COLOR,
  '--trae-line': COLOR,
  '--trae-line-strong': COLOR,
  '--trae-surface': COLOR,
};

/** 内置默认强调色(rgb 三元组);与此不同即视为自定义品牌色 */
const DEFAULT_ACCENT_PRIMARY = '17 197 102';

/** 品牌镜像:覆盖了自定义 --accent-primary 就必须同步的 TRAE 令牌 */
const BRAND_MIRROR = {
  '--trae-green': COLOR,
  '--trae-green-bright': COLOR,
  '--trae-green-glow': COLOR,
  '--trae-green-soft': COLOR,
  '--trae-green-dim': COLOR,
  '--trae-green-tint': COLOR,
  '--trae-green-border': COLOR,
  // 强调色上的文字(顶栏选中态用):取值决定该用白字还是深色字
  '--trae-on-accent': COLOR,
};

/** 禁止覆盖:tailwind.css @theme inline 已把这些名字映射到别的变量,覆盖是无效的 */
const DEAD_KEYS = new Map([
  ['--foreground', 'text-foreground 实际映射 --colors-text-neutral-strong'],
  ['--card', 'bg-card 实际映射 --background-inverse-standard'],
  ['--secondary', 'bg-secondary 实际映射 --background-inverse-strong'],
  ['border'.replace(/^/, '--'), 'border-border 实际映射 --border-default'],
]);

/**
 * 与 Default 的最小色差(ΔE76,同明暗)。皮肤只改强调色、中性色与 Default 几乎一样时,
 * 用户会觉得"换了皮肤没变化"。TGC 取自设计包,浅色纸感底与白底天然接近,只要求侧栏可辨。
 */
const DELTA_TARGETS = {
  ocean: { nav: 10, base: { light: 5, dark: 8 }, accent: 25 },
  graphite: { nav: 10, base: { light: 5, dark: 5 }, accent: 25 },
  tgc: { nav: { light: 4, dark: 8 }, base: { light: 2.3, dark: 8 }, accent: 10 },
};
const DEFAULT_DELTA_TARGETS = {
  nav: 10,
  base: { light: 5, dark: 8 },
  accent: 25,
};

/** 关键文字搭配的最低对比度(WCAG 2.1 AA 正文 4.5:1) */
const MIN_CONTRAST = 4.5;

const FORMAT_TEST = {
  [COLOR]: (v) =>
    /^(#[0-9a-f]{3,8}|(?:rgb|rgba|hsl|hsla)\(.*\)|transparent|var\(--[\w-]+\))$/i.test(
      v,
    ),
  [RGB]: (v) => {
    if (!/^\d{1,3}\s+\d{1,3}\s+\d{1,3}$/.test(v)) return false;
    return v.split(/\s+/).every((n) => Number(n) <= 255);
  },
  [HSL]: (v) =>
    /^-?\d{1,3}(?:\.\d+)?\s+\d{1,3}(?:\.\d+)?%\s+\d{1,3}(?:\.\d+)?%$/.test(v),
};

const FORMAT_HINT = {
  [COLOR]: '完整色值,如 #ffffff / rgba(0,0,0,.2)',
  [RGB]: 'rgb 三元组,如 22 22 24(消费侧写 rgb(var(--x)))',
  [HSL]: 'hsl 三元组,如 222.2 47.4% 11.2%(消费侧写 hsl(var(--x)))',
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
  base: '--bg-base',
  // 内容块 = 卡片与输入框的面色,页面上最常见的容器底色
  surface: '--bg-input',
  accent: '--accent-primary',
  text: '--text-primary',
};

/** 可选的色板键:侧栏面色。默认皮肤没有独立取值(与页面底同色),不允许声明 */
const PALETTE_OPTIONAL = { nav: '--bg-nav' };

/**
 * 个别皮肤/模式的内容块实际取自别的 token(默认皮肤浅色缩略图用列表底做内容块),
 * 这里显式登记,而不是为了通过校验去改缩略图的真实取值。
 */
const PALETTE_TOKEN_OVERRIDES = {
  // 默认皮肤的卡片面是半透明的(叠在页面底上),缩略图取不到实色:浅色用列表底,深色用组件面
  default: {
    light: { surface: '--bg-list' },
    dark: { surface: '--bg-component' },
  },
};

function paletteSourceFor(skinId, mode, key) {
  return (
    PALETTE_TOKEN_OVERRIDES[skinId]?.[mode]?.[key] ??
    PALETTE_SOURCES[key] ??
    PALETTE_OPTIONAL[key]
  );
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
          for (const key of Object.keys(PALETTE_OPTIONAL)) {
            if (segment[key] === undefined) continue;
            if (!FORMAT_TEST[COLOR](String(segment[key]))) {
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
/** TRAE 令牌的权威定义文件(tailwind.css 之外的唯一一处) */
const TRAE_LESS = path.join(ROOT, 'src', 'less', 'variable.less');

function checkTailwindAlignment(source, traeSource) {
  const single = [];
  for (const key of Object.keys(L1_REQUIRED)) {
    // --trae-* 定义在 less/variable.less,其余设计 token 定义在 tailwind.css
    const haystack = key.startsWith('--trae-') ? traeSource : source;
    const hits = haystack.match(new RegExp(`^\\s*${key}\\s*:`, 'gm')) ?? [];
    if (hits.length === 0) {
      fail(`L1 变量 ${key} 在定义文件中不存在(清单已漂移,请同步清单或变量名)`);
    } else if (hits.length === 1) {
      single.push(key);
    }
  }
  if (single.length > 0) {
    warn(
      `以下 ${single.length} 个 L1 变量只声明一次(深色沿用浅色值,确认是否符合预期): ${single.join(' ')}`,
    );
  }
}

/**
 * 14. --background 必须是能被 var() 直接消费的取值。
 * 它是 bg-background 的直接取值来源,写成 hsl 三元组会让取值非法(表现为透明);
 * 指向 --bg-base 的别名会让粘性表头、Toast 等随明暗与皮肤解析。
 */
function checkBackgroundAlias(source) {
  const blocks = parseTailwindBlocks(source);
  const light = blocks.light?.get('--background');
  if (light !== 'var(--bg-base)') {
    fail(
      `tailwind.css :root 的 --background 必须是 var(--bg-base)(实际 "${light}"),否则 bg-background 取值非法或不随皮肤`,
    );
  }
  if (blocks.dark?.has('--background')) {
    fail('tailwind.css .dark 不应再覆盖 --background:别名在 :root 声明一次即可随明暗解析');
  }
}

/** Default 的取值(tailwind.css 的 :root / .dark),供色差比对;在主流程里赋值 */
let defaultBlocks = { light: null, dark: null };

/** 解析皮肤块里的 token 为 RGB;解析不了返回 null */
const rgbOf = (decls, key) => toRgb(decls.get(key));

/**
 * 12. 可辨度:与 Default(同明暗)的色差。
 * Default 的侧栏面与页面底同色,所以侧栏的参照值取 --bg-base。
 */
function checkDistinctiveness(id, mode, decls, label) {
  const target = DELTA_TARGETS[id] ?? DEFAULT_DELTA_TARGETS;
  const pick = (value) => (typeof value === 'number' ? value : value[mode]);
  const ref = (key) => toRgb(defaultBlocks[mode]?.get(key));
  const rows = [
    ['侧栏面色(--bg-nav)', rgbOf(decls, '--bg-nav'), ref('--bg-base'), pick(target.nav)],
    ['页面底色(--bg-base)', rgbOf(decls, '--bg-base'), ref('--bg-base'), pick(target.base)],
    ['强调色(--accent-primary)', rgbOf(decls, '--accent-primary'), ref('--accent-primary'), pick(target.accent)],
  ];
  for (const [name, value, reference, min] of rows) {
    if (!value || !reference) continue;
    const de = deltaE(value, reference);
    if (de < min) {
      fail(
        `${label} ${name} 与 Default 的色差 ΔE ${de.toFixed(1)} < ${min}:换肤后看不出变化,请调整 scripts/gen-skin-css.mjs 里的种子色`,
      );
    }
  }
}

/**
 * 13. 可读性:关键文字搭配的对比度 ≥ 4.5:1。
 * 强调色上的文字决定顶栏选中态用白字还是深色字;侧栏选中项是品牌色的落点。
 */
function checkReadability(id, mode, decls, label) {
  const pairs = [
    ['强调色上的文字(--trae-on-accent)', '--trae-on-accent', '--accent-primary'],
    ['正文(--text-primary)', '--text-primary', '--bg-base'],
    ['强调文字(--accent-primary-text)', '--accent-primary-text', '--bg-base'],
    ['侧栏次要文字(--text-secondary)', '--text-secondary', '--bg-nav'],
    ['侧栏选中项文字(--sidebar-accent-foreground)', '--sidebar-accent-foreground', '--sidebar-accent'],
  ];
  for (const [name, fg, bg] of pairs) {
    const a = rgbOf(decls, fg);
    const b = rgbOf(decls, bg);
    if (!a || !b) continue;
    const ratio = contrast(a, b);
    if (ratio < MIN_CONTRAST) {
      fail(
        `${label} ${name} 对比度 ${ratio.toFixed(2)}:1 低于 ${MIN_CONTRAST}:1(前景 ${decls.get(fg)} / 底色 ${decls.get(bg)})`,
      );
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
      for (const key of [...PALETTE_KEYS, ...Object.keys(PALETTE_OPTIONAL)]) {
        if (palette[key] === undefined) continue;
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

    // 10. 色点 = 该明暗下的强调色
    const previewIndex = mode === 'light' ? 0 : 1;
    const accentRaw = decls.get('--accent-primary');
    if (
      skin.preview?.[previewIndex] !== undefined &&
      normalizeColor(skin.preview[previewIndex]) !== normalizeColor(accentRaw)
    ) {
      fail(
        `${at} manifest.preview[${previewIndex}]=${skin.preview[previewIndex]} 与 ${mode} 段 --accent-primary=${accentRaw} 不一致(入口色点必须用主色,浅色下用底色会看不见)`,
      );
    }

    // 5. 死键
    for (const key of decls.keys()) {
      if (DEAD_KEYS.has(key)) {
        fail(`${label} 覆盖了无效变量 ${key}: ${DEAD_KEYS.get(key)}`);
      }
    }

    // 6. 品牌镜像
    const accent = decls.get('--accent-primary');
    const customBrand = accent !== undefined && accent !== DEFAULT_ACCENT_PRIMARY;
    if (customBrand) {
      for (const [key, format] of Object.entries(BRAND_MIRROR)) {
        const value = decls.get(key);
        if (value === undefined) {
          fail(`${label} 覆盖了 --accent-primary,必须同步 ${key}(TRAE 组件不读 accent)`);
        } else if (!FORMAT_TEST[format](value)) {
          fail(`${label} ${key} 格式应为${FORMAT_HINT[format]},实际 "${value}"`);
        }
      }
    }

    // 未在白名单内的键只提示,便于皮肤扩展图表/状态色
    for (const key of decls.keys()) {
      if (L1_REQUIRED[key] || BRAND_MIRROR[key] || DEAD_KEYS.has(key)) continue;
      warn(`${label} 覆盖了非白名单变量 ${key}(确认确有必要)`);
    }

    checkDistinctiveness(skin.id, mode, decls, label);
    checkReadability(skin.id, mode, decls, label);
  }

  // 11. 生成物未过期
  if (css !== renderSkin(skin.id)) {
    fail(
      `${at} 与 scripts/gen-skin-css.mjs 的输出不一致:皮肤样式由生成器产出,请改种子色后执行 node scripts/gen-skin-css.mjs`,
    );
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
const blocks = { light: null, dark: null };
if (existsSync(TAILWIND_CSS)) {
  tailwindSource = readFileSync(TAILWIND_CSS, 'utf8');
  checkTailwindAlignment(
    tailwindSource,
    existsSync(TRAE_LESS) ? readFileSync(TRAE_LESS, 'utf8') : '',
  );
  checkBackgroundAlias(tailwindSource);
  Object.assign(blocks, parseTailwindBlocks(tailwindSource));
  defaultBlocks = blocks;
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
    // 默认皮肤的侧栏与页面底同色,没有可对应的 --bg-nav 取值
    for (const mode of ['light', 'dark']) {
      if (skin.palette?.[mode]?.nav !== undefined) {
        fail(`manifest.skins[${skin.id}].palette.${mode}.nav 不应声明:默认皮肤的侧栏与页面底同色`);
      }
    }
    // 无独立 CSS 也不能漏校验:缩略图色板直接对应内置 token
    checkPaletteAgainstTailwind(skin, tailwindSource);
    // 色点 = 强调色(默认皮肤的强调色取自 tailwind.css)
    ['light', 'dark'].forEach((mode, index) => {
      const preview = normalizeColor(skin.preview?.[index]);
      const accent = normalizeColor(blocks[mode]?.get('--accent-primary'));
      if (preview && accent && preview !== accent) {
        fail(
          `manifest.skins[${skin.id}].preview[${index}]=${skin.preview[index]} 与 tailwind.css ${mode} 段 --accent-primary 不一致(入口色点必须用主色)`,
        );
      }
    });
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
