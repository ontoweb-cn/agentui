#!/usr/bin/env node
/**
 * gen-skin-css — 皮肤样式生成器:由每套皮肤的「种子色」派生出全部 token,写入 src/skins/<id>.css。
 *
 * 为什么需要它(《皮肤切换效果审计》R-2 / S-2):
 *   token 有三种取值格式(完整色值 / rgb 三元组 / hsl 三元组),消费侧写法是固定的,
 *   无法用 var() 在 CSS 里做派生;而要让换肤肉眼可辨,需要覆盖的 token 从 27 个扩到 60 多个。
 *   逐套手写 60 × 2 × N 条声明极易漏改或写错格式,所以这里只维护「种子色」,
 *   其余 token 按固定规则派生成静态 CSS。生成物入库,构建不依赖本脚本。
 *
 * 用法:
 *   node scripts/gen-skin-css.mjs            # 写入 src/skins/{ocean,graphite,tgc}.css
 *   node scripts/gen-skin-css.mjs --check    # 只校验生成物是否最新(由 check-skins 调用)
 *   node scripts/gen-skin-css.mjs --report   # 打印与 Default 的色差、关键对比度
 *
 * 约定:
 *   - 种子色是皮肤唯一的「调色」入口:改配色先改种子,再重新生成;不要手改生成物。
 *   - TGC 的种子全部取自设计包 v1.3(design-tokens.css),原有 27 个 token 的取值逐条不变;
 *     新增 token 只映射设计包已有角色,派生仅限透明度与混合,并在种子旁注明来源。
 *   - 状态色(--state-success / warning / error)不派生:所有皮肤共用,保证「红色代表错误」的语义不变。
 */

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SKIN_DIR = path.join(ROOT, 'src', 'skins');
const TAILWIND_CSS = path.join(ROOT, 'tailwind.css');

// ---------------------------------------------------------------------------
// 颜色工具
// ---------------------------------------------------------------------------

/** 解析 token 取值为 RGB:#hex / [r,g,b] / "R G B" / rgba() / "H S% L%" */
export function toRgb(value) {
  if (Array.isArray(value)) return value;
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
    return [0, 2, 4].map((i) => parseInt(body.slice(i, i + 2), 16));
  }
  const rgba = raw.match(/^rgba?\(([^)]+)\)$/);
  if (rgba) {
    const p = rgba[1]
      .split(/[\s,/]+/)
      .filter(Boolean)
      .map(Number);
    return p.length >= 3 && p.slice(0, 3).every(Number.isFinite)
      ? p.slice(0, 3)
      : null;
  }
  const triplet = raw.match(/^(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})$/);
  if (triplet) return triplet.slice(1).map(Number);
  const hsl = raw.match(
    /^(-?\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%$/,
  );
  if (hsl) return hslToRgb(+hsl[1], +hsl[2], +hsl[3]);
  return null;
}

export function hslToRgb(h, s, l) {
  s /= 100;
  l /= 100;
  h = (((h % 360) + 360) % 360) / 360;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue = (t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [hue(h + 1 / 3), hue(h), hue(h - 1 / 3)].map((v) =>
    Math.round(v * 255),
  );
}

function toHsl([r, g, b]) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l * 100];
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s * 100, l * 100];
}

