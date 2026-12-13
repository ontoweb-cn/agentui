#!/usr/bin/env node
/**
 * 皮肤切换效果 e2e 执行器（用例 TC-SE-01 … TC-SE-07）
 *
 * 用法（仓库根目录执行；先启动带远程调试端口的无头 Chrome）：
 *   node tests/e2e-tests/fixtures/skin-effect/run.mjs \
 *     --dist .tmp/dist-baseline --label baseline [--static]
 *
 *   --dist   构建产物目录（由内置桩服务托管）
 *   --label  结果目录名：tests/e2e-tests/results/skin-effect/<label>/
 *   --cdp    DevTools http 端点；缺省取环境变量 CDP_HTTP 或 http://127.0.0.1:9333
 *   --only   只跑指定用例（逗号分隔）
 *   --shots  截图目录；缺省 .tmp/skin-effect-shots/<label>（不入库，报告只引用关键图）
 *   --static 额外执行 TC-SE-07（仓库门禁脚本 + 产物反查），耗时较长
 *
 * 退出码：0 全部 PASS / 1 有 FAIL 或 BLOCKED。
 * R1：外观的设置一律通过真实界面（点击入口、卡片、档位）；读 DOM、计算样式、
 *     截图属诊断性只读；首帧记录器与「禁用本地存储」仅用于取证和错误路径构造。
 * R3/R5：不产生业务数据；只用浏览器本地存储保存外观，结束时恢复实例默认外观。
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  Cdp,
  centerOf,
  closePanel,
  composite,
  decodePng,
  deltaE,
  mouseClick,
  mouseMove,
  openPage,
  openPanel,
  parkMouse,
  parseColor,
  pixelDiff,
  pressKey,
  readAppearance,
  screenshot,
  setAppearance,
  setViewport,
  skinCard,
  sleep,
  startStubServer,
  tokenChanged,
  TRIGGER,
} from './lib.mjs';

// ---------------------------------------------------------------------------
// 参数与路径
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../../..');
const DIST = path.resolve(ROOT, option('--dist', 'dist'));
const LABEL = option('--label', 'run');
const CDP_HTTP =
  option('--cdp', process.env.CDP_HTTP) || 'http://127.0.0.1:9333';
const ONLY = option('--only', '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const RESULTS_DIR = path.join(
  ROOT,
  'tests/e2e-tests/results/skin-effect',
  LABEL,
);
const SHOTS_DIR = path.resolve(
  ROOT,
  option('--shots', path.join('.tmp/skin-effect-shots', LABEL)),
);
fs.mkdirSync(RESULTS_DIR, { recursive: true });
fs.mkdirSync(SHOTS_DIR, { recursive: true });
const show = (file) => path.relative(ROOT, file);

const SKINS = ['Default', 'Ocean', 'Graphite', 'TGC'];
const MODES = ['light', 'dark'];
const PAGES = {
  home: '/',
  settings: '/user-setting/model',
};

/**
 * 设计目标：每套非默认皮肤相对 Default 的最小色差（同一明暗下的 ΔE76）。
 * Ocean / Graphite 为自定色板；TGC 取自设计包，浅色「纸感底」与白底天然接近
 * （ΔE 2.6），只要求侧栏面色可辨（次级纸感 ΔE 6.1）与强调色不同；
 * 深色「深翠底」则可要求明显差异。
 */
const TARGETS = {
  Ocean: {
    nav: 10,
    base: { light: 5, dark: 8 },
    accent: 25,
    pixelNoticeable: { light: 10, dark: 10 },
  },
  Graphite: {
    nav: 10,
    base: { light: 5, dark: 5 },
    accent: 25,
    pixelNoticeable: { light: 10, dark: 10 },
  },
  TGC: {
    nav: { light: 4, dark: 8 },
    base: { light: 2.3, dark: 8 },
    accent: 10,
    // 浅色与 Default 同为「绿 + 近白底」，不做整页像素要求
    pixelNoticeable: { light: 0, dark: 30 },
  },
};
const NAME_OF = { ocean: 'Ocean', graphite: 'Graphite', tgc: 'TGC' };
const pickByMode = (value, mode) =>
  typeof value === 'number' ? value : value[mode];

/**
 * 必须跟随皮肤的颜色 token（审计附录 B 里属于「中性面色 / 次要文字 / 描边 /
 * 强调淡底」的在用 token）。状态色、图表色、团队色按设计不随皮肤，不在其列。
 */
const MUST_FOLLOW = [
  '--bg-nav',
  '--bg-input',
  '--background',
  '--muted-foreground',
  '--popover-foreground',
  '--accent-foreground',
  '--input',
  '--sidebar-border',
  '--sidebar-ring',
  '--ring',
  '--text-title',
  '--text-sub-title',
  '--text-primary-inverse',
  '--text-secondary-inverse',
  '--text-sub-title-invert',
  '--text-title-invert',
  '--input-border',
  '--background-header-bar',
  '--background-card',
  '--background-highlight',
  '--bg-title',
  '--bg-accent',
  '--sidebar-accent',
  '--sidebar-accent-foreground',
  '--trae-grey',
  '--trae-grey-2',
  '--trae-ink',
  '--trae-line',
  '--trae-line-strong',
  '--trae-green-dim',
  '--trae-on-accent',
];
// 不在清单里、但不是遗漏的 token:
//   --trae-surface、--bg-component、--popover   浅色下各皮肤的卡片与浮层都是白色
//   (白卡片落在着色的页面底上,卡片自己不变色)
const PROBED = [...MUST_FOLLOW, '--bg-base', '--accent-primary'];

