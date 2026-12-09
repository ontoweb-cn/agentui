#!/usr/bin/env node
/**
 * 皮肤切换效果 e2e 夹具库（零依赖，Node >= 22）
 *
 * 组成：
 *   - 桩服务：静态托管构建产物 + 应答 /api/bff/* 桩接口（固定数据，让页面有卡片/表单可量测）
 *   - DevTools 协议客户端：导航、真实鼠标/键盘事件、截图
 *   - 只读诊断：读取 <html> 状态、元素计算样式、像素色差
 *
 * 约束对应九步交付法：
 *   R1 业务输入一律走真实 UI（点击外观入口、皮肤卡片、明暗档位）；
 *      读取 DOM 与计算样式属诊断性只读，探针元素只挂在屏幕外、不参与交互。
 *   R3/R5 不产生业务数据，只用浏览器本地存储保存外观；用例结束恢复初始外观。
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------------------
// 颜色与像素工具
// ---------------------------------------------------------------------------

/** 解析浏览器计算色：rgb() / rgba() / color(srgb …) / transparent */
export function parseColor(value) {
  if (!value || value === 'transparent') return [0, 0, 0, 0];
  let m = String(value).match(/^rgba?\(([^)]+)\)$/);
  if (m) {
    const p = m[1]
      .split(/[\s,/]+/)
      .filter(Boolean)
      .map(Number);
    if (p.length < 3 || p.some((n) => Number.isNaN(n))) return null;
    return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
  }
  m = String(value).match(/^color\(srgb ([^)]+)\)$/);
  if (m) {
    const p = m[1]
      .split(/[\s/]+/)
      .filter(Boolean)
      .map(Number);
    return [
      Math.round(p[0] * 255),
      Math.round(p[1] * 255),
      Math.round(p[2] * 255),
      p.length > 3 ? p[3] : 1,
    ];
  }
  return null;
}

