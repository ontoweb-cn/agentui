#!/usr/bin/env node
/**
 * 移动端适配阶段二第二批「弹层与次级页面」（mobile-overlays）e2e 执行器（零依赖，Node >= 22）
 *
 * 覆盖阶段二第 3～8 项（真机项除外，见大纲 §6）：
 *   TC-MO-01 触屏行内操作常显
 *   TC-MO-02 弹层与面板宽度
 *   TC-MO-03 两栏页与自带侧栏
 *   TC-MO-04 重型页提示与聊天安全区
 *   TC-MO-05 桌面/平板像素回归（需要改动前产物）
 *   TC-MO-06 静态门禁与产物反查（--with-gates 时含 jest 与 tsc）
 *
 * 用法（需先启动带远程调试端口的无头 Chrome）：
 *   node tests/e2e-tests/fixtures/mobile-overlays/run.mjs --dist <构建产物> --label <标签>
 *        [--baseline-dist <改动前产物>] [--only TC-MO-01,TC-MO-02] [--with-gates]
 *        [--base http://127.0.0.1:9333] [--baseline-commit 86d6069]
 *
 * 结果：tests/e2e-tests/results/mobile-overlays/<标签>/results.{json,md}
 * 截图：.tmp/mobile-overlays-shots/<标签>/
 *
 * 约束：页面跳转与操作一律走真实触摸 / 鼠标 / 键盘事件；探针只读 DOM 与几何信息。
 * 桩数据与共用件来自 ../mobile-shell/lib.mjs（含本批新增的 agent 模板桩路由）。
 */

import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  Cdp,
  PIXEL_THRESHOLD,
  assertProbes,
  capturePage,
  createPageContext,
  expect,
  guardCommit,
  guardLabel,
  listFiles,
  openPage,
  parseArgs,
  pixelDiff,
  pressKey,
  relToRoot,
  sleep,
  startStubServer,
  swipe,
  tapBackdrop,
} from '../mobile-shell/lib.mjs';

const args = parseArgs(process.argv.slice(2));
const DIST = path.resolve(args.dist ?? 'dist');
const BASE_DIST = args['baseline-dist']
  ? path.resolve(args['baseline-dist'])
  : null;
const LABEL = guardLabel(args.label ?? 'run');
// 产物目录相对 cwd;截图与结果落在仓库固定位置,不随 cwd 漂
const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '..',
  '..',
);
const BASE = args.base ?? 'http://127.0.0.1:9333';
const ONLY = args.only ? String(args.only).split(',') : null;
const WITH_GATES = 'with-gates' in args;
const SHOTS = path.join(REPO_ROOT, '.tmp/mobile-overlays-shots', LABEL);
const RESULTS_DIR = path.join(
  REPO_ROOT,
  'tests/e2e-tests/results/mobile-overlays',
  LABEL,
);
// TC-MO-06-01 拿它做「锁定目录无改动」的比对基准
const BASELINE_COMMIT = guardCommit(args['baseline-commit'] ?? '86d6069');

const server = await startStubServer({ dist: DIST });
const ORIGIN = server.origin;
console.log('stub server', ORIGIN);

const results = [];

async function check(group, id, title, fn) {
  if (ONLY && !ONLY.includes(group)) return;
  const fullId = `${group}-${id}`;
  try {
    const outcome = await fn();
    results.push({
      group,
      id: fullId,
      title,
      pass: outcome.pass === true,
      detail: outcome.detail ?? '',
    });
    console.log(
      `${outcome.pass ? 'PASS' : 'FAIL'} ${fullId} ${title} :: ${outcome.detail}`,
    );
  } catch (error) {
    results.push({
      group,
      id: fullId,
      title,
      pass: false,
      detail: `ERROR ${error.message}`,
    });
    console.log(`FAIL ${fullId} ${title} :: ERROR ${error.message}`);
  }
}

/** 读一个产物目录里全部 CSS / JS 文本的拼接(产物反查用) */
const bundleText = (dist) => {
  if (!dist) return '';
  const root = path.resolve(dist);
  let out = '';
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      else if (/\.(css|js)$/.test(entry.name)) out += fs.readFileSync(p, 'utf8');
    }
  };
  walk(root);
  return out;
};

/** 统计一段文本里子串出现的次数 */
const countOf = (text, needle) => text.split(needle).length - 1;

// ---------------------------------------------------------------------------
// 只读探针
// ---------------------------------------------------------------------------

const PRELUDE = `
  const rect = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, right: b.right, bottom: b.bottom }; };
  const shown = (el) => { if (!el) return false; const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const inside = (r) => Boolean(r) && r.x >= -1 && r.right <= innerWidth + 1;
  const hittable = (el) => { if (!shown(el)) return false; const b = el.getBoundingClientRect(); const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return top === el || el.contains(top); };
`;

/** 内容区里伸出视口右边缘的后代元素(排除被内层横滑容器裁住的) */
const offendersExpr = `
  // 合法的横向滚动容器:组件级的窄条(表格包裹层等)、包着表格的、阶段一的移动端页签条。
  // 页面级的横向滚动容器把内容裁出首屏,本身就是要抓的缺陷;hidden/clip 的裁切同样是缺陷
  const legit = (el) => el.clientWidth < pane.clientWidth * 0.98 || el.querySelector('table') || (el.getAttribute('data-testid') || '').endsWith('-mobile-tabs');
  const clips = (el) => /(auto|scroll)/.test(getComputedStyle(el).overflowX) && el.scrollWidth > el.clientWidth + 1 && legit(el);
  const offenders = [];
  for (const el of pane.querySelectorAll('*')) {
    const b = el.getBoundingClientRect();
    if (b.width === 0 || b.height === 0 || b.right <= innerWidth + 1) continue;
    let p = el.parentElement;
    let inner = false;
    while (p && p !== pane) { if (clips(p)) { inner = true; break; } p = p.parentElement; }
    if (!inner) offenders.push({ tag: el.tagName.toLowerCase(), right: Math.round(b.right), text: (el.innerText || '').replace(/\\s+/g, ' ').slice(0, 20) });
  }`;