/** 解析 token 取值：#hex / rgb() / "R G B" / "H S% L%" / transparent */
function parseToken(raw) {
  const value = String(raw ?? '').trim();
  if (!value || value === 'transparent') return [0, 0, 0, 0];
  let m = value.match(/^#([0-9a-f]{3,8})$/i);
  if (m) {
    let body = m[1];
    if (body.length <= 4) {
      body = body
        .split('')
        .map((c) => c + c)
        .join('');
    }
    return [
      parseInt(body.slice(0, 2), 16),
      parseInt(body.slice(2, 4), 16),
      parseInt(body.slice(4, 6), 16),
      body.length >= 8 ? parseInt(body.slice(6, 8), 16) / 255 : 1,
    ];
  }
  m = value.match(/^rgba?\(([^)]+)\)$/);
  if (m) {
    const p = m[1]
      .split(/[\s,/]+/)
      .filter(Boolean)
      .map(Number);
    return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
  }
  const hsl = value.match(
    /^(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)%\s+(-?\d+(?:\.\d+)?)%$/,
  );
  if (hsl) return hslToRgb(+hsl[1], +hsl[2], +hsl[3]);
  const rgb = value.match(
    /^(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)$/,
  );
  if (rgb) return [+rgb[1], +rgb[2], +rgb[3], 1];
  return null;
}

function hslToRgb(h, s, l) {
  s /= 100;
  l /= 100;
  h = ((h % 360) + 360) % 360;
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0) * 255, f(8) * 255, f(4) * 255, 1];
}

const tokenDelta = (a, b) => {
  const x = parseToken(a);
  const y = parseToken(b);
  if (!x || !y) return null;
  return +deltaE(x, y).toFixed(1);
};

// ---------------------------------------------------------------------------
// 只读诊断
// ---------------------------------------------------------------------------

/** 读取 <html> 上各颜色 token 的计算值 */
const readTokens = (cdp, names) =>
  cdp
    .eval(
      `(() => { const cs = getComputedStyle(document.documentElement);
      return JSON.stringify(Object.fromEntries(${JSON.stringify(names)}.map((n) => [n, cs.getPropertyValue(n).trim()]))); })()`,
      { awaitPromise: false },
    )
    .then(JSON.parse);

/** 页面关键表面的计算色（侧栏、顶栏选中态、卡片、次要文字、描边） */
const readSurfaces = (cdp) =>
  cdp
    .eval(
      `(() => {
      const visible = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
        return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; };
      const area = (el) => { const r = el.getBoundingClientRect(); return r.width * r.height; };
      const pick = (selector, filter) => [...document.querySelectorAll(selector)].filter((el) => visible(el) && (!filter || filter(el))).sort((a, b) => area(b) - area(a))[0] ?? null;
      const bg = (el) => (el ? getComputedStyle(el).backgroundColor : null);
      const color = (el) => (el ? getComputedStyle(el).color : null);
      const sidebar = pick('aside');
      const pill = pick('header nav li[role="presentation"]') ?? pick('header nav a[aria-current="page"]');
      const card = pick('[class*="bg-bg-input"]');
      const secondary = pick('[class*="text-text-secondary"]');
      const muted = pick('[class*="text-muted-foreground"]');
      const bordered = pick('[class*="border-border-button"]', (el) => parseFloat(getComputedStyle(el).borderTopWidth) > 0);
      return JSON.stringify({
        bodyBg: getComputedStyle(document.body).backgroundColor,
        sidebar: bg(sidebar), pill: bg(pill), card: bg(card),
        secondary: color(secondary), muted: color(muted),
        border: bordered ? getComputedStyle(bordered).borderTopColor : null,
      });
    })()`,
      { awaitPromise: false },
    )
    .then(JSON.parse);

/** 两个计算色（可能半透明）在白底上的色差；缺任一返回 null */
const surfaceDelta = (a, b) => {
  // 探针没取到元素时为 null:不能当成「两个透明色相等」而记成 0
  if (a == null || b == null) return null;
  const x = parseColor(a);
  const y = parseColor(b);
  if (!x || !y) return null;
  return +deltaE(
    composite(x, [255, 255, 255]),
    composite(y, [255, 255, 255]),
  ).toFixed(1);
};

/** 首帧记录器（只读）：逐帧记录 <html> 的类、皮肤与 body 背景色变化 */
const BOOT_RECORDER = `window.__skinE2E = { frames: [] };
  (() => { let last = null;
    const tick = () => {
      const html = document.documentElement; const body = document.body;
      let bg = null; try { bg = body ? getComputedStyle(body).backgroundColor : null; } catch (e) {}
      const key = html.className + '|' + (html.getAttribute('data-skin') ?? '') + '|' + bg;
      if (key !== last) { last = key; window.__skinE2E.frames.push({ t: Math.round(performance.now()), cls: html.className, skin: html.getAttribute('data-skin'), bodyBg: bg }); }
      if (performance.now() < 8000) requestAnimationFrame(tick); };
    requestAnimationFrame(tick); })();`;

/** 错误路径构造：让 localStorage 访问抛错（隐私模式 / 站点存储被禁） */
const STORAGE_BLOCKED = `Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new DOMException('localStorage is blocked', 'SecurityError'); } });`;

// ---------------------------------------------------------------------------
// 用例
// ---------------------------------------------------------------------------

const checks = [];
/** 不计入通过与否的现状记录(如应用级既有问题) */
const notes = [];
/** 实例默认外观:浏览器没有历史选择时的取值,由构建的品牌开关决定 */
const instanceDefault = { theme: 'dark', skin: null };
let origin = '';
let shotIndex = 0;

/** 截图落盘，返回相对仓库根的路径 */
async function shot(cdp, caseId, name) {
  const file = `${caseId}-${String(++shotIndex).padStart(2, '0')}-${name}.png`;
  const target = path.join(SHOTS_DIR, file);
  await screenshot(cdp, target);
  return show(target);
}

/** 记一个验证点 */
function check(caseId, id, title, pass, detail) {
  checks.push({
    case: caseId,
    id: `${caseId}-${id}`,
    title,
    status: pass ? 'PASS' : 'FAIL',
    detail: typeof detail === 'string' ? detail : JSON.stringify(detail),
  });
  console.error(`  ${pass ? 'PASS' : 'FAIL'} ${caseId}-${id} ${title}`);
}

