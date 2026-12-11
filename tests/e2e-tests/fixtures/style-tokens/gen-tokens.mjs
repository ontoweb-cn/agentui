// style-tokens 夹具：生成 T6+T7+T8+T12 的新令牌层（tailwind.css 根层/@theme、三个皮肤）。
// 用法：node gen-tokens.mjs [repoRoot] [--report] ；生成物固定写入 /tmp/sty/out，供 diff 后拷入仓库。
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const ARGS = process.argv.slice(2);
const REPORT_ONLY = ARGS.includes('--report');
const ROOT = ARGS.find((a) => !a.startsWith('--')) || '/home/simon/projects/agentui';
const OUT = '/tmp/sty/out';
mkdirSync(OUT, { recursive: true });

// ---------- 基础工具 ----------
const hslToHex = (h, s, l) => {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return '#' + [f(0), f(8), f(4)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
};
const rgbTripletToHex = (t) => '#' + t.trim().split(/\s+/).map((x) => Number(x).toString(16).padStart(2, '0')).join('');
const hslTripletParts = (t) => t.trim().split(/\s+/).map((x) => parseFloat(x));
const lum = (hex) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

// ---------- 解析旧值 ----------
function cssBlock(src, selStart) {
  const i = src.indexOf(selStart); if (i < 0) return null;
  const open = src.indexOf('{', i); let d = 0;
  for (let j = open; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}') { d--; if (d === 0) return src.slice(open + 1, j); } }
  return null;
}
const decls = (body, into = new Map()) => { for (const m of body.matchAll(/(--[a-zA-Z][\w-]*)\s*:\s*([^;]+);/g)) into.set(m[1], m[2].trim()); return into; };
const tw = readFileSync(path.join(ROOT, 'tailwind.css'), 'utf8');
const rootOld = decls(cssBlock(tw, ':root {'));
const darkOld = decls(cssBlock(tw, '.dark {'));
const oldSkins = {};
for (const f of readdirSync(path.join(ROOT, 'src/skins')).filter((x) => x.endsWith('.css'))) {
  const s = readFileSync(path.join(ROOT, 'src/skins', f), 'utf8');
  oldSkins[f.replace('.css', '')] = { light: decls(cssBlock(s, ":not(.dark) {")), dark: decls(cssBlock(s, '.dark {')) };
}

// ---------- 取值换算 ----------
const hx = (t) => {
  t = t.trim();
  if (/^[\d.]+\s+[\d.]+%?\s+[\d.]+%?$/.test(t)) {
    if (t.includes('%')) return hslToHex(...hslTripletParts(t));
    return rgbTripletToHex(t);
  }
  return t;
};
const H = {
  accentLight: hslToHex(210, 40, 96.1), accentFgLight: hslToHex(222.2, 47.4, 11.2), destrFg: hslToHex(210, 40, 98),
  inputLight: hslToHex(214.3, 31.8, 91.4), ringLight: hslToHex(215, 20.2, 65.1),
  popoverDark: hslToHex(224, 71, 4), popoverFgDark: hslToHex(215, 20.2, 65.1),
  accentDark: hslToHex(216, 34, 17), accentFgDark: hslToHex(210, 40, 98), inputDark: hslToHex(216, 34, 17), ringDark: hslToHex(216, 34, 17),
  sbBg: hslToHex(0, 0, 98), sbFg: hslToHex(240, 5.3, 26.1), sbPrim: hslToHex(240, 5.9, 10), sbPrimFg: hslToHex(0, 0, 98),
  sbAcc: hslToHex(240, 4.8, 95.9), sbAccFg: hslToHex(240, 5.9, 10), sbBorder: hslToHex(220, 13, 91), sbRing: hslToHex(217.2, 91.2, 59.8),
  sbBgD: hslToHex(240, 5.9, 10), sbFgD: hslToHex(240, 4.8, 95.9), sbPrimD: hslToHex(224.3, 76.3, 48), sbPrimFgD: '#ffffff',
  sbAccD: hslToHex(240, 3.7, 15.9), sbAccFgD: hslToHex(240, 5.9, 10), sbBorderD: hslToHex(240, 3.7, 15.9), sbRingD: hslToHex(217.2, 91.2, 59.8),
};

// T7：品牌色（=旧 accent-primary）与按钮文字色表
const BRAND = {
  default: { light: '#11C566', dark: '#11C566', fgLight: '#0D0F0E', fgDark: '#0D0F0E' },
  graphite: { light: hx(oldSkins.graphite.light.get('--accent-primary')), dark: hx(oldSkins.graphite.dark.get('--accent-primary')), fgLight: '#0D0F0E', fgDark: '#0D0F0E' },
  ocean: { light: hx(oldSkins.ocean.light.get('--accent-primary')), dark: hx(oldSkins.ocean.dark.get('--accent-primary')), fgLight: '#FFFFFF', fgDark: '#0D0F0E' },
  tgc: { light: hx(oldSkins.tgc.light.get('--accent-primary')), dark: hx(oldSkins.tgc.dark.get('--accent-primary')), fgLight: '#FFFFFF', fgDark: '#0D0F0E' },
};
// 对比度基线底色：默认皮肤两档 + 三个皮肤当前的 bg-base（改动前的页面底色）
const LIGHT_BGS = ['#ffffff', ...['graphite', 'ocean', 'tgc'].map((id) => hx(oldSkins[id].light.get('--bg-base')))];
const DARK_BGS = ['#161618', ...['graphite', 'ocean', 'tgc'].map((id) => hx(oldSkins[id].dark.get('--bg-base')))];
const pickText = (cands, bgs) => cands.find((c) => Math.min(...bgs.map((b) => contrast(c, b))) >= 4.5) || cands[cands.length - 1];
// T8：填充与文字成对。--destructive=填充（两种模式同值 #DC2626，白字压底 4.83 达标）；
// --state-error=文字安全值（浅色同填充，深色 #F87171）。
// graphite 浅色填充加深到 ≥4.5（#CC2424）；tgc 用学校设计包：填充 #BC4F3D 两模式，深色文字 #C77768。
const ERR = { light: '#DC2626', dark: '#DC2626' };
const graphiteErrLight = pickText(['#DC2626', '#CC2424', '#C22121', '#B91C1C', '#A81B1B'], [hx(oldSkins.graphite.light.get('--bg-base'))]);
const tgcErrLight = hx(oldSkins.tgc.light.get('--destructive'));
const tgcErrDark = tgcErrLight;
const tgcErrTextDark = hx(oldSkins.tgc.dark.get('--destructive'));
// 成功/警告文字配对色：候选从浅到深/从深到亮，取全部皮肤底色上 ≥4.5 的第一个。
const SUCCESS_TEXT = { light: pickText(['#2E8B57', '#278049', '#1F7A43', '#17703B', '#116232'], LIGHT_BGS), dark: pickText(['#4ADE80', '#41CE74', '#36C368'], DARK_BGS) };
const WARNING_TEXT = { light: pickText(['#B45309', '#A84E08', '#9C4707', '#8F4107'], LIGHT_BGS), dark: pickText(['#FAAD14', '#F5A80F', '#EDA30E'], DARK_BGS) };

// ---------- 皮肤生成 ----------
const skinTemplate = (id, comment) => {
  const L = oldSkins[id].light, D = oldSkins[id].dark;
  const conv = (m, k) => hx(m.get(k));
  // T8：错误色全局统一 TRAE 红；graphite 浅色加深保对比度；tgc 用学校设计包给定的红
  const destrLight = id === 'tgc' ? tgcErrLight : id === 'graphite' ? graphiteErrLight : ERR.light;
  const destrDark = id === 'tgc' ? tgcErrDark : ERR.dark;
  const block = (m, isDark) => `:root[data-skin='${id}']${isDark ? '.dark' : ':not(.dark)'} {
  /* 官方根层（shadcn 31 变量子集，完整色值） */
  --background: ${conv(m, '--bg-base')};
  --foreground: ${conv(m, '--text-primary')};
  --popover: ${conv(m, '--popover')};
  --primary: ${isDark ? BRAND[id].dark : BRAND[id].light};
  --primary-foreground: ${isDark ? BRAND[id].fgDark : BRAND[id].fgLight};
  --muted: ${conv(m, '--bg-card')};
  --muted-foreground: ${conv(m, '--text-secondary')};
  --accent: ${conv(m, '--accent')};
${`  --destructive: ${isDark ? destrDark : destrLight};
  --state-error: ${isDark ? (id === 'tgc' ? tgcErrTextDark : ERR.light === ERR.dark ? '#f87171' : destrDark) : 'var(--destructive)'};
`}  --sidebar: ${conv(m, '--sidebar-background')};
  --sidebar-foreground: ${conv(m, '--sidebar-foreground')};

  /* 项目扩展变量 */
  --background-inverse-standard: ${m.get('--background-inverse-standard')};
  --background-inverse-strong: ${m.get('--background-inverse-strong')};
  --bg-component: ${conv(m, '--bg-component')};
  --bg-canvas: ${conv(m, '--bg-canvas')};
  --bg-list: ${conv(m, '--bg-list')};
  --text-disabled: ${m.get('--text-disabled')};
  --border-accent: ${m.get('--border-accent')};
  --border-button: ${m.get('--border-button')};
  --accent-primary-text: ${conv(m, '--accent-primary-text')};
}`;
  return `/**
 * 皮肤 ${id[0].toUpperCase() + id.slice(1)}${comment}
 * T6 改造后：只覆盖 shadcn 官方根变量与项目扩展变量，全部完整色值。
 * --bg-base/--bg-card/--text-primary/--text-secondary/--border-default/--accent-primary/
 * --state-error/--trae-green 系列是别名或派生（见 tailwind.css / less/variable.less），禁止在此覆盖。
 */
${block(L, false)}

${block(D, true)}
`;
};

const skinComments = {
  graphite: '（石墨暖）——主按钮跟品牌橙（T7，2026-12-11 确认）。',
  ocean: '（深海蓝）——主按钮跟品牌蓝（T7，2026-12-11 确认）。',
  tgc: '（三峡职大 AI 中台专属）——色值来源：学校 UI/UX 设计包 v1.3；主按钮跟品牌绿；错误色保留设计包给定值（T8）。',
};

// ---------- tailwind.css 生成 ----------
const rootBlock = `@layer base {
  /* shadcn 官方根层：31 个颜色变量 + --radius，完整色值（T6，2026-12-11）。
     项目扩展变量紧跟其后；设计令牌类名经 @theme inline 别名到这里的变量。 */
  :root {
    --background: #ffffff;
    --foreground: #161618;
    --card: var(--background-inverse-standard);
    --card-foreground: var(--background-inverse-standard-foreground);
    --popover: #ffffff;
    --popover-foreground: #161618;
    --primary: ${BRAND.default.light};
    --primary-foreground: ${BRAND.default.fgLight};
    --secondary: var(--background-inverse-strong);
    --secondary-foreground: var(--background-inverse-strong-foreground);
    --muted: rgba(0, 0, 0, 0.05);
    --muted-foreground: #75787a;
    --accent: ${H.accentLight};
    --accent-foreground: ${H.accentFgLight};
    --destructive: ${ERR.light};
    --destructive-foreground: ${H.destrFg};
    --border: rgba(0, 0, 0, 0.2);
    --input: ${H.inputLight};
    --ring: ${H.ringLight};
    --radius: 0.5rem;
    --chart-1: var(--accent-primary);
    --chart-2: var(--state-success);
    --chart-3: var(--state-warning);
    --chart-4: var(--state-error);
    --chart-5: var(--text-secondary);

    /* sidebar（官方名 --sidebar，旧名 --sidebar-background 已改） */
    --sidebar: ${H.sbBg};
    --sidebar-foreground: ${H.sbFg};
    --sidebar-primary: ${H.sbPrim};
    --sidebar-primary-foreground: ${H.sbPrimFg};
    --sidebar-accent: ${H.sbAcc};
    --sidebar-accent-foreground: ${H.sbAccFg};
    --sidebar-border: ${H.sbBorder};
    --sidebar-ring: ${H.sbRing};

    /* 半透明纱与反白（--card/--secondary 指向它们，皮肤覆盖这里） */
    --background-inverse-standard: rgba(230, 227, 246, 0.15);
    --background-inverse-standard-foreground: rgb(92, 81, 81);
    --background-inverse-strong: rgba(255, 255, 255, 0.15);
    --background-inverse-strong-foreground: var(--foreground);

    /* 项目扩展：背景 */
    --bg-base: var(--background);
    --bg-component: #ffffff;
    --bg-card: var(--muted);
    --bg-input: rgba(255, 255, 255, 0);
    --bg-canvas: #f6f6f7;
    --bg-list: #f6f6f7;
    --bg-title: #f6f6f7;
    --bg-accent: rgba(76, 164, 231, 0.05);

    /* 项目扩展：文本 */
    --text-primary: var(--foreground);
    --text-secondary: var(--muted-foreground);
    --text-disabled: #b2b5b7;
    --text-input-tip: #b2b5b7;
    --text-primary-inverse: #f6f6f7;
    --text-secondary-inverse: #b2b5b7;
    --text-title: var(--foreground);
    --text-sub-title: rgb(151, 154, 171);
    --text-sub-title-invert: rgb(91, 93, 106);
    --text-title-invert: #ffffff;
    --text-badge: rgb(151, 154, 171);
    --colors-text-neutral-strong: var(--foreground);
    --colors-text-neutral-standard: rgba(152, 148, 176, 1);

    /* 项目扩展：描边 */
    --border-default: var(--border);
    --border-accent: #000000;
    --border-button: rgba(0, 0, 0, 0.1);
    --input-border: rgba(22, 22, 24, 0.2);
    --colors-outline-neutral-strong: rgba(112, 107, 107, 0.15);
    --colors-outline-neutral-standard: rgba(53, 51, 65, 0.1);
    --colors-background-neutral-standard: white;

    /* 品牌：--accent-primary 是 --primary 的别名（T7）；文字用配对的 -text */
    --accent-primary: var(--primary);
    --accent-primary-text: #0a7a40;

    /* 状态色：填充 + 配对文字色（T8） */
    --state-success: #3ba05c;
    --state-success-text: ${SUCCESS_TEXT.light};
    --state-warning: #faad14;
    --state-warning-text: ${WARNING_TEXT.light};
    --state-error: var(--destructive);

    /* 图表（官方 chart-1..5 由品牌/状态派生） */
    --chart-gpu: var(--accent-primary);
    --chart-cpu: var(--state-warning);
    --chart-ram: var(--text-secondary);
    --chart-vram: var(--state-error);
    --chart-6: var(--text-primary);
    --chart-axis-text: var(--text-secondary);
    --chart-accent-text: var(--accent-primary-text);
    --chart-grid: color-mix(in srgb, var(--text-secondary) 18%, transparent);
    --chart-track: color-mix(in srgb, var(--text-secondary) 18%, transparent);
    --chart-tooltip-bg: var(--bg-base);
    --chart-tooltip-border: var(--border-button);
    --chart-tooltip-text: var(--text-primary);

    /* 团队色 */
    --team-member: #5c96c8;
    --bg-member: rgba(92, 150, 200, 0.1);

    /* 杂项 */
    --background-header-bar: rgba(0, 0, 0, 0.05);
    --background-card: rgba(22, 22, 24, 0.05);
    --background-highlight: rgba(76, 164, 231, 0.1);
    --metallic: #46464a;
  }

  .dark {
    --background: #161618;
    --foreground: #f6f6f7;
    --card: var(--background-inverse-standard);
    --card-foreground: var(--background-inverse-standard-foreground);
    --popover: ${H.popoverDark};
    --popover-foreground: ${H.popoverFgDark};
    --primary: ${BRAND.default.dark};
    --primary-foreground: ${BRAND.default.fgDark};
    --secondary: var(--background-inverse-strong);
    --secondary-foreground: var(--background-inverse-strong-foreground);
    --muted: rgba(255, 255, 255, 0.05);
    --muted-foreground: #b2b5b7;
    --accent: ${H.accentDark};
    --accent-foreground: ${H.accentFgDark};
    --destructive: ${ERR.dark};
    --destructive-foreground: ${H.destrFg};
    --state-error: #f87171;
    --border: rgba(255, 255, 255, 0.2);
    --input: ${H.inputDark};
    --ring: ${H.ringDark};
    --radius: 0.5rem;
    --sidebar: ${H.sbBgD};
    --sidebar-foreground: ${H.sbFgD};
    --sidebar-primary: ${H.sbPrimD};
    --sidebar-primary-foreground: ${H.sbPrimFgD};
    --sidebar-accent: ${H.sbAccD};
    --sidebar-accent-foreground: ${H.sbAccFgD};
    --sidebar-border: ${H.sbBorderD};
    --sidebar-ring: ${H.sbRingD};

    --background-inverse-standard: rgba(230, 227, 246, 0.15);
    --background-inverse-standard-foreground: rgba(255, 255, 255, 1);
    --background-inverse-strong: rgba(255, 255, 255, 0.15);
    --background-inverse-strong-foreground: rgba(255, 255, 255, 1);

    /* 以下仅暗色段定义（维持现状；补浅色值属 T10，未在本次范围） */
    --background-inverse-weak: rgba(184, 181, 203, 0.15);
    --background-inverse-weak-foreground: rgba(255, 255, 255, 1);
    --background-core-standard: rgba(137, 126, 255, 1);
    --background-core-standard-foreground: rgba(255, 255, 255, 1);
    --background-core-weak: rgb(101, 75, 248);

    --bg-component: #202025;
    --bg-input: rgba(255, 255, 255, 0.05);
    --bg-canvas: #000000;
    --bg-list: #38383a;
    --bg-title: #38383a;

    --text-disabled: #75787a;
    --text-input-tip: #75787a;
    --text-primary-inverse: #161618;
    --text-secondary-inverse: #75787a;
    --text-title: #ffffff;
    --text-sub-title: rgb(91, 93, 106);
    --text-sub-title-invert: rgb(151, 154, 171);
    --text-title-invert: #161618;
    --colors-text-neutral-standard: rgba(230, 227, 246, 1);

    --border-accent: #ffffff;
    --border-button: rgba(255, 255, 255, 0.1);
    --input-border: rgba(255, 255, 255, 0.2);
    --colors-outline-neutral-strong: rgba(255, 255, 255, 0.15);
    --colors-outline-neutral-standard: rgba(230, 227, 246, 0.1);
    --colors-background-neutral-standard: rgba(11, 10, 18, 1);

    --accent-primary-text: #32f08c;
    --state-success-text: ${SUCCESS_TEXT.dark};
    --state-warning-text: ${WARNING_TEXT.dark};

    --background-header-bar: rgba(11, 11, 12, 1);
    --background-card: rgba(255, 255, 255, 0.05);
    --background-highlight: rgba(76, 164, 231, 0.1);
    --metallic: #fafafa;
  }
}`;

const themeColors = `  /* ===== colors（T6：shadcn 官方层直连根层；设计令牌=别名；浅底用 color-mix 派生）===== */
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-popover: var(--popover);
  --color-popover-foreground: var(--popover-foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-secondary: var(--secondary);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-accent: var(--accent);
  --color-accent-foreground: var(--accent-foreground);
  --color-destructive: var(--destructive);
  --color-destructive-foreground: var(--destructive-foreground);
  --color-chart-1: var(--chart-1);
  --color-chart-2: var(--chart-2);
  --color-chart-3: var(--chart-3);
  --color-chart-4: var(--chart-4);
  --color-chart-5: var(--chart-5);
  --color-sidebar: var(--sidebar);
  --color-sidebar-foreground: var(--sidebar-foreground);
  --color-sidebar-primary: var(--sidebar-primary);
  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);
  --color-sidebar-accent: var(--sidebar-accent);
  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);
  --color-sidebar-border: var(--sidebar-border);
  --color-sidebar-ring: var(--sidebar-ring);

  /* 设计令牌别名（类名不变，值跟官方根层走） */
  --color-bg-title: var(--bg-title);
  --color-bg-base: var(--bg-base);
  --color-bg-card: var(--bg-card);
  --color-bg-component: var(--bg-component);
  --color-bg-input: var(--bg-input);
  --color-bg-canvas: var(--bg-canvas);
  --color-bg-list: var(--bg-list);
  --color-text-primary: var(--text-primary);
  --color-text-primary-inverse: var(--text-primary-inverse);
  --color-text-secondary: var(--text-secondary);
  --color-text-secondary-inverse: var(--text-secondary-inverse);
  --color-text-disabled: var(--text-disabled);
  --color-text-title: var(--text-title);
  --color-text-sub-title: var(--text-sub-title);
  --color-text-sub-title-invert: var(--text-sub-title-invert);
  --color-text-title-invert: var(--text-title-invert);
  --color-text-badge: var(--text-badge);
  --color-border-default: var(--border-default);
  --color-border-accent: var(--border-accent);
  --color-border-button: var(--border-button);
  --color-input-border: var(--input-border);
  --color-accent-primary: var(--accent-primary);
  --color-accent-primary-5: color-mix(in oklab, var(--accent-primary) 5%, transparent);
  --color-accent-primary-text: var(--accent-primary-text);
  --color-bg-accent: var(--bg-accent);
  --color-state-success: var(--state-success);
  --color-state-success-5: color-mix(in oklab, var(--state-success) 5%, transparent);
  --color-state-success-text: var(--state-success-text);
  --color-state-warning: var(--state-warning);
  --color-state-warning-text: var(--state-warning-text);
  --color-state-error: var(--state-error);
  --color-state-error-5: color-mix(in oklab, var(--state-error) 5%, transparent);
  --color-team-member: var(--team-member);
  --color-bg-member: var(--bg-member);
  --color-colors-text-neutral-strong: var(--colors-text-neutral-strong);
  --color-colors-text-neutral-standard: var(--colors-text-neutral-standard);
  --color-colors-outline-neutral-strong: var(--colors-outline-neutral-strong);
  --color-colors-outline-neutral-standard: var(--colors-outline-neutral-standard);
  --color-colors-background-neutral-standard: var(--colors-background-neutral-standard);
  --color-background-header-bar: var(--background-header-bar);
  --color-background-card: var(--background-card);
  --color-background-highlight: var(--background-highlight);
  --color-background-core-weak: var(--background-core-weak);

  /* spec-013 P0-2: TRAE Work Token 颜色映射（权威源 var(--trae-xxx)；绿色系由 variable.less 从 --primary 派生） */
  --color-trae-green: var(--trae-green);
  --color-trae-green-dim: var(--trae-green-dim);
  --color-trae-green-bright: var(--trae-green-bright);
  --color-trae-green-glow: var(--trae-green-glow);
  --color-trae-green-soft: var(--trae-green-soft);
  --color-trae-green-tint: var(--trae-green-tint);
  --color-trae-ink: var(--trae-ink);
  --color-trae-ink-2: var(--trae-ink-2);
  --color-trae-grey: var(--trae-grey);
  --color-trae-grey-2: var(--trae-grey-2);
  --color-trae-line: var(--trae-line);
  --color-trae-line-strong: var(--trae-line-strong);
  --color-trae-card: var(--trae-card-bg);
  --color-trae-surface: var(--trae-surface);
  /* Route B 补充:错误态与强调色前景色（T8 后 --trae-error* = var(--destructive)） */
  --color-trae-error: var(--trae-error);
  --color-trae-error-text: var(--trae-error-text);
  --color-trae-on-accent: var(--trae-on-accent);

  /* ===== borderRadius（T12：四档跟随 --radius；其余档位置 initial 移除，杜绝默认档复活）===== */
  --radius-sm: calc(var(--radius) - 4px);
  --radius-md: calc(var(--radius) - 2px);
  --radius-lg: var(--radius);
  --radius-xl: calc(var(--radius) + 4px);
  --radius-xs: initial;
  --radius-2xl: initial;
  --radius-3xl: initial;
  --radius-4xl: initial;

`;
const themeStart = tw.indexOf('  /* ===== colors(v3 theme.extend.colors,键名与 v3 完全一致)===== */');
const themeEnd = tw.indexOf('  /* ===== fontSize(spec-013 P0-2: TRAE Work 字号映射,含行高)===== */');
if (themeStart < 0 || themeEnd < 0 || themeEnd < themeStart) throw new Error('theme anchors not found');
const rootStart = tw.indexOf('@layer base {\n  :root {');
const darkIdx = tw.indexOf('\n  .dark {', rootStart);
const rootEnd = tw.indexOf('\n  }\n}', darkIdx) + '\n  }\n}'.length;
if (rootStart < 0 || darkIdx < 0) throw new Error('root anchors not found');
const newTw = tw.slice(0, themeStart) + themeColors + tw.slice(themeEnd, rootStart) + rootBlock + tw.slice(rootEnd);

// ---------- 报告 ----------
const report = [];
report.push('换算取值：');
for (const [k, v] of Object.entries(H)) report.push(`  ${k} = ${v}`);
report.push(`\n品牌/文字色（T7 表）：`);
for (const [id, b] of Object.entries(BRAND)) {
  const cl = contrast(b.fgLight, b.light).toFixed(2), cd = contrast(b.fgDark, b.dark).toFixed(2);
  const bl = contrast(b.light, LIGHT_BGS[Object.keys(BRAND).indexOf(id)] ?? '#ffffff').toFixed(2);
  report.push(`  ${id}: light ${b.light} (边界 ${bl}) fg ${b.fgLight} (${cl}) | dark ${b.dark} fg ${b.fgDark} (${cd})`);
}
const errLightBySkin = { default: ERR.light, graphite: graphiteErrLight, ocean: ERR.light, tgc: tgcErrLight };
report.push(`\n错误色：默认 ${ERR.light}/${ERR.dark}；graphite 浅 ${graphiteErrLight} (对 graphite 底 ${contrast(graphiteErrLight, hx(oldSkins.graphite.light.get('--bg-base'))).toFixed(2)})；tgc ${tgcErrLight}/${tgcErrDark} (对 tgc 底 ${contrast(tgcErrLight, hx(oldSkins.tgc.light.get('--bg-base'))).toFixed(2)}/${contrast(tgcErrDark, hx(oldSkins.tgc.dark.get('--bg-base'))).toFixed(2)})`);
report.push(`成功文字 ${SUCCESS_TEXT.light}/${SUCCESS_TEXT.dark}；警告文字 ${WARNING_TEXT.light}/${WARNING_TEXT.dark}`);
const minC = (c, bgs) => Math.min(...bgs.map((b) => contrast(c, b))).toFixed(2);
const errLightMin = Math.min(...LIGHT_BGS.map((b, i) => contrast([ERR.light, graphiteErrLight, ERR.light, tgcErrLight][i], b)));
report.push(`成功文字最小对比：浅 ${minC(SUCCESS_TEXT.light, LIGHT_BGS)} 深 ${minC(SUCCESS_TEXT.dark, DARK_BGS)}；警告文字最小对比：浅 ${minC(WARNING_TEXT.light, LIGHT_BGS)} 深 ${minC(WARNING_TEXT.dark, DARK_BGS)}；错误文字最小对比：浅 ${errLightMin.toFixed(2)} 深 ${minC(ERR.dark, DARK_BGS)}`);

if (REPORT_ONLY) { console.log(report.join('\n')); process.exit(0); }

writeFileSync(path.join(OUT, 'tailwind.css'), newTw);
for (const id of ['graphite', 'ocean', 'tgc']) writeFileSync(path.join(OUT, `${id}.css`), skinTemplate(id, skinComments[id]));
writeFileSync(path.join(OUT, 'report.txt'), report.join('\n'));
console.log(report.join('\n'));
console.log(`\n已写入 ${OUT}（tailwind.css、graphite.css、ocean.css、tgc.css），请 diff 后拷入仓库。`);