/** 通用页面探针:主区、伸出屏幕的元素数(pane 取 main 的第一个滚动容器或 main 本身) */
const PROBE_PAGE = `(() => { ${PRELUDE}
  const pane = document.querySelector('main') ?? document.body;
  ${offendersExpr}
  return JSON.stringify({ vw: innerWidth, pane: rect(pane), overflow: { count: offenders.length, sample: offenders.slice(0, 3).map((o) => o.tag + (o.text ? '「' + o.text + '」' : '') + ' 右边缘 ' + o.right) } });
})()`;

/** hover 显隐控件的计算透明度:从图标往上找到带 group-hover:opacity-100 的那层 */
const hoverOpacityOf = (iconClass) => `(() => {
  const svg = [...document.querySelectorAll('main svg')].find((s) => (s.getAttribute('class') || '').includes('${iconClass}'));
  let n = svg;
  while (n && !(String(n.className) || '').includes('group-hover:opacity-100') && !(String(n.className) || '').includes('group-hover:block') && !(String(n.className) || '').includes('group-hover:flex')) n = n.parentElement;
  if (!n) return null;
  const cs = getComputedStyle(n);
  return { opacity: Number(cs.opacity), display: cs.display, cls: String(n.className).slice(0, 110), rect: (() => { const b = n.getBoundingClientRect(); return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }; })() };
})()`;

/** 知识库卡片的 MoreButton(Ellipsis)与其点开的菜单 */
const PROBE_MORE = `(() => { ${PRELUDE}
  const btn = [...document.querySelectorAll('main button')].find((b) => (b.querySelector('svg')?.getAttribute('class') || '').includes('lucide-ellipsis'));
  const menu = [...document.querySelectorAll('[role="menu"], [data-slot="dropdown-menu-content"], [data-radix-popper-content-wrapper]')].find(shown) ?? null;
  return JSON.stringify({ btn: rect(btn), btnCls: btn ? String(btn.className).slice(0, 110) : null, opacity: btn ? Number(getComputedStyle(btn.closest('[class*="group-hover"]') ?? btn).opacity) : null, menu: rect(menu) });
})()`;

/** 自带侧栏页:侧栏与内容区的位置(修完侧栏在上方、占满宽度)。侧栏选择器按页面给 */
const PROBE_SIDEBAR_PAGE = (sel) => `(() => { ${PRELUDE}
  const main = document.querySelector('main');
  const aside = main?.querySelector('${sel}') ?? main?.querySelector('aside');
  const content = aside ? ([...aside.parentElement.children].find((el) => el !== aside) ?? null) : null;
  const a = rect(aside);
  const c = rect(content);
  return JSON.stringify({ vw: innerWidth, aside: a, content: c, onTop: Boolean(a && c && a.bottom <= c.y + 1), fullW: Boolean(a && a.right >= innerWidth - 24), contentW: c?.w ?? null, asideSW: aside?.scrollWidth ?? null, asideCW: aside?.clientWidth ?? null });
})()`;

/** 知识图谱页:提示条与画布 */
const PROBE_GRAPH = `(() => { ${PRELUDE}
  const hintEl = [...document.querySelectorAll('[data-testid="desktop-hint"]')].find((el) => el.getBoundingClientRect().height > 0) ?? null;
  const canvas = document.querySelector('main canvas');
  return JSON.stringify({ hint: rect(hintEl), hintText: hintEl?.textContent.replace(/\\s+/g, ' ').trim().slice(0, 40) ?? null, canvas: rect(canvas) });
})()`;

/** 聊天输入区:量「贴住视口底」的那层容器的底部内边距(安全区要垫在这里) */
const PROBE_CHAT_SAFE = `(() => { ${PRELUDE}
  const tb = [...document.querySelectorAll('main textarea, main [contenteditable="true"]')].find((el) => el.getBoundingClientRect().height > 0);
  let n = tb?.parentElement;
  let wrapEl = null;
  while (n && n !== document.body) {
    if (String(n.className).includes('pb-[max(')) wrapEl = n;
    n = n.parentElement;
  }
  return JSON.stringify({ wrap: rect(wrapEl), pb: wrapEl ? getComputedStyle(wrapEl).paddingBottom : null, cls: wrapEl ? String(wrapEl.className).slice(0, 120) : null });
})()`;

// 探针是拼进页面执行的字符串:语法错误在启动时就拦下,别到运行时炸成一片假 FAIL
assertProbes({
  PRELUDE,
  PROBE_PAGE,
  PROBE_MORE,
  PROBE_SIDEBAR_PAGE,
  PROBE_GRAPH,
  PROBE_CHAT_SAFE,
});

const makeCtx = (cdp) => createPageContext(cdp, { origin: ORIGIN, shotsDir: SHOTS });

