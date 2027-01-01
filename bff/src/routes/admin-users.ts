import { Hono, type Context } from 'hono';
import { getCookie } from 'hono/cookie';
import {
  IDP_SESSION_COOKIE,
  resolveUidAssertion as resolveUidAssertionDefault,
} from '../services/uid-assertion-exchange';
import {
  getKbPlatformBaseUrl,
  getKbPlatformSelfUrl,
  getKbPlatformServiceToken,
} from '../utils/kb-platform-base-url';
import { streamResponse } from '../utils/response';

const UPSTREAM_TIMEOUT_MS = 30_000;
/**
 * 单用户删除的「同步窗口」。
 *
 * 这条路由背后是跨对象存储、文档索引与 memories 的级联：正常几秒，大账号可达
 * 分钟级。rag-server 侧的级联已脱离请求上下文（`context.WithoutCancel`，见
 * admin_users.go），客户端放弃不会中断它，因此这里给一个小窗口：
 * - 窗口内答完（拒绝、快删）→ 原样透传真实的 200/400；
 * - 窗口内没答完 → 回 202「已受理」，由控制台轮询用户列表确认结果，
 *   既不假装成功、也不把「还在跑」误读成 502。
 */
const USER_DELETE_ACCEPT_MS = 5_000;
const REQUEST_ID_HEADER = 'X-Request-Id';
const SINGLE_USER_DELETE = /^\/api\/v1\/admin\/users\/[^/]+$/;
const MAX_PROXY_BODY_BYTES = 8 * 1024 * 1024;

type OwnershipRule = { methods: string[]; matches: (path: string) => boolean };

/**
 * 平台自述能力的归属面：`version` / `log_levels`。
 *
 * 这两条与 `KB_PLATFORM_ADMIN_UPSTREAM` **无关**，恒由 kb-platform 承接——业务六域
 * 切到 rag-server 之后，rag-server 仍然没有这两个端点（log_levels 作用于
 * kb-platform 自己的 logger）。此前按上游整表切换，rag-server 模式下它们回落
 * Flask，一旦 Flask admin 下线就变成必然 502（A2 决策，2026-11-29）。
 *
 * 会话端点不在这里：默认拓扑下 nginx/vite 的 `^~ /api/v1/admin` 兜底把它们直发
 * Flask，本模块即使登记也没有请求进来。S2 灰度要切它们，见 `SESSION_OWNED`。
 */
const PLATFORM_OWNED: OwnershipRule[] = [
  { methods: ['GET'], matches: (p) => p === '/api/v1/admin/version' },
  { methods: ['GET', 'PUT'], matches: (p) => p === '/api/v1/admin/log_levels' },
];

/**
 * rag-server（E-1 终态的业务 admin 权威）的归属面。
 *
 * `GET /service_types/{type}`、`PUT/DELETE /services/{id}` 自 C8（2026-11-29）起
 * 两侧都已删除：Flask 的实现原本只是 `raise "not implemented"`，控制台也从未调用。
 * 不再登记，沿默认规则落到 Flask：`/service_types/...` 因无任何同名路径而 404，
 * `PUT/DELETE /services/{id}` 因同路径仍有 GET 而 405。
 * 会话端点见 `SESSION_OWNED`（只在上游切到 rag-server 时认领）。
 *
 * `DELETE /users/{email}` 自 A1-4 起归 rag-server：级联（对象存储、文档索引、
 * agent、memories）已在 Go 侧完整落地（F-D6-01 关闭）。rag-server 未接对象存储
 * 或文档引擎时该端点仍回 501，这是部署问题，不再回落 Flask（D-ADM-01 / D-ADM-15：
 * platform 态由 `KB_PLATFORM_RAG_URL` 指定承载级联的 rag-server）。级联可能跑几分钟，
 * 所以这条路由另走「5s 同步窗口 + 202 受理」（见 deleteUserWithAcceptWindow），
 * 控制台据此轮询用户列表确认，而不是等一个长请求或收到假失败。
 */