/** 从实例默认外观开始：清掉本地外观记忆并重新打开页面 */
async function resetToDefault(cdp, route = PAGES.home) {
  await cdp.eval(
    `(() => { try { localStorage.removeItem('intellect-ui-theme'); localStorage.removeItem('intellect-ui-theme-skin'); } catch (e) {} return true; })()`,
    { awaitPromise: false },
  );
  await openPage(cdp, `${origin}${route}`, { settle: 3000 });
}

async function centerOfOrThrow(cdp, expression) {
  const point = await centerOf(cdp, expression);
  if (!point) throw new Error(`找不到元素：${expression.slice(0, 60)}`);
  return point;
}

const skinNow = (cdp) =>
  cdp.eval(`document.documentElement.getAttribute('data-skin')`, {
    awaitPromise: false,
  });

/** 色点在底色上是否可辨（ΔE ≥ min） */
const dotVisibility = (dot, backdrop, min = 10) => {
  const a = parseColor(dot);
  const b = parseColor(backdrop);
  if (!a || !b) return { pass: false, de: null };
  const de = +deltaE(composite(a, b), b).toFixed(1);
  return { pass: de >= min, de };
};

/** TC-SE-01 入口与面板（桌面） */
async function case01(cdp) {
  await resetToDefault(cdp);
  const state = await readAppearance(cdp);
  check(
    'TC-SE-01',
    '01',
    '顶栏有外观入口，名称为「外观：<皮肤名>」',
    /^(外观|Appearance)[:：]\s*\S+/.test(state.trigger ?? ''),
    `aria-label="${state.trigger}"`,
  );

  const readDot = () =>
    cdp
      .eval(
        `(() => { const dot = (${TRIGGER})?.querySelector('span[aria-hidden="true"]');
        return JSON.stringify({ dot: dot ? getComputedStyle(dot).backgroundColor : null, body: getComputedStyle(document.body).backgroundColor }); })()`,
        { awaitPromise: false },
      )
      .then(JSON.parse);

  for (const mode of MODES) {
    await setAppearance(cdp, { mode, skin: 'TGC' });
    await parkMouse(cdp);
    const { dot, body } = await readDot();
    const visible = dotVisibility(dot, body);
    check(
      'TC-SE-01',
      mode === 'light' ? '02' : '03',
      `${mode === 'light' ? '浅色' : '深色'}模式下入口色点清晰可见（与底色 ΔE ≥ 10）`,
      visible.pass,
      `色点 ${dot} / 底色 ${body} / ΔE ${visible.de}`,
    );
  }

  // 面板：结构 + 焦点落在已选档位 + Esc 后焦点回到入口
  for (const mode of MODES) {
    const tag = mode === 'light' ? '浅色' : '深色';
    await setAppearance(cdp, { mode, skin: 'TGC' });
    await openPanel(cdp);
    await parkMouse(cdp);
    const panel = await cdp
      .eval(
        `(() => { const modes = [...document.querySelectorAll('[role="group"] button')];
        const cards = [...document.querySelectorAll('[role="radio"]')];
        const active = document.activeElement;
        return JSON.stringify({
          modes: modes.length, cards: cards.length,
          pressed: modes.findIndex((b) => b.getAttribute('aria-pressed') === 'true'),
          focusedIsMode: modes.includes(active),
          focusedIndex: modes.indexOf(active),
          checked: cards.filter((c) => c.getAttribute('aria-checked') === 'true').map((c) => c.getAttribute('aria-label')),
        }); })()`,
        { awaitPromise: false },
      )
      .then(JSON.parse);
    const file = await shot(cdp, 'TC-SE-01', `panel-${mode}`);
    check(
      'TC-SE-01',
      mode === 'light' ? '04' : '05',
      `${tag}面板：三档明暗 + 四套皮肤，焦点落在已选档位`,
      panel.modes === 3 &&
        panel.cards === SKINS.length &&
        panel.focusedIsMode &&
        panel.focusedIndex === panel.pressed,
      `档位 ${panel.modes} / 卡片 ${panel.cards} / 已选档位下标 ${panel.pressed} / 焦点所在档位下标 ${panel.focusedIsMode ? panel.focusedIndex : '不在档位上'} / 选中卡片 ${JSON.stringify(panel.checked)} / 截图 ${file}`,
    );
    await closePanel(cdp);
    const focusBack = await cdp.eval(
      `document.activeElement === (${TRIGGER})`,
      {
        awaitPromise: false,
      },
    );
    check(
      'TC-SE-01',
      mode === 'light' ? '06' : '07',
      `${tag}面板按 Esc 关闭后焦点回到入口按钮`,
      focusBack,
      `activeElement 是否为入口：${focusBack}`,
    );
  }
}

