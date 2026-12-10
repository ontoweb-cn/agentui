#!/usr/bin/env node
/**
 * 导航与页面框架（mobile-shell）e2e 执行器（零依赖，Node >= 22）
 *
 * 用法（需先启动带远程调试端口的无头 Chrome）：
 *   node tests/e2e-tests/fixtures/mobile-shell/run.mjs --dist <构建产物> --label <标签>
 *        [--baseline-dist <改动前产物>] [--only TC-MS-01,TC-MS-05] [--base http://127.0.0.1:9333]
 *
 * 结果：tests/e2e-tests/results/mobile-shell/<标签>/results.{json,md}
 * 截图：.tmp/mobile-shell-shots/<标签>/TC-MS-<组>-<序号>-*.png
 *
 * 约束：页面跳转与菜单操作一律走真实触摸 / 鼠标 / 键盘事件；探针只读 DOM。
 */

import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  Cdp,
  PROBE_CHAT,
  PROBE_DATASET,
  PROBE_DIALOGS,
  PROBE_HEADER,
  PROBE_HUB,
  centerOf,
  click,
  decodePng,
  json,
  openPage,
  pixelDiff,
  pressKey,
  screenshot,
  setViewport,
  sleep,
  startStubServer,
  tap,
} from './lib.mjs';

// 参数支持 `--key=value` 与 `--key value` 两种写法;单独出现的开关(如 --with-gates)取 true
const parseArgs = (argv) => {
  const parsed = {};
  for (let index = 0; index < argv.length; index += 1) {
    const raw = argv[index];
    if (!raw.startsWith('--')) continue;
    const equals = raw.indexOf('=');
    if (equals > -1) {
      parsed[raw.slice(2, equals)] = raw.slice(equals + 1);
      continue;
    }
    const key = raw.slice(2);
    const next = argv[index + 1];
    if (next !== undefined && !next.startsWith('--')) {
      parsed[key] = next;
      index += 1;
    } else {
      parsed[key] = true;
    }
  }
  return parsed;
};

const args = parseArgs(process.argv.slice(2));
const DIST = path.resolve(args.dist ?? 'dist');
const BASE_DIST = args['baseline-dist']
  ? path.resolve(args['baseline-dist'])
  : null;
// 标签会拼进输出路径:限定为以字母数字开头的文件名片段,挡住 ../ 与路径分隔符
const LABEL = String(args.label ?? 'run');
if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(LABEL)) {
  console.error(
    `--label 只接受字母、数字、点、下划线与连字符,且以字母或数字开头:${LABEL}`,
  );
  process.exit(2);
}
// 产物目录相对 cwd(调用方给的路径);截图与结果落在仓库固定位置,不随 cwd 漂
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
const SHOTS = path.join(REPO_ROOT, '.tmp/mobile-shell-shots', LABEL);
const RESULTS_DIR = path.join(
  REPO_ROOT,
  'tests/e2e-tests/results/mobile-shell',
  LABEL,
);
const BASELINE_COMMIT = 'cf3e901';

const server = await startStubServer({ dist: DIST });
const ORIGIN = server.origin;
console.log('stub server', ORIGIN, 'dist', DIST);

const results = [];
const NAV_LABELS = ['首页', '任务', '开发', '知识', '系统', '资源', '门户'];
const expect = (cond, okMsg, failMsg) => ({
  pass: Boolean(cond),
  detail: cond ? okMsg : failMsg,
});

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

/** 页面上下文：当前视口、导航、真实点击、截图 */
function makeCtx(cdp) {
  const ctx = {
    vp: { width: 390, height: 844, mobile: true },
    async viewport(width, height, { mobile = width < 768, dpr } = {}) {
      await setViewport(cdp, width, height, { mobile, dpr });
      ctx.vp = { width, height, mobile };
      await sleep(500);
    },
    async go(route, settle = 3200) {
      await cdp.send('Page.navigate', { url: `${ORIGIN}${route}` });
      await cdp.waitFor(`document.readyState === 'complete'`, {
        timeout: 20000,
      });
      await cdp.waitFor(`document.querySelectorAll('#root *').length > 30`, {
        timeout: 20000,
      });
      await sleep(settle);
    },
    probe: (probe) => json(cdp, probe),
    dialogs: () => json(cdp, PROBE_DIALOGS),
    path: () => cdp.eval('location.pathname + location.search', { awaitPromise: false }),
    wait: (expression, timeout = 8000) => cdp.waitFor(expression, { timeout }),
    sleep,
    /** 点击 CSS 选择器命中的元素中心（先滚入可见区） */
    async press(selector, options) {
      return ctx.pressExpr(
        `document.querySelector(${JSON.stringify(selector)})`,
        options,
      );
    },
    /**
     * 点击「元素表达式」命中的元素中心（先滚入可见区）。
     * 点之前先等元素真的露在最上层:中心点命中的是它自己(或它的后代)才算可点。
     * 盖在上面的遮罩、提示气泡会让点击落到别处而不报错,这里改成明确报「被遮挡」。
     */
    async pressExpr(expression, { settle = 900, hittableFor = 6000 } = {}) {
      const found = await cdp.eval(
        `(() => { const el = ${expression}; if (!el) return false; el.scrollIntoView({ block: 'nearest', inline: 'center' }); return true; })()`,
        { awaitPromise: false },
      );
      if (!found) throw new Error(`找不到元素：${expression.slice(0, 80)}`);
      await sleep(150);
      const hittable = await cdp.waitFor(
        `(() => { const el = ${expression}; if (!el) return false; const b = el.getBoundingClientRect(); if (b.width === 0 || b.height === 0) return false; const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return top === el || el.contains(top); })()`,
        { timeout: hittableFor },
      );
      if (!hittable) throw new Error(`元素被遮挡或不可见：${expression.slice(0, 80)}`);
      const point = await centerOf(cdp, expression);
      if (!point) throw new Error(`元素不可见：${expression.slice(0, 80)}`);
      if (ctx.vp.mobile) await tap(cdp, point.x, point.y);
      else await click(cdp, point.x, point.y);
      await sleep(settle);
    },
    async shot(name) {
      const file = path.join(SHOTS, `${name}.png`);
      await screenshot(cdp, file);
      return path.basename(file);
    },
  };
  return ctx;
}

/** 按文字匹配并点击（selector 内第一个文字命中正则的可见元素） */
async function pressMatch(cdp, ctx, selector, pattern) {
  const expr = `[...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => {
    const b = e.getBoundingClientRect();
    return b.width > 0 && b.height > 0 && new RegExp(${JSON.stringify(pattern.source)}).test(e.textContent);
  })`;
  await ctx.pressExpr(expr);
}

/** 触摸点遮罩关闭抽屉（抽屉在左侧，点屏幕最右侧） */
async function tapBackdrop(cdp, ctx) {
  await sleep(700);
  await tap(cdp, ctx.vp.width - 10, ctx.vp.height / 2);
  await sleep(900);
}