/**
 * `sandbox` 域（P2-8 交付）的归属面：**恒由 kb-platform 承接**，与上游开关无关。
 *
 * P2-9 起 rag-server 侧五条已退役（缺省 501，只有 `RAG_GO_ADMIN_LEGACY_SANDBOX=legacy`
 * 才恢复），所以这条域不能跟着 `KB_PLATFORM_ADMIN_UPSTREAM` 走：否则切流后沙箱页会
 * 打到「明确说自己不提供」的 rag-server。基址也必须用 `KB_PLATFORM_SELF_URL`，因为
 * `KB_PLATFORM_URL` 在切流后指向 rag-server。
 *
 * 必须逐方法认领：只登记两款上游都真实实现的五条。多认领会把未实现的方法
 * （如 `PUT /sandbox/config`）送进 kb-app 的 gin 路由树，那里没有该路由、也没开
 * `HandleMethodNotAllowed`，于是得到 404——既不是 405，也不会再回落给谁。
 */
const SANDBOX_OWNED: OwnershipRule[] = [
  { methods: ['GET'], matches: (p) => p === '/api/v1/admin/sandbox/providers' },
  {
    methods: ['GET'],
    matches: (p) =>
      /^\/api\/v1\/admin\/sandbox\/providers\/[^/]+\/schema$/.test(p),
  },
  {
    methods: ['GET', 'POST'],
    matches: (p) => p === '/api/v1/admin/sandbox/config',
  },
  { methods: ['POST'], matches: (p) => p === '/api/v1/admin/sandbox/test' },
];

/**
 * 是否属于 sandbox 域（恒归 kb-platform）。导出给用例断言，避免测试复制一份规则。
 */
export function sandboxOwned(method: string, path: string): boolean {
  const upper = method.toUpperCase();
  return SANDBOX_OWNED.some(
    (rule) => rule.methods.includes(upper) && rule.matches(path),
  );
}

const RAG_SERVER_OWNED: OwnershipRule[] = [
  {
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    matches: (p) =>
      p === '/api/v1/admin/users' || p.startsWith('/api/v1/admin/users/'),
  },
  {
    methods: ['GET'],
    matches: (p) =>
      p === '/api/v1/admin/services' ||
      /^\/api\/v1\/admin\/services\/[^/]+$/.test(p),
  },
  { methods: ['GET'], matches: (p) => p === '/api/v1/admin/configs' },
  { methods: ['GET'], matches: (p) => p === '/api/v1/admin/environments' },
  { methods: ['GET', 'PUT'], matches: (p) => p === '/api/v1/admin/variables' },
];

/**
 * kb-platform（kb-app）在 P2-2 / P2-4 / P2-5 / P2-8 里接回的业务面。
 *
 * 这是第三张归属表：`platform`（缺省）态下，Go 上游是 kb-platform，能答的业务面
 * **只有这些**；未列出的（roles、会话端点…）仍然回落 Flask。rag-server 态不看这张表，
 * 它用 `RAG_SERVER_OWNED`（全域）。
 *
 * 与 `RAG_SERVER_OWNED` 的两处刻意不同：
 * - `services` 的 PUT / DELETE：rag-server 在 C8 删了这两条（405），kb-app 是真实语义
 *   （改/注销 catalog 实例），所以这里认领；
 * - `DELETE /users/{email}`：kb-app 恒 501（级联依赖对象存储与文档引擎）。platform
 *   态下这条请求不发给 kb-app，而是直发 `KB_PLATFORM_RAG_URL` 指向的 rag-server
 *   （D-ADM-01 路径 A）；未配置该变量时才按本表问 kb-app 并如实透出 501。
 *
 * `sandbox`（P2-8）复用 `SANDBOX_OWNED`，与 `RAG_SERVER_OWNED` 完全同形。少认领会
 * 回到「转发 Flask → 旧路由已删 → 404」，多认领也只会拿到 kb-app 的 404（gin 未开
 * `HandleMethodNotAllowed`，不存在 405）——两边都是 404，所以宁可按方法精确认领。
 */