export function toLab([r, g, b]) {
  const f = (c) => {
    c /= 255;
    return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92;
  };
  r = f(r);
  g = f(g);
  b = f(b);
  const X = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
  const Y = r * 0.2126 + g * 0.7152 + b * 0.0722;
  const Z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const t = (v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  const [fx, fy, fz] = [t(X), t(Y), t(Z)];
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** ΔE76（CIELAB） */
export function deltaE(a, b) {
  const x = toLab(a);
  const y = toLab(b);
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

export const composite = (fg, bg) =>
  [0, 1, 2].map((i) => fg[i] * fg[3] + bg[i] * (1 - fg[3]));

/**
 * token 是否「跟随皮肤」：比较色相/色值本身。
 * 半透明描边在白底上几乎看不出色相差，但取值确实随皮肤走，所以只比 RGB；
 * 透明度明显不同也算变化。
 */
export function tokenChanged(a, b) {
  if (!a || !b) return a !== b;
  if (Math.abs(a[3] - b[3]) >= 0.02) return true;
  return deltaE(a, b) >= 2.3;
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

/** 解码 PNG（8bit，非隔行；Chrome 截图即此格式） */
export function decodePng(buffer) {
  let offset = 8;
  let width = 0;
  let height = 0;
  let bpp = 0;
  const idat = [];
  while (offset < buffer.length) {
    const len = buffer.readUInt32BE(offset);
    const type = buffer.toString('latin1', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[12] !== 0) throw new Error('不支持隔行 PNG');
      bpp = data[9] === 6 ? 4 : data[9] === 2 ? 3 : 0;
      if (!bpp) throw new Error('不支持的 PNG 颜色类型');
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    offset += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const out = Buffer.alloc(width * height * bpp);
  let p = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[p++];
    const row = raw.subarray(p, p + stride);
    p += stride;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    const prev = y ? out.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0;
      const b = prev ? prev[x] : 0;
      const c = prev && x >= bpp ? prev[x - bpp] : 0;
      let v = row[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const pa = Math.abs(b - c);
        const pb = Math.abs(a - c);
        const pc = Math.abs(a + b - 2 * c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      cur[x] = v & 255;
    }
  }
  return { width, height, bpp, data: out };
}

/** 逐像素比较两张同尺寸截图（隔行采样）：任意变化(ΔE≥2.3)与明显变化(ΔE≥10)的像素占比 */
export function pixelDiff(a, b) {
  if (a.width !== b.width || a.height !== b.height) {
    throw new Error('截图尺寸不一致');
  }
  const total = a.width * a.height;
  let any = 0;
  let noticeable = 0;
  let sum = 0;
  let sampled = 0;
  for (let i = 0; i < total; i += 2) {
    const o = i * a.bpp;
    const d = deltaE(
      [a.data[o], a.data[o + 1], a.data[o + 2]],
      [b.data[o], b.data[o + 1], b.data[o + 2]],
    );
    sum += d;
    sampled++;
    if (d >= 2.3) any++;
    if (d >= 10) noticeable++;
  }
  return {
    pctAny: +((100 * any) / sampled).toFixed(2),
    pctNoticeable: +((100 * noticeable) / sampled).toFixed(2),
    meanDE: +(sum / sampled).toFixed(2),
  };
}

// ---------------------------------------------------------------------------
// 桩服务：静态托管 dist + /api/bff/* 桩接口
// ---------------------------------------------------------------------------

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.map': 'application/json',
  '.wasm': 'application/wasm',
};

const ME = {
  id: 'e2e-skin-u1',
  username: 'e2e-skin',
  name: 'E2E Skin',
  email: 'e2e-skin@example.test',
  nickname: 'E2E Skin',
  avatar: null,
  roles: ['admin'],
  is_admin: true,
  permissions: ['*'],
};

/** 固定桩数据：8 个知识库 + 8 个会话，保证首页/知识库页有卡片可量测 */
const DATASETS = Array.from({ length: 8 }, (_, i) => ({
  id: `e2e-skin-kb-${i + 1}`,
  name: `E2E 皮肤知识库 ${i + 1}`,
  description: '皮肤切换效果量测用的示例知识库。',
  avatar: '',
  document_count: 12 + i * 3,
  chunk_num: 2300 + i * 137,
  token_num: 120000 + i * 9100,
  run: '1',
  parser_id: 'naive',
  nickname: i % 3 === 0 ? 'team' : '',
  permission: 'team',
  create_date: '2026-12-01 10:20:30',
  update_date: '2026-12-08 10:20:30',
  created_by: ME.id,
  embedding_model: 'bge-m3',
}));

const SESSIONS = Array.from({ length: 8 }, (_, i) => ({
  id: `e2e-skin-s-${i + 1}`,
  title: `E2E 皮肤会话 ${i + 1}`,
  created_at: 1764900000 + i * 600,
  updated_at: 1764990000 + i * 600,
}));

function bffStub(pathname, req, res) {
  const route = pathname.replace(/^.*?\/api\/bff/, '').split('?')[0];
  const list = (items) => {
    const body = JSON.stringify(items);
    res.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'content-length': Buffer.byteLength(body),
      'x-total-count': String(items.length),
    });
    res.end(body);
  };
  const envelope = (data) => {
    const body = JSON.stringify({ code: 0, message: 'ok', data });
    res.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'content-length': Buffer.byteLength(body),
    });
    res.end(body);
  };
  if (route === '/features') {
    return envelope({
      features: {
        'intellect-uid': true,
        aihub: true,
        kg: true,
        tgcAihub: true,
        aistack: true,
        aidevops: true,
      },
    });
  }
  if (route === '/capabilities') {
    return envelope({
      capabilities: {
        knowledgeBase: true,
        chat: true,
        agents: true,
        files: true,
        memory: true,
        search: true,
        tasks: true,
      },
    });
  }
  if (route === '/uid/api/me') return list([ME]);
  if (route === '/auth/me' || route === '/me') return envelope(ME);
  if (route === '/proxy/v1/datasets') {
    // 前端钩子读的是信封里的 data（数组）与顶层 total_datasets
    const body = JSON.stringify({
      code: 0,
      message: 'ok',
      data: DATASETS,
      total_datasets: DATASETS.length,
    });
    res.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'content-length': Buffer.byteLength(body),
    });
    return res.end(body);
  }
  if (route === '/agents/chat/sessions') return list(SESSIONS);
  // 其余接口一律返回空列表：页面显示空态，布局照常渲染
  return list([]);
}