/** TC-SE-02 换肤可辨 */
async function case02(cdp) {
  const data = {};
  for (const mode of MODES) {
    data[mode] = {};
    for (const skin of SKINS) {
      const id = skin.toLowerCase();
      data[mode][id] = {};
      for (const [page, route] of Object.entries(PAGES)) {
        await resetToDefault(cdp, route);
        await setAppearance(cdp, { mode, skin });
        await parkMouse(cdp);
        await sleep(400);
        const png = decodePng(
          await screenshot(
            cdp,
            path.join(SHOTS_DIR, `TC-SE-02-${page}-${mode}-${id}.png`),
          ),
        );
        data[mode][id][page] = {
          surfaces: await readSurfaces(cdp),
          tokens: await readTokens(cdp, PROBED),
          png,
        };
      }
    }
  }

  const summary = {};
  for (const mode of MODES) {
    const base = data[mode].default;
    for (const skin of ['ocean', 'graphite', 'tgc']) {
      const target = TARGETS[NAME_OF[skin]];
      const cur = data[mode][skin];
      const fails = [];
      const metrics = {};

      // 1) 关键表面
      const home = cur.home.surfaces;
      const baseHome = base.home.surfaces;
      metrics.sidebarDE = surfaceDelta(home.sidebar, baseHome.sidebar);
      if (home.sidebar == null) fails.push('首页未找到侧栏');
      else if (metrics.sidebarDE < pickByMode(target.nav, mode)) {
        fails.push(
          `侧栏面色 ΔE ${metrics.sidebarDE} < ${pickByMode(target.nav, mode)}`,
        );
      }
      metrics.pillDE = surfaceDelta(home.pill, baseHome.pill);
      if (home.pill == null) fails.push('首页未找到顶栏选中态');
      else if (metrics.pillDE < 10)
        fails.push(`顶栏选中态底色 ΔE ${metrics.pillDE} < 10`);
      metrics.baseDE = surfaceDelta(home.bodyBg, baseHome.bodyBg);
      if (metrics.baseDE < target.base[mode]) {
        fails.push(`页面底色 ΔE ${metrics.baseDE} < ${target.base[mode]}`);
      }
      metrics.accentDE = tokenDelta(
        cur.home.tokens['--accent-primary'],
        base.home.tokens['--accent-primary'],
      );
      if (metrics.accentDE < target.accent)
        fails.push(`强调色 ΔE ${metrics.accentDE} < ${target.accent}`);
      for (const page of Object.keys(PAGES)) {
        const card = cur[page].surfaces.card;
        if (card) {
          if (mode === 'light') {
            // 浅色皮肤的白卡片落在着色的页面底上:卡片本身仍是白色,
            // 要求的是「卡片与页面底形成层次」,而不是卡片自己变色
            metrics[`${page}CardDE`] = surfaceDelta(
              card,
              cur[page].surfaces.bodyBg,
            );
            if (metrics[`${page}CardDE`] < 2.3) {
              fails.push(
                `${page} 卡片/输入框面色与页面底分不出层次（ΔE ${metrics[`${page}CardDE`]}）`,
              );
            }
          } else {
            metrics[`${page}CardDE`] = surfaceDelta(
              card,
              base[page].surfaces.card,
            );
            if (metrics[`${page}CardDE`] < 2.3) {
              fails.push(
                `${page} 卡片/输入框面色未跟随（ΔE ${metrics[`${page}CardDE`]}）`,
              );
            }
          }
        }
        // 次要文字:页面实际用的是 text-text-secondary(必须存在并跟随);
        // text-muted-foreground 主要出现在下拉、弹窗、表单里,取样页面上不一定有,有才判
        const secondary = cur[page].surfaces.secondary;
        metrics[`${page}SecondaryDE`] = surfaceDelta(
          secondary,
          base[page].surfaces.secondary,
        );
        if (!secondary) {
          fails.push(`${page} 未找到次要文字(text-text-secondary),无法判定`);
        } else if (metrics[`${page}SecondaryDE`] < 2.3) {
          fails.push(
            `${page} 次要文字(text-text-secondary)未跟随（ΔE ${metrics[`${page}SecondaryDE`]}）`,
          );
        }
        metrics[`${page}MutedDE`] = surfaceDelta(
          cur[page].surfaces.muted,
          base[page].surfaces.muted,
        );
        if (cur[page].surfaces.muted && metrics[`${page}MutedDE`] < 2.3) {
          fails.push(
            `${page} 次要文字(text-muted-foreground)未跟随（ΔE ${metrics[`${page}MutedDE`]}）`,
          );
        }
      }

      // 2) token 覆盖
      const stale = MUST_FOLLOW.filter((name) => {
        const a = parseToken(cur.home.tokens[name]);
        const b = parseToken(base.home.tokens[name]);
        return !tokenChanged(a, b);
      });
      if (stale.length) fails.push(`未跟随的 token：${stale.join(' ')}`);

      // 3) 像素差异
      for (const page of Object.keys(PAGES)) {
        const diff = pixelDiff(base[page].png, cur[page].png);
        metrics[`${page}Pixel`] = diff;
        if (diff.pctNoticeable < target.pixelNoticeable[mode]) {
          fails.push(
            `${page} 明显变化像素 ${diff.pctNoticeable}% < ${target.pixelNoticeable[mode]}%`,
          );
        }
      }

      summary[`${mode}-${skin}`] = { metrics, stale };
      check(
        'TC-SE-02',
        `${mode === 'light' ? '1' : '2'}${['ocean', 'graphite', 'tgc'].indexOf(skin) + 1}`,
        `${mode === 'light' ? '浅色' : '深色'}切到 ${skin}：面色/文字/描边跟随，整页差异达到设计目标`,
        fails.length === 0,
        fails.length
          ? fails.join('；')
          : Object.entries(metrics)
              .map(
                ([k, v]) =>
                  `${k}=${v === null ? '无' : typeof v === 'object' ? `${v.pctNoticeable}%/${v.pctAny}%` : v}`,
              )
              .join(' '),
      );
    }
  }

  fs.writeFileSync(
    path.join(RESULTS_DIR, 'TC-SE-02-data.json'),
    JSON.stringify(
      {
        note: '相对 Default 的 ΔE76：sidebar=侧栏面色，pill=顶栏选中态底色，base=页面底色，accent=强调色 token，Card/Muted=最大卡片面色/次要文字，Pixel=明显变化(ΔE≥10)%/任意变化(ΔE≥2.3)%；tokens 为 <html> 上的计算值',
        summary,
        tokens: Object.fromEntries(
          Object.entries(data).map(([mode, skins]) => [
            mode,
            Object.fromEntries(
              Object.entries(skins).map(([skin, pages]) => [
                skin,
                pages.home.tokens,
              ]),
            ),
          ]),
        ),
      },
      null,
      1,
    ),
  );
}