// ---------------------------------------------------------------------------
// TC-MS-01 宽屏顶栏
// ---------------------------------------------------------------------------
async function group01() {
  const cdp = await Cdp.connect(BASE);
  const c = makeCtx(cdp);
  try {
    await c.viewport(1024, 900);
    await openPage(cdp, `${ORIGIN}/?auth=e2e-shell`, { settle: 3000 });
    await check('TC-MS-01', '01', '1024px：一级菜单全部完整可见', async () => {
      const h = await c.probe(PROBE_HEADER);
      const total = h.navItems.length;
      return expect(
        total >= 6 && h.fullyVisible.length === total,
        `${h.fullyVisible.length}/${total} 可见：${h.fullyVisible.join('、')}`,
        `导航 ${h.nav?.cw}/${h.nav?.sw}px，仅 ${h.fullyVisible.length}/${total} 完整可见：${h.fullyVisible.join('、')}`,
      );
    });
    await c.viewport(1280, 900);
    await check('TC-MS-01', '02', '1280px：一级菜单全部可见且显示字标', async () => {
      const h = await c.probe(PROBE_HEADER);
      // 项数下限防止「找不到导航 → 0/0」空过
      return expect(
        h.navItems.length >= 6 &&
          h.fullyVisible.length === h.navItems.length &&
          h.wordmark,
        `${h.fullyVisible.length}/${h.navItems.length} 可见，字标可见`,
        `导航 ${h.fullyVisible.length}/${h.navItems.length} 可见，字标${h.wordmark ? '可见' : '不可见'}`,
      );
    });
    await c.viewport(1440, 900);
    await check('TC-MS-01', '03', '1440px：三段布局与当前栏目高亮', async () => {
      const home = await c.probe(PROBE_HEADER);
      const ordered =
        home.authStatus &&
        home.nav &&
        home.nav.x > 0 &&
        home.nav.x + home.nav.w <= home.authStatus.x + 1;
      await c.go('/knowledge/dataset');
      const knowledge = await c.probe(PROBE_HEADER);
      return expect(
        ordered && home.active === '首页' && knowledge.active === '知识',
        `首页高亮「${home.active}」，知识库页高亮「${knowledge.active}」`,
        `布局顺序${ordered ? '正确' : '错乱'}；首页高亮「${home.active}」，知识库页高亮「${knowledge.active}」`,
      );
    });
    await check('TC-MS-01', '04', '搜索入口是图标：点击展开并聚焦，再点收起', async () => {
      const before = await c.probe(PROBE_HEADER);
      await c.press(`[data-testid="global-search-toggle"]`);
      const opened = await c.wait(
        `(() => { const i = document.querySelector('[data-testid="global-search"] input'); return i && i.getBoundingClientRect().width > 0 && document.activeElement === i; })()`,
        4000,
      );
      const shot1 = await c.shot('TC-MS-01-04-search-open');
      await c.press(`[data-testid="global-search-toggle"]`);
      const after = await c.probe(PROBE_HEADER);
      return expect(
        before.searchToggle && !before.searchInput && opened && !after.searchInput,
        `图标可见；展开后聚焦；再点收起（${shot1}）`,
        `图标${before.searchToggle ? '可见' : '不存在'}；展开前输入框${before.searchInput ? '已显示' : '隐藏'}；展开并聚焦${opened ? '成功' : '失败'}；收起后输入框${after.searchInput ? '仍显示' : '隐藏'}`,
      );
    });
    await check('TC-MS-01', '05', 'Ctrl+K 聚焦搜索框', async () => {
      await pressKey(cdp, 'k', 75, 'KeyK', { modifiers: 2 });
      const focused = await c.wait(
        `(() => { const i = document.querySelector('[data-testid="global-search"] input'); return i && i.getBoundingClientRect().width > 0 && document.activeElement === i; })()`,
        4000,
      );
      await pressKey(cdp, 'Escape', 27, 'Escape');
      return expect(focused, '输入框展开并获得焦点', '输入框未展开或未聚焦');
    });
    const searchFocused = `(() => { const i = document.querySelector('[data-testid="global-search"] input'); return Boolean(i) && document.activeElement === i; })()`;
    const searchClosedAndFocused = `(() => !document.querySelector('[data-testid="global-search"] input') && document.activeElement?.getAttribute('data-testid') === 'global-search-toggle')()`;
    await check('TC-MS-01', '08', 'Esc 收起搜索框，焦点回到搜索图标', async () => {
      await c.press(`[data-testid="global-search-toggle"]`);
      const opened = await c.wait(searchFocused, 4000);
      await pressKey(cdp, 'Escape', 27, 'Escape');
      const restored = await c.wait(searchClosedAndFocused, 4000);
      return expect(opened && restored, '输入框收起，焦点在搜索图标上', `展开并聚焦${opened ? '成功' : '失败'}；收起并回焦${restored ? '成功' : '失败'}`);
    });
    await check('TC-MS-01', '09', '点到搜索组件以外的位置收起', async () => {
      await c.press(`[data-testid="global-search-toggle"]`);
      const opened = await c.wait(searchFocused, 4000);
      // 落点:顶栏这一行里、搜索组件以外、最上层不是链接或按钮的空白处(从右往左找)
      const spot = await cdp.eval(`(() => {
        const search = document.querySelector('[data-testid="global-search"]');
        const header = document.querySelector('header');
        if (!search || !header) return null;
        const b = header.getBoundingClientRect();
        const y = b.top + b.height / 2;
        for (let x = window.innerWidth - 4; x > 0; x -= 4) {
          const top = document.elementFromPoint(x, y);
          if (!top || search.contains(top)) continue;
          if (top.closest('a, button, input, [role="button"], [role="menuitem"]')) continue;
          return JSON.stringify({ x, y });
        }
        return null;
      })()`, { awaitPromise: false });
      if (!spot) throw new Error('顶栏上找不到搜索组件以外的空白落点');
      const { x, y } = JSON.parse(spot);
      await click(cdp, x, y);
      await c.sleep(700);
      const after = await c.probe(PROBE_HEADER);
      return expect(opened && !after.searchInput, '点击空白处后输入框收起', `展开并聚焦${opened ? '成功' : '失败'}；点击空白处（${Math.round(x)}, ${Math.round(y)}）后输入框${after.searchInput ? '仍显示' : '已收起'}`);
    });
    // 英文长文案：用顶栏语言菜单切换（真实点击）
    await c.viewport(1024, 900);
    await pressMatch(cdp, c, 'header button[aria-label^="Language"]', /./);
    await c.sleep(500);
    await pressMatch(cdp, c, '[role="menuitem"]', /English/);
    await c.sleep(1500);
    await check('TC-MS-01', '06', '1024px 英文长文案：不换行、当前项可见', async () => {
      const h = await c.probe(PROBE_HEADER);
      const noWrap = h.navItems.every((i) => i.h <= 48);
      const activeVisible = h.navItems.some(
        (i) => i.fully && i.text === h.active,
      );
      const shot = await c.shot('TC-MS-01-06-english-1024');
      return expect(
        noWrap && activeVisible && h.navItems.length >= 6,
        `${h.fullyVisible.length}/${h.navItems.length} 完整可见，无换行，当前项「${h.active}」可见（${shot}）`,
        `换行${noWrap ? '无' : '有'}；完整可见 ${h.fullyVisible.length}/${h.navItems.length}；当前项「${h.active}」${activeVisible ? '可见' : '被裁'}（${shot}）`,
      );
    });
    await c.go('/uid/dashboard');
    await check('TC-MS-01', '07', '1024px 英文：直接进入最后一个栏目，当前项自动滚入可见范围', async () => {
      const h = await c.probe(PROBE_HEADER);
      const activeVisible = h.navItems.some((i) => i.fully && i.text === h.active);
      const scrollable = h.nav && h.nav.sw > h.nav.cw + 1;
      const shot = await c.shot('TC-MS-01-07-english-last-item');
      return expect(
        h.active === 'Portal' && scrollable && h.nav.sl > 0 && activeVisible,
        `当前项「${h.active}」可见，导航已横向滚动 ${Math.round(h.nav.sl)}px（${shot}）`,
        `当前项「${h.active}」${activeVisible ? '可见' : '被裁'}；导航${scrollable ? `已滚动 ${Math.round(h.nav.sl)}px` : '没有溢出，用例前提不成立'}（${shot}）`,
      );
    });
    await pressMatch(cdp, c, 'header button[aria-label^="Language"]', /./);
    await c.sleep(500);
    await pressMatch(cdp, c, '[role="menuitem"]', /中文/);
  } finally {
    await cdp.close();
  }
}

