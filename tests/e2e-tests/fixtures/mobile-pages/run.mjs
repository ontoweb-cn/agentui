#!/usr/bin/env node
/**
 * 移动端适配阶段二「逐项适配」（mobile-pages）e2e 执行器（零依赖，Node >= 22）
 *
 * 覆盖第 1、2 项：
 *   TC-MP-01 知识库详情页五个子页的内容（手机）
 *   TC-MP-02 全局提示不盖住顶栏
 *   TC-MP-03 五个子页的桌面回归（1440 / 1024 / 768px，需要改动前产物）
 *   TC-MP-04 静态门禁与产物反查（--with-gates 时含 jest 与 tsc）
 *
 * 用法（需先启动带远程调试端口的无头 Chrome）：
 *   node tests/e2e-tests/fixtures/mobile-pages/run.mjs --dist <构建产物> --label <标签>
 *        [--baseline-dist <改动前产物>] [--only TC-MP-01,TC-MP-02] [--with-gates]
 *        [--base http://127.0.0.1:9333] [--baseline-commit 7324541]
 *
 * 结果：tests/e2e-tests/results/mobile-pages/<标签>/results.{json,md}
 * 截图：.tmp/mobile-pages-shots/<标签>/TC-MP-<组>-<序号>-*.png
 *
 * 约束：页面跳转与操作一律走真实触摸 / 鼠标 / 键盘事件；探针只读 DOM 与几何信息。
 * 桩数据与共用件来自 ../mobile-shell/lib.mjs。
 */

import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  Cdp,
  PIXEL_THRESHOLD,
  capturePage,
  compareAsides,
  createPageContext,
  expect,
  assertProbes,
  guardCommit,
  guardLabel,
  listFiles,
  openPage,
  parseArgs,
  pixelDiff,
  pressKey,
  pressMatch,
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
// TC-MP-04-01 拿它做「锁定目录无改动」的比对基准
const BASELINE_COMMIT = guardCommit(args['baseline-commit'] ?? '7324541');
const SHOTS = path.join(REPO_ROOT, '.tmp/mobile-pages-shots', LABEL);
const RESULTS_DIR = path.join(
  REPO_ROOT,
  'tests/e2e-tests/results/mobile-pages',
  LABEL,
);

/** 数据齐全的知识库;标识以 -fail 结尾的那个列表类接口一律报错,用来触发全局提示 */
const KB = 'e2e-shell-kb-1';
const FAIL_KB = 'e2e-shell-kb-fail';
const SUBPAGES = [
  ['files', '文件列表', 'files'],
  ['retrieval', '检索测试', 'retrieval'],
  ['logs', '日志', 'logs'],
  ['configuration', '配置', 'configuration'],
  ['versions', '历史版本', 'versions'],
];
const FILES = `/dataset/files/${KB}`;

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

// ---------------------------------------------------------------------------
// 只读探针
// ---------------------------------------------------------------------------

const PRELUDE = `
  const rect = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, right: b.right, bottom: b.bottom }; };
  const shown = (el) => { if (!el) return false; const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const inside = (r) => Boolean(r) && r.x >= -1 && r.right <= innerWidth + 1;
  // 元素中心点露在最上层才算「点得到」:盖在上面的提示、遮罩会让点击落到别处
  const hittable = (el) => { if (!shown(el)) return false; const b = el.getBoundingClientRect(); const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return top === el || el.contains(top); };
  const byText = (selector, text) => [...document.querySelectorAll(selector)].find((el) => shown(el) && el.textContent.trim() === text) ?? null;
`;

/** 内容区、子页根节点、页面级横向溢出、表格容器、表头 */
const PROBE_PAGE = `(() => { ${PRELUDE}
  // 内容区有三种形态:改动后的桌面是 display:contents 的包装(里面才是子页根节点);
  // 手机是壳层自己的滚动容器;改动前的桌面上子页根节点直接就是网格项
  const mobileNav = document.querySelector('[data-testid="dataset-mobile-nav"]');
  const shell = (mobileNav ?? document.querySelector('main aside'))?.nextElementSibling ?? null;
  let pane = shell;
  let root = shell;
  if (shell && getComputedStyle(shell).display === 'contents') pane = root = shell.firstElementChild;
  else if (mobileNav) root = shell?.firstElementChild ?? null;
  const clips = (el) => /(auto|scroll|hidden|clip)/.test(getComputedStyle(el).overflowX) && el.scrollWidth > el.clientWidth + 1;
  // 页面级横向溢出:内容区的后代里,去掉「被内层滚动容器裁住的」(比如表格里滑走的单元格)之后,
  // 右边缘还在视口外的元素。不能只比内容区自己的 scrollWidth:内容区就是那个超宽元素时两者相等
  const offenders = [];
  if (pane) {
    for (const el of pane.querySelectorAll('*')) {
      const b = el.getBoundingClientRect();
      if (b.width === 0 || b.height === 0 || b.right <= innerWidth + 1) continue;
      let p = el.parentElement;
      let inner = false;
      while (p && p !== pane) { if (clips(p)) { inner = true; break; } p = p.parentElement; }
      if (!inner) offenders.push({ tag: el.tagName.toLowerCase(), right: Math.round(b.right), text: (el.innerText || '').replace(/\\s+/g, ' ').slice(0, 20) });
    }
  }
  const table = document.querySelector('main table');
  const wrap = table?.parentElement ?? null;
  return JSON.stringify({
    vw: innerWidth, vh: innerHeight,
    pane: pane ? { ...rect(pane), sw: pane.scrollWidth, cw: pane.clientWidth, sh: pane.scrollHeight, ch: pane.clientHeight, sl: pane.scrollLeft, st: pane.scrollTop, scrollable: pane.scrollHeight > pane.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(pane).overflowY) } : null,
    root: rect(root),
    overflow: { count: offenders.length, sample: offenders.slice(0, 3).map((o) => o.tag + (o.text ? '「' + o.text + '」' : '') + ' 右边缘 ' + o.right) },
    table: { rect: rect(wrap), sw: wrap?.scrollWidth ?? 0, cw: wrap?.clientWidth ?? 0, sl: wrap?.scrollLeft ?? 0, inside: inside(rect(wrap)),
    // 只数显示着的表头:隐藏列有的实现成不渲染,有的实现成样式隐藏
    headers: table ? [...table.querySelectorAll('thead th')].filter(shown).map((th) => th.textContent.replace(/\\s+/g, ' ').trim()) : [] },
    rows: document.querySelectorAll('[data-testid="document-row"]').length,
  });
})()`;