/** 启动桩服务；dist 为构建产物目录 */
export function startStubServer({ dist, port = 0 }) {
  const root = path.resolve(dist);
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const pathname = decodeURIComponent(
        new URL(req.url, 'http://x').pathname,
      );
      if (pathname.includes('/api/')) return bffStub(pathname, req, res);
      const rel = pathname === '/' ? 'index.html' : pathname;
      const file = path.join(root, rel);
      const sendIndex = () => {
        res.writeHead(200, {
          'content-type': MIME['.html'],
          'cache-control': 'no-store',
        });
        fs.createReadStream(path.join(root, 'index.html')).pipe(res);
      };
      // 目录穿越防护 + SPA 回退
      if (!file.startsWith(root)) {
        res.writeHead(403);
        return res.end();
      }
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
        return sendIndex();
      }
      res.writeHead(200, {
        'content-type': MIME[path.extname(file)] || 'application/octet-stream',
        'cache-control': 'no-store',
      });
      fs.createReadStream(file).pipe(res);
    });
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => {
      resolve({
        origin: `http://127.0.0.1:${server.address().port}`,
        close: () =>
          new Promise((done) => {
            server.closeAllConnections?.();
            server.close(done);
          }),
      });
    });
  });
}

// ---------------------------------------------------------------------------
// DevTools 协议客户端
// ---------------------------------------------------------------------------

export class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 0;
    this.pending = new Map();
    this.listeners = new Map();
    ws.onmessage = (message) => {
      const msg = JSON.parse(message.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method) {
        for (const fn of this.listeners.get(msg.method) ?? []) fn(msg.params);
      }
    };
  }

  /** 连接已有的页面目标；base 形如 http://127.0.0.1:9333 */
  static async connect(base, { fresh = true } = {}) {
    let created = null;
    if (fresh) {
      // 新建的目标按 id 认领，避免 /json/list 的排序变化导致连到别的标签页
      created = await (
        await fetch(`${base}/json/new?about:blank`, { method: 'PUT' })
      )
        .json()
        .catch(() => null);
    }
    const targets = await (await fetch(`${base}/json/list`)).json();
    const page =
      (created && targets.find((t) => t.id === created.id)) ??
      targets.find((t) => t.type === 'page');
    if (!page) throw new Error(`没有可用的页面目标：${base}`);
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = () => reject(new Error(`无法连接 DevTools：${base}`));
    });
    const cdp = new Cdp(ws);
    cdp.targetId = page.id;
    cdp.base = base;
    return cdp;
  }

  send(method, params = {}) {
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  once(event, timeout = 15000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`等待事件超时：${event}`)),
        timeout,
      );
      const fn = (params) => {
        clearTimeout(timer);
        this.listeners.set(
          event,
          (this.listeners.get(event) ?? []).filter((f) => f !== fn),
        );
        resolve(params);
      };
      this.listeners.set(event, [...(this.listeners.get(event) ?? []), fn]);
    });
  }

  /** 求值并返回可序列化结果；页面内抛错时向上抛 */
  async eval(expression, { awaitPromise = true } = {}) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise,
      returnByValue: true,
    });
    if (result.exceptionDetails) {
      throw new Error(
        result.exceptionDetails.exception?.description ??
          JSON.stringify(result.exceptionDetails),
      );
    }
    return result.result.value;
  }

  /** 订阅协议事件；返回取消订阅函数 */
  on(event, fn) {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), fn]);
    return () =>
      this.listeners.set(
        event,
        (this.listeners.get(event) ?? []).filter((f) => f !== fn),
      );
  }

  /** 轮询直到表达式返回真值 */
  async waitFor(expression, { timeout = 15000, interval = 100 } = {}) {
    const start = Date.now();
    for (;;) {
      let ok = false;
      try {
        ok = Boolean(await this.eval(expression, { awaitPromise: false }));
      } catch {
        ok = false;
      }
      if (ok) return true;
      if (Date.now() - start > timeout) return false;
      await sleep(interval);
    }
  }

  async close() {
    try {
      await fetch(`${this.base}/json/close/${this.targetId}`);
    } catch {
      // 目标已关闭
    }
    this.ws.close();
  }
}