const KB_APP_OWNED: OwnershipRule[] = [
  {
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    matches: (p) =>
      p === '/api/v1/admin/users' || p.startsWith('/api/v1/admin/users/'),
  },
  {
    methods: ['GET', 'PUT', 'DELETE'],
    matches: (p) =>
      p === '/api/v1/admin/services' ||
      /^\/api\/v1\/admin\/services\/[^/]+$/.test(p),
  },
  { methods: ['GET'], matches: (p) => p === '/api/v1/admin/configs' },
  { methods: ['GET'], matches: (p) => p === '/api/v1/admin/environments' },
  { methods: ['GET', 'PUT'], matches: (p) => p === '/api/v1/admin/variables' },
  ...SANDBOX_OWNED,
];

/**
 * 是否属于 kb-app 已交付的业务面。导出给用例断言三态分流，避免测试重复一份规则。
 */
export function kbAppOwned(method: string, path: string): boolean {
  const upper = method.toUpperCase();
  return KB_APP_OWNED.some(
    (rule) => rule.methods.includes(upper) && rule.matches(path),
  );
}

/**
 * 是否属于平台自述能力（`version` / `log_levels`）。与上游开关无关。
 */
export function platformOwned(method: string, path: string): boolean {
  const upper = method.toUpperCase();
  return PLATFORM_OWNED.some(
    (rule) => rule.methods.includes(upper) && rule.matches(path),
  );
}

/**
 * 会话端点（login / logout / auth）的归属面，**仅在 rag-server 模式下生效**。
 *
 * S2 之前这里刻意留空：nginx/vite 的 `^~ /api/v1/admin` 兜底把这三条直发 Flask，
 * 本模块没有挂载点，控制台也不经 BFF。灰度要求它们能切到 rag-server，因此
 * 认领（本表）与挂载（`ADMIN_PROXIED_PATHS`）必须同时具备——只改
 * `KB_PLATFORM_ADMIN_UPSTREAM` 是不够的，请求根本到不了这里。
 *
 * 默认（platform / Flask）不认领：回滚只需把开关改回去，不依赖 BFF 版本回退。
 * rag-server 回 501（admin 未装配）时仍走通用回落，Flask 继续兜底。
 */
const SESSION_OWNED: OwnershipRule[] = [
  { methods: ['POST'], matches: (p) => p === '/api/v1/admin/login' },
  { methods: ['GET', 'POST'], matches: (p) => p === '/api/v1/admin/logout' },
  { methods: ['GET'], matches: (p) => p === '/api/v1/admin/auth' },
];

function sessionOwned(method: string, path: string): boolean {
  return SESSION_OWNED.some(
    (rule) => rule.methods.includes(method) && rule.matches(path),
  );
}

/**
 * 该 (method, path) 是否由当前 Go 上游承接。
 *
 * - 平台自述能力恒归 kb-platform；
 * - `sandbox` 域恒归 kb-platform（P2-9 起 rag-server 侧已退役，与开关无关）；
 * - `rag-server` 态：其余业务面（含会话三端点）全部由 rag-server 承接；
 * - `platform`（缺省）态：kb-platform 承接它**已经交付**的业务域（`KB_APP_OWNED`），
 *   其余业务面回落 Flask。
 *
 * 三态因此是「kb-platform / rag-server / Flask」，同一请求只会去一处。
 */
export function ownedByGo(method: string, path: string): boolean {
  const upper = method.toUpperCase();
  if (platformOwned(upper, path)) return true;
  if (sandboxOwned(upper, path)) return true;
  if (goAdminUpstream() === 'rag-server') {
    if (sessionOwned(upper, path)) return true;
    return RAG_SERVER_OWNED.some(
      (rule) => rule.methods.includes(upper) && rule.matches(path),
    );
  }
  return kbAppOwned(upper, path);
}