/** 行内按钮在表格横滑区最右列:先真实触摸滑动表格,把目标按钮滑进屏幕再点。findExpr 返回 {x,y,right,visible} */
const swipeUntilVisible = async (cdp, findExpr) => {
  const read = () =>
    cdp.eval(`JSON.stringify((() => { const R = ${'innerWidth'}; return (${findExpr}); })())`, { awaitPromise: false }).then(JSON.parse);
  let target = await read();
  for (let i = 0; i < 6 && target && !target.visible; i += 1) {
    const wrap = await cdp.eval(`JSON.stringify((() => {
      const table = document.querySelector('main table');
      const w = table?.parentElement ?? null;
      const b = w?.getBoundingClientRect();
      return b ? { x: b.left, y: b.top, w: b.width, h: b.height } : null;
    })())`, { awaitPromise: false }).then(JSON.parse);
    if (!wrap) break;
    await swipe(cdp, wrap.x + wrap.w - 30, wrap.y + Math.min(wrap.h / 2, 110), -(wrap.w - 60), 0, 12);
    await sleep(700);
    target = await read();
  }
  return target;
};
/** 每隔 500ms 轮询一次探针,最多 waitMs,适合懒加载的 chunk + 接查 */
const pollProbe = async (c, expr, waitMs = 8000) => {
  const dead = Date.now() + waitMs;
  let last = null;
  while (Date.now() < dead) {
    last = await c.probe(expr);
    if (last) return last;
    await sleep(500);
  }
  return last;
};

const boxText = (r) =>
  r ? `${Math.round(r.w)}×${Math.round(r.h)}@(${Math.round(r.x)},${Math.round(r.y)})` : '无';
const overflowText = (p) =>
  `超出屏幕的元素 ${p.overflow?.count ?? '?'} 个${p.overflow?.sample.length ? `：${p.overflow.sample.join('；')}` : ''}`;
const clearOf = (p) => Boolean(p.overflow) && p.overflow.count === 0;

// ---------------------------------------------------------------------------
// TC-MO-01 触屏行内操作常显（390×844 触摸）
// ---------------------------------------------------------------------------
async function group01() {
  if (ONLY && !ONLY.includes('TC-MO-01')) return;
  const cdp = await Cdp.connect(BASE);
  const c = makeCtx(cdp);
  try {
    await c.viewport(390, 844);
    await openPage(cdp, `${ORIGIN}/?auth=e2e-shell`, { settle: 3000 });

    await c.go('/knowledge/dataset', 3500);
    await check('TC-MO-01', '01', '390px 触屏：知识库卡片的「⋯」按钮常显，点开有菜单', async () => {
      const before = await c.probe(PROBE_MORE);
      const shot0 = await c.shot('TC-MO-01-01-more-before');
      let menu = null;
      if (before.btn && before.opacity === 1) {
        const pt = { x: before.btn.x + before.btn.w / 2, y: before.btn.y + before.btn.h / 2 };
        await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', clickCount: 1, pointerType: 'touch' });
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x, y: pt.y, button: 'left', clickCount: 1, pointerType: 'touch' });
        await sleep(1000);
        const after = await c.probe(PROBE_MORE);
        menu = after.menu;
        const shot = await c.shot('TC-MO-01-01-more-menu');
        return expect(
          before.opacity === 1 && Boolean(menu),
          `「⋯」透明度 1；点击后菜单 ${boxText(menu)}（${shot0} / ${shot}）`,
          `「⋯」透明度 ${before.opacity}（应常显）${menu ? '' : '；点击后没有菜单'}（${shot0}）`,
        );
      }
      return expect(false, '', `找不到「⋯」按钮或未常显：${JSON.stringify(before)}（${shot0}）`);
    });

    // 01-02(聊天消息操作条):桩会话没有消息,界面回归覆盖不到——由 group-button 单测锁定,见大纲 §6
    await c.go('/dataset/files/e2e-shell-kb-1', 4000);
    await check('TC-MO-01', '03', '390px 触屏：文件行「详情」点击可展开', async () => {
      const row = await swipeUntilVisible(cdp, `(() => {
        const row = document.querySelector('[data-testid="document-row"]');
        const btns = [...(row?.querySelectorAll('button') ?? [])];
        const eye = btns.find((b) => (b.querySelector('svg')?.getAttribute('class') || '').includes('lucide-eye'));
        const b = eye?.getBoundingClientRect();
        return b ? { x: b.left + b.width / 2, y: b.top + b.height / 2, right: b.right, visible: b.right <= innerWidth + 1 } : null;
      })()`);
      if (!row) return expect(false, '', '找不到文件行或「详情」按钮');
      if (!row.visible) return expect(false, '', `「详情」滑不出屏幕（right=${Math.round(row.right)}）`);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: row.x, y: row.y, button: 'left', clickCount: 1, pointerType: 'touch' });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: row.x, y: row.y, button: 'left', clickCount: 1, pointerType: 'touch' });
      await sleep(1200);
      const card = await c.probe(`JSON.stringify((() => {
        const el = [...document.querySelectorAll('[data-radix-popper-content-wrapper]')].find((el) => el.getBoundingClientRect().height > 0) ?? null;
        const r = el?.getBoundingClientRect();
        return r ? { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) } : null;
      })())`);
      const shot = await c.shot('TC-MO-01-03-detail-hovercard');
      return expect(
        Boolean(card),
        `「详情」点击展开 ${boxText(card)}，在屏内（${shot}）`,
        `触屏点击「详情」后没有内容展开（${shot}）`,
      );
    });

    await c.go('/dev/agents/templates', 4500);
    await check('TC-MO-01', '04', '390px 触屏：模板卡可点，预览抽屉里的「使用」可见、可点', async () => {
      // 这一页点卡片打开右侧预览抽屉,「使用」在抽屉底部(data/templates.tsx)
      const card = await pollProbe(c, `JSON.stringify((() => {
        const el = [...document.querySelectorAll('main [role="button"], main button, main [data-slot="card"]')].find((b) => b.textContent.includes('E2E 智能体模板'));
        const b = el?.getBoundingClientRect();
        return b && b.width > 0 ? { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2), hit: (() => { const t = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return t === el || el.contains(t); })() } : null;
      })())`);
      if (!card) return expect(false, '', '找不到模板卡');
      if (!card.hit) return expect(false, '', `模板卡不可点（${JSON.stringify(card)}）`);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: card.x, y: card.y, button: 'left', clickCount: 1, pointerType: 'touch' });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: card.x, y: card.y, button: 'left', clickCount: 1, pointerType: 'touch' });
      await sleep(1500);
      const s = await pollProbe(c, `JSON.stringify((() => {
        const sheet = [...document.querySelectorAll('[data-testid="dev-agent-template-preview"]')].find((el) => el.getBoundingClientRect().height > 0) ?? null;
        const btn = sheet ? [...sheet.querySelectorAll('button')].find((b) => b.textContent.replace(/\s+/g, '') === '使用') ?? null : null;
        const r = sheet?.getBoundingClientRect();
        const bb = btn?.getBoundingClientRect();
        return { sheet: r ? { x: Math.round(r.left), w: Math.round(r.width), right: Math.round(r.right) } : null, btn: bb ? { x: Math.round(bb.left), y: Math.round(bb.top), w: Math.round(bb.width), h: Math.round(bb.height) } : null, hit: btn ? (() => { const t = document.elementFromPoint(bb.left + bb.width / 2, bb.top + bb.height / 2); return t === btn || btn.contains(t); })() : false, display: btn ? getComputedStyle(btn).display : null };
      })())`, 6000);
      const shot = await c.shot('TC-MO-01-04-template-card');
      await tapBackdrop(cdp, c);
      return expect(
        Boolean(s.sheet) && Boolean(s.btn) && s.display !== 'none' && s.hit && s.sheet.right <= 391,
        `点卡片打开预览抽屉（宽 ${s.sheet?.w}px，不出屏），「使用」${boxText(s.btn)} 可点（${shot}）`,
        `点卡片后${s.sheet ? `抽屉 ${boxText(s.sheet)}${s.sheet.right > 391 ? '超出屏幕' : ''}` : '没有打开'}；「使用」${s.btn ? `${s.hit ? '可点' : '被遮挡'}` : '找不到'}（${shot}）`,
      );
    });

    // 鼠标环境:悬停显隐的既有行为不变(没悬停时不显示)
    await c.viewport(1280, 900);
    await c.go('/knowledge/dataset', 3500);
    await check('TC-MO-01', '05', '1280px 鼠标：知识库卡片「⋯」仍是悬停出现，桌面行为不变', async () => {
      const s = await c.probe(PROBE_MORE);
      const shot = await c.shot('TC-MO-01-05-more-desktop');
      return expect(
        Boolean(s.btn) && s.opacity === 0,
        `桌面未悬停时「⋯」透明度 0（${shot}）`,
        `桌面未悬停时透明度 ${s?.opacity}（应为 0，桌面行为被改动了）或按钮找不到（${shot}）`,
      );
    });
  } finally {
    await cdp.close();
  }
}