// ---------------------------------------------------------------------------
// TC-MS-02 窄屏顶栏与菜单抽屉
// ---------------------------------------------------------------------------
async function group02() {
  const cdp = await Cdp.connect(BASE);
  const c = makeCtx(cdp);
  const MENU = `[data-testid="app-menu-button"]`;
  const DRAWER = `[data-testid="app-menu-drawer"]`;
  try {
    await c.viewport(390, 844);
    await openPage(cdp, `${ORIGIN}/?auth=e2e-shell`, { settle: 3000 });
    await check('TC-MS-02', '01', '390px：顶栏只有菜单按钮、logo、头像', async () => {
      const h = await c.probe(PROBE_HEADER);
      const fits = h.header && h.header.sw <= h.header.cw;
      // 窄屏不提供搜索入口(搜索目前只是界面外壳,768px 以下原本也不显示)
      return expect(
        h.menuButton && !h.nav && fits && !h.wordmark && !h.searchToggle,
        `菜单按钮可见，无内联导航与搜索入口，顶栏不溢出（宽 ${h.header?.cw}px）`,
        `菜单按钮${h.menuButton ? '可见' : '不存在'}；内联导航${h.nav ? `仍显示（${h.nav.cw}/${h.nav.sw}px）` : '已隐藏'}；搜索入口${h.searchToggle ? '仍显示' : '无'}；顶栏${fits ? '不溢出' : '溢出'}`,
      );
    });
    await check('TC-MS-02', '02', '打开菜单抽屉：7 个一级菜单带文字、当前项高亮', async () => {
      if (!(await c.probe(PROBE_HEADER)).menuButton) {
        return expect(false, '', '没有菜单按钮，无法打开抽屉');
      }
      await c.press(MENU);
      await c.wait(`[...document.querySelectorAll('[role="dialog"]')].some((d) => d.getBoundingClientRect().width > 0)`);
      await c.sleep(700);
      const dialogs = await c.dialogs();
      const drawer = dialogs.find((d) => d.testId === 'app-menu-drawer') ?? dialogs[0];
      const texts = (drawer?.items ?? []).map((i) => i.text);
      const all = NAV_LABELS.every((label) => texts.includes(label));
      const current = await cdp.eval(
        `document.querySelector('[data-testid="app-menu-drawer"] [aria-current="page"]')?.textContent.trim() ?? null`,
        { awaitPromise: false },
      );
      const shot = await c.shot('TC-MS-02-02-drawer');
      return expect(
        drawer && drawer.x >= -1 && drawer.w <= 390 * 0.9 && all && current === '首页',
        `抽屉宽 ${drawer?.w}px；7 项齐全：${texts.join('、')}；当前项「${current}」（${shot}）`,
        `抽屉${drawer ? `宽 ${drawer.w}px` : '未出现'}；一级菜单 ${texts.filter((t) => NAV_LABELS.includes(t)).length}/7 带文字（${texts.join('、') || '无'}）；当前项「${current}」（${shot}）`,
      );
    });
    await check('TC-MS-02', '03', '抽屉含语言、外观、服务状态、用户设置入口', async () => {
      if (!(await c.dialogs()).length) await c.press(MENU, { settle: 1500 });
      const text = (await c.dialogs())[0]?.text ?? '';
      const has = {
        语言: /语言|Language|中/.test(text),
        外观: /外观/.test(text),
        服务状态: /服务状态/.test(text),
        用户: /E2E Shell|用户设置/.test(text),
      };
      const missing = Object.entries(has).filter(([, ok]) => !ok).map(([k]) => k);
      return expect(!missing.length, `齐全：${text.slice(0, 90)}`, `缺少：${missing.join('、') || '无'}；抽屉文字：${text.slice(0, 120)}`);
    });
    await check('TC-MS-02', '04', '点「知识」：跳转并关闭抽屉', async () => {
      await pressMatch(cdp, c, '[data-testid="app-menu-drawer"] a, [data-testid="app-menu-drawer"] button', /^知识$/);
      const where = await c.path();
      const open = await c.wait(`[...document.querySelectorAll('[role="dialog"]')].some((d) => d.getBoundingClientRect().width > 0)`, 1500);
      return expect(
        where.startsWith('/knowledge') && !open,
        `跳到 ${where}，抽屉已关闭`,
        `跳到 ${where}，抽屉${open ? '仍打开' : '已关闭'}`,
      );
    });
    await check('TC-MS-02', '05', '抽屉打开时路由变化：自动关闭', async () => {
      if (!(await c.probe(PROBE_HEADER)).menuButton) return expect(false, '', '没有菜单按钮');
      await c.press(MENU);
      await c.sleep(800);
      await cdp.eval(`window.history.back()`, { awaitPromise: false });
      await c.sleep(2000);
      const open = await c.wait(`[...document.querySelectorAll('[role="dialog"]')].some((d) => d.getBoundingClientRect().width > 0)`, 800);
      return expect(!open, `路由变为 ${await c.path()}，抽屉自动关闭`, `路由变为 ${await c.path()}，抽屉仍打开`);
    });
    await check('TC-MS-02', '06', '点遮罩关闭；Esc 关闭后焦点回到菜单按钮', async () => {
      if (!(await c.probe(PROBE_HEADER)).menuButton) return expect(false, '', '没有菜单按钮');
      await c.press(MENU);
      await c.sleep(1200);
      await tapBackdrop(cdp, c);
      const afterBackdrop = await c.dialogs();
      await c.press(MENU);
      await c.sleep(1000);
      await pressKey(cdp, 'Escape', 27, 'Escape');
      await c.sleep(900);
      const afterEsc = await c.dialogs();
      const focused = await cdp.eval(`document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.tagName`, { awaitPromise: false });
      return expect(
        afterBackdrop.length === 0 && afterEsc.length === 0 && focused === 'app-menu-button',
        '遮罩与 Esc 均关闭，焦点回到菜单按钮',
        `点遮罩后${afterBackdrop.length ? '仍打开' : '已关闭'}；Esc 后${afterEsc.length ? '仍打开' : '已关闭'}；焦点在 ${focused}`,
      );
    });
    await c.viewport(360, 780);
    await check('TC-MS-02', '07', '360px：顶栏不溢出，菜单按钮在屏内', async () => {
      const h = await c.probe(PROBE_HEADER);
      const fits = h.header && h.header.sw <= h.header.cw;
      const inside = h.menuButton && h.menuButton.x >= 0 && h.menuButton.x + h.menuButton.w <= 360;
      return expect(fits && inside, `顶栏 ${h.header?.cw}px 不溢出`, `顶栏${fits ? '不溢出' : `溢出（${h.header?.sw}/${h.header?.cw}）`}；菜单按钮${inside ? '在屏内' : '不在屏内'}`);
    });
    await check('TC-MS-02', '08', '顶栏按钮点击区不小于 44×44', async () => {
      const h = await c.probe(PROBE_HEADER);
      const avatar = await c.probe(`JSON.stringify((() => { const el = document.querySelector('[data-testid="settings-entrypoint"]'); if (!el) return null; const b = el.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height) }; })())`);
      const ok = h.menuButton && h.menuButton.w >= 44 && h.menuButton.h >= 44 && avatar && avatar.w >= 44 && avatar.h >= 44;
      return expect(ok, `菜单按钮 ${h.menuButton?.w}×${h.menuButton?.h}，头像 ${avatar?.w}×${avatar?.h}`, `菜单按钮 ${h.menuButton?.w ?? '—'}×${h.menuButton?.h ?? '—'}，头像 ${avatar?.w ?? '—'}×${avatar?.h ?? '—'}`);
    });
    await c.viewport(767, 900);
    const at767 = await c.probe(PROBE_HEADER);
    await c.viewport(1023, 900);
    const at1023 = await c.probe(PROBE_HEADER);
    await c.viewport(1024, 900);
    const at1024 = await c.probe(PROBE_HEADER);
    await check('TC-MS-02', '09', '767/1023px 用抽屉，1024px 起内联', async () => {
      const ok = at767.menuButton && !at767.nav && at1023.menuButton && !at1023.nav && !at1024.menuButton && at1024.nav;
      return expect(ok, '断点两侧形态正确', `767：菜单按钮${at767.menuButton ? '有' : '无'}/导航${at767.nav ? '有' : '无'}；1023：${at1023.menuButton ? '有' : '无'}/${at1023.nav ? '有' : '无'}；1024：菜单按钮${at1024.menuButton ? '有' : '无'}/导航${at1024.nav ? '有' : '无'}`);
    });
    await c.viewport(390, 844);
    if ((await c.probe(PROBE_HEADER)).menuButton) await c.press(MENU);
    await c.sleep(1000);
    await c.viewport(1100, 900);
    await c.sleep(1200);
    await check('TC-MS-02', '10', '窄屏调宽：抽屉关闭、内联导航恢复', async () => {
      const dialogs = await c.dialogs();
      const h = await c.probe(PROBE_HEADER);
      return expect(dialogs.length === 0 && h.nav && h.navItems.length >= 6 && h.fullyVisible.length === h.navItems.length, `抽屉关闭，${h.fullyVisible.length}/${h.navItems.length} 项内联可见`, `抽屉${dialogs.length ? '仍打开' : '已关闭'}；内联可见 ${h.fullyVisible.length}/${h.navItems.length}`);
    });
    // 上一项是在抽屉打开的状态下调宽的:再调回窄屏,抽屉不该自己弹出来
    await c.viewport(390, 844);
    await c.sleep(1200);
    await check('TC-MS-02', '11', '调回窄屏：抽屉不会自己弹出', async () => {
      const dialogs = await c.dialogs();
      const h = await c.probe(PROBE_HEADER);
      return expect(dialogs.length === 0 && h.menuButton, '没有残留的抽屉，顶栏恢复为菜单按钮', `可见的对话框 ${dialogs.length} 个；菜单按钮${h.menuButton ? '有' : '无'}`);
    });
  } finally {
    await cdp.close();
  }
}