/** 文件名单元格:普通名字、无空格长串、中英混排长名 */
const PROBE_NAMES = `(() => { ${PRELUDE}
  const all = [...document.querySelectorAll('[data-testid="document-row"]')];
  const pick = (prefix) => {
    const row = all.find((r) => (r.getAttribute('data-doc-name') ?? '').startsWith(prefix));
    const span = row?.querySelector('td:nth-child(2) span.truncate');
    if (!span) return null;
    const cs = getComputedStyle(span);
    return { sw: span.scrollWidth, cw: span.clientWidth, ws: cs.whiteSpace, ov: cs.textOverflow };
  };
  const heights = all.map((r) => r.getBoundingClientRect().height);
  return JSON.stringify({ short: pick('E2E 壳层文档 1'), long: pick('E2E-long-unbroken'), cjk: pick('E2E 壳层知识库年度'), minH: Math.min(...heights), maxH: Math.max(...heights), rows: all.length });
})()`;

/** 分页:内容区里唯一带列表的 nav;手机上应排在表格下方,而不是浮在表格上 */
const PROBE_PAGINATION = `(() => { ${PRELUDE}
  const nav = [...document.querySelectorAll('main nav')].find((n) => shown(n) && n.querySelector('ul')) ?? null;
  const row = [...document.querySelectorAll('[data-testid="document-row"]')].pop() ?? null;
  const nb = rect(nav);
  const rb = rect(row);
  return JSON.stringify({ nav: nb, below: Boolean(nav && row && nb.y >= rb.bottom - 1), inside: inside(nb), text: nav?.textContent.replace(/\\s+/g, ' ').trim().slice(0, 30) ?? null });
})()`;

/** 行内操作列的透明度:0 表示要悬停才显示 */
const opacityOf = (expression) =>
  `(() => { const el = ${expression}; return el ? getComputedStyle(el).opacity : null; })()`;
const FILES_ACTIONS = `document.querySelector('[data-testid="document-delete"]')?.parentElement ?? null`;
const LOGS_ACTIONS = `document.querySelector('main tbody tr')?.lastElementChild?.firstElementChild ?? null`;

/** 检索测试:两块的标题所在面板、「运行」按钮 */
const PROBE_TESTING = `(() => { ${PRELUDE}
  const box = (text) => { const h = [...document.querySelectorAll('main h2')].find((x) => x.textContent.trim() === text); if (!h) return null; const a = h.closest('article'); return { ...rect(a), hit: hittable(h) }; };
  // 「运行」没输入问题时是禁用的(禁用按钮不响应点击,中心点命中不到它),所以连禁用状态一起量
  const run = [...document.querySelectorAll('main button')].find((b) => b.textContent.trim() === '运行') ?? null;
  return JSON.stringify({ settings: box('测试设置'), results: box('测试结果'), question: shown(document.querySelector('main article textarea')) ? rect(document.querySelector('main article textarea')) : null, run: run ? { ...rect(run), hit: hittable(run), disabled: run.disabled } : null });
})()`;

/** 日志:三张统计卡片(标题文字节点所在栅格的直接子元素) */
const PROBE_STAT_CARDS = `(() => { ${PRELUDE}
  const nodeOf = (text) => { const w = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { if (n.nodeValue.trim() === text) return n.parentElement; } return null; };
  const titles = ['文件总数', '正在下载', '正在处理'].map(nodeOf);
  if (titles.some((t) => !t)) return JSON.stringify(null);
  let grid = titles[0];
  while (grid && !titles.every((t) => grid.contains(t))) grid = grid.parentElement;
  return JSON.stringify({ cards: [...grid.children].map((c) => ({ ...rect(c), inside: inside(rect(c)) })) });
})()`;

/** 配置:表单、名称输入框、说明栏按钮、底部按钮、伸出屏幕的输入控件数、字段标签与控件的关系 */
const PROBE_CONFIG = `(() => { ${PRELUDE}
  const form = document.querySelector('main article form');
  const fields = [...(form?.querySelectorAll('input, textarea, [role="combobox"]') ?? [])].filter(shown);
  const save = byText('main button', '保存');
  // 字段标签不含单选、复选这类自带输入框的选项标签。每个标签后面紧挨的元素就是它的控件容器:
  // 标签要么排在控件上方,要么与控件之间留出间距;标签文字还得在自己的盒子里放得下
  const labels = [...(form?.querySelectorAll('label') ?? [])].filter((el) => shown(el) && !el.querySelector('input'));
  const cramped = [];
  const overflow = [];
  for (const label of labels) {
    const control = label.nextElementSibling;
    if (control && shown(control)) {
      const lb = label.getBoundingClientRect();
      const cb = control.getBoundingClientRect();
      if (cb.top < lb.bottom - 1 && cb.left - lb.right < 8) cramped.push(label.textContent.trim().slice(0, 16));
    }
    if (label.scrollWidth > label.clientWidth + 1) overflow.push(label.textContent.trim().slice(0, 16));
  }
  return JSON.stringify({
    form: rect(form),
    name: rect(document.querySelector('[data-testid="ds-settings-basic-name-input"]')),
    learnMoreShown: shown(byText('main button', '内置pipeline简介')),
    fields: fields.length,
    overflowing: fields.filter((el) => !inside(rect(el))).length,
    labels: labels.length,
    cramped,
    overflow,
    save: save ? { ...rect(save), hit: hittable(save) } : null,
  });
})()`;

/** 历史版本:表格容器、表头、首行删除按钮 */
const PROBE_VERSIONS = `(() => { ${PRELUDE}
  const table = document.querySelector('main table');
  const wrap = table?.parentElement ?? null;
  const row = document.querySelector('[data-testid^="dataset-version-row-"]');
  const del = row ? [...row.querySelectorAll('button')].find((b) => b.textContent.trim() === '删除') ?? null : null;
  return JSON.stringify({
    wrap: { rect: rect(wrap), sw: wrap?.scrollWidth ?? 0, cw: wrap?.clientWidth ?? 0, inside: inside(rect(wrap)) },
    headers: table ? [...table.querySelectorAll('thead th')].filter(shown).map((th) => th.textContent.trim()) : [],
    rows: document.querySelectorAll('[data-testid^="dataset-version-row-"]').length,
    del: del ? { ...rect(del), inside: inside(rect(del)), hit: hittable(del) } : null,
  });
})()`;