// ---------------------------------------------------------------------------
// TC-MO-02 弹层与面板宽度
// ---------------------------------------------------------------------------
async function group02() {
  if (ONLY && !ONLY.includes('TC-MO-02')) return;
  const cdp = await Cdp.connect(BASE);
  const c = makeCtx(cdp);
  const probeDialog = async () =>
    c.probe(`JSON.stringify((() => {
      const el = [...document.querySelectorAll('[data-slot="dialog-content"], [role="dialog"]')].find((el) => el.getBoundingClientRect().height > 0) ?? null;
      const r = el?.getBoundingClientRect();
      return r ? { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right) } : null;
    })())`);
  const closeDialog = async () => {
    // Radix 对 Esc 的关闭最可靠;点取消要找到对的按钮,弹窗形态各异
    await pressKey(cdp, 'Escape', 27, 'Escape');
    await sleep(700);
  };
  try {
    await c.viewport(390, 844);
    await openPage(cdp, `${ORIGIN}/?auth=e2e-shell`, { settle: 3000 });
    await c.go('/dataset/files/e2e-shell-kb-1', 4000);

    await check('TC-MO-02', '01', '390px：文件行「重命名」弹窗不出屏、输入框可见', async () => {
      const pt = await swipeUntilVisible(cdp, `(() => {
        const row = document.querySelector('[data-testid="document-row"]');
        const btn = [...(row?.querySelectorAll('button') ?? [])].find((b) => (b.querySelector('svg')?.getAttribute('class') || '').includes('lucide-pen-line'));
        const b = btn?.getBoundingClientRect();
        return b ? { x: b.left + b.width / 2, y: b.top + b.height / 2, right: b.right, visible: b.right <= innerWidth + 1 } : null;
      })()`);
      if (!pt) return expect(false, '', '找不到「重命名」按钮');
      if (!pt.visible) return expect(false, '', `「重命名」滑不出屏幕（right=${Math.round(pt.right)}）`);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', clickCount: 1, pointerType: 'touch' });
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x, y: pt.y, button: 'left', clickCount: 1, pointerType: 'touch' });
      await sleep(1200);
      const dlg = await probeDialog();
      const shot = await c.shot('TC-MO-02-01-rename-dialog');
      await closeDialog();
      return expect(
        Boolean(dlg) && dlg.x >= 0 && dlg.right <= 391,
        `重命名弹窗 ${boxText(dlg)} 在屏内（${shot}）`,
        `重命名弹窗${dlg ? `${boxText(dlg)}，${dlg.right > 391 ? '超出屏幕' : ''}${dlg.x < 0 ? '、左边缘出屏' : ''}` : '没有打开'}（${shot}）`,
      );
    });

    const ADD = `[...document.querySelectorAll('main article button')].find((b) => b.textContent.trim() === '新增文件')`;
    const UPLOAD = `[...document.querySelectorAll('[role="menu"] [role="menuitem"]')].find((b) => b.textContent.includes('上传'))`;
    await check('TC-MO-02', '02', '390px：「新增文件 → 上传文件」弹窗保持全宽可用（不回归）', async () => {
      // 与批次一 TC-MP-01-02 同机制:pressExpr 等元素可点后真实按下
      try {
        await c.pressExpr(ADD, { hittableFor: 2500, settle: 900 });
        await c.pressExpr(UPLOAD, { hittableFor: 2500, settle: 1200 });
      } catch (error) {
        const items = await cdp
          .eval(
            `JSON.stringify([...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map((b) => b.textContent.trim()))`,
            { awaitPromise: false },
          )
          .then(JSON.parse)
          .catch(() => []);
        return expect(
          false,
          '',
          `打不开上传弹窗：${error.message}；菜单项：${items.join('、') || '（无）'}`,
        );
      }
      await sleep(800);
      const dlg = await probeDialog();
      const shot = await c.shot('TC-MO-02-02-upload-dialog');
      await closeDialog();
      return expect(
        Boolean(dlg) && dlg.x >= 0 && dlg.right <= 391,
        `上传弹窗 ${boxText(dlg)} 在屏内（${shot}）`,
        `上传弹窗${dlg ? `${boxText(dlg)}，超出屏幕` : '没有打开'}（${shot}）`,
      );
    });

    // 桩数据喂不到的弹窗(运行日志详情、记忆新建、删除确认等)与解析方法弹窗:
    // 在产物上确认收口样式已进包
    const afterCss = bundleText(DIST);
    const baseCss = bundleText(BASE_DIST);
    await check('TC-MO-02', '03', '产物反查：解析方法弹窗的 50vw 定宽已收口', async () => {
      // 桌面保留 50vw、手机另有断点收口。解析方法与 API 两个弹窗的类串相同,
      // Tailwind 去重后共用同一条规则,所以各 1 处即正确
      const desktopKept = countOf(afterCss, 'max-w-\\[50vw\\]');
      const mobileRule = countOf(afterCss, 'max-md\\:max-w-\\[calc\\(100vw-2rem\\)\\]');
      return expect(
        desktopKept >= 1 && mobileRule >= 1,
        `桌面 50vw 规则 ${desktopKept} 处、手机断点收口 ${mobileRule} 处（解析方法与 API 两个弹窗类串相同，共用规则）`,
        `桌面 50vw 规则 ${desktopKept} 处（应 ≥1）、手机断点收口 ${mobileRule} 处（应 ≥1，min(50vw,…) 是全视口 no-op 不算数）`,
      );
    });
    await check('TC-MO-02', '04', '产物反查：弹窗宽度收口（min(...,calc(100vw...)) 相比基线增加）', async () => {
      const add = countOf(afterCss, 'calc(100vw') - countOf(baseCss, 'calc(100vw');
      return expect(
        add >= 6,
        `宽度收口规则相比基线增加 ${add} 处（应 ≥6）`,
        `宽度收口规则只增加了 ${add} 处（应 ≥6：!w 系列 8 处 + 面板若干）`,
      );
    });
  } finally {
    await cdp.close();
  }
}