// ---------------------------------------------------------------------------
// 页面级真实输入封装
// ---------------------------------------------------------------------------

/** 设置视口 */
export async function setViewport(cdp, width = 1440, height = 900) {
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
}

/** 打开页面并等应用壳挂载（#root 出现足量节点后再静置 settle 毫秒） */
export async function openPage(
  cdp,
  url,
  { width = 1440, height = 900, settle = 2500 } = {},
) {
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await setViewport(cdp, width, height);
  const loaded = cdp.once('Page.loadEventFired', 30000).catch(() => null);
  await cdp.send('Page.navigate', { url });
  await loaded;
  await cdp.waitFor(
    `document.readyState === 'complete' && document.querySelectorAll('#root *').length > 40`,
    { timeout: 20000 },
  );
  await sleep(settle);
}

/** 取元素中心点（CSS 像素）；元素不存在或不可见返回 null */
export async function centerOf(cdp, expression) {
  const raw = await cdp.eval(
    `(() => {
      const el = ${expression};
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return null;
      return JSON.stringify({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
    })()`,
    { awaitPromise: false },
  );
  return raw ? JSON.parse(raw) : null;
}

export async function mouseMove(cdp, x, y) {
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x,
    y,
    button: 'none',
  });
}

/** 真实鼠标点击（移动 → 按下 → 抬起） */
export async function mouseClick(cdp, x, y) {
  await mouseMove(cdp, x, y);
  await sleep(60);
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x,
    y,
    button: 'left',
    clickCount: 1,
  });
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x,
    y,
    button: 'left',
    clickCount: 1,
  });
}

/** 真实按键（按下 → 抬起）；shift 用于 Shift+Tab 这类组合 */
export async function pressKey(
  cdp,
  key,
  windowsVirtualKeyCode,
  code = key,
  { shift = false } = {},
) {
  // CDP 修饰键位：Alt=1 Ctrl=2 Meta=4 Shift=8
  const base = {
    key,
    code,
    windowsVirtualKeyCode,
    modifiers: shift ? 8 : 0,
  };
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    ...base,
    // 回车带上文本，按钮/卡片才会触发浏览器默认的「按键即点击」
    ...(key === 'Enter' ? { text: '\r' } : {}),
  });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}

/** 截图（PNG）；file 给定时落盘 */
export async function screenshot(cdp, file) {
  const { data } = await cdp.send('Page.captureScreenshot', {
    format: 'png',
  });
  const buffer = Buffer.from(data, 'base64');
  if (file) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, buffer);
  }
  return buffer;
}

// ---------------------------------------------------------------------------
// 皮肤切换的 UI 定位与操作（R1：只走真实界面）
// ---------------------------------------------------------------------------

/** 外观入口按钮（顶栏）；aria-label 以「外观 / Appearance」开头 */
export const TRIGGER = `[...document.querySelectorAll('button[aria-expanded]')]
  .find((b) => /^(外观|Appearance)/.test(b.getAttribute('aria-label') || ''))`;

/** 皮肤卡片：按皮肤名（品牌名，不随语言变化） */
export const skinCard = (name) =>
  `[...document.querySelectorAll('[role="radio"]')]
    .find((b) => (b.getAttribute('aria-label') || '').startsWith(${JSON.stringify(name)}))`;

/** 明暗档位按钮：顺序固定为 浅色 / 深色 / 跟随系统 */
export const modeButton = (index) =>
  `document.querySelectorAll('[role="group"] button')[${index}]`;

export const MODE_INDEX = { light: 0, dark: 1, system: 2 };

const panelOpen = () => `${TRIGGER}?.getAttribute('aria-expanded') === 'true'`;

