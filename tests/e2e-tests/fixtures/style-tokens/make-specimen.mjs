// style-tokens 夹具：把 specimen 页静态化（内联编译后的 CSS），供 Windows Chrome 以 file:// 截图。
// 背景：WSL mirrored 网络下 Hyper-V 防火墙未开 loopback，Windows 无法访问 WSL 内的 dev server。
// 用法：node make-specimen.mjs <tailwind.css 路径|repo|gen> ；产物 /tmp/sty/specimen.html 并复制到 C:\temp\style-tokens\。
import { readFileSync, copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
const ROOT = '/home/simon/projects/agentui';
const arg = process.argv[2] || 'repo';
const cssFile = arg === 'gen' ? '/tmp/sty/out/tailwind.css' : arg === 'repo' ? path.join(ROOT, 'tailwind.css') : arg;
const require = createRequire(path.join(ROOT, 'package.json'));
const { compile } = require('tailwindcss');
async function loadStylesheet(id, base) {
  const cands = [];
  if (id.startsWith('.') || id.startsWith('/')) cands.push(path.resolve(base, id));
  else {
    cands.push(path.join(ROOT, 'node_modules', id, 'index.css'));
    cands.push(path.join(ROOT, 'node_modules', id, 'dist', 'tw-animate.css'));
    try {
      const pj = require(id + '/package.json');
      const dir = path.dirname(require.resolve(id + '/package.json'));
      for (const f of [pj.style, pj.main]) if (typeof f === 'string' && f.endsWith('.css')) cands.push(path.join(dir, f));
    } catch {}
  }
  for (const c of cands) for (const p of [c, c + '.css']) { try { return { path: p, base: path.dirname(p), content: readFileSync(p, 'utf8') }; } catch {} }
  throw new Error('cannot load ' + id);
}
// specimen 用到的全部类名（与 style-specimen.stories.tsx 一致）
const CLASSES = ('flex min-h-screen flex-col gap-6 bg-bg-base p-8 text-text-primary flex-wrap items-center gap-3 rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground shadow-xs hover:bg-primary/90 ' +
  'border-0.5 border-border-button bg-bg-input text-text-secondary hover:border-border-default hover:text-text-primary ' +
  'border border-dashed bg-bg-card bg-destructive text-white text-accent-primary-text underline underline-offset-4 ' +
  'bg-border-button text-state-error bg-transparent flex-wrap gap-6 text-state-error-text text-state-success text-state-success-text ' +
  'text-state-warning text-state-warning-text text-accent-primary text-text-disabled items-end rounded-lg border-default bg-bg-component p-4 ' +
  'h-12 w-16 flex-col gap-1 text-xs bg-accent-primary-5 px-3 py-1 size-2 rounded-full bg-accent-primary ml-auto grid grid-cols-4 gap-3 ' +
  'bg-bg-muted text-muted-foreground bg-background text-foreground border-input w-40 bg-sidebar text-sidebar-foreground ' +
  'shadow-[0_0_0_1px_var(--sidebar-border)] text-sm font-medium mt-1 text-sidebar-foreground/70 border-b border-border-default bg-bg-canvas ' +
  'rounded-sm rounded-md rounded-lg rounded-xl').split(/\s+/);
const css = readFileSync(cssFile, 'utf8');
const compiled = await compile(css, { loadStylesheet, loadModule: async () => { throw new Error('x'); } });
const cssOut = compiled.build(CLASSES);
// 皮肤 CSS 由应用侧 src/skins/index.ts import，不在 tailwind.css 编译产物里，原文内联
const skinCss = ['graphite', 'ocean', 'tgc'].map((s) => readFileSync(path.join(ROOT, 'src/skins', `${s}.css`), 'utf8')).join('\n');
// 底层变量（:root/.dark/@layer base）也在 build 输出里（主题变量随用到的类落盘）；直接取全部输出。
const html = `<!doctype html><html><head><meta charset="utf-8"><style>${cssOut}
${skinCss}</style></head><body>
<div id="app"></div>
<script>
const q = new URLSearchParams(location.search);
const root = document.documentElement;
const skin = q.get('skin'), mode = q.get('mode');
if (skin && skin !== 'default') root.setAttribute('data-skin', skin); else root.removeAttribute('data-skin');
root.classList.toggle('dark', mode === 'dark');
</script>
<script>
const R = (cls, ...kids) => { const d = document.createElement('div'); d.className = cls; for (const k of kids) d.appendChild(typeof k === 'string' ? document.createTextNode(k) : k); return d; };
const B = (cls, label) => { const b = document.createElement('button'); b.className = cls; b.textContent = label; return b; };
const app = document.getElementById('app');
const radius = (cls, label) => R('flex flex-col items-center gap-1', Object.assign(document.createElement('div'), { className: 'h-12 w-16 border border-border-button bg-bg-card ' + cls }), R('text-xs text-text-secondary', label));
const row1 = R('flex flex-wrap items-center gap-3',
  B('rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground shadow-xs', '主按钮 default'),
  B('rounded-md border-0.5 border-border-button bg-bg-input px-4 py-2 text-sm text-text-secondary', 'outline'),
  B('rounded-md border border-dashed border-border-button px-4 py-2 text-sm text-text-secondary', 'dashed'),
  B('rounded-md bg-bg-card px-4 py-2 text-sm', 'secondary'),
  B('rounded-md bg-destructive px-4 py-2 text-sm text-white', 'destructive'),
  B('text-sm text-accent-primary-text underline underline-offset-4', 'link 文字色'),
  B('rounded-md bg-border-button px-4 py-2 text-sm text-state-error', 'danger-hover 态'));
const row2 = R('flex flex-wrap gap-6 text-sm',
  R('text-state-error', '错误文字 state-error'), R('text-state-error-text', '错误配对 -text'),
  R('text-state-success', '成功文字'), R('text-state-success-text', '成功配对 -text'),
  R('text-state-warning', '警告文字'), R('text-state-warning-text', '警告配对 -text'),
  R('text-accent-primary', '品牌原值作文字'), R('text-accent-primary-text', '品牌安全文字'),
  R('text-text-secondary', '次级文字'), R('text-text-disabled', '禁用文字'));
const boxes = ['rounded-sm|sm', 'rounded-md|md', 'rounded-lg|lg', 'rounded-xl|xl', 'rounded-full|full'].map((s) => { const [c, l] = s.split('|'); return radius(c, l); });
const pill = R('ml-auto inline-flex items-center gap-2 rounded-full bg-accent-primary-5 px-3 py-1 text-xs text-accent-primary-text', Object.assign(document.createElement('span'), { className: 'size-2 rounded-full bg-accent-primary' }), '选中态浅底');
const row3 = R('flex items-end gap-4 rounded-lg border border-border-default bg-bg-component p-4', ...boxes, pill);
const row4 = R('grid grid-cols-4 gap-3 text-xs',
  R('rounded-md border border-border-button bg-bg-base p-3', 'bg-base / border-button'),
  R('rounded-md bg-bg-muted p-3 text-muted-foreground', 'bg-muted'),
  R('rounded-md bg-background p-3 text-foreground', 'bg-background'),
  R('rounded-md border border-input bg-transparent p-3 text-muted-foreground', 'border-input'));
const side = R('w-40 rounded-lg bg-sidebar p-3 text-sidebar-foreground shadow-[0_0_0_1px_var(--sidebar-border)]',
  R('text-sm font-medium', 'sidebar'), R('mt-1 text-xs text-sidebar-foreground/70', 'border 用 var(--sidebar-border)'));
const canvas = R('w-40 rounded-lg border-0 border-b border-border-default bg-bg-canvas p-3 text-xs text-text-secondary', 'bg-canvas 条');
const row5 = R('flex gap-3', side, canvas);
app.appendChild(R('flex min-h-screen flex-col gap-6 bg-bg-base p-8 text-text-primary', row1, row2, row3, row4, row5));
</script></body></html>`;
mkdirSync('/tmp/sty', { recursive: true });
mkdirSync('/mnt/c/temp/style-tokens', { recursive: true });
writeFileSync('/tmp/sty/specimen.html', html);
copyFileSync('/tmp/sty/specimen.html', '/mnt/c/temp/style-tokens/specimen.html');
console.log('specimen.html 已生成（源: ' + cssFile + '，CSS ' + (cssOut.length / 1024).toFixed(0) + 'KB）');