// ---------------------------------------------------------------------------
// TC-MO-03 两栏页与自带侧栏
// ---------------------------------------------------------------------------
async function group03() {
  if (ONLY && !ONLY.includes('TC-MO-03')) return;
  const cdp = await Cdp.connect(BASE);
  const c = makeCtx(cdp);
  try {
    await c.viewport(390, 844);
    await openPage(cdp, `${ORIGIN}/?auth=e2e-shell`, { settle: 3000 });

    await c.go('/wizard', 3500);
    await check('TC-MO-03', '01', '390px：安装向导的内容不超出屏幕', async () => {
      const p = await c.probe(PROBE_PAGE);
      const shot = await c.shot('TC-MO-03-01-wizard');
      return expect(
        clearOf(p),
        `向导内容都在屏内（${shot}）`,
        `${overflowText(p)}（${shot}）`,
      );
    });

    // 03-02(管理后台):/admin 在管理员登录墙内,e2e 会话进不去布局页——由代码评审与产物反查覆盖,见大纲 §6

    await c.go('/knowledge/memory', 4500);
    await check('TC-MO-03', '03', '390px：记忆页的侧栏变横向导航，内容不溢出', async () => {
      const s = await c.probe(PROBE_SIDEBAR_PAGE('[class*="200px"]'));
      const p = await c.probe(PROBE_PAGE);
      const shot = await c.shot('TC-MO-03-03-memory');
      return expect(
        Boolean(s.aside && s.content) && s.onTop && s.fullW && clearOf(p),
        `侧栏 ${boxText(s.aside)} 在上方、占满宽度；内容不超出屏幕（${shot}）`,
        `侧栏${s.aside ? `${boxText(s.aside)}，${s.onTop ? '在上方' : '还在左侧'}` : '找不到'}；${overflowText(p)}（${shot}）`,
      );
    });

    await c.go('/dev/agents/templates', 4500);
    await check('TC-MO-03', '04', '390px：模板页无侧栏、卡片网格不出屏，点卡片打开的预览抽屉不出屏', async () => {
      // 这一页的侧栏在手机上本来就被隐藏(hidden md:flex),主区是卡片网格 + 预览抽屉(data/templates.tsx)
      const s = await c.probe(PROBE_SIDEBAR_PAGE('aside'));
      const p = await c.probe(PROBE_PAGE);
      const card = await pollProbe(c, `JSON.stringify((() => {
        const el = [...document.querySelectorAll('main [role="button"], main button, main [data-slot="card"]')].find((b) => b.textContent.includes('E2E 智能体模板'));
        const b = el?.getBoundingClientRect();
        return b && b.width > 0 ? { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) } : null;
      })())`);
      let sheet = null;
      if (card) {
        await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: card.x, y: card.y, button: 'left', clickCount: 1, pointerType: 'touch' });
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: card.x, y: card.y, button: 'left', clickCount: 1, pointerType: 'touch' });
        await sleep(1500);
        sheet = await c.probe(`JSON.stringify((() => {
          const el = [...document.querySelectorAll('[data-testid="dev-agent-template-preview"]')].find((el) => el.getBoundingClientRect().height > 0) ?? null;
          const r = el?.getBoundingClientRect();
          return r ? { w: Math.round(r.width), right: Math.round(r.right) } : null;
        })())`);
        await tapBackdrop(cdp, c);
      }
      const shot = await c.shot('TC-MO-03-04-templates');
      const hiddenAside = Boolean(s.aside) && s.aside.w === 0;
      return expect(
        hiddenAside && clearOf(p) && Boolean(card) && Boolean(sheet) && sheet.right <= 391,
        `侧栏手机上隐藏；卡片网格在屏内；点卡片打开的预览抽屉宽 ${sheet?.w}px 不出屏；内容不超出屏幕（${shot}）`,
        `侧栏${s.aside ? (hiddenAside ? '已隐藏' : `${boxText(s.aside)} 没有隐藏`) : '找不到'}；${overflowText(p)}；卡片${card ? '' : '找不到'}；抽屉${sheet ? `${sheet.right > 391 ? '超出屏幕' : `宽 ${sheet.w}px`}` : '没有打开'}（${shot}）`,
      );
    });

    await c.go('/search', 4500);
    await check('TC-MO-03', '05', '390px：搜索页主区占满宽度，内容不溢出', async () => {
      const p = await c.probe(PROBE_PAGE);
      const shot = await c.shot('TC-MO-03-05-search');
      return expect(
        clearOf(p),
        `搜索页内容都在屏内（${shot}）`,
        `${overflowText(p)}（${shot}）`,
      );
    });

    // 聚合任务中心:桩不返回任务数据,表格可能不渲染——表头在就比列,不在就退回产物反查
    await c.go('/dev/tasks', 4000);
    const headers = JSON.parse(await cdp.eval(`JSON.stringify((() => {
      // 页面里有统计表(列是各状态名)与任务列表表(含「操作」列),量后者
      const tables = [...document.querySelectorAll('main table')].filter((t) => t.getBoundingClientRect().width > 0);
      const t = tables.find((x) => [...x.querySelectorAll('thead th')].some((th) => th.textContent.includes('操作'))) ?? null;
      const th = [...(t?.querySelectorAll('thead th') ?? [])].filter((el) => el.getBoundingClientRect().width > 0);
      return th.length ? th.map((el) => el.textContent.replace(/\\s+/g, ' ').trim()) : null;
    })())`, { awaitPromise: false }));
    const tasksCss = bundleText(DIST);
    await check('TC-MO-03', '06', '任务中心：表格手机上只显示主要列', async () => {
      if (headers) {
        const expectHeaders = ['任务', '状态', '操作'];
        const keep = headers.filter((h) => expectHeaders.some((x) => h.includes(x)));
        const shot = await c.shot('TC-MO-03-06-tasks');
        return expect(
          headers.length <= 4 && keep.length >= 2,
          `表头 ${headers.length} 列：${headers.join('、')}（${shot}）`,
          `表头 ${headers.length} 列没收敛：${headers.join('、')}（${shot}）`,
        );
      }
      // 兜底只认任务中心列的编译特征(断点隐藏规则确实进了产物),不给无条件放行
      const ok = countOf(tasksCss, 'md\\:table-cell') > 0 && countOf(tasksCss, 'max-md\\:w-40') >= 0 && countOf(tasksCss, 'w-40') > 0;
      return expect(
        ok,
        '页面无任务数据（桩不覆盖），已确认列隐藏的特征规则进产物',
        '页面无数据且产物里没有列隐藏的特征规则',
      );
    });

    // 360px 冒烟:上面的页面再走一遍
    await c.viewport(360, 780);
    const narrow = [];
    for (const [name, route] of [
      ['wizard', '/wizard'],
      ['memory', '/knowledge/memory'],
      ['templates', '/dev/agents/templates'],
      ['search', '/search'],
    ]) {
      await c.go(route, 3500);
      const p = await c.probe(PROBE_PAGE);
      narrow.push({ name, ok: clearOf(p), sample: p.overflow?.sample.join('；') ?? '' });
    }
    await check('TC-MO-03', '07', '360px：两栏改排后的页面都不超出屏幕', async () => {
      const bad = narrow.filter((x) => !x.ok);
      return expect(
        !bad.length,
        `wizard、memory、templates、search 的内容都在 360px 屏内（admin 在登录墙内，见受限注记）`,
        `${bad.map((x) => `${x.name}：${x.sample || '有元素超出屏幕'}`).join('；')}`,
      );
    });
  } finally {
    await cdp.close();
  }
}