// ---------------------------------------------------------------------------
// TC-MS-03 二级菜单·页签条
// ---------------------------------------------------------------------------
async function group03() {
  const cdp = await Cdp.connect(BASE);
  const c = makeCtx(cdp);
  const TABS = '[data-testid$="-mobile-tabs"]';
  try {
    await c.viewport(390, 844);
    await openPage(cdp, `${ORIGIN}/?auth=e2e-shell`, { settle: 3000 });
    await check('TC-MS-03', '01', '首页：页签条带文字，无图标栏，内容区占满', async () => {
      const hub = await c.probe(PROBE_HUB);
      const shot = await c.shot('TC-MS-03-01-home-tabs');
      return expect(
        hub.tabs && hub.tabs.items.length >= 2 && hub.tabs.allHaveText && !hub.aside && hub.content?.w >= 390 - 24,
        `${hub.tabs?.items.length} 个页签：${hub.tabs?.items.map((i) => i.text).join('、')}；内容区 ${hub.content?.w}px（${shot}）`,
        `页签条${hub.tabs ? `${hub.tabs.items.length} 项，带文字 ${hub.tabs.allHaveText ? '是' : '否'}` : '不存在'}；侧栏${hub.aside ? `${hub.aside.w}px（${hub.aside.withText} 项带文字）` : '无'}；内容区 ${hub.content?.w}px（${shot}）`,
      );
    });
    await c.go('/tasks');
    await check('TC-MS-03', '02', '任务：3 个页签，点击后高亮更新', async () => {
      const before = await c.probe(PROBE_HUB);
      await pressMatch(cdp, c, `${TABS} button, ${TABS} a`, /聊天/);
      const where = await c.path();
      const after = await c.probe(PROBE_HUB);
      const active = await cdp.eval(`document.querySelector(${JSON.stringify(TABS)} + ' [aria-current="page"]')?.textContent.trim() ?? null`, { awaitPromise: false });
      const shot = await c.shot('TC-MS-03-02-tasks-chat-tab');
      return expect(
        before.tabs?.items.length === 3 && where === '/tasks/chat' && /聊天/.test(active ?? ''),
        `3 个页签；点「聊天」后跳到 ${where}，高亮「${active}」（${shot}）`,
        `页签 ${before.tabs?.items.length ?? 0} 个；跳到 ${where}；高亮「${active}」（${shot}）`,
      );
    });
    await c.go('/knowledge/dataset');
    await check('TC-MS-03', '03', '知识：5 个页签带文字，内容区占满', async () => {
      const hub = await c.probe(PROBE_HUB);
      const shot = await c.shot('TC-MS-03-03-knowledge-tabs');
      return expect(
        hub.tabs?.items.length === 5 && hub.tabs.allHaveText && !hub.aside && hub.content?.w >= 390 - 24,
        `5 个页签：${hub.tabs?.items.map((i) => i.text).join('、')}；内容区 ${hub.content?.w}px（${shot}）`,
        `页签 ${hub.tabs?.items.length ?? 0} 个，带文字${hub.tabs?.allHaveText ? '是' : '否'}；内容区 ${hub.content?.w}px（${shot}）`,
      );
    });
    await c.go('/system');
    await check('TC-MS-03', '04', '规则边界：系统只有 3 项但带分组，按规则用抽屉而不是页签条', async () => {
      const hub = await c.probe(PROBE_HUB);
      if (!hub.menuButton) {
        return expect(false, '', `没有菜单按钮；页签条${hub.tabs ? `有（${hub.tabs.items.length} 项）` : '无'}；侧栏 ${hub.aside ? `${hub.aside.w}px` : '无'}`);
      }
      await c.press('[data-testid$="-mobile-menu-button"]');
      await c.sleep(900);
      const dialogs = await c.dialogs();
      const texts = (dialogs[0]?.items ?? []).map((i) => i.text);
      return expect(!hub.tabs && texts.length >= 3, `无页签条；抽屉 ${texts.length} 项：${texts.join('、')}`, `页签条${hub.tabs ? '仍在' : '无'}；抽屉 ${texts.length} 项：${texts.join('、')}`);
    });
    // 断点两侧的形态用页签页(任务)验证
    await c.go('/tasks');
    await c.viewport(767, 900);
    const at767 = await c.probe(PROBE_HUB);
    await c.viewport(768, 1000);
    const at768 = await c.probe(PROBE_HUB);
    await check('TC-MS-03', '05', '767px 仍是页签条，768px 恢复左侧栏', async () => {
      const ok = at767.tabs && !at768.tabs && at768.aside?.w === 303 && at768.aside.items === at768.aside.withText;
      return expect(ok, '断点两侧形态正确', `767：页签${at767.tabs ? '有' : '无'}；768：页签${at768.tabs ? '有' : '无'}，侧栏 ${at768.aside?.w ?? '无'}px（${at768.aside?.withText}/${at768.aside?.items} 项带文字）`);
    });
    await c.viewport(390, 844);
    // 直接进入最后一个页签:页签条放不下时,当前页签要自动滚入可见范围
    await c.go('/knowledge/search', 3500);
    await check('TC-MS-03', '06', '直接进入最后一个页签：当前页签自动滚入可见范围', async () => {
      const tab = await c.probe(`(() => {
        const strip = document.querySelector('[data-testid$="-mobile-tabs"]');
        const el = strip?.querySelector('[aria-current="page"]');
        if (!strip || !el) return JSON.stringify(null);
        const s = strip.getBoundingClientRect(), b = el.getBoundingClientRect();
        return JSON.stringify({ text: el.textContent.trim(), left: b.left, right: b.right, stripLeft: s.left, stripRight: s.right, sl: strip.scrollLeft, sw: strip.scrollWidth, cw: strip.clientWidth });
      })()`);
      const shot = await c.shot('TC-MS-03-06-last-tab-revealed');
      if (!tab) return expect(false, '', `没有页签条或没有当前页签（${shot}）`);
      const inside = tab.left >= tab.stripLeft - 1 && tab.right <= tab.stripRight + 1;
      return expect(
        /搜索/.test(tab.text) && tab.sw > tab.cw + 1 && tab.sl > 0 && inside,
        `页签条溢出（${tab.sw}/${tab.cw}px），已滚动 ${Math.round(tab.sl)}px，当前页签「${tab.text}」完整可见（${shot}）`,
        `当前页签「${tab.text}」${inside ? '可见' : '被裁'}；页签条${tab.sw > tab.cw + 1 ? `溢出 ${tab.sw}/${tab.cw}px` : '没有溢出，用例前提不成立'}；滚动 ${Math.round(tab.sl)}px（${shot}）`,
      );
    });
  } finally {
    await cdp.close();
  }
}