/** 全局提示与顶栏:每条提示的位置、顶栏下沿、菜单按钮此刻是否点得到 */
const PROBE_TOASTS = `(() => { ${PRELUDE}
  const toasts = [...document.querySelectorAll('[data-sonner-toast]')].filter(shown).map((t) => ({ ...rect(t), xp: t.getAttribute('data-x-position'), text: t.textContent.replace(/\\s+/g, ' ').slice(0, 36) }));
  return JSON.stringify({ vw: innerWidth, header: rect(document.querySelector('header')), menuHit: hittable(document.querySelector('[data-testid="app-menu-button"]')), toasts });
})()`;

// ---------------------------------------------------------------------------
// 页面级动作
// ---------------------------------------------------------------------------

const server = await startStubServer({ dist: DIST });
const ORIGIN = server.origin;
console.log('stub server', ORIGIN, 'dist', DIST);

const makeCtx = (cdp) =>
  createPageContext(cdp, { origin: ORIGIN, shotsDir: SHOTS });

/**
 * 在内容区做真实的向上滑动，直到滚不动为止（最多 maxSwipes 次）。
 * 返回最后一次量到的内容区；内容区本身不能滚动时一次也不滑。
 */
async function swipeToBottom(cdp, c, { x = 16, maxSwipes = 8 } = {}) {
  let pane = null;
  for (let i = 0; i < maxSwipes; i += 1) {
    pane = (await c.probe(PROBE_PAGE)).pane;
    if (!pane || !pane.scrollable || pane.st + pane.ch >= pane.sh - 1) break;
    await swipe(cdp, x, c.vp.height - 90, 0, -(c.vp.height - 220), 16);
    await sleep(900);
  }
  return pane;
}

/** 打开一个会报错的页面，等全局提示出现并停稳（入场动画约 400ms）后取现场 */
async function openFailing(c, route) {
  await c.go(route, 300);
  const seen = await c.wait(
    `[...document.querySelectorAll('[data-sonner-toast]')].some((t) => { const b = t.getBoundingClientRect(); return b.width > 0 && b.height > 0; })`,
    12000,
  );
  await sleep(800);
  return { seen, ...(await c.probe(PROBE_TOASTS)) };
}

/** 检索测试页的提问框(页面上唯一显示着的多行输入) */
const QUESTION_BOX =
  "[...document.querySelectorAll('main article textarea')].find((t) => t.getBoundingClientRect().width > 0)";

/** 行内操作列的透明度:探针经 JSON 往返后是数字,按数字比;找不到时是 null */
const alwaysShown = (opacity) => opacity !== null && Number(opacity) === 1;

const boxText = (r) =>
  r ? `${Math.round(r.w)}×${Math.round(r.h)}@(${Math.round(r.x)},${Math.round(r.y)})` : '无';
/** 内容区里没有伸出屏幕右边缘的元素 */
const clearOf = (p) => Boolean(p.overflow) && p.overflow.count === 0;
const overflowText = (p) =>
  `超出屏幕的元素 ${p.overflow?.count ?? '?'} 个${p.overflow?.sample.length ? `：${p.overflow.sample.join('；')}` : ''}`;

// 探针是拼进页面执行的字符串:语法错误在启动时就拦下,别到运行时炸成一片假 FAIL
assertProbes({
  PRELUDE,
  PROBE_PAGE,
  PROBE_NAMES,
  PROBE_TESTING,
  PROBE_STAT_CARDS,
  PROBE_CONFIG,
  PROBE_VERSIONS,
  PROBE_TOASTS,
  PROBE_PAGINATION,
  QUESTION_BOX,
});