/**
 * Which Go implementation answers the Go-owned business paths.
 *
 * - `platform`（缺省）：kb-platform。它承接 `KB_APP_OWNED` 里已交付的业务域
 *   （legacy 信封，原样透传），其余路径回落 Flask；平台自述能力仍是 v2 信封，
 *   由 `adaptV2ToFlask` 改写。
 * - `rag-server`：E-1 指定的业务 admin 权威，全域 legacy 信封，原样透传。
 *
 * 基址两者共用 `KB_PLATFORM_URL`，切上游只改这一个开关。
 */
export function goAdminUpstream(): 'platform' | 'rag-server' {
  return process.env.KB_PLATFORM_ADMIN_UPSTREAM?.trim().toLowerCase() ===
    'rag-server'
    ? 'rag-server'
    : 'platform';
}

/**
 * 承载单用户级联删除的 rag-server 上游（D-ADM-01 路径 A）。
 *
 * combined 镜像里 rag-server 与 kb-platform 同容器，entrypoint 用它自己的回环端口
 * 导出本变量；platform 态下这条请求因此不再问恒 501 的 kb-platform。未设置时返回
 * 空串，调用方保持旧行为（问 kb-platform，501 如实透出）。
 */
function ragCascadeBaseUrl(): string {
  return (process.env.KB_PLATFORM_RAG_URL?.trim() || '').replace(/\/+$/, '');
}

/**
 * 整段 admin 子树（P2-9，迁移 spec S3 / F-S3-01）。
 *
 * nginx 与 vite 的兜底已从「per-prefix → BFF，其余 → Flask」改成「整段 → BFF」，
 * 所以这里必须能接住**所有** admin 路径：认领的直发 Go，未认领的（`/roles`、
 * `/ping`、`/whitelist`…）由 `handle()` 回落 Flask。逐个补前缀的写法漏一个就会
 * 落进本模块的会话闸，带令牌是纯文本 404、不带令牌是 401 JSON（EXEC-S3-redline）。
 */
const ADMIN_ROOT = '/api/v1/admin';

/**
 * 前端历史基址 `/api/bff/proxy/v1`（全量 RAG 代理）。admin 请求若仍从这条链路
 * 进来，会先撞上 BFF 对 `/api/*` 的统一会话闸被 401（1b-rest R6-7）。这里把
 * admin 子树提前挂到会话闸之前，并在转发前把前缀归一化回 `/api/v1/admin/*`，
 * 让归属表照常分流给 Go/Flask，admin 身份由上游按 JWT 校验。
 */
const ADMIN_PROXY_ALIAS = '/api/bff/proxy/v1/admin';

/** 把 `ADMIN_PROXY_ALIAS` 前缀归一化成 admin 服务真实路径。 */
export function normalizeAdminPath(path: string): string {
  if (path === ADMIN_PROXY_ALIAS) return '/api/v1/admin';
  if (path.startsWith(`${ADMIN_PROXY_ALIAS}/`)) {
    return `/api/v1/admin${path.slice(ADMIN_PROXY_ALIAS.length)}`;
  }
  return path;
}

export type AdminUserFetch = typeof fetch;

export interface AdminUserRouteDeps {
  upstreamFetch?: AdminUserFetch;
  /**
   * U18-b（D7）：为 kb-app 管理面解析 uid 断言（aud=kb-app）。缺省走真实
   * resolveUidAssertion（IdP 直通交换链）；取不到断言时保持 legacy 会话通道。
   */
  resolveUidAssertion?: (
    sessionKey: string,
    aud: string,
  ) => Promise<string | null>;
}

