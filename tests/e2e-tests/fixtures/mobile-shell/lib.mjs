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

// ---------------------------------------------------------------------------
// 知识库详情子页的数据（阶段二「逐项适配」）。
// 时间与解析状态全部写死：文件列表里有「解析中」的文件时页面会每 5 秒轮询，
// 桌面像素比对就有噪声。kb-1 的 8 个文件都是稳定态，桌面回归用的是它；
// kb-2 另有一个「解析中」的文件，只在手机用例里看解析状态列。
// ---------------------------------------------------------------------------

const DOC_BASE_MS = Date.UTC(2026, 11, 8, 9, 0);

// 第 6、7 个是超长文件名（无空格长串 / 中英混排）：量表格单元格有没有被撑开
const DOC_NAMES = [
  'E2E 壳层文档 1.pdf',
  'E2E 壳层文档 2.docx',
  'E2E 壳层文档 3.xlsx',
  'E2E 壳层文档 4.md',
  'E2E 壳层文档 5.pptx',
  `E2E-long-unbroken-document-name-${'x'.repeat(64)}.pdf`,
  'E2E 壳层知识库年度总结报告附件之三关于移动端适配的补充说明材料最终版修订稿.pdf',
  'E2E 虚拟文档 8',
];

// 与前端 RunningStatus 枚举同名：UNSTART / CANCEL / DONE / FAIL / RUNNING
const DOC_STATES = ['DONE', 'FAIL', 'UNSTART', 'CANCEL', 'DONE', 'DONE', 'DONE', 'DONE'];

function documentsOf(datasetId) {
  return DOC_NAMES.map((name, i) => {
    const run =
      datasetId === 'e2e-shell-kb-2' && i === 1 ? 'RUNNING' : DOC_STATES[i];
    const virtual = i === 7;
    return {
      id: `e2e-shell-doc-${i + 1}`,
      dataset_id: datasetId,
      name,
      location: name,
      // 编号小的创建时间更晚
      create_time: DOC_BASE_MS - i * 3_600_000,
      update_time: DOC_BASE_MS - i * 1_800_000,
      create_date: '2026-12-08 09:00:00',
      update_date: '2026-12-08 10:00:00',
      created_by: USER.id,
      nickname: USER.nickname,
      size: 1024 * (24 + i * 260),
      token_num: 1200 + i * 860,
      chunk_count: 12 + i * 7,
      type: virtual ? 'virtual' : 'doc',
      suffix: virtual ? '' : name.split('.').pop().toLowerCase(),
      source_type: 'local',
      thumbnail: '',
      status: '1',
      run,
      progress: run === 'DONE' ? 1 : run === 'RUNNING' ? 0.6 : 0,
      progress_msg: run === 'FAIL' ? 'e2e: simulated parse failure' : '',
      process_begin_at: null,
      process_duration: 1.2,
      chunk_method: 'naive',
      pipeline_id: '',
      pipeline_name: '',
      parser_config: {
        chunk_token_num: 512,
        delimiter: '\n',
        layout_recognize: 'DeepDOC',
      },
      meta_fields: i === 0 ? { author: 'E2E', year: '2026' } : {},
    };
  });
}

const LOG_STATE_OF = ['DONE', 'DONE', 'FAIL', 'RUNNING', 'DONE', 'CANCEL'];

// 解析日志：文件页签与知识库页签共用一条列表，靠 log_type 区分
function logsOf(logType) {
  const datasetScope = logType === 'dataset';
  return Array.from({ length: 6 }, (_, i) => ({
    id: `e2e-log-${logType}-${i + 1}`,
    task_id: `e2e-task-${i + 1}`,
    document_id: `e2e-shell-doc-${i + 1}`,
    document_name: DOC_NAMES[i],
    document_suffix: DOC_NAMES[i].split('.').pop(),
    document_type: 'doc',
    name: DOC_NAMES[i],
    fileName: DOC_NAMES[i],
    kb_id: 'e2e-shell-kb-1',
    tenant_id: 'e2e',
    parser_id: 'naive',
    pipeline_id: datasetScope ? `e2e-pipeline-${i + 1}` : '',
    pipeline_title: datasetScope ? `E2E 数据管道 ${i + 1}` : '',
    avatar: '',
    source_type: 'local',
    task_type: i % 2 === 0 ? 'Parse' : 'Download',
    operation_status: LOG_STATE_OF[i],
    status: '1',
    progress: LOG_STATE_OF[i] === 'DONE' ? 1 : 0,
    progress_msg: '',
    process_begin_at: new Date(DOC_BASE_MS - i * 7_200_000).toISOString(),
    process_duration: 3.4 + i,
    path: [],
    dsl: {},
    create_time: DOC_BASE_MS - i * 7_200_000,
    update_time: DOC_BASE_MS - i * 7_100_000,
    create_date: '2026-12-08 09:00:00',
    update_date: '2026-12-08 09:10:00',
  }));
}