// ---------------------------------------------------------------------------
// TC-MS-04 二级菜单·菜单抽屉
// ---------------------------------------------------------------------------
async function group04() {
  const cdp = await Cdp.connect(BASE);
  const c = makeCtx(cdp);
  const MENU_BUTTON = '[data-testid$="-mobile-menu-button"]';
  try {
    await c.viewport(390, 844);
    await openPage(cdp, `${ORIGIN}/?auth=e2e-shell`, { settle: 3000 });
    await check('TC-MS-04', '01', '开发：标题栏菜单按钮，抽屉列出专区', async () => {
      await c.go('/dev');
      const hub = await c.probe(PROBE_HUB);
      if (!hub.menuButton) {
        return expect(false, '', `没有菜单按钮；侧栏 ${hub.aside ? `${hub.aside.w}px（${hub.aside.withText}/${hub.aside.items} 项带文字）` : '无'}`);
      }
      const shot0 = await c.shot('TC-MS-04-01-dev-bar');
      await c.press(MENU_BUTTON);
      await c.sleep(900);
      const dialogs = await c.dialogs();
      const texts = (dialogs[0]?.items ?? []).map((i) => i.text);
      const shot = await c.shot('TC-MS-04-01-dev-drawer');
      return expect(texts.length >= 5 && !hub.aside, `抽屉 ${texts.length} 项：${texts.join('、')}（${shot}）`, `抽屉 ${texts.length} 项（${shot0} / ${shot}）`);
    });
    await check('TC-MS-04', '02', '门户：抽屉列出全部菜单，点击后跳转并关闭', async () => {
      await c.go('/uid');
      if (!(await c.probe(PROBE_HUB)).menuButton) return expect(false, '', '没有菜单按钮');
      await c.press(MENU_BUTTON);
      await c.sleep(900);
      const dialogs = await c.dialogs();
      const texts = (dialogs[0]?.items ?? []).map((i) => i.text);
      const shot = await c.shot('TC-MS-04-02-portal-drawer');
      await pressMatch(cdp, c, '[role="dialog"] button, [role="dialog"] a', /^人员管理$/);
      const where = await c.path();
      const open = await c.wait(`[...document.querySelectorAll('[role="dialog"]')].some((d) => d.getBoundingClientRect().width > 0)`, 1200);
      return expect(texts.length >= 10 && where.includes('persons') && !open, `${texts.length} 项，点「人员管理」跳到 ${where} 并关闭（${shot}）`, `${texts.length} 项（${texts.slice(0, 6).join('、')}…）；跳到 ${where}，抽屉${open ? '仍打开' : '已关闭'}（${shot}）`);
    });
    await check('TC-MS-04', '03', '资源：抽屉列出资源类型', async () => {
      await c.go('/hub');
      if (!(await c.probe(PROBE_HUB)).menuButton) return expect(false, '', '没有菜单按钮');
      await c.press(MENU_BUTTON);
      await c.sleep(900);
      const texts = ((await c.dialogs())[0]?.items ?? []).map((i) => i.text);
      return expect(texts.length >= 2, `${texts.length} 项：${texts.join('、')}`, `抽屉 ${texts.length} 项`);
    });
    await check('TC-MS-04', '04', '用户设置：抽屉列出设置入口、帮助与退出登录', async () => {
      await c.go('/user-setting/profile');
      if (!(await c.probe(PROBE_HUB)).menuButton) return expect(false, '', '没有菜单按钮');
      await c.press(MENU_BUTTON);
      await c.sleep(900);
      const dialogs = await c.dialogs();
      const texts = (dialogs[0]?.items ?? []).map((i) => i.text);
      const text = dialogs[0]?.text ?? '';
      const shot = await c.shot('TC-MS-04-04-setting-drawer');
      return expect(texts.length >= 9 && /帮助/.test(text) && /退出登录|登出/.test(text), `${texts.length} 项，含帮助与退出登录（${shot}）`, `${texts.length} 项：${texts.join('、')}；帮助${/帮助/.test(text) ? '有' : '无'}，退出登录${/退出登录|登出/.test(text) ? '有' : '无'}（${shot}）`);
    });
    await check('TC-MS-04', '05', 'Esc 关闭二级抽屉', async () => {
      // 上一项(用户设置抽屉)还开着,菜单按钮被遮罩盖住:先点遮罩关掉,
      // 再在受控状态下验证 Esc——否则点菜单按钮会落在遮罩上,抽屉是被遮罩关掉的
      if ((await c.dialogs()).length) await tapBackdrop(cdp, c);
      if (!(await c.probe(PROBE_HUB)).menuButton) return expect(false, '', '没有菜单按钮');
      await c.press(MENU_BUTTON);
      await c.sleep(900);
      const opened = (await c.dialogs()).length > 0;
      await pressKey(cdp, 'Escape');
      await c.sleep(900);
      const open = await c.dialogs();
      return expect(opened && open.length === 0, '抽屉打开后按 Esc 关闭', `抽屉${opened ? '已打开' : '未打开'}；Esc 后${open.length ? `仍打开（${open.length} 个）` : '已关闭'}`);
    });
    await c.viewport(768, 1000);
    await c.go('/dev');
    const at768 = await c.probe(PROBE_HUB);
    await check('TC-MS-04', '06', '768px：恢复左侧栏', async () => {
      return expect(at768.aside?.w === 303 && !at768.menuButton && !at768.tabs, `侧栏 ${at768.aside?.w}px`, `侧栏 ${at768.aside?.w ?? '无'}px，菜单按钮${at768.menuButton ? '仍显示' : '已隐藏'}`);
    });
  } finally {
    await cdp.close();
  }
}