export function getFlaskAdminBaseUrl(): string {
  // F-ER-04b (e2erecheck 2026-12-12): "Flask"=kb-app Python API(:9380)。旧默认
  // 9381 现为 Go kb-platform——未认领 admin 路径打过去只会 404。显式
  // INTELLECT_ADMIN_URL 优先，其次复用 INTELLECT_RAG_URL（两者同指 Python 面），
  // 最后字面缺省 9380。
  return (
    process.env.INTELLECT_ADMIN_URL?.trim() ||
    process.env.INTELLECT_RAG_URL?.trim() ||
    'http://127.0.0.1:9380'
  ).replace(/\/+$/, '');
}

type ProxyRequest = {
  method: string;
  path: string;
  search: string;
  headers: Headers;
  body?: BodyInit;
};

type LimitedBody =
  | { kind: 'none' }
  | { kind: 'too-large' }
  | { kind: 'body'; body: Uint8Array<ArrayBuffer> };

function declaredLength(req: Request): number | undefined {
  const raw = req.headers.get('content-length');
  if (!raw) return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

/**
 * Read the request body while enforcing MAX_PROXY_BODY_BYTES *during* the read.
 * This route is mounted before the BFF user authentication, so buffering first
 * and checking the size afterwards would let an anonymous caller exhaust the
 * process memory with a single oversized upload.
 */
async function readBodyLimited(req: Request): Promise<LimitedBody> {
  const declared = declaredLength(req);
  if (declared !== undefined && declared > MAX_PROXY_BODY_BYTES) {
    return { kind: 'too-large' };
  }
  const stream = req.body;
  if (!stream) return { kind: 'none' };

  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > MAX_PROXY_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        return { kind: 'too-large' };
      }
      chunks.push(value);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // already released by cancel(); nothing left to unlock
    }
  }
  const merged = new Uint8Array(total);
  let written = 0;
  for (const chunk of chunks) {
    merged.set(chunk, written);
    written += chunk.byteLength;
  }
  return { kind: 'body', body: merged };
}

function payloadTooLarge(): Response {
  return new Response(
    JSON.stringify({ code: 41300, message: 'payload too large', data: null }),
    { status: 413, headers: { 'Content-Type': 'application/json' } },
  );
}