/** CIELAB 上的色差(ΔE76):小于 2.3 肉眼看不出,10 以上明显,25 以上强烈 */
export function deltaE(a, b) {
  const f = (c) => {
    c /= 255;
    return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92;
  };
  const lab = ([r, g, b]) => {
    [r, g, b] = [f(r), f(g), f(b)];
    const X = (r * 0.4124 + g * 0.3572 + b * 0.1805) / 0.95047;
    const Y = r * 0.2126 + g * 0.7152 + b * 0.0722;
    const Z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
    const t = (v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
    const [fx, fy, fz] = [t(X), t(Y), t(Z)];
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
  };
  const [x, y] = [lab(a), lab(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

/** WCAG 2.1 对比度 */
export function contrast(a, b) {
  const lum = ([r, g, b]) => {
    const f = (c) => {
      c /= 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const mix = (a, b, weight) =>
  a.map((v, i) => Math.round(v * weight + b[i] * (1 - weight)));

const asHex = (c) =>
  `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const asRgbTriplet = (c) => c.join(' ');
const asRgba = (c, alpha) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${alpha})`;
const round1 = (n) => Math.round(n * 10) / 10;
const asHslTriplet = (c) => {
  const [h, s, l] = toHsl(c);
  return `${round1(h)} ${round1(s)}% ${round1(l)}%`;
};

// ---------------------------------------------------------------------------
// 输出布局:按 token 分组的顺序与注释,两段共用,保证两边键集合一致
// ---------------------------------------------------------------------------

export const LAYOUT = [
  [
    '背景',
    [
      '--bg-base',
      '--bg-nav',
      '--bg-component',
      '--bg-card',
      '--bg-canvas',
      '--bg-list',
      '--bg-input',
      '--bg-title',
      '--bg-accent',
      '--background-inverse-standard',
      '--background-inverse-strong',
      '--background-header-bar',
      '--background-card',
      '--background-highlight',
    ],
  ],
  [
    '文本',
    [
      '--text-primary',
      '--text-secondary',
      '--text-disabled',
      '--colors-text-neutral-strong',
      '--text-title',
      '--text-sub-title',
      '--text-sub-title-invert',
      '--text-title-invert',
      '--text-primary-inverse',
      '--text-secondary-inverse',
    ],
  ],
  [
    '描边',
    [
      '--border-default',
      '--border-accent',
      '--border-button',
      '--input-border',
      // shadcn 输入框描边(border-input),与上面的键格式不同:消费侧写 hsl(var(--input))
      '--input',
    ],
  ],
  [
    '强调色(品牌镜像同步)',
    [
      '--accent-primary',
      '--accent-primary-text',
      '--trae-green',
      '--trae-green-bright',
      '--trae-green-glow',
      '--trae-green-soft',
      '--trae-green-dim',
      '--trae-green-tint',
      '--trae-green-border',
      '--trae-on-accent',
    ],
  ],
  [
    'shadcn 兼容层',
    [
      '--primary',
      '--primary-foreground',
      '--muted',
      '--muted-foreground',
      '--accent',
      '--accent-foreground',
      '--popover',
      '--popover-foreground',
      '--destructive',
      '--sidebar-background',
      '--sidebar-foreground',
      '--sidebar-accent',
      '--sidebar-accent-foreground',
      '--sidebar-border',
      '--sidebar-ring',
      '--ring',
      '--background-inverse-standard-foreground',
      '--background-inverse-strong-foreground',
    ],
  ],
  [
    'TRAE 中性色',
    [
      '--trae-ink',
      '--trae-grey',
      '--trae-grey-2',
      '--trae-line',
      '--trae-line-strong',
      '--trae-surface',
    ],
  ],
];

export const TOKENS = LAYOUT.flatMap(([, keys]) => keys);

/** 派生时按 RGB 处理的种子角色;其余字符串角色(rgba / hsl 三元组)原样输出 */
const RGB_ROLES = new Set([
  'base',
  'nav',
  'card',
  'component',
  'list',
  'text',
  'text2',
  'disabled',
  'ink',
  'line',
  'lineStrong',
  'accent',
  'accentText',
  'onAccent',
  'brandSoft',
  'brandText',
]);

// ---------------------------------------------------------------------------
// 种子色
// ---------------------------------------------------------------------------
// 角色说明:
//   base / nav / card / component / list  页面底 / 侧栏面 / 卡片与输入框 / 浮层 / 列表选中与标题栏
//   tint        分隔线与卡片淡底(--bg-card)
//   text / text2 / disabled / ink          正文 / 次要文字 / 禁用 / 比 正文 更重一档的墨色
//   line / lineStrong                       输入框与侧栏描边 / 焦点环
//   accent / accentText / onAccent         强调色 / 浅底上的强调文字 / 强调色上的文字
//   brandSoft / brandText                   侧栏选中项的淡底与文字(品牌色落点)
//   brand                                    TRAE 品牌镜像(green / bright / glow / soft / dim / tint / border)
//   inverseStandard / inverseStrong / primary / destructive / sidebarBg / sidebarFg   显式取值
//   fixed                                    不走派生、逐 token 写死的取值
//
// 与 Default 的色差目标(同明暗,check-skins 强制):
//   Ocean / Graphite:nav ≥ 10,base 浅色 ≥ 5、深色 ≥ 8(Graphite 深色 ≥ 5),accent ≥ 25
//   TGC:浅色纸感底与白底天然接近(ΔE 2.6),只要求 nav ≥ 4、accent ≥ 10;深色 base ≥ 8

const SEEDS = {
  ocean: {
    title: '皮肤 Ocean(深海蓝)',
    light: {
      base: '#ecf2fa',
      nav: '#d8e4f5',
      card: '#ffffff',
      component: '#ffffff',
      list: [227, 236, 248],
      tint: 'rgba(31, 78, 158, 0.05)',
      inverseStandard: 'rgba(37, 99, 235, 0.08)',
      inverseStrong: 'rgba(37, 99, 235, 0.14)',
      text: [22, 32, 51],
      text2: [86, 100, 122],
      disabled: '#aeb9ca',
      ink: '#12243d',
      line: '#c9d6e8',
      lineStrong: '#93a5bf',
      accent: [37, 99, 235],
      accentText: [29, 78, 216],
      onAccent: '#ffffff',
      brandSoft: [232, 239, 253],
      brandText: [29, 78, 216],
      brand: {
        green: '#2563eb',
        bright: '#60a5fa',
        glow: 'rgba(37, 99, 235, 0.5)',
        soft: 'rgba(37, 99, 235, 0.12)',
        dim: '#1e4fbc',
        tint: 'rgba(37, 99, 235, 0.06)',
        border: 'rgba(37, 99, 235, 0.28)',
      },
      primary: '218 62% 22%',
      destructive: '0 84% 60%',
      sidebarBg: '216 40% 97%',
      sidebarFg: '218 30% 26%',
    },
    dark: {
      base: '#0a1426',
      nav: '#101d35',
      card: '#13223d',
      component: '#182b4a',
      list: [27, 45, 76],
      tint: 'rgba(255, 255, 255, 0.06)',
      inverseStandard: 'rgba(255, 255, 255, 0.06)',
      inverseStrong: 'rgba(255, 255, 255, 0.12)',
      text: [233, 240, 249],
      text2: [150, 165, 187],
      disabled: '#5a6678',
      ink: '#ffffff',
      line: '#2c4064',
      lineStrong: '#465d86',
      accent: [96, 165, 250],
      accentText: [147, 197, 253],
      onAccent: '#0a1426',
      brandSoft: [21, 47, 92],
      brandText: [147, 197, 253],
      brand: {
        green: '#3b82f6',
        bright: '#93c5fd',
        glow: 'rgba(59, 130, 246, 0.5)',
        soft: 'rgba(59, 130, 246, 0.14)',
        dim: '#1d4ed8',
        tint: 'rgba(59, 130, 246, 0.08)',
        border: 'rgba(59, 130, 246, 0.32)',
      },
      primary: '214 40% 96%',
      destructive: '0 62% 45%',
      sidebarBg: '219 40% 9%',
      sidebarFg: '215 30% 88%',
    },
  },

  graphite: {
    title: '皮肤 Graphite(石墨暖)',
    light: {
      base: '#f1efea',
      nav: '#e4e0d6',
      card: '#ffffff',
      component: '#ffffff',
      list: [233, 229, 221],
      tint: 'rgba(28, 27, 25, 0.05)',
      inverseStandard: 'rgba(28, 27, 25, 0.06)',
      inverseStrong: 'rgba(28, 27, 25, 0.12)',
      text: [28, 27, 25],
      text2: [100, 96, 90],
      disabled: '#b3aea7',
      ink: '#1c1b19',
      line: '#d8d2c8',
      lineStrong: '#b3aba0',
      accent: [200, 106, 8],
      accentText: [154, 78, 4],
      onAccent: '#1c1b19',
      brandSoft: [250, 236, 216],
      brandText: [154, 78, 4],
      brand: {
        green: '#c86a08',
        bright: '#f59e0b',
        glow: 'rgba(200, 106, 8, 0.5)',
        soft: 'rgba(200, 106, 8, 0.12)',
        dim: '#9a5207',
        tint: 'rgba(200, 106, 8, 0.06)',
        border: 'rgba(200, 106, 8, 0.28)',
      },
      primary: '26 8% 18%',
      destructive: '0 72% 51%',
      sidebarBg: '36 8% 96%',
      sidebarFg: '30 8% 24%',
    },
    dark: {
      base: '#231d16',
      nav: '#2c251d',
      card: '#28221b',
      component: '#322a21',
      list: [50, 45, 38],
      tint: 'rgba(255, 255, 255, 0.06)',
      inverseStandard: 'rgba(255, 255, 255, 0.06)',
      inverseStrong: 'rgba(255, 255, 255, 0.12)',
      text: [244, 243, 240],
      text2: [168, 164, 157],
      disabled: '#6b675f',
      ink: '#ffffff',
      line: '#4a4237',
      lineStrong: '#665a49',
      accent: [245, 158, 11],
      accentText: [252, 211, 77],
      onAccent: '#231d16',
      brandSoft: [58, 44, 16],
      brandText: [252, 211, 77],
      brand: {
        green: '#f59e0b',
        bright: '#fbbf24',
        glow: 'rgba(245, 158, 11, 0.5)',
        soft: 'rgba(245, 158, 11, 0.12)',
        dim: '#b26a05',
        tint: 'rgba(245, 158, 11, 0.08)',
        border: 'rgba(245, 158, 11, 0.32)',
      },
      primary: '40 8% 96%',
      destructive: '0 62% 42%',
      sidebarBg: '40 5% 12%',
      sidebarFg: '40 6% 88%',
    },
  },

  tgc: {
    title: '皮肤 TGC(三峡职大 AI 中台专属)',
    note: [
      '色值来源:湖北三峡职业技术大学 UI/UX 设计包 v1.3(design-tokens.css),括号内为设计包角色名。',
      '原有 27 个 token 的取值逐条保持不变;新增 token 只映射设计包已有角色,派生仅限透明度与混合:',
      '  --trae-grey / --trae-grey-2   正文与次文按 50:50 / 25:75 混合(TRAE 次要文字比 --text-secondary 重一档)',
      '  --trae-on-accent 深色          取纸感主底(设计包没有「强调色上的文字」角色,浅色取 text-inverse)',
      '  --destructive 深色             危险色与深色正文按 75:25 混合(#C77768),原始 #BC4F3D 在深翠底上对比度仅 3.54:1',
      '  --trae-green-bright 浅色       标准绿与纸感底按 85:15 混合 (#268B59)',
    ],
    light: {
      base: '#faf9f6', // paper
      nav: '#f2f0ea', // paper-2
      card: '#ffffff', // surface
      component: '#ffffff', // surface
      list: [242, 240, 234], // paper-2
      text: [26, 46, 34], // text
      text2: [92, 110, 99], // text-secondary
      disabled: '#65766c', // text-tertiary
      ink: '#1a2e22', // text
      line: '#d7e2db', // line
      lineStrong: '#b9ccc0', // line-strong
      accent: [0, 119, 61], // brand
      accentText: [0, 98, 50], // brand-strong
      onAccent: '#ffffff', // text-inverse
      brandSoft: [226, 239, 231], // brand-soft
      brandText: [0, 98, 50], // brand-strong
      brand: {
        green: '#00773d',
        bright: '#268b59',
        glow: 'rgba(0, 119, 61, 0.18)',
        soft: 'rgba(0, 119, 61, 0.12)',
        dim: '#006232', // brand-strong
        tint: 'rgba(0, 119, 61, 0.06)', // grid-line
        border: 'rgba(0, 119, 61, 0.16)', // hairline
      },
      tint: 'rgba(26, 46, 34, 0.06)', // rule
      inverseStandard: 'rgba(26, 46, 34, 0.06)',
      inverseStrong: 'rgba(26, 46, 34, 0.1)',
      primary: '150.8 100% 23.3%', // brand
      destructive: '8.5 51% 48.8%', // danger
      sidebarBg: '45 28.6% 97.3%',
      sidebarFg: '144 27.8% 14.1%',
      fixed: {
        '--bg-card': '#eef4f0', // surface-subtle
        '--border-default': '#d7e2db', // line
        '--border-button': 'rgba(26, 46, 34, 0.1)',
        '--input-border': '#d7e2db', // line
        '--popover': '0 0% 100%', // surface
        '--muted': '45 23.5% 93.3%',
        '--accent': '140 21.4% 94.5%',
        '--trae-line': 'rgba(26, 46, 34, 0.14)', // rule
        '--trae-line-strong': 'rgba(26, 46, 34, 0.3)', // rule-strong
      },
    },
    dark: {
      base: '#0c1f15', // paper
      nav: '#12291c', // paper-2
      card: '#12291c', // surface
      component: '#12291c', // surface(与卡片、侧栏同为 surface-subtle 之下的主面)
      list: [18, 41, 28], // paper-2
      text: [230, 240, 234], // text
      text2: [167, 188, 175], // text-secondary
      disabled: '#7a9184', // text-tertiary
      ink: '#e6f0ea', // text
      line: '#2a4a36', // line
      lineStrong: '#3a5f48', // line-strong
      accent: [60, 219, 138], // brand
      accentText: [107, 230, 168], // brand-strong
      onAccent: '#0c1f15', // paper
      brandSoft: [22, 53, 38], // brand-soft
      brandText: [107, 230, 168], // brand-strong
      brand: {
        green: '#3cdb8a',
        bright: '#6be6a8', // brand-strong
        glow: 'rgba(60, 219, 138, 0.22)',
        soft: 'rgba(60, 219, 138, 0.16)',
        dim: '#3cdb8a', // brand(深色品牌色本身已提亮)
        tint: 'rgba(60, 219, 138, 0.07)', // grid-line
        border: 'rgba(60, 219, 138, 0.18)', // hairline
      },
      tint: 'rgba(230, 240, 234, 0.06)', // rule
      inverseStandard: 'rgba(230, 240, 234, 0.08)',
      inverseStrong: 'rgba(230, 240, 234, 0.14)',
      primary: '149.4 68.8% 54.7%', // brand
      destructive: '9.5 45.9% 59.4%', // danger 提亮,见文件头说明
      sidebarBg: '148.4 44.2% 8.4%',
      sidebarFg: '144 25% 92.2%',
      fixed: {
        '--bg-card': '#1a3526', // surface-subtle
        '--border-default': '#2a4a36', // line
        '--border-button': 'rgba(230, 240, 234, 0.12)',
        '--input-border': '#2a4a36', // line
        '--popover': '146.1 39% 11.6%', // surface
        '--muted': '146.7 34.2% 15.5%',
        '--accent': '149 32% 19%',
        '--trae-line': 'rgba(230, 240, 234, 0.14)', // rule
        '--trae-line-strong': 'rgba(230, 240, 234, 0.3)', // rule-strong
      },
    },
  },
};

/** 解析 tailwind.css 的 :root(浅色)与 .dark(深色)变量块 → Map */
export function parseTailwindBlocks(source) {
  const clean = source.replace(/\/\*[\s\S]*?\*\//g, '');
  // 选择器必须独占一行并紧跟 {:否则 .dark 会先命中 @custom-variant 里的 .dark
  const pick = (selector) => {
    const re = new RegExp(`(^|\\n)\\s*${selector}\\s*\\{`);
    const match = re.exec(clean);
    if (!match) return null;
    const open = match.index + match[0].length - 1;
    const close = clean.indexOf('}', open);
    if (close < 0) return null;
    const decls = new Map();
    for (const chunk of clean.slice(open + 1, close).split(';')) {
      const decl = chunk.match(/(--[\w-]+)\s*:\s*([\s\S]+)/);
      if (decl) decls.set(decl[1], decl[2].trim());
    }
    return decls;
  };
  return { light: pick(':root'), dark: pick('.dark') };
}

// ---------------------------------------------------------------------------
// 派生规则
// ---------------------------------------------------------------------------

/** 单个明暗段的全部 token 取值(未按布局排序) */
function derive(seed, other) {
  const role = (name) => (RGB_ROLES.has(name) ? toRgb(seed[name]) : seed[name]);
  const base = role('base');
  const card = role('card');
  const component = role('component');
  const list = role('list');
  const text = role('text');
  const text2 = role('text2');
  const accent = role('accent');
  const otherText = toRgb(other.text);
  const otherText2 = toRgb(other.text2);
  const tokens = {
    /* 背景 */
    '--bg-base': asHex(base),
    '--bg-nav': asHex(role('nav')),
    '--bg-component': asHex(component),
    '--bg-card': seed.tint,
    '--bg-canvas': asRgbTriplet(base),
    '--bg-list': asRgbTriplet(list),
    '--bg-input': asHex(card),
    '--bg-title': asHex(list),
    '--bg-accent': asRgba(accent, 0.05),
    '--background-inverse-standard': seed.inverseStandard,
    '--background-inverse-strong': seed.inverseStrong,
    '--background-header-bar': asRgba(text, 0.05),
    '--background-card': asRgba(text, 0.05),
    '--background-highlight': asRgba(accent, 0.1),

    /* 文本:*-inverse 是另一明暗下的同角色取值 */
    '--text-primary': asRgbTriplet(text),
    '--text-secondary': asRgbTriplet(text2),
    '--text-disabled': asHex(role('disabled')),
    '--colors-text-neutral-strong': asRgba(text, 1),
    '--text-title': asRgba(text, 1),
    '--text-sub-title': asRgba(text2, 1),
    '--text-sub-title-invert': asRgba(otherText2, 1),
    '--text-title-invert': asRgba(otherText, 1),
    '--text-primary-inverse': asRgbTriplet(otherText),
    '--text-secondary-inverse': asRgbTriplet(otherText2),

    /* 描边 */
    '--border-default': asRgba(text, 0.2),
    '--border-accent': asHex(role('ink')),
    '--border-button': asRgba(text, 0.1),
    '--input-border': asRgba(text, 0.2),
    '--input': asHslTriplet(role('line')),

    /* 强调色(品牌镜像同步) */
    '--accent-primary': asRgbTriplet(accent),
    '--accent-primary-text': asRgbTriplet(role('accentText')),
    '--trae-green': seed.brand.green,
    '--trae-green-bright': seed.brand.bright,
    '--trae-green-glow': seed.brand.glow,
    '--trae-green-soft': seed.brand.soft,
    '--trae-green-dim': seed.brand.dim,
    '--trae-green-tint': seed.brand.tint,
    '--trae-green-border': seed.brand.border,
    '--trae-on-accent': asHex(role('onAccent')),

    /* shadcn 兼容层 */
    '--primary': seed.primary,
    // 主色块上的文字取另一明暗的正文色:浅色下主色是深墨,深色下是浅墨
    '--primary-foreground': asHslTriplet(otherText),
    '--muted': asHslTriplet(list),
    '--muted-foreground': asHslTriplet(text2),
    '--accent': asHslTriplet(list),
    '--accent-foreground': asHslTriplet(text),
    '--popover': asHslTriplet(component),
    '--popover-foreground': asHslTriplet(text),
    '--destructive': seed.destructive,
    '--sidebar-background': seed.sidebarBg,
    '--sidebar-foreground': seed.sidebarFg,
    '--sidebar-accent': asHslTriplet(role('brandSoft')),
    '--sidebar-accent-foreground': asHslTriplet(role('brandText')),
    '--sidebar-border': asHslTriplet(role('line')),
    '--sidebar-ring': asHslTriplet(accent),
    '--ring': asHslTriplet(role('lineStrong')),
    '--background-inverse-standard-foreground': asRgba(text, 1),
    '--background-inverse-strong-foreground': asRgba(text, 1),

    /* TRAE 中性色 */
    '--trae-ink': asHex(text),
    '--trae-grey': asHex(mix(text, text2, 0.5)),
    '--trae-grey-2': asHex(mix(text, text2, 0.25)),
    '--trae-line': asRgba(text, 0.18),
    '--trae-line-strong': asRgba(text, 0.3),
    '--trae-surface': asHex(card),
  };
  for (const [key, value] of Object.entries(seed.fixed ?? {})) {
    tokens[key] = value;
  }
  const missing = TOKENS.filter((key) => tokens[key] === undefined);
  if (missing.length) {
    throw new Error(`种子不完整,以下 token 没有取值: ${missing.join(' ')}`);
  }
  return tokens;
}

/** 生成一套皮肤的完整 CSS 文本 */
export function renderSkin(id) {
  const skin = SEEDS[id];
  if (!skin) throw new Error(`未登记的皮肤: ${id}`);

  const blocks = [
    ['light', `:root[data-skin='${id}']:not(.dark)`],
    ['dark', `:root[data-skin='${id}'].dark`],
  ];
  const body = blocks
    .map(([mode, selector]) => {
      const tokens = derive(
        skin[mode],
        skin[mode === 'light' ? 'dark' : 'light'],
      );
      const lines = LAYOUT.flatMap(([title, keys]) => [
        `  /* ${title} */`,
        ...keys.map((key) => `  ${key}: ${tokens[key]};`),
      ]);
      return `${selector} {\n${lines.join('\n')}\n}`;
    })
    .join('\n\n');

  const header = [
    '/**',
    ` * ${skin.title}—— 仅覆盖 token,不改变明暗模式语义。`,
    ' *',
    ' * 本文件由 scripts/gen-skin-css.mjs 生成,不要手改:改配色请改脚本里的种子色后重新生成',
    ' * (scripts/check-skins.mjs 会拦下与生成器不一致的改动)。',
    ...(skin.note
      ? [
          ' *',
          ' * 色值来源与派生说明:',
          ...skin.note.map((line) => ` * ${line}`),
        ]
      : []),
    ' *',
    ' * 结构与格式(由 scripts/check-skins.mjs 强制):',
    ' * 1. light 段选择器带 :not(.dark):深色下若 light 段仍命中,其特异性(0,3,0)',
    ' *    会压过 tailwind.css 的 .dark(0,1,0),把默认值静默改掉;',
    ' * 2. 三种值格式不可混用:',
    ' *      --bg-base          完整色值(#hex / rgba())',
    ' *      --text-primary     rgb 三元组 "R G B"(消费侧写 rgb(var(--x)))',
    ' *      --primary          hsl 三元组 "H S% L%"(消费侧写 hsl(var(--x)))',
    ' * 3. 两段必须覆盖同一组键:只在一段声明的键,会在另一侧压掉 tailwind.css 的默认值;',
    ' * 4. 状态色(--state-*)不在此覆盖:成功 / 警示 / 错误三色所有皮肤共用,保证「红色代表错误」的语义不变;',
    ' *    图表色(--chart-*)是别名,引用到强调色 / 文字色的那几项会自动跟随皮肤。',
    ' */',
    '',
  ];
  return `${header.join('\n')}\n${body}\n`;
}

/** 每套皮肤各明暗的「可读角色」,供 check-skins 做色差与对比度校验 */
export function skinRoles(id, mode) {
  const seed = SEEDS[id]?.[mode];
  if (!seed) throw new Error(`未登记的皮肤/明暗: ${id}/${mode}`);
  return {
    base: toRgb(seed.base),
    nav: toRgb(seed.nav),
    card: toRgb(seed.card),
    accent: toRgb(seed.accent),
    accentText: toRgb(seed.accentText),
    text: toRgb(seed.text),
    text2: toRgb(seed.text2),
    onAccent: toRgb(seed.onAccent),
    brandSoft: toRgb(seed.brandSoft),
    brandText: toRgb(seed.brandText),
  };
}

const seedNav = (id, mode) => SEEDS[id][mode].nav;

// ---------------------------------------------------------------------------
// 入口
// ---------------------------------------------------------------------------

export function main(argv = process.argv.slice(2)) {
  if (argv.includes('--report')) {
    const blocks = parseTailwindBlocks(readFileSync(TAILWIND_CSS, 'utf8'));
    console.log(
      '皮肤/明暗        navΔE  baseΔE  accentΔE  正文/底  强调文字/底  次要文字/底  次要文字/侧栏  强调色上文字  侧栏选中项',
    );
    for (const id of Object.keys(SEEDS)) {
      for (const mode of ['light', 'dark']) {
        const r = skinRoles(id, mode);
        const ref = blocks[mode];
        const refBase = toRgb(ref.get('--bg-base'));
        const de = (a, b) => deltaE(a, b).toFixed(1).padStart(7);
        const cr = (a, b) => contrast(a, b).toFixed(2).padStart(10);
        console.log(
          `${(id + '/' + mode).padEnd(16)}${de(r.nav, refBase)}${de(r.base, refBase)}${de(r.accent, toRgb(ref.get('--accent-primary')))}${cr(r.text, r.base)}${cr(r.accentText, r.base)}${cr(r.text2, r.base)}${contrast(
            r.text2,
            toRgb(seedNav(id, mode)),
          )
            .toFixed(2)
            .padStart(
              13,
            )}${cr(r.onAccent, r.accent)}${cr(r.brandText, r.brandSoft)}`,
        );
      }
    }
    return 0;
  }

  const check = argv.includes('--check');
  const changed = [];
  for (const id of Object.keys(SEEDS)) {
    const file = path.join(SKIN_DIR, `${id}.css`);
    const next = renderSkin(id);
    let current = null;
    try {
      current = readFileSync(file, 'utf8');
    } catch {
      // 文件不存在:按「需要生成」处理
    }
    if (current === next) continue;
    changed.push(id);
    if (check) {
      console.error(
        `[gen-skin-css] src/skins/${id}.css 与生成器不一致,请执行 node scripts/gen-skin-css.mjs`,
      );
    } else {
      writeFileSync(file, next);
      console.log(`已生成 src/skins/${id}.css`);
    }
  }
  return changed.length ? 1 : 0;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  process.exit(main());
}