/** TC-SE-03 悬停预览 */
async function case03(cdp) {
  await resetToDefault(cdp);
  await setAppearance(cdp, { mode: 'dark', skin: 'TGC' });
  await openPanel(cdp);
  const hover = async (name) => {
    const point = await centerOfOrThrow(cdp, skinCard(name));
    await mouseMove(cdp, point.x, point.y);
    await sleep(350);
  };
  const statusNow = () =>
    cdp.eval(
      `(document.querySelector('[role="status"]')?.textContent ?? '').replace(/\\s+/g, ' ')`,
      { awaitPromise: false },
    );

  await hover('Ocean');
  const s1 = await readAppearance(cdp);
  const st1 = await statusNow();
  const f1 = await shot(cdp, 'TC-SE-03', 'hover-ocean');
  check(
    'TC-SE-03',
    '01',
    '悬停 Ocean：整页切到 Ocean，状态栏提示预览中，不写入记忆',
    s1.skin === 'ocean' &&
      /预览中|Previewing/.test(st1) &&
      /Ocean/.test(st1) &&
      s1.storedSkin === 'tgc',
    `data-skin=${s1.skin} / 状态栏「${st1}」/ 记忆=${s1.storedSkin} / 截图 ${f1}`,
  );

  await hover('Graphite');
  const s2 = await skinNow(cdp);
  await hover('Default');
  const s3 = await skinNow(cdp);
  check(
    'TC-SE-03',
    '02',
    '依次悬停 Graphite、Default：预览跟随，预览默认皮肤时不带 data-skin 属性',
    s2 === 'graphite' && s3 === null,
    `Graphite→${s2} / Default→${s3}`,
  );

  await parkMouse(cdp);
  await cdp.waitFor(
    `document.documentElement.getAttribute('data-skin') === 'tgc'`,
    {
      timeout: 2000,
    },
  );
  const s4 = await readAppearance(cdp);
  const st4 = await statusNow();
  check(
    'TC-SE-03',
    '03',
    '移出卡片：回到已提交的 TGC，状态栏回到操作提示',
    s4.skin === 'tgc' && !/预览中|Previewing/.test(st4),
    `data-skin=${s4.skin} / 状态栏「${st4}」`,
  );

  // 快速划过：最后一次悬停胜出，不残留中间态
  const ocean = await centerOfOrThrow(cdp, skinCard('Ocean'));
  const tgc = await centerOfOrThrow(cdp, skinCard('TGC'));
  await mouseMove(cdp, ocean.x, ocean.y);
  await mouseMove(cdp, tgc.x, tgc.y);
  await sleep(400);
  const s5 = await skinNow(cdp);
  check(
    'TC-SE-03',
    '04',
    '快速划过两张卡片：停在最后悬停的皮肤上',
    s5 === 'tgc',
    `data-skin=${s5}`,
  );

  await parkMouse(cdp);
  await closePanel(cdp);
  const s6 = await readAppearance(cdp);
  check(
    'TC-SE-03',
    '05',
    '关闭面板：仍是已提交的 TGC',
    s6.skin === 'tgc' && s6.storedSkin === 'tgc',
    `data-skin=${s6.skin} / 记忆=${s6.storedSkin}`,
  );
}

const readBoot = (cdp) =>
  cdp
    .eval(`JSON.stringify(window.__skinE2E?.frames ?? [])`, {
      awaitPromise: false,
    })
    .then(JSON.parse);

const isPainted = (frame) =>
  Boolean(frame.bodyBg) &&
  frame.bodyBg !== 'rgba(0, 0, 0, 0)' &&
  frame.bodyBg !== 'transparent';
const luminance = (css) => {
  const [r, g, b] = parseColor(css) ?? [0, 0, 0];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const describe = (frame) =>
  frame
    ? `{class="${frame.cls}", data-skin=${frame.skin}, body=${frame.bodyBg}, t=${frame.t}ms}`
    : '无';

/** TC-SE-04 持久化、首屏、多标签页、存储异常 */
async function case04(cdp) {
  // 01 持久化
  await resetToDefault(cdp);
  await setAppearance(cdp, { mode: 'light', skin: 'Ocean' });
  await openPage(cdp, `${origin}${PAGES.home}`, { settle: 3000 });
  const s1 = await readAppearance(cdp);
  check(
    'TC-SE-04',
    '01',
    '刷新后保持已选的浅色 + Ocean',
    s1.skin === 'ocean' &&
      /\blight\b/.test(s1.cls) &&
      s1.storedSkin === 'ocean',
    `data-skin=${s1.skin} / class="${s1.cls}" / 记忆=${s1.storedSkin}`,
  );

  // 02/03 首屏一致（浅色 + Ocean、深色 + Graphite）
  const recorder = await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
    source: BOOT_RECORDER,
  });
  try {
    for (const [mode, skin] of [
      ['light', 'Ocean'],
      ['dark', 'Graphite'],
    ]) {
      await resetToDefault(cdp);
      await setAppearance(cdp, { mode, skin });
      await openPage(cdp, `${origin}${PAGES.home}`, { settle: 2500 });
      const frames = (await readBoot(cdp)).filter(isPainted);
      const first = frames[0];
      const last = frames[frames.length - 1];
      // 与最终态不同的已绘制帧（明暗、皮肤或类名任一不同）即为「闪一下」
      const middle = frames.filter(
        (f) =>
          f.cls !== last?.cls ||
          f.skin !== last?.skin ||
          luminance(f.bodyBg) >= 128 !== luminance(last?.bodyBg ?? '') >= 128,
      );
      const pass =
        Boolean(first) &&
        middle.length === 0 &&
        Boolean(last) &&
        last.cls.includes(mode);
      check(
        'TC-SE-04',
        mode === 'light' ? '02' : '03',
        `${mode === 'light' ? '浅色' : '深色'}首屏：第一个绘制帧即为已选外观，无白闪`,
        pass,
        `首帧 ${describe(first)} / 末帧 ${describe(last)} / 共 ${frames.length} 帧 / 与末帧不同的帧 ${middle.length} 个`,
      );
    }
  } finally {
    await cdp.send('Page.removeScriptToEvaluateOnNewDocument', {
      identifier: recorder.identifier,
    });
  }

  // 04 多标签页同步
  await resetToDefault(cdp);
  await setAppearance(cdp, { mode: 'dark', skin: 'Ocean' });
  const tab2 = await Cdp.connect(CDP_HTTP);
  try {
    await openPage(tab2, `${origin}${PAGES.home}`, { settle: 3000 });
    await setAppearance(tab2, { mode: 'dark', skin: 'TGC' });
    const synced = await cdp.waitFor(
      `document.documentElement.getAttribute('data-skin') === 'tgc'`,
      { timeout: 4000 },
    );
    const s4 = await readAppearance(cdp);
    check(
      'TC-SE-04',
      '04',
      '另一个标签页切到 TGC 后，本标签页无需刷新即跟随',
      synced && s4.skin === 'tgc',
      `4 秒内同步=${synced} / data-skin=${s4.skin} / 记忆=${s4.storedSkin}`,
    );
  } finally {
    await tab2.close();
  }

  // 05 本地存储被禁。应用壳在这类浏览器里无法启动——语言初始化、鉴权工具同样直接读
  //    storage,属应用级既有问题(见 spec 受限注记);这里只验证外观链路:首屏启动脚本
  //    不抛错,并回落到实例默认外观。
  const blocked = await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
    source: STORAGE_BLOCKED,
  });
  const pageErrors = [];
  const offErrors = cdp.on('Runtime.exceptionThrown', (params) => {
    if (pageErrors.length >= 2) return;
    pageErrors.push(
      params.exceptionDetails?.exception?.description ??
        params.exceptionDetails?.text ??
        '',
    );
  });
  try {
    await openRaw(cdp, `${origin}${PAGES.home}`);
    const boot = await cdp
      .eval(
        `(() => { const html = document.documentElement;
        return JSON.stringify({ nodes: document.querySelectorAll('#root *').length, cls: html.className, skin: html.getAttribute('data-skin'), bodyBg: getComputedStyle(document.body).backgroundColor }); })()`,
        { awaitPromise: false },
      )
      .then(JSON.parse);
    const expected = instanceDefault;
    check(
      'TC-SE-04',
      '05',
      '浏览器禁止本地存储时：启动脚本不抛错，页面回落到实例默认外观',
      boot.cls.includes(expected.theme) &&
        boot.skin === expected.skin &&
        Boolean(boot.bodyBg) &&
        boot.bodyBg !== 'rgba(0, 0, 0, 0)',
      `class="${boot.cls}" / data-skin=${boot.skin} / body=${boot.bodyBg}（实例默认 ${expected.theme} + ${expected.skin ?? 'default'}）`,
    );
    // 应用级现状只做记录,不计入外观的通过与否
    notes.push(
      `存储被禁时应用壳节点数 ${boot.nodes}${pageErrors.length ? `，页面异常：${pageErrors.join('；')}` : ''}`,
    );
  } finally {
    offErrors();
    await cdp.send('Page.removeScriptToEvaluateOnNewDocument', {
      identifier: blocked.identifier,
    });
    await openPage(cdp, `${origin}${PAGES.home}`, { settle: 2000 });
  }
}