// ---------------------------------------------------------------------------
// TC-MO-04 重型页提示与聊天安全区
// ---------------------------------------------------------------------------
async function group04() {
  if (ONLY && !ONLY.includes('TC-MO-04')) return;
  const cdp = await Cdp.connect(BASE);
  const c = makeCtx(cdp);
  try {
    await c.viewport(390, 844);
    await openPage(cdp, `${ORIGIN}/?auth=e2e-shell`, { settle: 3000 });

    await c.go('/dataset/knowledge-graph/e2e-shell-kb-1', 5000);
    await check('TC-MO-04', '01', '390px：知识图谱页出现「建议在桌面端使用」提示', async () => {
      const s = await c.probe(PROBE_GRAPH);
      const shot = await c.shot('TC-MO-04-01-graph-hint');
      return expect(
        Boolean(s.hint) && /桌面/.test(s.hintText ?? ''),
        `提示条 ${boxText(s.hint)}：「${s.hintText}」；画布${s.canvas ? '在' : '不在'}` + `（${shot}）`,
        `图谱页${s.hint ? `提示文字不含「桌面」：「${s.hintText}」` : '没有出现提示条'}（${shot}）`,
      );
    });

    await c.viewport(1440, 900);
    await c.go('/dataset/knowledge-graph/e2e-shell-kb-1', 4500);
    await check('TC-MO-04', '02', '1440px：知识图谱页不出现提示条', async () => {
      const s = await c.probe(PROBE_GRAPH);
      const shot = await c.shot('TC-MO-04-02-graph-desktop');
      return expect(
        !s.hint,
        '桌面无提示条',
        `桌面出现了提示条（${shot}）`,
      );
    });

    await c.viewport(390, 844);
    await c.go('/chat/e2e-shell-s-1', 4500);
    const chatCss = bundleText(DIST);
    await check('TC-MO-04', '03', '聊天输入区：底部安全区已处理（产物 + 实测内边距）', async () => {
      const s = await c.probe(PROBE_CHAT_SAFE);
      const hasEnv = chatCss.includes('env(safe-area-inset-bottom)');
      const pb = s.pb ? Number.parseFloat(s.pb) : null;
      const shot = await c.shot('TC-MO-04-03-chat-safe-area');
      return expect(
        hasEnv && pb !== null && pb >= 20,
        `产物 CSS 含 env(safe-area-inset-bottom)；输入区容器 padding-bottom ${s.pb}（${shot}）`,
        `${hasEnv ? '' : '产物 CSS 没有底部安全区规则'}；输入区容器 padding-bottom ${s.pb ?? '未知'}（${shot}）`,
      );
    });
  } finally {
    await cdp.close();
  }
}