const VERSIONS = [
  {
    id: 3,
    datasetId: 'e2e-shell-kb-1',
    version: 'v3',
    note: 'E2E 说明',
    itemCount: 48,
    createdBy: 'e2e-shell',
    createdAt: '2026-12-09T10:20:30Z',
  },
  {
    id: 2,
    datasetId: 'e2e-shell-kb-1',
    version: 'v2',
    note: `E2E ${'long-note-'.repeat(12)}end`,
    itemCount: 36,
    createdBy: 'e2e-shell',
    createdAt: '2026-12-05T08:00:00Z',
  },
  {
    id: 1,
    datasetId: 'e2e-shell-kb-1',
    version: 'v1',
    note: '',
    itemCount: 12,
    createdBy: 'e2e-shell',
    createdAt: '2026-12-01T08:00:00Z',
  },
];

function bffStub(pathname, res, search = '') {
  const route = pathname.replace(/^.*?\/api\/bff/, '').split('?')[0];
  const fail = (status) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({ code: status, message: 'e2e: simulated server error' }),
    );
  };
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
    // 标识以 -fail 结尾的是「接口报错」知识库：没有预置条目，借第 1 个的属性另起一条
    const found =
      DATASETS.find((x) => x.id === detail[1]) ??
      (detail[1].endsWith('-fail')
        ? { ...DATASETS[0], id: detail[1], name: 'E2E 报错知识库' }
        : DATASETS[0]);
    return envelope(found);
  }
  if (/^\/proxy\/v1\/datasets\/[^/]+\/graph$/.test(route)) {
    // 返回空图谱：详情页侧栏不出现「知识图谱」项，页签固定 5 个
    return envelope({ graph: {} });
  }

  // ---- 知识库详情子页（阶段二）。-fail 知识库的列表类接口报错，页面据此弹出两种全局提示：
  // 文件与日志返回 500（走 notification，右上角）；统计返回业务错误码 100（走 message，顶部居中） ----
  const isFail = (id) => id.endsWith('-fail');
  // agent 模板(阶段二第二批:模板页的「使用模板」触屏常显与卡片布局)
  // bffStub 进来前已剥掉 /api/bff 前缀,这里匹配剥完的路径
  if (route === '/canvas/templates') {
    return envelope([
      {
        id: 'e2e-tpl-1',
        avatar: '',
        title: { zh: 'E2E 智能体模板', en: 'E2E Agent Template' },
        description: {
          zh: '用于触屏可见性验证的模板。',
          en: 'Template for touch visibility checks.',
        },
      },
      {
        id: 'e2e-tpl-2',
        avatar: '',
        title: { zh: 'E2E 数据流模板', en: 'E2E Dataflow Template' },
        description: {
          zh: '第二个模板,验证卡片布局。',
          en: 'Second template for layout checks.',
        },
      },
    ]);
  }
  const documents = route.match(/^\/proxy\/v1\/datasets\/([^/]+)\/documents$/);
  if (documents) {
    if (isFail(documents[1])) return fail(500);
    const docs = documentsOf(documents[1]);
    return envelope({ docs, total: docs.length });
  }
  // 业务错误码 100:请求本身是成功的,由前端拦截器弹「顶部居中」的提示
  const summary = route.match(
    /^\/proxy\/v1\/datasets\/([^/]+)\/ingestions\/summary$/,
  );
  if (summary) {
    if (isFail(summary[1])) {
      return send({ code: 100, message: 'e2e: simulated business error' });
    }
    return envelope({
      downloaded: 16,
      finished: 12,
      failed: 2,
      cancelled: 1,
      processing: 1,
    });
  }
  const ingestions = route.match(/^\/proxy\/v1\/datasets\/([^/]+)\/ingestions$/);
  if (ingestions) {
    if (isFail(ingestions[1])) return fail(500);
    const logs = logsOf(
      new URLSearchParams(search).get('log_type') === 'dataset'
        ? 'dataset'
        : 'file',
    );
    return envelope({ logs, total: logs.length });
  }
  const versions = route.match(
    /^\/tgc-aihub\/api\/v1\/datasets\/([^/]+)\/versions$/,
  );
  // 版本列表由页面自己发 fetch,不经过全局拦截器,报错也不会弹提示,所以不设报错分支
  if (versions) {
    return envelope({
      items: VERSIONS,
      nextCursor: '',
      hasMore: false,
      total: VERSIONS.length,
    });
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
      let url;
      let pathname;
      try {
        url = new URL(req.url, 'http://x');
        pathname = decodeURIComponent(url.pathname);
      } catch {
        // 畸形的请求行或百分号编码(如 /%):回 400,不让它把整个进程带崩
        res.writeHead(400);
        return res.end();
      }
      // 查询串一并交给桩接口:有的列表接口靠它区分取哪类数据(如日志的 log_type)
      if (pathname.includes('/api/')) return bffStub(pathname, res, url.search);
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
  // 内容区是名称行 / 侧栏的下一个兄弟元素;桌面上那层是 display:contents 的包装,取里面真正的子页根节点
  const shell = mobileNav ? mobileNav.nextElementSibling : aside?.nextElementSibling ?? null;
  const content = shell && getComputedStyle(shell).display === 'contents' ? shell.firstElementChild : shell;
  return JSON.stringify({
    vw,
    aside: aside && shown(aside) ? { ...rect(aside), withText: [...aside.querySelectorAll('nav button, nav a')].filter((b) => ownText(b)).length } : null,
    tabs: tabs ? { ...rect(tabs), items: tabItems, allHaveText: tabItems.length > 0 && tabItems.every((i) => i.text.length > 0) } : null,
    content: content ? rect(content) : null,
  });
})()`;

export const json = (cdp, expression) =>
  cdp.eval(expression, { awaitPromise: false }).then(JSON.parse);

/** 列出目录下（含子目录）指定扩展名的文件 */
export const listFiles = (dir, ext) =>
  fs
    .readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((d) => d.isFile() && d.name.endsWith(ext))
    .map((d) => path.join(d.parentPath ?? d.path, d.name));

// ---------------------------------------------------------------------------
// 执行器共用件：参数与标签、判定、页面上下文（真实点击 + 截图）、桌面回归截图。
// 从 mobile-shell 的 run.mjs 原样搬来，函数体未改，只把模块级变量换成了参数；
// 各函数自带的说明注释随代码一起搬了过来。
// ---------------------------------------------------------------------------

// 参数支持 `--key=value` 与 `--key value` 两种写法;单独出现的开关(如 --with-gates)取 true
export const parseArgs = (argv) => {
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

/**
 * 标签会拼进输出路径:限定为以字母数字开头的文件名片段,挡住 ../ 与路径分隔符;
 * 不合法时打印原因并以 2 退出
 */
export function guardLabel(label) {
  const value = String(label);
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value)) {
    console.error(
      `--label 只接受字母、数字、点、下划线与连字符,且以字母或数字开头:${value}`,
    );
    process.exit(2);
  }
  return value;
}

/**
 * 提交标识会拼进 git 命令:只接受 7～40 位十六进制,挡住命令注入;
 * 不合法时打印原因并以 2 退出
 */
export function guardCommit(value) {
  const v = String(value);
  if (!/^[0-9a-f]{7,40}$/i.test(v)) {
    console.error(`--baseline-commit 只接受 7～40 位十六进制的提交标识:${v}`);
    process.exit(2);
  }
  return v;
}

/** 结果文件要进仓库:仓库内的路径记成相对路径,不把本机目录带进去 */
export function relToRoot(value, root) {
  if (!value) return null;
  const v = String(value);
  return v.startsWith(root + path.sep) ? path.relative(root, v) : v;
}

/**
 * 探针是拼进页面执行的字符串,语法错了要到运行时才炸成一片假 FAIL:
 * 启动时先逐个过一遍 Function 解析,坏了一条立刻指出名字并以 2 退出
 */
export function assertProbes(map) {
  for (const [name, body] of Object.entries(map)) {
    try {
      // eslint-disable-next-line no-new-func
      new Function(String(body));
    } catch (error) {
      console.error(`探针 ${name} 语法错误:${error.message}`);
      process.exit(2);
    }
  }
}

/** 判定：cond 为真记 okMsg，否则记 failMsg */
export const NAV_LABELS = ['首页', '任务', '开发', '知识', '系统', '资源', '门户'];
export const expect = (cond, okMsg, failMsg) => ({
  pass: Boolean(cond),
  detail: cond ? okMsg : failMsg,
});

/** 页面上下文：当前视口、导航、真实点击、截图 */
export function createPageContext(
  cdp,
  { origin, shotsDir },
) {
  const ctx = {
    vp: { width: 390, height: 844, mobile: true },
    async viewport(width, height, { mobile = width < 768, dpr } = {}) {
      await setViewport(cdp, width, height, { mobile, dpr });
      ctx.vp = { width, height, mobile };
      await sleep(500);
    },
    async go(route, settle = 3200) {
      await cdp.send('Page.navigate', { url: `${origin}${route}` });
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
      const file = path.join(shotsDir, `${name}.png`);
      await screenshot(cdp, file);
      return path.basename(file);
    },
  };
  return ctx;
}

/** 按文字匹配并点击（selector 内第一个文字命中正则的可见元素） */
export async function pressMatch(cdp, ctx, selector, pattern) {
  const expr = `[...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => {
    const b = e.getBoundingClientRect();
    return b.width > 0 && b.height > 0 && new RegExp(${JSON.stringify(pattern.source)}).test(e.textContent);
  })`;
  await ctx.pressExpr(expr);
}

/** 触摸点遮罩关闭抽屉（抽屉在左侧，点屏幕最右侧） */
export async function tapBackdrop(cdp, ctx) {
  await sleep(700);
  await tap(cdp, ctx.vp.width - 10, ctx.vp.height / 2);
  await sleep(900);
}

/**
 * 截图前禁用动画、过渡与输入光标闪烁:内容里的动画帧(任务卡片上的小图标等)
 * 否则会成为两次截图之间的噪声,阈值就没法收紧。
 */
export const FREEZE_STYLE =
  '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}';

/**
 * 侧栏几何指纹:侧栏本身与其中的头部、底部、导航、链接、按钮的位置尺寸(取整到像素)。
 * 像素占比放得过「很小但不该动」的变化,几何指纹不会:差 1px 都算变。
 */
export const PROBE_ASIDES = `JSON.stringify((() => {
  const shown = (el) => { const b = el.getBoundingClientRect(); return b.width > 0 && b.height > 0; };
  const box = (el) => { const b = el.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)].join(':'); };
  return [...document.querySelectorAll('main aside')].filter(shown).map((aside) => ({
    box: box(aside),
    parts: [...aside.querySelectorAll('header, footer, nav, a, button')].filter(shown).map((el) => el.tagName.toLowerCase() + '@' + box(el)),
  }));
})())`;

/** 顶栏以下允许的变化占比。禁用动画后未改动的页面应为 0;「登出」按钮挪位那次是 0.036% */
export const PIXEL_THRESHOLD = 0.02;

/**
 * 比对两份侧栏指纹。位置尺寸有差异才算变化(moved);
 * 只是元素类型不同(如导航项由按钮改成链接)单独计数(retagged),不判失败。
 */
export function compareAsides(before = [], after = []) {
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

/**
 * 桌面视口打开一个页面并截图（截图前禁用动画），同时取顶栏几何与侧栏指纹。
 * 调用方自己开关 CDP 连接；base 是 DevTools 地址，origin 是站点源；
 * width / height 是桌面视口尺寸（鼠标环境、像素比 1），默认 1440×900。
 */
export async function capturePage({
  base,
  origin,
  route,
  width = 1440,
  height = 900,
}) {
  const cdp = await Cdp.connect(base);
  try {
    await setViewport(cdp, width, height, { mobile: false, dpr: 1 });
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