/** 只等加载事件(不要求应用挂载):用于应用壳预期无法启动的场景 */
async function openRaw(cdp, url) {
  const loaded = cdp.once('Page.loadEventFired', 30000).catch(() => null);
  await cdp.send('Page.navigate', { url });
  await loaded;
  await sleep(1500);
}

/** TC-SE-05 换肤过渡 */
async function case05(cdp) {
  await resetToDefault(cdp);
  await setAppearance(cdp, { mode: 'dark', skin: 'TGC' });
  await openPanel(cdp);
  const readWindow = () =>
    cdp
      .eval(
        `(() => { const html = document.documentElement; const body = getComputedStyle(document.body);
        return JSON.stringify({ transitioning: html.classList.contains('theme-transition'), duration: body.transitionDuration, property: body.transitionProperty }); })()`,
        { awaitPromise: false },
      )
      .then(JSON.parse);
  const seconds = (list) =>
    list
      .split(',')
      .map((s) => parseFloat(s))
      .filter((n) => !Number.isNaN(n))
      .reduce((m, n) => Math.max(m, n), 0);

  const ocean = await centerOfOrThrow(cdp, skinCard('Ocean'));
  await mouseClick(cdp, ocean.x, ocean.y);
  const during = await readWindow();
  const f1 = await shot(cdp, 'TC-SE-05', 'transition-window');
  await sleep(700);
  const after = await readWindow();
  check(
    'TC-SE-05',
    '01',
    '点击皮肤后 <html> 短暂带过渡类，整页颜色带 ≥ 0.2s 过渡，随后移除',
    during.transitioning &&
      seconds(during.duration) >= 0.2 &&
      !after.transitioning,
    `切换瞬间 {过渡类=${during.transitioning}, transition=${during.property} ${during.duration}} / 700ms 后 {过渡类=${after.transitioning}} / 截图 ${f1}`,
  );

  // 系统开启「减少动效」：不做过渡
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  });
  try {
    await setAppearance(cdp, { mode: 'dark', skin: 'TGC' });
    await openPanel(cdp);
    const graphite = await centerOfOrThrow(cdp, skinCard('Graphite'));
    await mouseClick(cdp, graphite.x, graphite.y);
    const reduced = await readWindow();
    await parkMouse(cdp);
    await closePanel(cdp);
    await sleep(400);
    const final = await readAppearance(cdp);
    check(
      'TC-SE-05',
      '02',
      '系统开启「减少动效」时不做过渡，皮肤照常切换',
      seconds(reduced.duration) === 0 && final.skin === 'graphite',
      `transition-duration=${reduced.duration} / 最终 data-skin=${final.skin}`,
    );
  } finally {
    await cdp.send('Emulation.setEmulatedMedia', { features: [] });
  }
}