// ---------------------------------------------------------------------------
// TC-MP-01 知识库详情页内容（390×844，触摸）
// ---------------------------------------------------------------------------
async function group01() {
  if (ONLY && !ONLY.includes('TC-MP-01')) return;
  const cdp = await Cdp.connect(BASE);
  const c = makeCtx(cdp);
  try {
    await c.viewport(390, 844);
    await openPage(cdp, `${ORIGIN}/?auth=e2e-shell`, { settle: 3000 });
    await c.go(FILES, 4000);

    await check('TC-MP-01', '01', '390px 文件列表：卡片在屏内、内容不超出屏幕，8 行，不显示分块数与元数据，分页排在表格下方', async () => {
      const p = await c.probe(PROBE_PAGE);
      const pag = await c.probe(PROBE_PAGINATION);
      const shot = await c.shot('TC-MP-01-01-files');
      const noOverflow = clearOf(p);
      const cardInside = Boolean(p.root && p.root.x >= -1 && p.root.right <= p.vw + 1);
      const headers = p.table.headers;
      const missing = ['名称', '上传日期', '启用', '解析', '动作'].filter((h) => !headers.includes(h));
      const extra = ['分块数', '元数据'].filter((h) => headers.includes(h));
      const table = `表格容器 ${boxText(p.table.rect)}${p.table.inside ? '在屏内' : '超出屏幕'}`;
      const pagination = pag.nav ? `分页「${pag.text}」${pag.below ? '在最后一行下方' : '压在表格上'}、${pag.inside ? '在屏内' : '超出屏幕'}` : '找不到分页';
      return expect(
        p.rows === 8 && noOverflow && cardInside && !missing.length && !extra.length && p.table.inside && pag.below && pag.inside,
        `卡片 ${boxText(p.root)}；内容不超出屏幕；${p.rows} 行；表头：${headers.filter(Boolean).join('、')}；${table}；${pagination}（${shot}）`,
        `卡片 ${boxText(p.root)}${cardInside ? '' : '（超出屏幕）'}；${overflowText(p)}；${p.rows} 行；表头：${headers.filter(Boolean).join('、')}${missing.length ? `；缺 ${missing.join('、')}` : ''}${extra.length ? `；多出 ${extra.join('、')}` : ''}；${table}；${pagination}（${shot}）`,
      );
    });

    await check('TC-MP-01', '02', '「新增文件」在首屏内且可点，点击后展开菜单', async () => {
      const ADD = `[...document.querySelectorAll('main article button')].find((b) => b.textContent.trim() === '新增文件')`;
      const box = await c.probe(`JSON.stringify((() => { ${PRELUDE} const el = ${ADD}; return el ? { ...rect(el), vw: innerWidth, vh: innerHeight, hit: hittable(el) } : null; })())`);
      const shot0 = await c.shot('TC-MP-01-02-toolbar');
      if (!box) return expect(false, '', `页面上找不到「新增文件」按钮（${shot0}）`);
      const onScreen = box.y >= -1 && box.bottom <= box.vh + 1;
      const inScreen = box.x >= -1 && box.right <= box.vw + 1;
      const where = `按钮 ${boxText(box)}${inScreen ? '' : '，右侧在屏幕外'}${onScreen ? '' : '，不在首屏'}，${box.hit ? '可点' : '被遮挡'}`;
      // 按钮不在屏内就不点:点击前的那步 scrollIntoView 能把 overflow:hidden 的容器也滚过去,
      // 那是脚本才做得到的事,用户滑不动
      if (!box.hit || !onScreen || !inScreen) return expect(false, '', `${where}（${shot0}）`);
      let items = [];
      let error = '';
      try {
        await c.pressExpr(ADD, { hittableFor: 2500, settle: 900 });
        items = await cdp.eval(`[...document.querySelectorAll('[role="menu"] [role="menuitem"]')].filter((i) => i.getBoundingClientRect().width > 0).map((i) => i.textContent.trim())`, { awaitPromise: false });
      } catch (e) {
        error = e.message;
      }
      const shot = await c.shot('TC-MP-01-02-add-file-menu');
      await pressKey(cdp, 'Escape', 27, 'Escape');
      await c.sleep(600);
      return expect(
        items.length >= 3,
        `${where}；菜单 ${items.length} 项：${items.join('、')}（${shot}）`,
        `${where}；菜单 ${items.length} 项${error ? `；点击报错：${error}` : ''}（${shot0} / ${shot}）`,
      );
    });

    await check('TC-MP-01', '03', '文件名：普通名字完整显示，超长名字单行截断，行高一致', async () => {
      const n = await c.probe(PROBE_NAMES);
      const shot = await c.shot('TC-MP-01-03-file-names');
      const short = n.short ? n.short.sw <= n.short.cw + 1 : false;
      const single = [n.long, n.cjk].every((s) => s && s.ws === 'nowrap' && s.ov === 'ellipsis');
      const even = n.rows === 8 && n.maxH - n.minH <= 2;
      return expect(
        short && single && even,
        `「E2E 壳层文档 1.pdf」完整显示（名称列 ${n.short?.cw}px）；超长名单行截断；行高 ${n.minH?.toFixed(0)}～${n.maxH?.toFixed(0)}px（${shot}）`,
        `普通名字${short ? '完整' : `被截断（名称列只有 ${n.short?.cw}px）`}；超长名${single ? '单行截断' : '没有按单行截断处理'}；行高 ${n.minH?.toFixed(0)}～${n.maxH?.toFixed(0)}px${even ? '' : '（不一致）'}（${shot}）`,
      );
    });

    await check('TC-MP-01', '04', '表格在卡片内左右滑动：动作列滚入可见，卡片与页面不横移', async () => {
      const before = await c.probe(PROBE_PAGE);
      const shot0 = await c.shot('TC-MP-01-04-table-before-swipe');
      const t = before.table;
      if (!t.rect || !t.inside) {
        return expect(false, '', `表格容器 ${boxText(t.rect)} 超出屏幕（${shot0}）`);
      }
      let after = before;
      if (t.sw > t.cw + 1) {
        // 在表格上从右往左滑(第一行附近),直到滚到底
        const y = t.rect.y + Math.min(t.rect.h / 2, 110);
        for (let i = 0; i < 6; i += 1) {
          await swipe(cdp, t.rect.x + t.rect.w - 30, y, -(t.rect.w - 60), 0, 14);
          await sleep(800);
          after = await c.probe(PROBE_PAGE);
          if (after.table.sl + after.table.cw >= after.table.sw - 1) break;
        }
      }
      const last = await c.probe(`JSON.stringify((() => { ${PRELUDE} const row = document.querySelector('[data-testid="document-row"]'); const wrap = document.querySelector('main table')?.parentElement; if (!row || !wrap) return null; const a = rect(row.lastElementChild); const w = rect(wrap); return { right: a.right, wrapRight: w.right, visible: a.w > 0 && a.right <= w.right + 1 && a.x >= w.x - 1 }; })())`);
      const shot = await c.shot('TC-MP-01-04-table-after-swipe');
      const scrolled = t.sw <= t.cw + 1 || after.table.sl > 0;
      const still = after.pane && after.pane.sl === 0 && after.pane.sw <= after.pane.cw + 1 && Math.abs(after.table.rect.x - t.rect.x) <= 1;
      return expect(
        scrolled && still && last?.visible,
        `表格 ${t.sw}/${t.cw}px，在卡片内滑动 ${Math.round(after.table.sl)}px 后动作列完整可见；卡片位置不变（${shot}）`,
        `表格 ${t.sw}/${t.cw}px${scrolled ? '' : '，滑动后没有滚动'}；动作列${last?.visible ? '可见' : '不可见'}；卡片与页面${still ? '没有横移' : '跟着横移了'}（${shot0} / ${shot}）`,
      );
    });

    await check('TC-MP-01', '05', '触屏上文件列表的「动作」列始终显示，不需要悬停', async () => {
      const opacity = await c.probe(opacityOf(FILES_ACTIONS));
      const shot = await c.shot('TC-MP-01-05-actions-visible');
      return expect(
        alwaysShown(opacity),
        `动作列透明度 1（${shot}）`,
        `动作列透明度 ${opacity ?? '（找不到动作列）'}，要悬停才显示（${shot}）`,
      );
    });

    await c.go(`/dataset/retrieval/${KB}`, 4000);
    await check('TC-MP-01', '06', '检索测试：「测试设置」在上、「测试结果」在下，内容不超出屏幕', async () => {
      const h = await c.probe(PROBE_TESTING);
      const p = await c.probe(PROBE_PAGE);
      const shot = await c.shot('TC-MP-01-06-retrieval');
      const stacked = Boolean(h.settings && h.results && h.results.y >= h.settings.bottom - 1 && Math.abs(h.results.x - h.settings.x) <= 1);
      const noOverflow = clearOf(p);
      return expect(
        stacked && noOverflow,
        `测试设置 ${boxText(h.settings)}，测试结果 ${boxText(h.results)}，上下排；内容不超出屏幕（${shot}）`,
        `测试设置 ${boxText(h.settings)}，测试结果 ${boxText(h.results)}，${stacked ? '上下排' : '左右并排或找不到'}；${overflowText(p)}（${shot}）`,
      );
    });

    await check('TC-MP-01', '07', '检索测试：向下滚到底，在提问框里输入问题后「运行」可点，「测试结果」可见', async () => {
      const pane = await swipeToBottom(cdp, c);
      // 内容区根本不能滚动时到此为止:再往下点,点击前的那步 scrollIntoView 会替用户「滚」过去
      if (!pane?.scrollable) {
        const shot0 = await c.shot('TC-MP-01-07-retrieval-bottom');
        return expect(false, '', `内容区不能滚动，提问框与「运行」够不着（${shot0}）`);
      }
      // 真实输入:「运行」要等提问框里有内容才启用
      await c.pressExpr(QUESTION_BOX, { settle: 500 });
      await cdp.send('Input.insertText', { text: 'e2e 检索测试问题' });
      await c.sleep(600);
      const h = await c.probe(PROBE_TESTING);
      const shot = await c.shot('TC-MP-01-07-retrieval-bottom');
      const typed = await cdp.eval(`document.querySelector('main article textarea')?.value ?? ''`, { awaitPromise: false });
      return expect(
        Boolean(h.run && !h.run.disabled && h.run.hit && h.results?.hit),
        `内容区可滚动，已滚 ${Math.round(pane.st)}/${Math.round(pane.sh - pane.ch)}px；输入「${typed}」后「运行」${boxText(h.run)} 已启用、可点，「测试结果」${boxText(h.results)} 可点（${shot}）`,
        `内容区已滚 ${Math.round(pane.st)}px；提问框内容「${typed}」；「运行」${h.run ? `${boxText(h.run)}，${h.run.disabled ? '仍禁用' : '已启用'}，${h.run.hit ? '可点' : '不在屏内'}` : '找不到'}；「测试结果」${h.results ? `${boxText(h.results)}，${h.results.hit ? '可点' : '不在屏内'}` : '找不到'}（${shot}）`,
      );
    });

    await c.go(`/dataset/logs/${KB}`, 4000);
    await check('TC-MP-01', '08', '日志：三张统计卡片竖排且在屏内；「文件」页签不显示来源、数据管道', async () => {
      const s = await c.probe(PROBE_STAT_CARDS);
      const p = await c.probe(PROBE_PAGE);
      const shot = await c.shot('TC-MP-01-08-logs');
      const cards = s?.cards ?? [];
      const stacked = cards.length === 3 && cards[1].y >= cards[0].bottom - 1 && cards[2].y >= cards[1].bottom - 1;
      const extra = ['来源', '数据管道'].filter((h) => p.table.headers.includes(h));
      const noOverflow = clearOf(p);
      return expect(
        stacked && cards.every((x) => x.inside) && !extra.length && noOverflow,
        `三张卡片竖排：${cards.map((x) => boxText(x)).join('、')}；表头：${p.table.headers.join('、')}；内容不超出屏幕（${shot}）`,
        `三张卡片${stacked ? '竖排' : `没有竖排（${cards.map((x) => `y=${Math.round(x.y)}`).join(',')}）`}${cards.every((x) => x.inside) ? '' : '，有卡片超出屏幕'}；表头：${p.table.headers.join('、')}${extra.length ? `（多出 ${extra.join('、')}）` : ''}；${overflowText(p)}（${shot}）`,
      );
    });

    await check('TC-MP-01', '09', '日志：点「知识库」页签后列齐全，操作列触屏常显，表格容器在屏内', async () => {
      await pressMatch(cdp, c, 'main button', /^知识库$/);
      await c.sleep(1500);
      const p = await c.probe(PROBE_PAGE);
      const opacity = await c.probe(opacityOf(LOGS_ACTIONS));
      const shot = await c.shot('TC-MP-01-09-logs-dataset-tab');
      const missing = ['开始时间', '处理类型', '状态', '操作'].filter((h) => !p.table.headers.includes(h));
      return expect(
        !missing.length && alwaysShown(opacity) && p.table.inside,
        `表头：${p.table.headers.join('、')}；操作列触屏常显；表格容器 ${boxText(p.table.rect)} 在屏内（${shot}）`,
        `表头：${p.table.headers.join('、')}${missing.length ? `（缺 ${missing.join('、')}）` : ''}；操作列透明度 ${opacity ?? '（找不到）'}；表格容器 ${boxText(p.table.rect)}${p.table.inside ? '在屏内' : '超出屏幕'}（${shot}）`,
      );
    });

    await c.go(`/dataset/configuration/${KB}`, 4500);
    await check('TC-MP-01', '10', '配置：表单占满宽度，标签在上、控件在下且互不压占，输入框不伸出屏幕，右侧说明栏不显示', async () => {
      const s = await c.probe(PROBE_CONFIG);
      const p = await c.probe(PROBE_PAGE);
      const shot = await c.shot('TC-MP-01-10-configuration');
      const noOverflow = clearOf(p);
      const labelsOk = s.cramped.length === 0 && s.overflow.length === 0;
      return expect(
        noOverflow && s.overflowing === 0 && s.fields > 0 && !s.learnMoreShown && labelsOk,
        `${s.fields} 个输入控件都在屏内；${s.labels} 个字段标签都排在控件上方、文字放得下；表单 ${boxText(s.form)}；说明栏未显示；内容不超出屏幕（${shot}）`,
        `${s.fields} 个输入控件里 ${s.overflowing} 个伸出屏幕；${s.labels} 个字段标签里贴着控件的 ${s.cramped.length} 个${s.cramped.length ? `（${s.cramped.join('、')}）` : ''}、文字压出去的 ${s.overflow.length} 个${s.overflow.length ? `（${s.overflow.join('、')}）` : ''}；表单 ${boxText(s.form)}；名称输入框 ${boxText(s.name)}；说明栏${s.learnMoreShown ? '仍显示' : '未显示'}；${overflowText(p)}（${shot}）`,
      );
    });

    await check('TC-MP-01', '11', '配置：向下滚到底后「保存」「取消」可见、可点', async () => {
      const pane = await swipeToBottom(cdp, c);
      const s = await c.probe(PROBE_CONFIG);
      const shot = await c.shot('TC-MP-01-11-configuration-bottom');
      return expect(
        Boolean(pane && pane.scrollable && s.save?.hit && s.save.bottom <= pane.ch + pane.y + 1),
        `内容区可滚动，已滚 ${Math.round(pane.st)}/${Math.round(pane.sh - pane.ch)}px；「保存」${boxText(s.save)} 可点（${shot}）`,
        `内容区${pane?.scrollable ? `可滚动，已滚 ${Math.round(pane.st)}px` : '不能滚动'}；「保存」${s.save ? `${boxText(s.save)}，${s.save.hit ? '可点' : '不在屏内'}` : '找不到'}（${shot}）`,
      );
    });

    await c.go(`/dataset/versions/${KB}`, 4000);
    await check('TC-MP-01', '12', '历史版本：列表不显示说明、创建人，删除按钮在屏内，表格不用左右滑', async () => {
      const v = await c.probe(PROBE_VERSIONS);
      const shot = await c.shot('TC-MP-01-12-versions');
      const extra = ['说明', '创建人'].filter((h) => v.headers.includes(h));
      const missing = ['版本号', '条目数', '创建时间'].filter((h) => !v.headers.includes(h));
      return expect(
        v.rows === 3 && !extra.length && !missing.length && v.del?.inside && v.del.hit && v.wrap.sw <= v.wrap.cw + 1,
        `${v.rows} 行；表头：${v.headers.filter(Boolean).join('、')}；删除按钮 ${boxText(v.del)} 在屏内；表格 ${v.wrap.sw}/${v.wrap.cw}px（${shot}）`,
        `${v.rows} 行；表头：${v.headers.filter(Boolean).join('、')}${extra.length ? `（多出 ${extra.join('、')}）` : ''}${missing.length ? `（缺 ${missing.join('、')}）` : ''}；删除按钮${v.del ? `${boxText(v.del)}${v.del.inside ? '在屏内' : '超出屏幕'}` : '找不到'}；表格 ${v.wrap.sw}/${v.wrap.cw}px（${shot}）`,
      );
    });

    // 最窄 360px:五个子页的内容都不超出屏幕右边缘
    await c.viewport(360, 780);
    const narrow = [];
    for (const [name, label, key] of SUBPAGES) {
      await c.go(`/dataset/${key}/${KB}`, 3500);
      const p = await c.probe(PROBE_PAGE);
      const shot = name === 'files' ? await c.shot('TC-MP-01-13-files-360') : '';
      narrow.push({ label, ok: clearOf(p), vw: p.vw, sample: p.overflow?.sample.join('；') ?? '', shot });
    }
    await check('TC-MP-01', '13', '360px：五个子页的内容都不超出屏幕右边缘', async () => {
      const bad = narrow.filter((x) => !x.ok);
      const shot = narrow.find((x) => x.shot)?.shot ?? '';
      return expect(
        !bad.length,
        `${narrow.map((x) => x.label).join('、')}的内容都不超出 ${narrow[0].vw}px 屏宽（${shot}）`,
        `${bad.map((x) => `${x.label}：${x.sample || '有元素超出屏幕'}`).join('；')}（${shot}）`,
      );
    });

    // 平板 / 小窗口:仍是桌面布局
    await c.viewport(768, 1000);
    await c.go(FILES, 3500);
    const files768 = await c.probe(PROBE_PAGE);
    await c.go(`/dataset/configuration/${KB}`, 4000);
    const form768 = await c.probe(`JSON.stringify((() => { ${PRELUDE} return rect(document.querySelector('main form')); })())`);
    await c.go(`/dataset/logs/${KB}`, 3500);
    const logs768 = await c.probe(PROBE_PAGE);
    await c.go(`/dataset/retrieval/${KB}`, 3500);
    const side768 = await c.probe(PROBE_TESTING);
    await c.go(`/dataset/versions/${KB}`, 3500);
    const versions768 = await c.probe(PROBE_VERSIONS);
    await check('TC-MP-01', '14', '768px：五个子页仍是桌面布局（固定宽度、两栏、卡片横排、手机上隐藏的列都在）', async () => {
      const has = (headers, wanted) => wanted.every((h) => headers.includes(h));
      const widthsOk =
        (files768.root?.w ?? 0) >= 880 && Math.round(form768?.w ?? 0) === 768 && (logs768.root?.w ?? 0) >= 880;
      const sideBySide = Boolean(side768.results && side768.settings && side768.results.x >= side768.settings.right - 1);
      const columnsOk =
        has(files768.table.headers, ['分块数', '元数据']) &&
        has(logs768.table.headers, ['来源', '数据管道']) &&
        has(versions768.headers, ['说明', '创建人']);
      return expect(
        widthsOk && sideBySide && columnsOk,
        `文件列表 ${Math.round(files768.root?.w)}px，配置表单 ${Math.round(form768?.w)}px，日志 ${Math.round(logs768.root?.w)}px，检索测试左右两栏；分块数、元数据、来源、数据管道、说明、创建人各列都在`,
        `文件列表 ${Math.round(files768.root?.w)}px（应不小于 880），配置表单 ${Math.round(form768?.w)}px（应为 768），日志 ${Math.round(logs768.root?.w)}px（应不小于 880）；检索测试设置 ${boxText(side768.settings)}、结果 ${boxText(side768.results)}（应左右两栏）；手机上隐藏的列${columnsOk ? '都在' : `有缺失：文件列表 ${files768.table.headers.join('、')}；日志 ${logs768.table.headers.join('、')}；版本 ${versions768.headers.join('、')}`}`,
      );
    });

    // 平板竖屏(820px)带触摸:悬停不可用,动作列同样要常显
    await c.viewport(820, 1180, { mobile: true });
    await c.go(FILES, 3500);
    await check('TC-MP-01', '15', '820px 触屏：文件列表「动作」列同样常显', async () => {
      const opacity = await c.probe(opacityOf(FILES_ACTIONS));
      const shot = await c.shot('TC-MP-01-15-actions-tablet');
      return expect(
        alwaysShown(opacity),
        `动作列透明度 1（${shot}）`,
        `动作列透明度 ${opacity ?? '（找不到动作列）'}，要悬停才显示（${shot}）`,
      );
    });
  } finally {
    await cdp.close();
  }
}