// ---------------------------------------------------------------------------
// TC-MS-05 聊天页
// ---------------------------------------------------------------------------
async function group05() {
  const cdp = await Cdp.connect(BASE);
  const c = makeCtx(cdp);
  const CHAT = '/chat/e2e-shell-s-1';
  const overlay = (panel) => panel && ['fixed', 'absolute'].includes(panel.position);
  try {
    await c.viewport(390, 844);
    await openPage(cdp, `${ORIGIN}/?auth=e2e-shell`, { settle: 3000 });
    await c.go(CHAT, 4000);
    await check('TC-MS-05', '01', '390px：聊天卡片占满宽度，会话列表默认不显示', async () => {
      const chat = await c.probe(PROBE_CHAT);
      const shot = await c.shot('TC-MS-05-01-chat-mobile');
      return expect(chat.card?.w >= 390 * 0.9 && !chat.sessions, `卡片 ${chat.card?.w}px，会话列表未显示（${shot}）`, `卡片 ${chat.card?.w ?? '—'}px；会话列表${chat.sessions ? `显示（${chat.sessions.w}px）` : '未显示'}（${shot}）`);
    });
    await check('TC-MS-05', '02', '点「会话」按钮：左侧滑出会话抽屉并列出当前会话', async () => {
      if (!(await c.probe(PROBE_CHAT)).toggle) return expect(false, '', '没有「会话」按钮');
      await c.press(`[data-testid="chat-detail-sessions-toggle"]`);
      await c.sleep(900);
      const chat = await c.probe(PROBE_CHAT);
      // 打开时不该自动弹出提示气泡(焦点落在带提示的按钮上就会这样)
      const tooltip = await cdp.eval(`[...document.querySelectorAll('[role="tooltip"]')].some((t) => { const b = t.getBoundingClientRect(); return b.width > 0 && b.height > 0; })`, { awaitPromise: false });
      const shot = await c.shot('TC-MS-05-02-sessions-drawer');
      return expect(overlay(chat.sessions) && chat.sessions.w <= 330 && chat.sessionItems >= 1 && !tooltip, `抽屉宽 ${chat.sessions?.w}px，${chat.sessionItems} 个会话，无多余提示（${shot}）`, `会话栏${chat.sessions ? `宽 ${chat.sessions.w}px，position ${chat.sessions.position}` : '未显示'}；会话 ${chat.sessionItems} 个；提示气泡${tooltip ? '自动弹出' : '无'}（${shot}）`);
    });
    await check('TC-MS-05', '03', '点当前会话 / 新建会话：抽屉关闭', async () => {
      if (!(await c.probe(PROBE_CHAT)).sessions) {
        if (!(await c.probe(PROBE_CHAT)).toggle) return expect(false, '', '没有「会话」按钮');
        await c.press(`[data-testid="chat-detail-sessions-toggle"]`);
        await c.sleep(900);
      }
      // 当前会话就是聊天本身,列表里恒有 1 条:点它关闭抽屉,仍在该会话
      await c.press('[data-testid="chat-detail-session-item"]');
      await c.sleep(900);
      const afterCurrent = (await c.probe(PROBE_CHAT)).sessions;
      const whereCurrent = await c.path();
      await c.press(`[data-testid="chat-detail-sessions-toggle"]`);
      await c.sleep(900);
      // 「新建」只改地址栏参数,不调用后端
      await c.press('[data-testid="chat-detail-session-new"]');
      await c.sleep(1200);
      const afterNew = (await c.probe(PROBE_CHAT)).sessions;
      const whereNew = await c.path();
      return expect(!afterCurrent && whereCurrent.includes('e2e-shell-s-1') && !afterNew && whereNew !== whereCurrent && /[?&]conversationId=/.test(whereNew), `点当前会话后抽屉关闭（${whereCurrent}）；新建后切到新会话并关闭`, `点当前会话后抽屉${afterCurrent ? '仍打开' : '已关闭'}（${whereCurrent}）；新建后抽屉${afterNew ? '仍打开' : '已关闭'}，地址 ${whereNew}`);
    });
    await check('TC-MS-05', '04', '点遮罩 / Esc 关闭会话抽屉', async () => {
      // 先回到确定的关闭状态,再分别验证遮罩与 Esc
      if ((await c.probe(PROBE_CHAT)).sessions) await c.press('[data-testid="chat-detail-sessions-close"]');
      await c.sleep(600);
      await c.press(`[data-testid="chat-detail-sessions-toggle"]`);
      await c.sleep(1000);
      await tapBackdrop(cdp, c);
      const afterBackdrop = (await c.probe(PROBE_CHAT)).sessions;
      await c.press(`[data-testid="chat-detail-sessions-toggle"]`);
      await c.sleep(1000);
      await pressKey(cdp, 'Escape', 27, 'Escape');
      await c.sleep(900);
      const afterEsc = (await c.probe(PROBE_CHAT)).sessions;
      return expect(!afterBackdrop && !afterEsc, '遮罩与 Esc 均关闭', `点遮罩后${afterBackdrop ? '仍打开' : '已关闭'}；Esc 后${afterEsc ? '仍打开' : '已关闭'}`);
    });
    await check('TC-MS-05', '10', '抽屉关闭后焦点回到「会话」按钮', async () => {
      const focusIs = () => cdp.eval(`document.activeElement?.getAttribute('data-testid') === 'chat-detail-sessions-toggle'`, { awaitPromise: false });
      // 关闭按钮
      await c.press(`[data-testid="chat-detail-sessions-toggle"]`);
      await c.sleep(1000);
      await c.press(`[data-testid="chat-detail-sessions-close"]`);
      await c.sleep(700);
      const byClose = await focusIs();
      // 遮罩
      await c.press(`[data-testid="chat-detail-sessions-toggle"]`);
      await c.sleep(1000);
      await tapBackdrop(cdp, c);
      const byBackdrop = await focusIs();
      // Esc
      await c.press(`[data-testid="chat-detail-sessions-toggle"]`);
      await c.sleep(1000);
      await pressKey(cdp, 'Escape', 27, 'Escape');
      await c.sleep(900);
      const byEsc = await focusIs();
      return expect(byClose && byBackdrop && byEsc, '关闭按钮、遮罩、Esc 三种方式关闭后焦点都在「会话」按钮上', `关闭按钮${byClose ? '回焦' : '未回焦'}；遮罩${byBackdrop ? '回焦' : '未回焦'}；Esc${byEsc ? '回焦' : '未回焦'}`);
    });
    // 上一项留下了「新建会话」的地址参数,回到原始会话再测右侧面板
    await c.go(CHAT, 3500);
    await check('TC-MS-05', '05', '聊天设置：全屏覆盖，点取消关闭', async () => {
      await c.press(`[data-testid="chat-settings"]`);
      await c.sleep(800);
      const chat = await c.probe(PROBE_CHAT);
      const shot = await c.shot('TC-MS-05-05-settings-overlay');
      await c.press(`[data-testid="chat-detail-settings-cancel"]`);
      const closed = !(await c.probe(PROBE_CHAT)).settings;
      return expect(overlay(chat.settings) && chat.settings.w >= 390 * 0.9 && closed, `面板宽 ${chat.settings?.w}px，取消后关闭（${shot}）`, `设置面板${chat.settings ? `宽 ${chat.settings.w}px，position ${chat.settings.position}` : '未显示'}；取消后${closed ? '关闭' : '仍显示'}（${shot}）`);
    });
    await check('TC-MS-05', '06', '工作区全屏覆盖，点关闭回到聊天', async () => {
      await c.press(`[data-testid="chat-workspace-toggle"]`);
      await c.sleep(800);
      const workspace = (await c.probe(PROBE_CHAT)).workspace;
      const shot = await c.shot('TC-MS-05-06-workspace-overlay');
      await c.press(`[data-testid="chat-workspace-close"]`);
      const closed = !(await c.probe(PROBE_CHAT)).workspace;
      return expect(overlay(workspace) && workspace.w >= 390 * 0.9 && closed, `工作区 ${workspace?.w}px 覆盖显示，关闭后回到聊天（${shot}）`, `工作区${workspace ? `宽 ${workspace.w}px，position ${workspace.position}` : '未显示'}；关闭后${closed ? '已关闭' : '仍显示'}（${shot}）`);
    });
    await c.viewport(768, 1000);
    await c.go(CHAT, 3500);
    await check('TC-MS-05', '07', '768px：会话列表内联常驻，无「会话」按钮', async () => {
      const chat = await c.probe(PROBE_CHAT);
      return expect(chat.sessions && chat.sessions.position === 'static' && chat.sessions.w === 296 && !chat.toggle, `会话栏 ${chat.sessions?.w}px（${chat.sessions?.position}）`, `会话栏${chat.sessions ? ` ${chat.sessions.w}px（${chat.sessions.position}）` : '未显示'}；会话按钮${chat.toggle ? '仍显示' : '无'}`);
    });
    await c.viewport(1280, 1000);
    await c.go(CHAT, 3500);
    await check('TC-MS-05', '08', '1280px：设置与工作区仍是右侧栏，且只能打开一个', async () => {
      await c.press(`[data-testid="chat-workspace-toggle"]`);
      const workspace = (await c.probe(PROBE_CHAT)).workspace;
      await c.press(`[data-testid="chat-settings"]`);
      const both = await c.probe(PROBE_CHAT);
      await c.press(`[data-testid="chat-detail-settings-cancel"]`);
      const closed = !(await c.probe(PROBE_CHAT)).settings;
      return expect(workspace?.position === 'static' && workspace.w === 440 && both.settings?.w === 440 && !both.workspace && closed, `工作区 440px；打开设置后工作区关闭、设置 440px；取消后关闭`, `工作区${workspace ? ` ${workspace.w}px（${workspace.position}）` : '未显示'}；打开设置后：设置${both.settings ? `${both.settings.w}px` : '未显示'}，工作区${both.workspace ? '仍打开' : '已关闭'}；取消后${closed ? '关闭' : '仍显示'}`);
    });
    await c.viewport(390, 844);
    await c.go('/chat/e2e-shell-missing', 4000);
    await check('TC-MS-05', '09', '会话不存在：聊天区显示错误提示，会话抽屉仍可用', async () => {
      const text = await cdp.eval(`document.querySelector('[data-testid="chat-detail-card"]')?.innerText.replace(/\\s+/g, ' ').slice(0, 300) ?? ''`, { awaitPromise: false });
      const shot0 = await c.shot('TC-MS-05-09-session-missing');
      const chat = await c.probe(PROBE_CHAT);
      if (!chat.toggle) return expect(false, '', `聊天区文字：${text.slice(0, 80)}；没有「会话」按钮（${shot0}）`);
      // 接口报错时全局提示会从顶部整行铺下来,盖住标题栏几秒钟;等它散去再点
      await c.press(`[data-testid="chat-detail-sessions-toggle"]`, { hittableFor: 20000 });
      await c.sleep(900);
      const after = await c.probe(PROBE_CHAT);
      return expect(/会话不存在|加载失败/.test(text) && overlay(after.sessions), `显示「${text.slice(0, 24)}…」，会话抽屉可打开（${shot0}）`, `错误提示${/会话不存在|加载失败/.test(text) ? '有' : '无'}（聊天区文字：${text.slice(0, 60)}）；会话抽屉${after.sessions ? '可打开' : '打不开'}（${shot0}）`);
    });
  } finally {
    await cdp.close();
  }
}