async function fetchUpstream(
  upstreamFetch: AdminUserFetch,
  baseUrl: string,
  req: ProxyRequest,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    return await upstreamFetch(`${baseUrl}${req.path}${req.search}`, {
      method: req.method,
      headers: req.headers,
      body: req.body,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}

function upstreamError(err: unknown): Response {
  const message =
    err instanceof Error && err.name === 'AbortError'
      ? 'admin upstream timeout'
      : 'admin upstream unreachable';
  return new Response(JSON.stringify({ code: 50200, message, data: null }), {
    status: 502,
    headers: { 'Content-Type': 'application/json' },
  });
}

/**
 * 上游地址只保留 origin + path：query 可能带 var_name 之类的业务参数，定位问题
 * 只需要知道「打到了哪个服务、哪条路径」，不需要把它抄进错误消息。
 */
function upstreamLabel(upstreamUrl?: string): string {
  if (!upstreamUrl) return 'unknown';
  try {
    const parsed = new URL(upstreamUrl);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return 'unknown';
  }
}

/**
 * 上游不是 v2 信封时的统一错误。带上 content-type 与上游地址，是因为最常见的
 * 踩坑形态是「归属表或 KB_PLATFORM_URL 指错，上游其实是 Flask / 网关返回 HTML」，
 * 原先只回一句 invalid 会把这条线索吞掉（2026-11-29 现网 502 复盘）。
 */
function invalidUpstreamResponse(
  upstream: Response,
  upstreamUrl?: string,
): Response {
  const contentType = upstream.headers.get('content-type') || 'missing';
  return new Response(
    JSON.stringify({
      code: 50200,
      message: `invalid kb-platform response (content-type: ${contentType}, upstream: ${upstreamLabel(upstreamUrl)})`,
      data: null,
    }),
    { status: 502, headers: { 'Content-Type': 'application/json' } },
  );
}

/** Convert Go's real-HTTP-status envelope to the Flask shape AgentUI consumes. */
export async function adaptV2ToFlask(
  upstream: Response,
  upstreamUrl?: string,
): Promise<Response> {
  let payload: { code?: unknown; message?: unknown; data?: unknown };
  try {
    payload = await upstream.json();
  } catch {
    return invalidUpstreamResponse(upstream, upstreamUrl);
  }
  if (typeof payload.code !== 'number' || typeof payload.message !== 'string') {
    return invalidUpstreamResponse(upstream, upstreamUrl);
  }
  const success =
    upstream.status >= 200 && upstream.status < 300 && payload.code === 0;
  const headers = new Headers({ 'Content-Type': 'application/json' });
  // 服务端分页的总数：Go 把匹配行数放在 X-Total-Count，body 保持 Flask 的裸数组
  // 形状，BFF 重写响应时把这个头带下去（同源请求，前端可直接读取）。
  const total = upstream.headers.get('x-total-count');
  if (success && total) headers.set('X-Total-Count', total);
  // 缺省页大小把结果截断到 5000 行时 Go 会标 X-Truncated（1b-residual C5），
  // 前端据此提示用户用搜索缩小范围，而不是以为"就这么多用户"。
  if (success && upstream.headers.get('x-truncated') === 'true') {
    headers.set('X-Truncated', 'true');
  }
  // /services 的逐后端探测耗时由 Go 写在 X-Probe-Duration-Ms（1b-residual C4），
  // 原样透传，便于从浏览器侧核对慢后端。
  const probeDuration = upstream.headers.get('x-probe-duration-ms');
  if (success && probeDuration)
    headers.set('X-Probe-Duration-Ms', probeDuration);
  return new Response(
    JSON.stringify({
      code: payload.code,
      message: payload.message,
      data: success ? payload.data : null,
    }),
    { status: 200, headers },
  );
}

/**
 * 上游 501 时是否还值得再问 Flask。
 *
 * P2-9 起 Flask 的业务 handler 已删，它的最小保留集只剩：会话三端点、`/ping`、
 * 单用户删除（存储级联只在 Python 侧完整，kb-app 的同一路由恒 501）与 internal_api。
 * 因此 501 回落面**只按保留集判定**：其余 501 原样透传，保留上游给出的真实原因，
 * 而不是换成 Flask 的 404。sessionOwned 同时覆盖了「会话端点仍是回滚路径」这一点。
 */
/**
 * Flask admin 是否还能回答这条 501。D-ADM-15 之后它只剩会话端点：
 * 单用户删除改由 `KB_PLATFORM_RAG_URL` 的级联上游承接，501 表示部署缺依赖，
 * 应当如实透出而不是换成 Flask 的 404。
 */
function flaskCanAnswer(method: string, path: string): boolean {
  const upper = method.toUpperCase();
  return sessionOwned(upper, path);
}

export function createAdminUserRoutes(deps: AdminUserRouteDeps = {}): Hono {
  const upstreamFetch = deps.upstreamFetch ?? fetch;
  const resolveAssertion =
    deps.resolveUidAssertion ?? resolveUidAssertionDefault;
  const routes = new Hono();

  const handle = async (c: Context): Promise<Response> => {
    const method = c.req.method.toUpperCase();
    const headers = new Headers();
    // `x-forwarded-for` / `x-real-ip` 必须透传：rag-server 的登录限流默认按
    // `RemoteAddr` 计数，只有 `RAG_GO_TRUST_PROXY=true` 时才看 XFF 的**最后一跳**。
    // 不透传的话，切流后所有管理员在 rag-server 眼里都是 BFF 一个 IP，10 次/分
    // 的每 IP 预算会退化成全局限流（F-S2-02）。
    //
    // 安全性依赖部署：nginx 用 `$proxy_add_x_forwarded_for` 把真实客户端**追加**
    // 在最后，rag-server 取的正是最后一跳，所以客户端伪造的值不会生效。前提是
    // rag-server/BFF 只能经边缘进入；若 BFF 端口可直接访问，攻击者可以每次换一个
    // XFF 值来重置限额，此时应保持 `RAG_GO_TRUST_PROXY=false`。
    for (const name of [
      'content-type',
      'accept',
      'authorization',
      'cookie',
      'x-forwarded-for',
      'x-real-ip',
    ]) {
      const value = c.req.header(name);
      if (value) headers.set(name, value);
    }
    // C10（v2 §3.6 B2 / D-KBC-13）：管理面经门面 `/kb/admin/` 腿时，nginx 的
    // `_legacy_auth` 要求 X-Intellect-Service-Token（与 KB_PLATFORM_RAG_SERVICE_TOKEN
    // 同值）。身份仍由透传的 admin session（authorization/cookie）证明——kb-platform
    // 的 RequireAdminSession 独立验它；这里只补门面放行所需的服务令牌。
    const adminServiceToken = getKbPlatformServiceToken();
    if (adminServiceToken) {
      headers.set('x-intellect-service-token', adminServiceToken);
    }
    // U18-b（D7）：kb-app 运维管理面双通道——SSO 会话存在时附带 uid 断言
    // （aud=kb-app），由 kb-app 校验并按其应用权限点（app/kb-app:platform-admin
    // 全量 / ops-read 只读）放行。取不到断言时保持原有 legacy 会话通道。
    const idpSessionKey = getCookie(c, IDP_SESSION_COOKIE);
    if (idpSessionKey) {
      const assertion = await resolveAssertion(
        idpSessionKey,
        (process.env.BFF_UID_ASSERTION_AUD_RAG ?? '').trim() || 'kb-app',
      );
      if (assertion) {
        headers.set('X-UID-Assertion', assertion);
      }
    }

    let body: BodyInit | undefined;
    if (method !== 'GET' && method !== 'HEAD') {
      // GET bodies are not forwarded: the fetch spec (and undici) reject a request
      // whose method is GET/HEAD but carries a body, so `GET /variables` with
      // {"var_name": ...} stays available on the admin port only, never here.
      const read = await readBodyLimited(c.req.raw);
      if (read.kind === 'too-large') return payloadTooLarge();
      if (read.kind === 'body') body = read.body;
    }

    const req: ProxyRequest = {
      method,
      path: normalizeAdminPath(c.req.path),
      search: new URL(c.req.url).search,
      headers,
      body,
    };
    const mode = process.env.KB_PLATFORM_ADMIN?.trim().toLowerCase() || 'go';

    // python mode, or a path Go does not ship yet: Flask stays authoritative.
    if (mode === 'python' || !ownedByGo(method, req.path)) {
      return forwardToFlask(upstreamFetch, req);
    }

    // 平台自述能力与 sandbox 域恒发 kb-platform（独立基址）；其余业务面跟着开关走。
    const platformPath = platformOwned(method, req.path);
    const baseUrl =
      platformPath || sandboxOwned(method, req.path)
        ? getKbPlatformSelfUrl()
        : getKbPlatformBaseUrl();

    let go: Response;
    if (method === 'DELETE' && SINGLE_USER_DELETE.test(req.path)) {
      // 级联只有 rag-server 一家实现：rag-server 态用当前上游，platform 态用
      // 专供级联的 KB_PLATFORM_RAG_URL；都没有时才按通用规则问 kb-app。
      const cascadeBase =
        goAdminUpstream() === 'rag-server' ? baseUrl : ragCascadeBaseUrl();
      if (cascadeBase)
        return deleteUserWithAcceptWindow(upstreamFetch, cascadeBase, req);
    }
    try {
      go = await fetchUpstream(upstreamFetch, baseUrl, req);
    } catch (err) {
      return upstreamError(err);
    }

    // 501 means "the upstream cannot serve this" (store not configured, DELETE
    // /users/{email} whose cascade needs the object store, …). Flask owns the real
    // answer, so fall back rather than surfacing a stub — except for the domains
    // Flask no longer implements (`sandbox`), where the fallback would replace the
    // real reason with a 404 (see flaskCanAnswer).
    if (go.status === 501 && flaskCanAnswer(method, req.path)) {
      return forwardToFlask(upstreamFetch, req);
    }
    // 业务面（users / services / configs / environments / variables / sandbox）在两个
    // Go 上游里都输出 legacy 信封 + 真实 HTTP 状态码，原样透传：再走 adaptV2ToFlask
    // 会把 401/404 压成 200，反而破坏控制台的「401 清 token」与错误提示。
    // 只有平台自述能力（v2 信封）需要适配。
    if (!platformPath) {
      return streamResponse(go);
    }
    return adaptV2ToFlask(go, `${baseUrl}${req.path}`);
  };

  routes.all(ADMIN_ROOT, handle);
  routes.all(`${ADMIN_ROOT}/*`, handle);
  // 历史基址：整个 admin 子树（含 login/logout）先在会话闸之前接管。
  routes.all(ADMIN_PROXY_ALIAS, handle);
  routes.all(`${ADMIN_PROXY_ALIAS}/*`, handle);
  return routes;
}

/**
 * 单用户删除：在 `USER_DELETE_ACCEPT_MS` 内等真实结果，超时改回 202 受理。
 *
 * 超时后主动 abort 上游连接不会中断级联（服务端上下文已脱离），只是把 BFF 的
 * 连接还回去；控制台据此轮询用户列表，看到的是「用户已消失」而不是一条假的
 * 失败提示。
 *
 * 每个请求都带一个自生成的 `X-Request-Id`：rag-server 会复用它并写进
 * `admin user delete finished` 日志，202 的 `data` 再把它回显给调用方，
 * 「已受理」与「已完成」因此可以按同一 id 对账。
 */
async function deleteUserWithAcceptWindow(
  upstreamFetch: AdminUserFetch,
  baseUrl: string,
  req: ProxyRequest,
): Promise<Response> {
  const requestId = crypto.randomUUID();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), USER_DELETE_ACCEPT_MS);
  try {
    const go = await upstreamFetch(`${baseUrl}${req.path}${req.search}`, {
      method: req.method,
      headers: { ...req.headers, [REQUEST_ID_HEADER]: requestId },
      body: req.body,
      signal: controller.signal,
    });
    // 501：rag-server 没装配级联（缺对象存储或文档引擎）。Flask admin 已随
    // D-ADM-15 下线，回落只会把明确原因换成 404，因此如实透出。
    if (go.status === 501) return streamResponse(go);
    return streamResponse(go);
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return deletionAccepted(requestId, deletedEmail(req.path));
    }
    return upstreamError(err);
  } finally {
    clearTimeout(timer);
  }
}

// deletedEmail decodes the last path segment; a malformed escape stays raw so
// the accepted answer never fails on it.
function deletedEmail(path: string): string {
  const segment = path.slice(path.lastIndexOf('/') + 1);
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function deletionAccepted(requestId: string, email: string): Response {
  return new Response(
    JSON.stringify({
      code: 0,
      message:
        'User deletion accepted; the cascade is still running. Refresh the user list to confirm.',
      data: { request_id: requestId, email },
    }),
    { status: 202, headers: { 'Content-Type': 'application/json' } },
  );
}

async function forwardToFlask(
  upstreamFetch: AdminUserFetch,
  req: ProxyRequest,
): Promise<Response> {
  try {
    const flask = await fetchUpstream(
      upstreamFetch,
      getFlaskAdminBaseUrl(),
      req,
    );
    return streamResponse(flask);
  } catch (err) {
    return upstreamError(err);
  }
}

export const adminUserRoutes = createAdminUserRoutes();