/** TC-SE-06 键盘与窄屏 */
async function case06(cdp) {
  await resetToDefault(cdp);
  await setAppearance(cdp, { mode: 'dark', skin: 'Default' });
  // 关闭面板后焦点在入口上：先 Shift+Tab 退开，再用 Tab 走回入口（真实键盘）
  await pressKey(cdp, 'Tab', 9, 'Tab', { shift: true });
  let reached = false;
  for (let i = 0; i < 80 && !reached; i++) {
    await pressKey(cdp, 'Tab', 9, 'Tab');
    reached = await cdp.eval(`document.activeElement === (${TRIGGER})`, {
      awaitPromise: false,
    });
  }
  await pressKey(cdp, 'Enter', 13, 'Enter');
  const opened = await cdp.waitFor(
    `(${TRIGGER})?.getAttribute('aria-expanded') === 'true' && document.querySelectorAll('[role="radio"]').length >= 2`,
    { timeout: 5000 },
  );
  check(
    'TC-SE-06',
    '01',
    'Tab 到入口后回车展开面板',
    reached && opened,
    `Tab 走回入口=${reached} / 面板展开=${opened}`,
  );

  // Tab 进入网格；Home 到首卡后用方向键移动焦点：只移焦点，回车才切换
  const focusLabel = () =>
    cdp.eval(
      `document.activeElement?.getAttribute('role') === 'radio' ? document.activeElement.getAttribute('aria-label') : null`,
      {
        awaitPromise: false,
      },
    );
  let label = null;
  for (let i = 0; i < 12 && !label; i++) {
    await pressKey(cdp, 'Tab', 9, 'Tab');
    label = await focusLabel();
  }
  const before = await readAppearance(cdp);
  await pressKey(cdp, 'Home', 36, 'Home');
  const label0 = await focusLabel();
  await pressKey(cdp, 'ArrowRight', 39, 'ArrowRight');
  const label1 = await focusLabel();
  await pressKey(cdp, 'ArrowDown', 40, 'ArrowDown');
  const label2 = await focusLabel();
  const afterArrows = await readAppearance(cdp);
  check(
    'TC-SE-06',
    '02',
    '方向键只移动焦点，不改变已选皮肤',
    Boolean(label0) &&
      Boolean(label1) &&
      Boolean(label2) &&
      label0 !== label1 &&
      label1 !== label2 &&
      afterArrows.skin === before.skin &&
      afterArrows.storedSkin === before.storedSkin,
    `焦点 ${label0} → ${label1} → ${label2} / data-skin=${afterArrows.skin} / 记忆=${afterArrows.storedSkin}`,
  );
  await pressKey(cdp, 'Enter', 13, 'Enter');
  await sleep(500);
  const afterEnter = await readAppearance(cdp);
  const expected = String(label2 ?? '')
    .toLowerCase()
    .split(/[\s,，(（]+/)[0];
  const actual = afterEnter.skin === null ? 'default' : afterEnter.skin;
  check(
    'TC-SE-06',
    '03',
    '回车选中焦点所在的皮肤',
    actual !== 'default' &&
      actual === expected &&
      afterEnter.storedSkin === actual,
    `焦点卡片「${label2}」/ data-skin=${afterEnter.skin} / 记忆=${afterEnter.storedSkin}`,
  );
  await parkMouse(cdp);
  await closePanel(cdp);

  // 窄屏底部抽屉
  await resetToDefault(cdp);
  await setViewport(cdp, 390, 800);
  await sleep(600);
  const point = await centerOfOrThrow(cdp, TRIGGER);
  await mouseClick(cdp, point.x, point.y);
  const sheet = await cdp.waitFor(
    `Boolean(document.querySelector('[role="dialog"]')) && document.querySelectorAll('[role="radio"]').length >= 2`,
    { timeout: 5000 },
  );
  const f1 = await shot(cdp, 'TC-SE-06', 'mobile-sheet');
  // 等入场滑动动画结束再取卡片坐标
  await sleep(600);
  const card = await centerOfOrThrow(cdp, skinCard('Ocean'));
  await mouseClick(cdp, card.x, card.y);
  const mobileSwitched = await cdp.waitFor(
    `document.documentElement.getAttribute('data-skin') === 'ocean'`,
    { timeout: 3000 },
  );
  const mobile = await readAppearance(cdp);
  await pressKey(cdp, 'Escape', 27, 'Escape');
  const closed = await cdp.waitFor(
    `!document.querySelector('[role="dialog"]')`,
    { timeout: 5000 },
  );
  await setViewport(cdp);
  check(
    'TC-SE-06',
    '04',
    '窄屏：底部抽屉打开并可切换皮肤，Esc 可关闭',
    sheet && mobileSwitched && closed,
    `抽屉=${sheet} / 3 秒内切到 Ocean=${mobileSwitched} / data-skin=${mobile.skin} / Esc 关闭=${closed} / 截图 ${f1}`,
  );
}

/** TC-SE-07 静态门禁与产物反查（技术印证） */
async function case07() {
  const run = (command, argsList) => {
    try {
      execFileSync(command, argsList, {
        cwd: ROOT,
        stdio: 'pipe',
        timeout: 600000,
        env: { ...process.env, CI: '1' },
      });
      return { ok: true, tail: '退出码 0' };
    } catch (error) {
      return {
        ok: false,
        tail: String(error.stderr ?? error.stdout ?? error.message).slice(-700),
      };
    }
  };
  const node = process.execPath;
  const gates = [
    [
      '01',
      'check-skins：皮肤结构、格式、色板一致、色差目标',
      [node, 'scripts/check-skins.mjs'],
    ],
    [
      '02',
      'check-color-tokens：裸色值基线未新增',
      [node, 'scripts/check-color-tokens.mjs'],
    ],
    [
      '03',
      'check-theme-tokens：令牌无悬空引用、键集合不减',
      [node, 'scripts/check-theme-tokens.mjs'],
    ],
    [
      '04',
      'tsc --noEmit',
      [node, 'node_modules/typescript/bin/tsc', '--noEmit'],
    ],
    [
      '05',
      'jest 皮肤相关 4 套',
      [
        node,
        'node_modules/jest/bin/jest.js',
        '--silent',
        '--forceExit',
        'src/components/__tests__/theme-provider.test.tsx',
        'src/layouts/components/__tests__/skin-menu.test.tsx',
        'src/components/skin-picker/__tests__/skin-grid.test.tsx',
        'src/skins/__tests__/tgc-skin.test.tsx',
      ],
    ],
  ];
  for (const [id, title, cmd] of gates) {
    const result = run(cmd[0], cmd.slice(1));
    check('TC-SE-07', id, title, result.ok, result.tail);
  }

  // served 产物反查
  const indexHtml = await (await fetch(`${origin}/`)).text();
  const cssLinks = [...indexHtml.matchAll(/href="([^"]+\.css)"/g)].map(
    (m) => m[1],
  );
  const css = await Promise.all(
    cssLinks.map(async (href) => ({
      href,
      text: await (await fetch(new URL(href, origin))).text(),
    })),
  );
  const mainCss = css.find((c) => /main-/.test(c.href))?.text ?? '';
  // 选择器字面量 [data-skin=tgc];不能用未转义的正则字符类
  const skinInMain = ['tgc', 'ocean', 'graphite'].every((id) =>
    mainCss.includes(`[data-skin=${id}]`),
  );
  const skinCssFiles = css
    .filter((c) => c.text.includes('data-skin='))
    .map((c) => c.href);
  check(
    'TC-SE-07',
    '06',
    '启动脚本随 HTML 下发：首屏脚本读取外观记忆并写入 class / data-skin',
    /data-default-skin=/.test(indexHtml) &&
      /intellect-ui-theme/.test(indexHtml) &&
      /data-skin/.test(indexHtml),
    `HTML 含 data-default-skin=${/data-default-skin=/.test(indexHtml)} / 含存储键=${/intellect-ui-theme/.test(indexHtml)}`,
  );
  check(
    'TC-SE-07',
    '07',
    '皮肤样式进入主样式包（不再随懒加载 chunk 运行时插入）',
    skinInMain,
    `含皮肤规则的样式文件：${skinCssFiles.map((h) => h.split('/').pop()).join(', ') || '无'}`,
  );
  check(
    'TC-SE-07',
    '08',
    '主样式包含新增的侧栏面色 token',
    /--bg-nav/.test(mainCss),
    `--bg-nav 出现 ${mainCss.split('--bg-nav').length - 1} 次`,
  );
  check(
    'TC-SE-07',
    '09',
    '--background 不再是 hsl 三元组（bg-background 取值合法）',
    !/--background:\s*-?\d+(?:\.\d+)?\s+\d+(?:\.\d+)?%/.test(mainCss),
    `--background 声明：${(mainCss.match(/--background:\s*[^;}]+/g) ?? []).join(' | ')}`,
  );
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------

const CASES = [
  ['TC-SE-01', case01],
  ['TC-SE-02', case02],
  ['TC-SE-03', case03],
  ['TC-SE-04', case04],
  ['TC-SE-05', case05],
  ['TC-SE-06', case06],
  ['TC-SE-07', case07],
];

const server = await startStubServer({ dist: DIST });
origin = server.origin;
let cdp;
let fatalError = null;
try {
  // 未限定用例、或限定的用例里有需要页面的，才连接浏览器
  const wantsBrowser = ONLY.length === 0 || ONLY.some((o) => o !== 'TC-SE-07');
  cdp = wantsBrowser ? await Cdp.connect(CDP_HTTP) : null;
  // 先走一次带 auth 参数的入口，写入登录态（根 loader 的深链逻辑）
  if (cdp) {
    await openPage(cdp, `${origin}/?auth=e2e-skin-token`, { settle: 3000 });
    await resetToDefault(cdp);
    const initial = await readAppearance(cdp);
    instanceDefault.theme = /\blight\b/.test(initial.cls) ? 'light' : 'dark';
    instanceDefault.skin = initial.skin;
    console.error(
      `实例默认外观：${instanceDefault.theme} + ${initial.skin ?? 'default'}`,
    );
  }
  for (const [id, fn] of CASES) {
    if (ONLY.length && !ONLY.includes(id)) continue;
    if (id === 'TC-SE-07' && !flag('--static')) continue;
    console.error(`[${id}]`);
    try {
      await fn(cdp);
    } catch (error) {
      checks.push({
        case: id,
        id: `${id}-X`,
        title: `${id} 执行中断`,
        status: 'BLOCKED',
        detail: String(error?.stack ?? error).slice(0, 800),
      });
      console.error(
        `  BLOCKED ${id}: ${String(error?.message ?? error).slice(0, 200)}`,
      );
    }
  }
  // 收尾：恢复实例默认外观，关闭页面
  if (cdp) {
    try {
      await resetToDefault(cdp);
    } catch (error) {
      fatalError = String(error?.message ?? error);
    }
    await cdp.close();
  }
} finally {
  await server.close();
}

const count = (status) => checks.filter((c) => c.status === status).length;
const summary = {
  PASS: count('PASS'),
  FAIL: count('FAIL'),
  BLOCKED: count('BLOCKED'),
};
const ranAt = new Date().toISOString();
fs.writeFileSync(
  path.join(RESULTS_DIR, 'results.json'),
  JSON.stringify(
    {
      label: LABEL,
      dist: show(DIST),
      shots: show(SHOTS_DIR),
      ranAt,
      summary,
      checks,
    },
    null,
    1,
  ),
);
const md = `# 皮肤切换效果 e2e 结果 · ${LABEL}

- 产物：\`${show(DIST)}\`
- 时间：${ranAt}
- 汇总：PASS ${summary.PASS} / FAIL ${summary.FAIL} / BLOCKED ${summary.BLOCKED}
- 实例默认外观：${instanceDefault.theme} + ${instanceDefault.skin ?? 'default'}
${notes.map((n) => `- 备注：${n}`).join('\n')}

| 验证点 | 结果 | 说明 |
| --- | --- | --- |
${checks
  .map(
    (c) =>
      `| ${c.id} ${c.title} | ${c.status} | ${c.detail.replaceAll('|', '\\|')} |`,
  )
  .join('\n')}
`;
fs.writeFileSync(path.join(RESULTS_DIR, 'results.md'), md);
console.log(
  `\n${LABEL}: PASS ${summary.PASS} / FAIL ${summary.FAIL} / BLOCKED ${summary.BLOCKED}`,
);
console.log(`结果：${show(path.join(RESULTS_DIR, 'results.md'))}`);
if (fatalError) console.error(`收尾异常：${fatalError}`);
process.exit(summary.FAIL || summary.BLOCKED ? 1 : 0);
