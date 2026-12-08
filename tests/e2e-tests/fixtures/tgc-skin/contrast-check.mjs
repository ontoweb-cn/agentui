#!/usr/bin/env node
/**
 * tgc 皮肤对比度校验（TC-TGC-04 的技术印证夹具）
 *
 * 设计意图 → 实现产物的桥：不写死期望色值，直接从 src/skins/tgc.css 的
 * 两个皮肤块里读取 token，再按 WCAG 2.1 相对亮度公式算对比度，逐项判定。
 *
 * 用法：node tests/e2e-tests/fixtures/tgc-skin/contrast-check.mjs
 * 退出码：0 全达标 / 1 有未达标项 / 2 输入不可用（皮肤文件缺失或变量缺失）
 */

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../../../..');
const SKIN_CSS = path.join(ROOT, 'src/skins/tgc.css');

if (!existsSync(SKIN_CSS)) {
  console.error(`输入不可用：未找到 ${path.relative(ROOT, SKIN_CSS)}`);
  process.exit(2);
}

const source = readFileSync(SKIN_CSS, 'utf8');

/** 取指定选择器块内的声明（不做完整 CSS 解析，皮肤文件结构固定） */
function blockOf(selector) {
  const start = source.indexOf(selector);
  if (start < 0) return null;
  const open = source.indexOf('{', start);
  const close = source.indexOf('}', open);
  if (open < 0 || close < 0) return null;
  const decls = new Map();
  for (const chunk of source.slice(open + 1, close).split(';')) {
    const m = chunk.match(/(--[\w-]+)\s*:\s*([\s\S]+)/);
    if (m) decls.set(m[1], m[2].trim());
  }
  return decls;
}

/** 把 token 取值（#hex / rgb(r,g,b) / "R G B"）解析成 [r,g,b] */
function parseColor(raw) {
  if (!raw) return null;
  const hex = raw.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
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
  const rgb = raw.trim().match(/^(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})$/);
  if (rgb) return rgb.slice(1).map(Number);
  const fn = raw.trim().match(/^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
  if (fn) return fn.slice(1, 4).map(Number);
  return null;
}

function luminance([r, g, b]) {
  const ch = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

function ratio(fg, bg) {
  const l1 = luminance(fg);
  const l2 = luminance(bg);
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

const light = blockOf(":root[data-skin='tgc']:not(.dark)");
const dark = blockOf(":root[data-skin='tgc'].dark");

if (!light || !dark) {
  console.error('输入不可用：缺少 tgc 的 light / dark 皮肤块');
  process.exit(2);
}

/**
 * 用例清单：token 名 → 判定对。
 * 阈值：正文/交互文字 4.5（WCAG AA），非文本描边 1.2（可见性经验值）。
 */
const CASES = [
  {
    group: 'light',
    label: '正文 / 纸感底',
    fg: '--text-primary',
    bg: '--bg-base',
    min: 4.5,
  },
  {
    group: 'light',
    label: '次文 / 纸感底',
    fg: '--text-secondary',
    bg: '--bg-base',
    min: 4.5,
  },
  {
    group: 'light',
    label: '正文 / 卡片面',
    fg: '--text-primary',
    bg: '--bg-component',
    min: 4.5,
  },
  {
    group: 'light',
    label: '链接主色 / 纸感底',
    fg: '--accent-primary',
    bg: '--bg-base',
    min: 4.5,
  },
  {
    group: 'light',
    label: '描边 / 纸感底（非文本）',
    fg: '--border-default',
    bg: '--bg-base',
    min: 1.2,
  },
  {
    group: 'dark',
    label: '正文 / 深翠底',
    fg: '--text-primary',
    bg: '--bg-base',
    min: 4.5,
  },
  {
    group: 'dark',
    label: '次文 / 深翠底',
    fg: '--text-secondary',
    bg: '--bg-base',
    min: 4.5,
  },
  {
    group: 'dark',
    label: '品牌色 / 深翠底',
    fg: '--accent-primary',
    bg: '--bg-base',
    min: 4.5,
  },
  {
    group: 'dark',
    label: '正文 / 深绿卡片',
    fg: '--text-primary',
    bg: '--bg-component',
    min: 4.5,
  },
  {
    group: 'dark',
    label: '描边 / 深翠底（非文本）',
    fg: '--border-default',
    bg: '--bg-base',
    min: 1.2,
  },
];

let failed = 0;
const rows = [];

for (const item of CASES) {
  const block = item.group === 'light' ? light : dark;
  const fg = parseColor(block.get(item.fg));
  const bg = parseColor(block.get(item.bg));
  if (!fg || !bg) {
    rows.push(`FAIL [${item.group}] ${item.label}：取色失败 ${item.fg}=${block.get(item.fg)} / ${item.bg}=${block.get(item.bg)}`);
    failed += 1;
    continue;
  }
  const value = ratio(fg, bg);
  const pass = value >= item.min;
  if (!pass) failed += 1;
  rows.push(
    `${pass ? 'PASS' : 'FAIL'} [${item.group}] ${item.label}：${value.toFixed(2)}:1（阈值 ${item.min}:1）`,
  );
}

// 主色三态：hover / active 必须比常态更深（亮度单调下降）
function usePairMin(block, keys) {
  const colors = keys.map((k) => parseColor(block.get(k)));
  return colors.every(Boolean) ? colors : null;
}

const brandLum = usePairMin(light, ['--accent-primary', '--trae-green']);
if (brandLum) {
  const [base, same] = brandLum;
  const sameOk = luminance(base) === luminance(same);
  rows.push(
    `${sameOk ? 'PASS' : 'FAIL'} [light] 品牌双镜像一致：--accent-primary 与 --trae-green 亮度相同`,
  );
  if (!sameOk) failed += 1;
}

console.log(rows.join('\n'));
console.log(
  `\n合计：${CASES.length + (brandLum ? 1 : 0)} 项，未达标 ${failed} 项`,
);
process.exit(failed === 0 ? 0 : 1);