// ---------------------------------------------------------------------------
// TC-MS-06 知识库详情页
// ---------------------------------------------------------------------------
async function group06() {
  const cdp = await Cdp.connect(BASE);
  const c = makeCtx(cdp);
  const DETAIL = '/dataset/files/e2e-shell-kb-1';
  const TABS = '[data-testid$="-mobile-tabs"]';
  try {
    await c.viewport(390, 844);
    await openPage(cdp, `${ORIGIN}/?auth=e2e-shell`, { settle: 3000 });
    await c.go(DETAIL, 4000);
    await check('TC-MS-06', '01', '390px：名称加页签条，5 个页签带文字，内容区从页签条下方贴左开始', async () => {
      const ds = await c.probe(PROBE_DATASET);
      const shot = await c.shot('TC-MS-06-01-dataset-tabs');
      // 壳的结论只看位置:内容区不再被 256px 侧栏挤到右边。
      // 内容自身的固定宽度(880px 等)属阶段二,这里如实报出但不判失败。
      const underTabs = Boolean(ds.tabs && ds.content && ds.content.y >= ds.tabs.y + ds.tabs.h - 1);
      const flushLeft = Boolean(ds.content && ds.content.x <= 12);
      const overflow = Boolean(ds.content && ds.content.w > ds.vw);
      const width = `内容区 x=${ds.content?.x}、宽 ${ds.content?.w}px${overflow ? `（超出视口 ${ds.vw}px：页面内固定宽度，属阶段二）` : ''}`;
      return expect(ds.tabs?.items.length === 5 && ds.tabs.allHaveText && !ds.aside && underTabs && flushLeft, `5 个页签：${ds.tabs?.items.map((i) => i.text).join('、')}；${width}（${shot}）`, `页签 ${ds.tabs?.items.length ?? 0} 个；侧栏${ds.aside ? ` ${ds.aside.w}px` : '无'}；内容区${underTabs ? '在页签条下方' : '没有排到页签条下方'}、${flushLeft ? '贴左' : '没有贴左'}；${width}（${shot}）`);
    });
    await check('TC-MS-06', '02', '点「检索测试」页签：跳转并高亮', async () => {
      await pressMatch(cdp, c, `${TABS} button, ${TABS} a`, /检索/);
      const where = await c.path();
      const ds = await c.probe(PROBE_DATASET);
      const active = await cdp.eval(`document.querySelector(${JSON.stringify(TABS)} + ' [aria-current="page"]')?.textContent.trim() ?? null`, { awaitPromise: false });
      const shot = await c.shot('TC-MS-06-02-testing-tab');
      return expect(/\/dataset\/retrieval\//.test(where) && /检索/.test(active ?? ''), `跳到 ${where}，高亮「${active}」（${shot}）`, `跳到 ${where}，高亮「${active}」，页签 ${ds.tabs?.items.length ?? 0} 个（${shot}）`);
    });
    await c.viewport(768, 1000);
    await c.go(DETAIL, 3500);
    await check('TC-MS-06', '03', '768px：左侧栏 256px 带文字', async () => {
      const ds = await c.probe(PROBE_DATASET);
      return expect(ds.aside?.w === 256 && ds.aside.withText >= 5 && !ds.tabs, `侧栏 ${ds.aside?.w}px（${ds.aside?.withText} 项带文字）`, `侧栏 ${ds.aside?.w ?? '无'}px；页签条${ds.tabs ? '仍显示' : '无'}`);
    });
  } finally {
    await cdp.close();
  }
}

// ---------------------------------------------------------------------------
// TC-MS-07 桌面像素回归（需要改动前构建）
// ---------------------------------------------------------------------------
const REGRESSION_PAGES = [
  ['home', '/'],
  ['tasks', '/tasks'],
  ['knowledge', '/knowledge/dataset'],
  ['dev', '/dev'],
  ['portal', '/uid/dashboard'],
  ['user-setting', '/user-setting/profile'],
  ['chat', '/chat/e2e-shell-s-1'],
  ['dataset', '/dataset/files/e2e-shell-kb-1'],
];

/**
 * 截图前禁用动画、过渡与输入光标闪烁:内容里的动画帧(任务卡片上的小图标等)
 * 否则会成为两次截图之间的噪声,阈值就没法收紧。
 */
const FREEZE_STYLE =
  '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}';

/**
 * 侧栏几何指纹:侧栏本身与其中的头部、底部、导航、链接、按钮的位置尺寸(取整到像素)。
 * 像素占比放得过「很小但不该动」的变化,几何指纹不会:差 1px 都算变。
 */
const PROBE_ASIDES = `JSON.stringify((() => {
  const shown = (el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
  const box = (el) => { const b = el.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)].join(':'); };
  return [...document.querySelectorAll('main aside')].filter(shown).map((aside) => ({
    box: box(aside),
    parts: [...aside.querySelectorAll('header, footer, nav, a, button')].filter(shown).map((el) => el.tagName.toLowerCase() + '@' + box(el)),
  }));
})())`;

/** 顶栏以下允许的变化占比。禁用动画后未改动的页面应为 0;「登出」按钮挪位那次是 0.036% */
const PIXEL_THRESHOLD = 0.02;

/**
 * 比对两份侧栏指纹。位置尺寸有差异才算变化(moved);
 * 只是元素类型不同(如导航项由按钮改成链接)单独计数(retagged),不判失败。
 */
function compareAsides(before = [], after = []) {
  const moved = [];
  let retagged = 0;
  const count = Math.max(before.length, after.length);
  for (let i = 0; i < count; i += 1) {
    const boxBefore = before[i]?.box ?? '无';
    const boxAfter = after[i]?.box ?? '无';
    const partsBefore = before[i]?.parts ?? [];
    const partsAfter = after[i]?.parts ?? [];
    if (boxBefore !== boxAfter) moved.push(`侧栏 ${boxBefore} → ${boxAfter}`);
    if (partsBefore.length !== partsAfter.length) {
      moved.push(`侧栏内元素数 ${partsBefore.length} → ${partsAfter.length}`);
    }
    for (let j = 0; j < Math.min(partsBefore.length, partsAfter.length); j += 1) {
      const [tagBefore, boxPartBefore] = partsBefore[j].split('@');
      const [tagAfter, boxPartAfter] = partsAfter[j].split('@');
      if (boxPartBefore !== boxPartAfter) {
        moved.push(`${tagAfter} ${boxPartBefore ?? ''} → ${boxPartAfter ?? ''}`);
        if (moved.length >= 6) break;
      } else if (tagBefore !== tagAfter) {
        retagged += 1;
      }
    }
  }
  return { moved, retagged };
}

async function capture(origin, route) {
  const cdp = await Cdp.connect(BASE);
  try {
    await setViewport(cdp, 1440, 900, { mobile: false, dpr: 1 });
    await openPage(cdp, `${origin}/?auth=e2e-shell`, { settle: 2500 });
    await cdp.send('Page.navigate', { url: `${origin}${route}` });
    await cdp.waitFor(`document.readyState === 'complete'`, { timeout: 20000 });
    await cdp.waitFor(`document.querySelectorAll('#root *').length > 30`, { timeout: 20000 });
    await sleep(4500);
    await cdp.eval(`(() => { const style = document.createElement('style'); style.textContent = ${JSON.stringify(FREEZE_STYLE)}; document.head.appendChild(style); return true; })()`, { awaitPromise: false });
    await sleep(400);
    const buffer = await screenshot(cdp);
    // 顶栏几何:整条顶栏是决策③(搜索框收成图标)的预期变化区域,像素不比对,改比几何
    const chrome = await json(
      cdp,
      `JSON.stringify((() => {
        const rectOf = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, bottom: b.bottom }; };
        const header = document.querySelector('[data-testid="auth-status"]')?.parentElement ?? null;
        return { header: rectOf(header), nav: rectOf(header?.querySelector('nav') ?? null) };
      })())`,
    );
    const asides = await json(cdp, PROBE_ASIDES);
    return { png: decodePng(buffer), chrome, asides, buffer };
  } finally {
    await cdp.close();
  }
}

async function group07() {
  if (!BASE_DIST) return;
  const baselineServer = await startStubServer({ dist: BASE_DIST });
  try {
    for (const [name, route] of REGRESSION_PAGES) {
      await check('TC-MS-07', name, `1440px 桌面回归：${name}（${route}）`, async () => {
        const before = await capture(baselineServer.origin, route);
        const after = await capture(ORIGIN, route);
        // 顶栏整条不参与像素比对(搜索框收成图标后,右侧操作区变窄约 220px,
        // 一级导航随之回到正中),外扩 6px;顶栏以下必须一致
        const pad = 6;
        const bandBottom = Math.max(before.chrome.header?.bottom ?? 0, after.chrome.header?.bottom ?? 0);
        const excludeRect = { x: 0, y: 0, w: after.png.width, h: Math.ceil(bandBottom) + pad };
        const diff = pixelDiff(before.png, after.png, { excludeRect, clusterCell: 40 });
        const all = pixelDiff(before.png, after.png);
        // 顶栏自身的约束改为几何:位置与高度不变、导航尺寸不变、导航居中
        const near = (a, b, tolerance = 1) => Boolean(a && b) && Object.keys(a).every((k) => Math.abs(a[k] - b[k]) <= tolerance);
        const { header: headerBefore, nav: navBefore } = before.chrome;
        const { header: headerAfter, nav: navAfter } = after.chrome;
        const headerSame = near(headerBefore, headerAfter);
        const navSizeSame = near({ w: navBefore?.w ?? 0, h: navBefore?.h ?? 0 }, { w: navAfter?.w ?? 0, h: navAfter?.h ?? 0 });
        const navOffset = headerAfter && navAfter ? Math.round(navAfter.x + navAfter.w / 2 - (headerAfter.x + headerAfter.w / 2)) : null;
        const navCentered = navOffset !== null && Math.abs(navOffset) <= 2;
        const { moved, retagged } = compareAsides(before.asides, after.asides);
        const size = (r) => (r ? `${Math.round(r.w)}×${Math.round(r.h)}` : '无');
        const asideTotal = after.asides.reduce((n, a) => n + a.parts.length, 0);
        const geometry = [
          `顶栏${headerSame ? '几何一致' : `几何变化（前 ${size(headerBefore)}，后 ${size(headerAfter)}）`}`,
          `导航${navSizeSame ? `${size(navAfter)} 不变` : `尺寸变化（前 ${size(navBefore)}，后 ${size(navAfter)}）`}、偏离居中 ${navOffset}px`,
          moved.length
            ? `侧栏几何变化 ${moved.length} 处：${moved.join('，')}`
            : `侧栏几何一致（${asideTotal} 个元素${retagged ? `，其中 ${retagged} 个由按钮改为链接，位置尺寸不变` : ''}）`,
        ].join('；');
        const clusters = diff.pctAny > 0 ? `；差异集中在 ${diff.topClusters.slice(0, 4).join(' ')}` : '';
        const file = path.join(SHOTS, `TC-MS-07-${name}-after.png`);
        fs.mkdirSync(SHOTS, { recursive: true });
        fs.writeFileSync(file, after.buffer);
        fs.writeFileSync(path.join(SHOTS, `TC-MS-07-${name}-before.png`), before.buffer);
        return expect(
          diff.pctAny <= PIXEL_THRESHOLD && headerSame && navSizeSame && navCentered && !moved.length,
          `顶栏以下变化 ${diff.pctAny}%（全图 ${all.pctAny}%）；${geometry}${clusters}`,
          `顶栏以下变化 ${diff.pctAny}%（阈值 ${PIXEL_THRESHOLD}%，全图 ${all.pctAny}%）；${geometry}${clusters}`,
        );
      });
    }
  } finally {
    await baselineServer.close();
  }
}

// ---------------------------------------------------------------------------
// TC-MS-08 静态门禁与产物反查
// ---------------------------------------------------------------------------
const listFiles = (dir, ext) =>
  fs
    .readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((d) => d.isFile() && d.name.endsWith(ext))
    .map((d) => path.join(d.parentPath ?? d.path, d.name));

async function group08() {
  await check('TC-MS-08', '01', '构建产物 index.html 含 viewport-fit=cover', async () => {
    const html = server.read('index.html');
    return expect(/viewport-fit=cover/.test(html), 'viewport 含 viewport-fit=cover', 'viewport 缺 viewport-fit=cover');
  });
  await check('TC-MS-08', '02', '产物反查：含菜单抽屉与页签条的新串', async () => {
    // 入口与分包分别在 entry/js、chunk/js,样式在 assets:整个产物目录里找
    const assets = listFiles(DIST, '.js');
    const hits = { 'app-menu-button': false, '-mobile-tabs': false };
    for (const file of assets) {
      const text = fs.readFileSync(file, 'utf8');
      for (const key of Object.keys(hits)) if (text.includes(key)) hits[key] = true;
    }
    const missing = Object.entries(hits).filter(([, ok]) => !ok).map(([k]) => k);
    return expect(!missing.length, `主包含 ${Object.keys(hits).join('、')}`, `产物缺少：${missing.join('、')}`);
  });
  await check('TC-MS-08', '03', '锁定目录 src/components/ui 无改动', async () => {
    const out = execSync(`git diff --stat ${BASELINE_COMMIT} -- src/components/ui`, { encoding: 'utf8', cwd: REPO_ROOT }).trim();
    return expect(!out, '无改动', out.slice(0, 200) || '无改动');
  });
  if (WITH_GATES) {
    await check('TC-MS-08', '04', 'jest：壳层相关套件', async () => {
      const out = execSync(
        'CI=1 npx jest --silent --forceExit src/layouts src/pages/next-chats/chat src/pages/dataset 2>&1 | tail -40',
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
  }
}
// ---------------------------------------------------------------------------
// TC-MS-09 键盘操作（窄窗口、无触摸模拟）
// ---------------------------------------------------------------------------
async function group09() {
  const cdp = await Cdp.connect(BASE);
  const c = makeCtx(cdp);
  const focusIs = (testId) =>
    cdp.eval(`document.activeElement?.getAttribute('data-testid') === ${JSON.stringify(testId)}`, { awaitPromise: false });
  try {
    await c.viewport(390, 844, { mobile: false });
    await openPage(cdp, `${ORIGIN}/?auth=e2e-shell`, { settle: 3000 });
    await check('TC-MS-09', '01', 'Tab 到菜单按钮后回车打开抽屉', async () => {
      let reached = false;
      for (let i = 0; i < 6 && !reached; i += 1) {
        await pressKey(cdp, 'Tab', 9, 'Tab');
        await sleep(150);
        reached = await focusIs('app-menu-button');
      }
      if (!reached) return expect(false, '', '按 6 次 Tab 未到达菜单按钮');
      await pressKey(cdp, 'Enter', 13, 'Enter');
      const opened = await c.wait(`[...document.querySelectorAll('[role="dialog"]')].some((d) => d.getBoundingClientRect().width > 0)`, 4000);
      return expect(opened, '回车后抽屉打开', '回车后抽屉未打开');
    });
    await check('TC-MS-09', '02', 'Esc 关闭后焦点回到菜单按钮', async () => {
      const isOpen = await cdp.eval(`[...document.querySelectorAll('[role="dialog"]')].some((d) => d.getBoundingClientRect().width > 0)`, { awaitPromise: false });
      if (!isOpen) return expect(false, '', '抽屉未打开（上一项失败）');
      await pressKey(cdp, 'Escape', 27, 'Escape');
      await c.sleep(900);
      const closed = !(await c.dialogs()).length;
      const focused = await focusIs('app-menu-button');
      return expect(closed && focused, '抽屉关闭，焦点回到菜单按钮', `抽屉${closed ? '已关闭' : '仍打开'}；焦点${focused ? '已回到' : '不在'}菜单按钮`);
    });
    await c.go('/uid');
    await check('TC-MS-09', '03', '二级菜单按钮：回车打开、Esc 关闭并回焦', async () => {
      const exists = await cdp.eval(`Boolean(document.querySelector('[data-testid="portal-mobile-menu-button"]'))`, { awaitPromise: false });
      if (!exists) return expect(false, '', '没有二级菜单按钮');
      await cdp.eval(`document.querySelector('[data-testid="portal-mobile-menu-button"]').focus()`, { awaitPromise: false });
      await pressKey(cdp, 'Enter', 13, 'Enter');
      const opened = await c.wait(`[...document.querySelectorAll('[role="dialog"]')].some((d) => d.getBoundingClientRect().width > 0)`, 4000);
      await pressKey(cdp, 'Escape', 27, 'Escape');
      await c.sleep(900);
      const closed = !(await c.dialogs()).length;
      const focused = await focusIs('portal-mobile-menu-button');
      return expect(opened && closed && focused, '打开、关闭、回焦均正常', `打开${opened ? '成功' : '失败'}；关闭${closed ? '成功' : '失败'}；回焦${focused ? '成功' : '失败'}`);
    });
  } finally {
    await cdp.close();
  }
}

// ---------------------------------------------------------------------------
// 执行与落盘
// ---------------------------------------------------------------------------

const RUN_ORDER = [group01, group02, group03, group04, group05, group06, group07, group08, group09];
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
    dist: DIST,
    baselineDist: BASE_DIST,
    at: new Date().toISOString(),
    pass: results.filter((r) => r.pass).length,
    fail: results.filter((r) => !r.pass).length,
    total: results.length,
  };
  fs.writeFileSync(
    path.join(RESULTS_DIR, 'results.json'),
    JSON.stringify({ summary, results }, null, 2),
  );
  const byGroup = new Map();
  for (const r of results) {
    if (!byGroup.has(r.group)) byGroup.set(r.group, []);
    byGroup.get(r.group).push(r);
  }
  const md = [
    `# mobile-shell 执行结果 · ${LABEL}`,
    '',
    `> 构建：\`${DIST}\`${BASE_DIST ? ` · 改动前：\`${BASE_DIST}\`` : ''} · ${summary.at}`,
    `> 合计 **PASS ${summary.pass} / FAIL ${summary.fail}**`,
    '',
    '| 用例 | 验证点 | 结果 | 说明 |',
    '|---|---|---|---|',
  ];
  for (const [group, rows] of byGroup) {
    for (const r of rows) {
      md.push(`| ${r.id} | ${r.title} | ${r.pass ? 'PASS' : 'FAIL'} | ${String(r.detail).replace(/\|/g, '\\|').replace(/\n/g, ' ')} |`);
    }
  }
  if (!BASE_DIST) {
    md.push('', 'TC-MS-07（桌面像素回归）需要 `--baseline-dist <改动前构建>`，本次未执行。');
  }
  fs.writeFileSync(path.join(RESULTS_DIR, 'results.md'), md.join('\n') + '\n');
  console.log(`\nPASS ${summary.pass} / FAIL ${summary.fail} -> ${RESULTS_DIR}`);
} finally {
  // 落盘环节抛错也要放掉端口
  await server.close();
}