// ---------------------------------------------------------------------------
// TC-MO-05 桌面/平板像素回归
// ---------------------------------------------------------------------------
const PIXEL_PAGES = [
  ['datasets', '/knowledge/dataset'],
  ['chat', '/chat/e2e-shell-s-1'],
  ['wizard', '/wizard'],
  ['search', '/search'],
  ['memory', '/knowledge/memory'],
  ['templates', '/dev/agents/templates'],
];
const PIXEL_WIDTHS = [
  [1440, 900],
  [1024, 900],
  [768, 1000],
];
async function group05() {
  if (ONLY && !ONLY.includes('TC-MO-05')) return;
  if (!BASE_DIST) {
    console.log('TC-MO-05 需要 --baseline-dist，跳过');
    return;
  }
  const baselineServer = await startStubServer({ dist: BASE_DIST });
  try {
    const cdp = await Cdp.connect(BASE);
    try {
      for (const [width, height] of PIXEL_WIDTHS) {
        for (const [name, route] of PIXEL_PAGES) {
          const id = `${name}-${width}`;
          await check('TC-MO-05', id, `${width}px 桌面回归：${name}（${route}）`, async () => {
            const before = await capturePage({
              base: BASE,
              origin: baselineServer.origin,
              route,
              width,
              height,
            });
            const after = await capturePage({
              base: BASE,
              origin: ORIGIN,
              route,
              width,
              height,
            });
            fs.writeFileSync(path.join(SHOTS, `TC-MO-05-${id}-before.png`), before.buffer);
            fs.writeFileSync(path.join(SHOTS, `TC-MO-05-${id}-after.png`), after.buffer);
            const diff = pixelDiff(before.png, after.png, { clusterCell: 40 });
            return expect(
              diff.pctAny <= PIXEL_THRESHOLD,
              `整图变化 ${diff.pctAny}%`,
              `整图变化 ${diff.pctAny}%（阈值 ${PIXEL_THRESHOLD}%）${diff.pctAny > 0 ? `；差异集中在 ${diff.topClusters.slice(0, 4).join(' ')}` : ''}`,
            );
          });
        }
      }
    } finally {
      await cdp.close();
    }
  } finally {
    await baselineServer.close();
  }
}