// ---------------------------------------------------------------------------
// TC-MP-02 全局提示
// ---------------------------------------------------------------------------
async function group02() {
  if (ONLY && !ONLY.includes('TC-MP-02')) return;
  const cdp = await Cdp.connect(BASE);
  const c = makeCtx(cdp);
  const MENU = `[data-testid="app-menu-button"]`;
  try {
    await c.viewport(390, 844);
    await openPage(cdp, `${ORIGIN}/?auth=e2e-shell`, { settle: 3000 });

    await check('TC-MP-02', '01', '390px：接口报错的提示出现在顶栏下方，不盖住顶栏', async () => {
      const t = await openFailing(c, FILES.replace(KB, FAIL_KB));
      const shot = await c.shot('TC-MP-02-01-toasts-390');
      if (!t.toasts.length) return expect(false, '', `12 秒内没有出现全局提示（seen=${t.seen}，${shot}）`);
      const clear = Boolean(t.header) && t.toasts.every((x) => x.y >= t.header.bottom - 1);
      return expect(
        clear,
        `${t.toasts.length} 条提示，最上一条距顶 ${Math.round(t.toasts[0].y)}px；顶栏高 ${Math.round(t.header.h)}px（${shot}）`,
        `${t.toasts.length} 条提示，最上一条距顶 ${Math.round(t.toasts[0].y)}px，顶栏高 ${Math.round(t.header.h)}px，提示压在顶栏上（${shot}）`,
      );
    });

    await check('TC-MP-02', '02', '390px：提示出现期间「菜单」按钮仍可点，抽屉能打开', async () => {
      const t = await openFailing(c, `/dataset/logs/${FAIL_KB}`);
      const shot0 = await c.shot('TC-MP-02-02-menu-with-toasts');
      if (!t.toasts.length) return expect(false, '', `没有出现全局提示（${shot0}）`);
      let opened = false;
      let error = '';
      try {
        await c.press(MENU, { hittableFor: 2500, settle: 1200 });
        opened = (await c.dialogs()).some((d) => d.testId === 'app-menu-drawer');
      } catch (e) {
        error = e.message;
      }
      const shot = await c.shot('TC-MP-02-02-menu-open');
      if (opened) await tapBackdrop(cdp, c);
      return expect(
        t.menuHit && opened,
        `${t.toasts.length} 条提示在屏时，菜单按钮可点，抽屉已打开（${shot}）`,
        `${t.toasts.length} 条提示在屏时，菜单按钮${t.menuHit ? '可点' : '被提示盖住'}；抽屉${opened ? '已打开' : `没打开${error ? `：${error}` : ''}`}（${shot0} / ${shot}）`,
      );
    });

    await check('TC-MP-02', '03', '390px：顶部居中的提示同样避开顶栏', async () => {
      // 日志页:文件与日志列表返回 500(右上角的提示),统计返回业务错误码 100(顶部居中的提示)
      const t = await openFailing(c, `/dataset/logs/${FAIL_KB}`);
      const shot = await c.shot('TC-MP-02-03-toast-top-center');
      const center = t.toasts.filter((x) => x.xp === 'center');
      if (!center.length) return expect(false, '', `没有出现顶部居中的提示（现有 ${t.toasts.length} 条：${t.toasts.map((x) => x.xp).join('、') ?? '无'}，${shot}）`);
      const clear = Boolean(t.header) && center.every((x) => x.y >= t.header.bottom - 1);
      return expect(
        clear,
        `居中提示距顶 ${Math.round(center[0].y)}px，顶栏高 ${Math.round(t.header.h)}px（${shot}）`,
        `居中提示距顶 ${Math.round(center[0].y)}px，顶栏高 ${Math.round(t.header.h)}px，压在顶栏上（${shot}）`,
      );
    });

    // 平板竖屏(820px,带触摸):顶栏是紧凑形态,提示同样要让开
    await c.viewport(820, 1180, { mobile: true });
    await check('TC-MP-02', '04', '820px 触屏：提示同样出现在顶栏下方', async () => {
      const t = await openFailing(c, FILES.replace(KB, FAIL_KB));
      const shot = await c.shot('TC-MP-02-04-toasts-820');
      if (!t.toasts.length) return expect(false, '', `没有出现全局提示（${shot}）`);
      const clear = Boolean(t.header) && t.toasts.every((x) => x.y >= t.header.bottom - 1);
      return expect(
        clear,
        `${t.toasts.length} 条提示，最上一条距顶 ${Math.round(t.toasts[0].y)}px；顶栏高 ${Math.round(t.header.h)}px（${shot}）`,
        `${t.toasts.length} 条提示，最上一条距顶 ${Math.round(t.toasts[0].y)}px，顶栏高 ${Math.round(t.header.h)}px，压在顶栏上（${shot}）`,
      );
    });

    // 桌面:位置与原来一致
    await c.viewport(1024, 900);
    await check('TC-MP-02', '05', '1024px：提示位置不变（右上角，距顶、距右各 32px）', async () => {
      const t = await openFailing(c, FILES.replace(KB, FAIL_KB));
      const shot = await c.shot('TC-MP-02-05-toasts-1024');
      const first = t.toasts[0];
      if (!first) return expect(false, '', `没有出现全局提示（${shot}）`);
      // sonner 桌面默认边距 32px(移动端 16px)
      const same = Math.abs(first.y - 32) <= 1 && Math.abs(first.right - (t.vw - 32)) <= 1;
      return expect(
        same,
        `距顶 ${Math.round(first.y)}px，距右 ${Math.round(t.vw - first.right)}px（${shot}）`,
        `距顶 ${Math.round(first.y)}px（应为 32），距右 ${Math.round(t.vw - first.right)}px（应为 32）（${shot}）`,
      );
    });
  } finally {
    await cdp.close();
  }
}

