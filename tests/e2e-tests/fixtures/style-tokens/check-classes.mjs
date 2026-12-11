// style-tokens 夹具：用项目自带 Tailwind v4 编译器验证类名是否生成规则（TC-STY-01）。
// 用法：node check-classes.mjs [cssFile]   默认 /tmp/sty/out/tailwind.css（生成物），传 'repo' 则用仓库当前 tailwind.css。
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
const ROOT = '/home/simon/projects/agentui';
const cssFile = process.argv[2] === 'repo' ? path.join(ROOT, 'tailwind.css') : process.argv[2] || '/tmp/sty/out/tailwind.css';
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
const css = readFileSync(cssFile, 'utf8');
const c = await compile(css, { loadStylesheet, loadModule: async () => { throw new Error('no js modules'); } });
const MUST = [
  // 设计令牌别名（含透明度变体）
  'text-text-secondary', 'text-text-secondary/50', 'bg-bg-base', 'bg-bg-base/80', 'text-text-primary', 'text-state-error',
  'border-border-button', 'bg-bg-card', 'bg-bg-component', 'bg-bg-canvas', 'bg-bg-input', 'text-accent-primary',
  'bg-accent-primary', 'bg-accent-primary/10', 'bg-accent-primary-5', 'text-state-success', 'text-state-warning',
  'border-border-default', 'bg-bg-title', 'text-text-disabled', 'bg-bg-list',
  // shadcn 官方
  'text-muted-foreground', 'text-foreground', 'bg-background', 'bg-primary', 'text-primary', 'bg-primary/90',
  'text-primary-foreground', 'bg-card', 'bg-secondary', 'text-secondary-foreground', 'bg-muted', 'bg-accent',
  'text-accent-foreground', 'bg-destructive', 'text-destructive', 'text-destructive-foreground', 'border-border',
  'border-input', 'ring-ring', 'bg-sidebar', 'text-sidebar-foreground', 'border-sidebar-border', 'bg-chart-1',
  // 扩展与新配对文字色
  'text-state-success-text', 'text-state-warning-text', 'bg-state-error-5', 'bg-state-success-5', 'bg-border-button',
  'text-colors-text-neutral-strong', 'bg-background-core-weak', 'bg-team-member', 'text-trae-grey', 'bg-trae-green',
  'text-trae-error', 'text-trae-error-text', 'text-trae-on-accent',
  // 圆角四档
  'rounded-sm', 'rounded-md', 'rounded-lg', 'rounded-xl', 'rounded-full',
];
const FORBID = ['rounded-xs', 'rounded-2xl', 'rounded-3xl', 'rounded-4xl', 'rounded-trae-sm', 'rounded-trae-md', 'rounded-trae-xl', 'bg-bg-secondary', 'text-text-tertiary', 'bg-button-blue-text', 'text-colors-text-title', 'bg-background-note', 'text-state-warning-5', 'bg-trae-nav', 'bg-trae-green-border'];
const out = c.build([...MUST, ...FORBID]);
const rules = out.split(/\n(?=[^\n]*\{)/).map((x) => x.replace(/\s+/g, ' ').trim());
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, (m) => '\\' + m);
let fail = 0;
for (const cls of MUST) {
  const sel = new RegExp('^\\.' + esc(cls).replace(/^\\./, '\\.') + '[ ,:{]');
  const hit = rules.find((r) => r.startsWith('.' + esc(cls) + ' ') || r.startsWith('.' + esc(cls) + '{') || r.startsWith('.' + esc(cls) + ':') || new RegExp('[ .]' + esc(cls) + '[ ,:{]').test(r));
  if (!hit) { fail++; console.log('✗ 应生成未生成:', cls); }
}
for (const cls of FORBID) {
  const hit = rules.find((r) => new RegExp('[ .]' + esc(cls) + '[ ,:{]').test(r));
  if (hit) { fail++; console.log('✗ 应删除仍生成:', cls, '→', hit.slice(0, 90)); }
}
// 圆角值抽查
const want = { 'rounded-sm': 'calc(var(--radius) - 4px)', 'rounded-md': 'calc(var(--radius) - 2px)', 'rounded-lg': 'var(--radius)', 'rounded-xl': 'calc(var(--radius) + 4px)' };
for (const [cls, val] of Object.entries(want)) {
  const hit = rules.find((r) => r.startsWith('.' + cls + ' ') || r.startsWith('.' + cls + '{')) || '';
  if (!hit.includes(val)) { fail++; console.log(`✗ ${cls} 的值不是 ${val} →`, hit.slice(0, 120)); }
}
console.log(fail === 0 ? `PASS：${MUST.length} 个应生成类全部生效，${FORBID.length} 个应删除类全部不生成，圆角四档取值正确` : `FAIL：${fail} 处`);
process.exit(fail === 0 ? 0 : 1);