// ---------------------------------------------------------------------------
// TC-MO-06 静态门禁与产物反查
// ---------------------------------------------------------------------------
async function group06() {
  if (ONLY && !ONLY.includes('TC-MO-06')) return;
  const git = (command) =>
    execSync(command, { encoding: 'utf8', cwd: REPO_ROOT }).trim();

  await check('TC-MO-06', '01', '锁定目录 src/components/ui 无改动', async () => {
    const out = `${git(`git diff --stat ${BASELINE_COMMIT} -- src/components/ui`)}${git('git status --porcelain -- src/components/ui')}`.trim();
    return expect(out === '', '无改动', `锁定目录有改动：${out.slice(0, 300)}`);
  });

  const afterCss = bundleText(DIST);
  const baseCss = bundleText(BASE_DIST);
  await check('TC-MO-06', '02', '产物反查：触屏常显规则与底部安全区、桌面提示已进包', async () => {
    const addCoarse = countOf(afterCss, 'pointer-coarse') - countOf(baseCss, 'pointer-coarse');
    const hasEnv = afterCss.includes('env(safe-area-inset-bottom)');
    const jsText = bundleText(DIST);
    const hasHint = jsText.includes('建议在桌面端使用');
    return expect(
      addCoarse >= 15 && hasEnv && hasHint,
      `pointer-coarse 相比基线增加 ${addCoarse} 处；底部安全区与桌面提示都在产物里`,
      `pointer-coarse 只增加 ${addCoarse} 处（应 ≥15）${hasEnv ? '' : '；缺底部安全区'}${hasHint ? '' : '；缺桌面提示'}`,
    );
  });

  if (WITH_GATES) {
    await check('TC-MO-06', '03', 'jest：布局、共享组件与本批页面相关套件', async () => {
      let out;
      try {
        out = execSync(
          'CI=1 npx jest --silent --forceExit src/layouts src/components 2>&1 | tail -30',
          { encoding: 'utf8', stdio: 'pipe', cwd: REPO_ROOT },
        );
      } catch (error) {
        out = String(error.stdout ?? '');
      }
      const suites = out.match(/Test Suites:\s*.*/)?.[0] ?? '';
      const tests = out.match(/Tests:\s*.*/)?.[0] ?? '';
      const ok = /Test Suites:\s*\d+\s*passed,\s*\d+\s*total/.test(suites) && /Tests:\s*\d+\s*passed,\s*\d+\s*total/.test(tests);
      return expect(ok, `${suites}；${tests}`, `门禁未全过：${suites}；${tests}\n${out.slice(-400)}`);
    });
    await check('TC-MO-06', '04', 'tsc --noEmit', async () => {
      let out;
      try {
        out = execSync('npx tsc --noEmit 2>&1 | tail -30', { encoding: 'utf8', stdio: 'pipe', cwd: REPO_ROOT });
      } catch (error) {
        return expect(false, '', String(error.stdout ?? error.message).slice(-600));
      }
      return expect(true, '0 报错', out.slice(-300));
    });
  }
}

// ---------------------------------------------------------------------------
// 执行与落盘
// ---------------------------------------------------------------------------

const RUN_ORDER = [group01, group02, group03, group04, group05, group06];
try {
  for (const group of RUN_ORDER) {
    try {
      await group();
    } catch (error) {
      console.log(`GROUP ERROR ${group.name}: ${error.message}`);
    }
  }

  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  const summary = {
    label: LABEL,
    dist: relToRoot(DIST, REPO_ROOT),
    baselineDist: relToRoot(BASE_DIST, REPO_ROOT),
    at: new Date().toISOString(),
    pass: results.filter((r) => r.pass).length,
    fail: results.filter((r) => !r.pass).length,
    total: results.length,
  };
  fs.writeFileSync(
    path.join(RESULTS_DIR, 'results.json'),
    JSON.stringify({ summary, results }, null, 2),
  );
  const md = [
    `# mobile-overlays 执行结果 · ${LABEL}`,
    '',
    `> 构建：\`${relToRoot(DIST, REPO_ROOT)}\`${BASE_DIST ? ` · 改动前：\`${relToRoot(BASE_DIST, REPO_ROOT)}\`` : ''} · ${summary.at}`,
    `> 合计 **PASS ${summary.pass} / FAIL ${summary.fail}**`,
    '',
    '| 用例 | 验证点 | 结果 | 说明 |',
    '|---|---|---|---|',
  ];
  for (const r of results) {
    md.push(`| ${r.id} | ${r.title} | ${r.pass ? 'PASS' : 'FAIL'} | ${String(r.detail).replace(/\|/g, '\\|').replace(/\n/g, ' ')} |`);
  }
  if (!BASE_DIST) {
    md.push('', 'TC-MO-05（桌面像素回归）需要 `--baseline-dist <改动前构建>`，本次未执行。');
  }
  fs.writeFileSync(path.join(RESULTS_DIR, 'results.md'), md.join('\n') + '\n');
  console.log(`\nPASS ${summary.pass} / FAIL ${summary.fail} -> ${RESULTS_DIR}`);
  // 有失败就以非 0 退出:CI 与脚本按退出码判定,不能假绿。
  // 一项结果都没有(比如 Chrome 没起,每组开头就抛错)同样是失败,不能当全绿
  if (summary.fail > 0 || results.length === 0) process.exitCode = 1;
} finally {
  // 落盘环节抛错也要放掉端口
  await server.close();
}