// ---------------------------------------------------------------------------
// TC-MP-03 桌面回归（需要改动前构建）：五个子页 × 三档屏宽，整图逐像素
// ---------------------------------------------------------------------------
const REGRESSION_WIDTHS = [
  [1440, 900],
  [1024, 900],
  [768, 1000],
];

async function group03() {
  if (ONLY && !ONLY.includes('TC-MP-03')) return;
  if (!BASE_DIST) return;
  const baselineServer = await startStubServer({ dist: BASE_DIST });
  try {
    for (const [width, height] of REGRESSION_WIDTHS) {
      for (const [name, label, key] of SUBPAGES) {
        const route = `/dataset/${key}/${KB}`;
        await check('TC-MP-03', `${key}-${width}`, `${width}px 桌面回归：${label}（${route}）`, async () => {
          const options = { base: BASE, route, width, height };
          const before = await capturePage({ ...options, origin: baselineServer.origin });
          const after = await capturePage({ ...options, origin: ORIGIN });
          // 这一批不动顶栏与侧栏,整图都比
          const diff = pixelDiff(before.png, after.png, { clusterCell: 40 });
          const near = (a, b) => Boolean(a && b) && Object.keys(a).every((k) => Math.abs(a[k] - b[k]) <= 1);
          const headerSame = near(before.chrome.header, after.chrome.header);
          const { moved } = compareAsides(before.asides, after.asides);
          fs.mkdirSync(SHOTS, { recursive: true });
          fs.writeFileSync(path.join(SHOTS, `TC-MP-03-${key}-${width}-before.png`), before.buffer);
          fs.writeFileSync(path.join(SHOTS, `TC-MP-03-${key}-${width}-after.png`), after.buffer);
          const clusters = diff.pctAny > 0 ? `；差异集中在 ${diff.topClusters.slice(0, 4).join(' ')}` : '';
          return expect(
            diff.pctAny <= PIXEL_THRESHOLD && headerSame && !moved.length,
            `整图变化 ${diff.pctAny}%；顶栏几何一致；侧栏几何一致${clusters}`,
            `整图变化 ${diff.pctAny}%（阈值 ${PIXEL_THRESHOLD}%）；顶栏几何${headerSame ? '一致' : '有变化'}；${moved.length ? `侧栏几何变化：${moved.join('，')}` : '侧栏几何一致'}${clusters}`,
          );
        });
      }
    }
  } finally {
    await baselineServer.close();
  }
}

