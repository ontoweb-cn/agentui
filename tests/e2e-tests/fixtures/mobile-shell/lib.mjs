#!/usr/bin/env node
/**
 * 导航与页面框架（mobile-shell）e2e 夹具库（零依赖，Node >= 22）
 *
 * 组成：
 *   - 桩服务：静态托管构建产物 + 应答 /api/bff/* 桩接口（固定数据，让页面有菜单与卡片可量测）
 *   - DevTools 协议客户端：导航、触摸 / 鼠标 / 键盘事件、截图
 *   - 只读量测：顶栏、二级导航、聊天页、知识库详情页的布局探针
 *
 * 约束对应九步交付法：页面跳转与菜单操作一律走真实点击（触摸 / 鼠标事件），
 * 探针只读 DOM 与几何信息，不参与交互；本模块不产生业务数据。
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------------------
// PNG 解码与像素比较（Chrome 截图：8bit、非隔行）
// ---------------------------------------------------------------------------

/** 解码 PNG，返回 { width, height, bpp, data } */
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
  for (let y = 0; y < height; y += 1) {
    const filter = raw[p++];
    const row = raw.subarray(p, p + stride);
    p += stride;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    const prev = y ? out.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x += 1) {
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

function toLum([r, g, b]) {
  const f = (c) => {
    c /= 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function toLab([r, g, b]) {
  const f = (c) => {
    c /= 255;
    return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92;
  };
  const X = (f(r) * 0.4124 + f(g) * 0.3577 + f(b) * 0.1805) / 0.95047;
  const Y = f(r) * 0.2126 + f(g) * 0.7152 + f(b) * 0.0722;
  const Z = (f(r) * 0.0193 + f(g) * 0.1192 + f(b) * 0.9505) / 1.08883;
  const t = (v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  const [fx, fy, fz] = [t(X), t(Y), t(Z)];
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/**
 * 逐像素比较两张同尺寸截图（隔行采样）。
 * excludeRect（设备像素）范围内的像素不计入；返回占比（%）。
 * clusterCell > 0 时另外按该边长的格子统计差异点，返回差异最多的几块：
 * 占比阈值放得过「很小但不该动」的变化（一个按钮挪了位置只占 0.03%），
 * 聚集块能直接指出差异在哪，供人工判断。
 */
export function pixelDiff(a, b, { excludeRect, clusterCell = 0 } = {}) {
  if (a.width !== b.width || a.height !== b.height) {
    throw new Error('截图尺寸不一致');
  }
  let any = 0;
  let noticeable = 0;
  let sampled = 0;
  let lumDeltaSum = 0;
  const clusters = new Map();
  for (let i = 0; i < a.width * a.height; i += 2) {
    const o = i * a.bpp;
    const x = i % a.width;
    const y = Math.floor(i / a.width);
    if (
      excludeRect &&
      x >= excludeRect.x &&
      x < excludeRect.x + excludeRect.w &&
      y >= excludeRect.y &&
      y < excludeRect.y + excludeRect.h
    ) {
      continue;
    }
    const pa = [a.data[o], a.data[o + 1], a.data[o + 2]];
    const pb = [b.data[o], b.data[o + 1], b.data[o + 2]];
    const d = Math.hypot(
      toLab(pa)[0] - toLab(pb)[0],
      toLab(pa)[1] - toLab(pb)[1],
      toLab(pa)[2] - toLab(pb)[2],
    );
    lumDeltaSum += Math.abs(toLum(pa) - toLum(pb));
    sampled += 1;
    if (d >= 2.3) {
      any += 1;
      if (clusterCell) {
        const key = `${Math.floor(x / clusterCell)},${Math.floor(y / clusterCell)}`;
        clusters.set(key, (clusters.get(key) ?? 0) + 1);
      }
    }
    if (d >= 10) noticeable += 1;
  }
  return {
    pctAny: +((100 * any) / sampled).toFixed(3),
    pctNoticeable: +((100 * noticeable) / sampled).toFixed(3),
    meanLumDelta: +(lumDeltaSum / sampled).toFixed(4),
    sampled,
    topClusters: [...clusters.entries()]
      .sort((p, q) => q[1] - p[1])
      .slice(0, 8)
      .map(([key, count]) => {
        const [cx, cy] = key.split(',').map(Number);
        return `(${cx * clusterCell},${cy * clusterCell})×${count}`;
      }),
  };
}

// ---------------------------------------------------------------------------
// 桩服务：静态托管构建产物 + /api/bff/* 桩接口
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

/** 桩账号：昵称决定头像底色（确定性），基线与回归必须是同一个值 */
const USER = {
  id: 'e2e-shell-u1',
  username: 'e2e-shell',
  name: 'E2E Shell',
  email: 'e2e-shell@example.test',
  nickname: 'E2E Shell',
  avatar: null,
  roles: ['admin'],
  is_admin: true,
  permissions: ['*'],
};

/** 门户 /api/me：响应体即 Me 对象（不能是数组，否则页面报 reading 'some'） */
const ME = {
  person: { id: 1, name: 'E2E Shell' },
  org_code: 'E2E',
  permissions: ['*'],
  scopes: [{ all: true }],
  pii: { read: true, write: true },
  bound: true,
};

const DATASETS = Array.from({ length: 8 }, (_, i) => ({
  id: `e2e-shell-kb-${i + 1}`,
  name: `E2E 壳层知识库 ${i + 1}`,
  description: '导航与页面框架量测用的示例知识库。',
  avatar: '',
  document_count: 12 + i * 3,
  chunk_num: 2300 + i * 137,
  token_num: 120000 + i * 9100,
  size: 1024 * 1024 * (3 + i),
  create_time: 1764547200000,
  update_time: 1764720000000,
  run: '1',
  parser_id: 'naive',
  nickname: i % 3 === 0 ? 'team' : '',
  permission: 'team',
  create_date: '2026-12-01 10:20:30',
  update_date: '2026-12-08 10:20:30',
  created_by: USER.id,
  embedding_model: 'bge-m3',
}));

// 固定的时间基准(2026-12-09 10:30 UTC),不取当前时间:任务页按更新时间倒序,
// 缺了 created_at / updated_at 时页面会退回「当前时间」,8 条记录各拿到不同的毫秒数,
// 顺序随加载时机变化,桌面像素比对就有噪声
const SESSION_BASE_MS = Date.UTC(2026, 11, 9, 10, 30);

const SESSIONS = Array.from({ length: 8 }, (_, i) => ({
  id: `e2e-shell-s-${i + 1}`,
  title: `E2E 壳层会话 ${i + 1}`,
  name: `E2E 壳层会话 ${i + 1}`,
  // 编号小的更新时间更晚,列表顺序固定为 1 → 8
  created_at: new Date(SESSION_BASE_MS - i * 120_000).toISOString(),
  updated_at: new Date(SESSION_BASE_MS - i * 60_000).toISOString(),
  create_date: '2026-12-09 10:20:30',
  update_date: '2026-12-09 10:20:30',
}));

function bffStub(pathname, res) {
  const route = pathname.replace(/^.*?\/api\/bff/, '').split('?')[0];
  const send = (body, raw) => {
    const data = JSON.stringify(body);
    res.writeHead(200, {
      'content-type': 'application/json; charset=utf-8',
      'content-length': Buffer.byteLength(data),
      ...(raw ? { 'x-total-count': String(body.length) } : {}),
    });
    res.end(data);
  };
  const envelope = (data) => send({ code: 0, message: 'ok', data });

  if (route === '/features') {
    // 全部 feature 开启：一级菜单 7 项（首页 / 任务 / 开发 / 知识 / 系统 / 资源 / 门户）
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
  if (route === '/uid/api/me') return send(ME);
  if (route === '/auth/me' || route === '/me') return envelope(USER);
  if (route === '/proxy/v1/datasets') {
    return send({
      code: 0,
      message: 'ok',
      data: DATASETS,
      total_datasets: DATASETS.length,
    });
  }
  // 知识库详情：/proxy/v1/datasets/<id>（不含 graph 等子路径）
  const detail = route.match(/^\/proxy\/v1\/datasets\/([^/]+)$/);
  if (detail) {
    const found = DATASETS.find((x) => x.id === detail[1]) ?? DATASETS[0];
    return envelope(found);
  }
  if (/^\/proxy\/v1\/datasets\/[^/]+\/graph$/.test(route)) {
    // 返回空图谱：详情页侧栏不出现「知识图谱」项，页签固定 5 个
    return envelope({ graph: {} });
  }
  if (route === '/agents/chat/sessions') return send(SESSIONS, true);
  // 不存在的会话:与真实网关一致返回 404,页面据此显示「会话不存在或已被删除」
  if (pathname.includes('/sessions/e2e-shell-missing')) {
    res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ code: 404, message: 'session not found' }));
    return;
  }
  if (route === '/service-health') {
    return envelope({ generatedAt: new Date().toISOString(), services: {} });
  }
  // 其余接口一律返回空列表：页面显示空态，布局照常渲染
  return send([], true);
}

/** 启动桩服务；dist 为构建产物目录 */
export function startStubServer({ dist, port = 0 }) {
  const root = path.resolve(dist);
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      let pathname;
      try {
        pathname = decodeURIComponent(
          new URL(req.url, 'http://x').pathname,
        );
      } catch {
        // 畸形的请求行或百分号编码(如 /%):回 400,不让它把整个进程带崩
        res.writeHead(400);
        return res.end();
      }
      if (pathname.includes('/api/')) return bffStub(pathname, res);
      const rel = pathname === '/' ? 'index.html' : pathname;
      const file = path.join(root, rel);
      const sendIndex = () => {
        res.writeHead(200, {
          'content-type': MIME['.html'],
          'cache-control': 'no-store',
        });
        fs.createReadStream(path.join(root, 'index.html')).pipe(res);
      };
      // 目录穿越防护 + SPA 回退。带上分隔符再比:只比前缀的话,
      // 同前缀的兄弟目录(如 dist 与 dist-old)也能通过
      if (!file.startsWith(root + path.sep)) {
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
        read: (rel) => fs.readFileSync(path.join(root, rel), 'utf8'),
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

  /** 新建页面目标并连接；base 形如 http://127.0.0.1:9333 */
  static async connect(base) {
    const created = await (
      await fetch(`${base}/json/new?about:blank`, { method: 'PUT' })
    ).json();
    const targets = await (await fetch(`${base}/json/list`)).json();
    const page = targets.find((t) => t.id === created.id);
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
      const drop = () =>
        this.listeners.set(
          event,
          (this.listeners.get(event) ?? []).filter((f) => f !== fn),
        );
      const timer = setTimeout(
        () => {
          // 超时后监听器不会自己摘掉:留着的话,下次该事件到来还会白白响应一次
          drop();
          reject(new Error(`等待事件超时：${event}`));
        },
        timeout,
      );
      const fn = (params) => {
        clearTimeout(timer);
        drop();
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

/** 设置视口；mobile 为真时启用触摸模拟（手机 / 平板），桌面视口保持鼠标环境 */
export async function setViewport(
  cdp,
  width,
  height,
  { mobile = width < 768, dpr = mobile ? 2 : 1 } = {},
) {
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: dpr,
    mobile,
  });
  // 触摸模拟会改写 (hover) / (pointer) 媒体查询:桌面视口关掉,量到的才是桌面的样子
  await cdp.send('Emulation.setTouchEmulationEnabled', {
    enabled: mobile,
    maxTouchPoints: 5,
  });
  await sleep(400);
}

/** 打开页面并等应用壳挂载 */
export async function openPage(cdp, url, { settle = 2500 } = {}) {
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  const loaded = cdp.once('Page.loadEventFired', 30000).catch(() => null);
  await cdp.send('Page.navigate', { url });
  await loaded;
  await cdp.waitFor(
    `document.readyState === 'complete' && document.querySelectorAll('#root *').length > 30`,
    { timeout: 30000 },
  );
  await sleep(settle);
}

/** 取元素中心点（CSS 像素）；元素不存在或不可见返回 null */
export async function centerOf(cdp, expression) {
  const raw = await cdp.eval(
    `(() => {
      const el = ${expression};
      if (!el) return null;
      const b = el.getBoundingClientRect();
      if (b.width <= 0 || b.height <= 0) return null;
      return JSON.stringify({ x: b.left + b.width / 2, y: b.top + b.height / 2 });
    })()`,
    { awaitPromise: false },
  );
  return raw ? JSON.parse(raw) : null;
}

/** 触摸点击（按下 → 抬起） */
export async function tap(cdp, x, y) {
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x, y }],
  });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** 鼠标点击（移动 → 按下 → 抬起） */
export async function click(cdp, x, y) {
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseMoved',
    x,
    y,
    button: 'none',
  });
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

/** 触摸滑动 */
export async function swipe(cdp, x, y, dx, dy = 0, steps = 12) {
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x, y }],
  });
  for (let i = 1; i <= steps; i += 1) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: x + (dx * i) / steps, y: y + (dy * i) / steps }],
    });
    await sleep(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** 真实按键（按下 → 抬起）；modifiers：Alt=1 Ctrl=2 Meta=4 Shift=8 */
export async function pressKey(
  cdp,
  key,
  windowsVirtualKeyCode,
  code = key,
  { modifiers = 0 } = {},
) {
  const base = { key, code, windowsVirtualKeyCode, modifiers };
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    ...base,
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
// 只读布局探针（在页面内求值，返回 JSON 字符串；对基线与目标 DOM 都安全）
// ---------------------------------------------------------------------------

const PROBE_PRELUDE = `
  const vw = innerWidth;
  const cls = (el) => String(el.className?.baseVal ?? el.className ?? '').replace(/\\s+/g, ' ');
  const rect = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }; };
  const shown = (el) => { if (!el) return false; const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  // 元素自身（不含后代图标）可见的文字。只统计叶子 span：导航项是
  // span>span 的两层结构（外层管布局、内层是文字），两层都算会把文字拼两遍
  const ownText = (el) => [...el.querySelectorAll('span')]
    .filter((s) => !s.querySelector('span') && s.getClientRects().length > 0 && getComputedStyle(s).display !== 'none' && s.textContent.trim())
    .map((s) => s.textContent.trim()).join('');
  const inViewport = (b) => b && b.x >= -1 && b.x + b.w <= vw + 1;
`;

/** 顶栏：内联导航、菜单按钮、搜索入口、溢出情况 */
export const PROBE_HEADER = `(() => { ${PROBE_PRELUDE}
  const header = document.querySelector('[data-testid="auth-status"]')?.parentElement ?? null;
  // 内联导航:外面包了一层容器(两端渐隐定位用),所以按后代查找而不是直接子元素
  const nav = header ? header.querySelector('nav') : null;
  const nb = nav?.getBoundingClientRect();
  const navItems = nav ? [...nav.querySelectorAll('a')].map((a) => { const b = a.getBoundingClientRect(); return { text: a.textContent.trim(), x: Math.round(b.left), w: Math.round(b.width), h: Math.round(b.height), fully: shown(nav) && b.left >= nb.left - 0.5 && b.right <= nb.right + 0.5 }; }) : [];
  const wordmark = header?.querySelector('a[href="/"] span') ?? null;
  return JSON.stringify({
    vw,
    header: header ? { ...rect(header), sw: header.scrollWidth, cw: header.clientWidth } : null,
    nav: nav && shown(nav) ? { ...rect(nav), sw: nav.scrollWidth, cw: nav.clientWidth, sl: nav.scrollLeft, ox: getComputedStyle(nav).overflowX } : null,
    navItems,
    fullyVisible: navItems.filter((i) => i.fully).map((i) => i.text),
    active: nav ? (nav.querySelector('a[aria-current="page"]')?.textContent.trim() ?? null) : null,
    menuButton: shown(document.querySelector('[data-testid="app-menu-button"]')) ? { ...rect(document.querySelector('[data-testid="app-menu-button"]')), label: document.querySelector('[data-testid="app-menu-button"]').getAttribute('aria-label') } : null,
    searchToggle: shown(document.querySelector('[data-testid="global-search-toggle"]')) ? rect(document.querySelector('[data-testid="global-search-toggle"]')) : null,
    searchInput: shown(document.querySelector('[data-testid="global-search"] input')) ? rect(document.querySelector('[data-testid="global-search"] input')) : null,
    wordmark: shown(wordmark),
    authStatus: rect(document.querySelector('[data-testid="auth-status"]')),
  });
})()`;

/** 抽屉（Radix Dialog）：可见的 [role=dialog] 列表 */
export const PROBE_DIALOGS = `(() => { ${PROBE_PRELUDE}
  return JSON.stringify([...document.querySelectorAll('[role="dialog"]')].filter(shown).map((d) => ({
    testId: d.getAttribute('data-testid'),
    ...rect(d),
    inViewport: inViewport(rect(d)),
    // 可点击的菜单项：带文字的按钮与链接。排除的是「按钮里面再嵌的链接」，
    // 按钮自身要保留（closest 会匹配到元素自己）
    items: [...d.querySelectorAll('button, a')].filter((b) => shown(b) && ownText(b) && (b.tagName === 'BUTTON' || !b.closest('button'))).map((b) => ({ text: ownText(b), label: b.getAttribute('aria-label') || '', ...rect(b) })),
    text: d.innerText.replace(/\\s+/g, ' ').slice(0, 400),
  })));
})()`;

/** 二级导航：页签条 / 菜单按钮 / 左侧栏 */
export const PROBE_HUB = `(() => { ${PROBE_PRELUDE}
  const aside = document.querySelector('main aside');
  const asideItems = aside ? [...aside.querySelectorAll('nav button, nav a')].map((b) => ({ label: b.getAttribute('aria-label') || b.textContent.trim(), ...rect(b) })) : [];
  const tabs = [...document.querySelectorAll('[data-testid$="-mobile-tabs"]')].find(shown) ?? null;
  const tabItems = tabs ? [...tabs.querySelectorAll('button, a')].map((b) => { const r = rect(b); return { text: ownText(b), ...r, inViewport: inViewport(r) }; }) : [];
  const menuButton = [...document.querySelectorAll('[data-testid$="-mobile-menu-button"]')].find(shown) ?? null;
  // 内容区是壳(section)的最后一个子元素
  const shell = aside?.parentElement ?? null;
  const content = shell ? shell.lastElementChild : null;
  return JSON.stringify({
    vw,
    aside: aside && shown(aside) ? { ...rect(aside), items: asideItems.length, withText: asideItems.filter((i) => i.label && i.w > 48).length } : null,
    tabs: tabs ? { ...rect(tabs), sw: tabs.scrollWidth, cw: tabs.clientWidth, items: tabItems, allHaveText: tabItems.length > 0 && tabItems.every((i) => i.text.length > 0), shownItems: tabItems.filter((i) => i.inViewport).length } : null,
    menuButton: menuButton ? rect(menuButton) : null,
    content: content ? rect(content) : null,
  });
})()`;

/** 聊天页：聊天卡片、会话栏、右侧面板 */
export const PROBE_CHAT = `(() => { ${PROBE_PRELUDE}
  const card = document.querySelector('[data-testid="chat-detail-card"]') ?? document.querySelector('[data-testid="chat-detail"] article > div');
  const sessions = document.querySelector('[data-testid="chat-detail-sessions"]');
  const settings = document.querySelector('[data-testid="chat-detail-settings"]');
  const workspace = document.querySelector('[data-testid="chat-workspace"]');
  const pos = (el) => { if (!el || !shown(el)) return null; const cs = getComputedStyle(el); return { ...rect(el), position: cs.position }; };
  return JSON.stringify({
    vw,
    card: rect(card),
    sessions: pos(sessions),
    sessionItems: sessions ? sessions.querySelectorAll('[data-testid="chat-detail-session-item"]').length : 0,
    toggle: shown(document.querySelector('[data-testid="chat-detail-sessions-toggle"]')) ? rect(document.querySelector('[data-testid="chat-detail-sessions-toggle"]')) : null,
    settings: pos(settings),
    workspace: pos(workspace),
  });
})()`;

/** 知识库详情页：侧栏 / 页签条 / 内容区 */
export const PROBE_DATASET = `(() => { ${PROBE_PRELUDE}
  const aside = document.querySelector('main aside');
  // 窄屏:名称行 + 页签条;内容区是它的下一个兄弟元素
  const mobileNav = document.querySelector('[data-testid="dataset-mobile-nav"]');
  const tabs = [...document.querySelectorAll('[data-testid$="-mobile-tabs"]')].find(shown) ?? null;
  const tabItems = tabs ? [...tabs.querySelectorAll('button, a')].map((b) => { const r = rect(b); return { text: ownText(b), ...r, inViewport: inViewport(r) }; }) : [];
  const content = mobileNav ? mobileNav.nextElementSibling : aside?.nextElementSibling ?? null;
  return JSON.stringify({
    vw,
    aside: aside && shown(aside) ? { ...rect(aside), withText: [...aside.querySelectorAll('nav button, nav a')].filter((b) => ownText(b)).length } : null,
    tabs: tabs ? { ...rect(tabs), items: tabItems, allHaveText: tabItems.length > 0 && tabItems.every((i) => i.text.length > 0) } : null,
    content: content ? rect(content) : null,
  });
})()`;

export const json = (cdp, expression) =>
  cdp.eval(expression, { awaitPromise: false }).then(JSON.parse);