/** 读取 <html> 上的外观状态与本地存储 */
export async function readAppearance(cdp) {
  return cdp
    .eval(
      `JSON.stringify({
      skin: document.documentElement.getAttribute('data-skin'),
      cls: document.documentElement.className,
      storedSkin: localStorage.getItem('intellect-ui-theme-skin'),
      storedTheme: localStorage.getItem('intellect-ui-theme'),
      trigger: (${TRIGGER})?.getAttribute('aria-label') ?? null,
      expanded: (${TRIGGER})?.getAttribute('aria-expanded') ?? null,
      checked: [...document.querySelectorAll('[role="radio"][aria-checked="true"]')].map((e) => e.getAttribute('aria-label'))[0] ?? null,
      pressed: [...document.querySelectorAll('[role="group"] button')].map((b) => b.getAttribute('aria-pressed')),
      focus: document.activeElement ? (document.activeElement.getAttribute('aria-pressed') !== null ? 'mode:' + document.activeElement.textContent.trim() : document.activeElement.tagName.toLowerCase() + (document.activeElement.getAttribute('aria-label') ? ':' + document.activeElement.getAttribute('aria-label') : '')) : null,
    })`,
      { awaitPromise: false },
    )
    .then(JSON.parse);
}

/** 打开外观面板（已打开则不动） */
export async function openPanel(cdp) {
  if (await cdp.eval(panelOpen(), { awaitPromise: false })) return;
  const point = await centerOf(cdp, TRIGGER);
  if (!point) throw new Error('找不到外观入口按钮');
  await mouseClick(cdp, point.x, point.y);
  await cdp.waitFor(
    `${panelOpen()} && document.querySelectorAll('[role="radio"]').length >= 2`,
  );
  await sleep(250);
}

/** 关闭外观面板（Esc），并等退场动画结束 */
export async function closePanel(cdp) {
  if (!(await cdp.eval(panelOpen(), { awaitPromise: false }))) return;
  await pressKey(cdp, 'Escape', 27, 'Escape');
  await cdp.waitFor(`!(${panelOpen()})`, { timeout: 5000 });
  await cdp.waitFor(
    `document.querySelectorAll('[role="radio"]').length === 0`,
    {
      timeout: 5000,
    },
  );
  await sleep(250);
}

/** 鼠标下方是否是可交互元素（用于确认悬停态已清除） */
const HOVER_ON_INTERACTIVE = `(() => {
  const els = [...document.querySelectorAll(':hover')];
  const top = els[els.length - 1];
  if (!top) return false;
  return Boolean(top.closest('a,button,input,label,[role="button"],[role="radio"],[role="tab"],[role="menuitem"],[role="option"],[role="combobox"]'))
    || getComputedStyle(top).cursor === 'pointer';
})()`;

/** 把鼠标移出视口以清除悬停态；负坐标不生效时退回扫描页面空白点 */
export async function parkMouse(cdp) {
  await mouseMove(cdp, -2, -2);
  await sleep(150);
  if (!(await cdp.eval(HOVER_ON_INTERACTIVE, { awaitPromise: false }))) return;
  for (const [x, y] of [
    [720, 894],
    [1436, 894],
    [718, 4],
    [1436, 4],
    [4, 450],
  ]) {
    await mouseMove(cdp, x, y);
    await sleep(150);
    if (!(await cdp.eval(HOVER_ON_INTERACTIVE, { awaitPromise: false })))
      return;
  }
  throw new Error('找不到可停放鼠标的空白位置');
}

/**
 * 通过真实界面设置外观：明暗档位 + 皮肤卡片，然后关闭面板。
 * 返回设置后的外观状态。
 */
export async function setAppearance(cdp, { mode, skin, settle = 700 }) {
  await openPanel(cdp);
  if (mode) {
    const point = await centerOf(cdp, modeButton(MODE_INDEX[mode]));
    if (!point) throw new Error(`找不到明暗档位：${mode}`);
    await mouseClick(cdp, point.x, point.y);
    await sleep(250);
  }
  if (skin) {
    const point = await centerOf(cdp, skinCard(skin));
    if (!point) throw new Error(`找不到皮肤卡片：${skin}`);
    await mouseClick(cdp, point.x, point.y);
    await sleep(250);
  }
  await parkMouse(cdp);
  await closePanel(cdp);
  await sleep(settle);
  return readAppearance(cdp);
}