// ---------------------------------------------------------------------------
// TC-MP-04 静态门禁与产物反查
// ---------------------------------------------------------------------------
const git = (command) =>
  execSync(command, { encoding: 'utf8', cwd: REPO_ROOT }).trim();

async function group04() {
  if (ONLY && !ONLY.includes('TC-MP-04')) return;
  await check('TC-MP-04', '01', '锁定目录 src/components/ui 无改动', async () => {
    // 已提交的与工作区里未提交的一起看
    const out = `${git(`git diff --stat ${BASELINE_COMMIT} -- src/components/ui`)}${git('git status --porcelain -- src/components/ui')}`.trim();
    return expect(!out, '无改动', out.slice(0, 200) || '无改动');
  });
  await check('TC-MP-04', '02', '产物反查：触屏常显规则、顶栏下沿变量已在产物里', async () => {
    const read = (ext) =>
      listFiles(DIST, ext).map((file) => fs.readFileSync(file, 'utf8')).join('\n');
    const hits = {
      'pointer:coarse 规则': read('.css').includes('pointer:coarse'),
      '--app-topbar-bottom 变量': read('.js').includes('--app-topbar-bottom'),
    };
    const missing = Object.entries(hits).filter(([, ok]) => !ok).map(([k]) => k);
    return expect(!missing.length, `产物包含 ${Object.keys(hits).join('、')}`, `产物缺少：${missing.join('、')}`);
  });
  if (WITH_GATES) {
    await check('TC-MP-04', '03', 'jest：知识库详情与布局相关套件', async () => {
      const out = execSync(
        'CI=1 npx jest --silent --forceExit src/pages/dataset src/layouts 2>&1 | tail -40',
        { encoding: 'utf8', stdio: 'pipe', cwd: REPO_ROOT },
      );
      // 只认两行汇总:收尾的「worker 未优雅退出」告警里有 failed 字样,不能拿整段输出当失败依据
      const suites = out.match(/Test Suites:.*/)?.[0] ?? '';
      const tests = out.match(/Tests:.*/)?.[0] ?? '';
      const ok =
        /Test Suites:\s+\d+ passed,\s+\d+ total/.test(suites) &&
        /Tests:\s+\d+ passed,\s+\d+ total/.test(tests);
      return expect(ok, `${suites.trim()}；${tests.trim()}`, out.slice(-600));
    });
    await check('TC-MP-04', '04', 'tsc --noEmit', async () => {
      let out = '';
      try {
        out = execSync('npx tsc --noEmit 2>&1 | tail -30', { encoding: 'utf8', stdio: 'pipe', cwd: REPO_ROOT });
      } catch (error) {
        out = `${error.stdout ?? ''}${error.stderr ?? ''}`;
        return expect(false, '', out.slice(-600) || `tsc 退出码 ${error.status}`);
      }
      return expect(true, '0 报错', out.slice(-300));
    });
  }
}

// ---------------------------------------------------------------------------
// 执行与落盘
// ---------------------------------------------------------------------------

const RUN_ORDER = [group01, group02, group03, group04];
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
    `# mobile-pages 执行结果 · ${LABEL}`,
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
    md.push('', 'TC-MP-03（桌面回归）需要 `--baseline-dist <改动前构建>`，本次未执行。');
  }
  fs.writeFileSync(path.join(RESULTS_DIR, 'results.md'), md.join('\n') + '\n');
  console.log(`\nPASS ${summary.pass} / FAIL ${summary.fail} -> ${RESULTS_DIR}`);
  // 有失败就以非 0 退出:CI 与脚本按退出码判定,不能假绿
  if (summary.fail > 0) process.exitCode = 1;
} finally {
  // 落盘环节抛错也要放掉端口
  await server.close();
}
