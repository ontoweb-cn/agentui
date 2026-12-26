import { Hono, type Context } from 'hono';
import { randomUUID } from 'node:crypto';

import { getAuthSession } from '../middleware/auth-session';
import {
  invalidateAidevopsUserAssertion,
  resolveAidevopsUserAuth,
  type AidevopsUserAuthResult,
} from '../services/aidevops-user-auth';
import { isAidevopsEnabled } from '../services/features';
import { resolveMemberInfoFromContext } from '../services/member-id-resolver';

const routes = new Hono();
const PREFIXES = ['/api/bff/aidevops', '/aidevops'] as const;
const DATASET_DETAIL_PATH = /^\/dataset_modelview\/api\/(\d+)$/;
const DATASET_ITEMS_PATH = /^\/dataset_modelview\/api\/items(?:\/|$)/;
const DATASET_FALLBACK_PAGE_SIZE = 200;
/** 兜底翻页上限：避免不存在的 id 把单次请求放大成大量上游调用。 */
const DATASET_FALLBACK_MAX_PAGES = 3;
/** 兜底列表快照缓存：同一数据集缺失时不要在 TTL 内反复全量扫描上游。 */
const DATASET_FALLBACK_CACHE_TTL_MS = 60_000;
const UPSTREAM_TIMEOUT_MS = 5_000;
const DEFAULT_MAX_BODY_BYTES = 5 * 1024 * 1024;
const DATASET_LIST_COLUMNS = [
  'id',
  'name',
  'version',
  'label',
  'label_html',
  'describe',
  'owner',
  'path',
  'path_html',
  'download_url',
  'download_url_html',
  'features',
  'entries_num',
  'status',
  'segment',
];
const HTML_TEXT_FALLBACKS: Record<string, string> = {
  label_html: 'label',
  path_html: 'path',
  download_url_html: 'download_url',
};

let cachedCookie = '';
let cachedAt = 0;
const SESSION_TTL_MS = 30 * 60 * 1000;

/** 服务令牌（client_credentials）缓存。 */
let cachedToken = '';
let cachedTokenExp = 0;

let fallbackCache: { at: number; rows: unknown[] } | null = null;

function baseUrl(): string {
  return (process.env.AIDEVOPS_BASE_URL ?? 'http://127.0.0.1:5566').replace(
    /\/+$/,
    '',
  );
}

function credentials(): { username: string; password: string } | null {
  const username = process.env.AIDEVOPS_USERNAME?.trim();
  const password = process.env.AIDEVOPS_PASSWORD;
  return username && password ? { username, password } : null;
}

/**
 * 写操作授权：部署级开关（显式 true 才放行）+ 企业版角色校验。
 *
 * - 缺省关闭（fail-closed）：未显式配置 `AIDEVOPS_ALLOW_WRITE=true` 一律拒绝写。
 * - 企业版会话：要求全局 admin/owner 或任一团队 admin。上游用的是共享服务账号，
 *   审计无法区分真实用户，因此不能在 BFF 侧放任任意已登录用户改写数据集。
 */
async function canWrite(c: Context): Promise<boolean> {
  if (process.env.AIDEVOPS_ALLOW_WRITE?.trim().toLowerCase() !== 'true') {
    return false;
  }
  const session = getAuthSession(c);
  if (session?.authMode !== 'intellect-enterprise') return true;
  const member = await resolveMemberInfoFromContext(c);
  return Boolean(
    member &&
    (member.role === 'admin' ||
      member.role === 'owner' ||
      member.teamAdmin === true),
  );
}

function maxBodyBytes(): number {
  const value = Number(process.env.AIDEVOPS_MAX_BODY_BYTES ?? '');
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_MAX_BODY_BYTES;
}

async function login(): Promise<string> {
  const auth = credentials();
  if (!auth) {
    throw new Error('AIDEVOPS_USERNAME/AIDEVOPS_PASSWORD 未配置');
  }
  const response = await fetch(`${baseUrl()}/login/`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(auth).toString(),
    redirect: 'manual',
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  const setCookie = response.headers.get('set-cookie') ?? '';
  const match = /(?:^|,\s*)session=([^;]+)/.exec(setCookie);
  if (!match) {
    throw new Error(`Aidevops 登录失败（HTTP ${response.status}）`);
  }
  cachedCookie = `session=${match[1]}`;
  cachedAt = Date.now();
  return cachedCookie;
}

async function session(force = false): Promise<string> {
  if (!force && cachedCookie && Date.now() - cachedAt < SESSION_TTL_MS) {
    return cachedCookie;
  }
  return login();
}

function serviceCredentials(): {
  clientId: string;
  clientSecret: string;
} | null {
  const clientId = process.env.AIDEVOPS_CLIENT_ID?.trim();
  const clientSecret = process.env.AIDEVOPS_CLIENT_SECRET;
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

function tokenUrl(): string {
  return (
    process.env.AIDEVOPS_TOKEN_URL?.trim() ||
    'https://ai.wust.edu.cn/auth/api/login/oauth/access_token'
  );
}

/**
 * 服务令牌（client_credentials）。
 *
 * 生产侧 aidevops 已关闭本地口令登录（/login/ 直接 302 到 IdP），用户名口令
 * 换 cookie 的旧姿势只在联调可用；正式部署用 M2M 服务账号换 Bearer。
 * 提前 2 分钟过期，避免边界上拿到刚失效的 token。
 */
async function serviceToken(force = false): Promise<string> {
  if (!force && cachedToken && Date.now() < cachedTokenExp) return cachedToken;
  const creds = serviceCredentials();
  if (!creds) {
    throw new Error('AIDEVOPS_CLIENT_ID/AIDEVOPS_CLIENT_SECRET 未配置');
  }
  const url = new URL(tokenUrl());
  url.searchParams.set('grant_type', 'client_credentials');
  url.searchParams.set('client_id', creds.clientId);
  url.searchParams.set('client_secret', creds.clientSecret);
  const response = await fetch(url, {
    method: 'POST',
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Aidevops 服务令牌获取失败（HTTP ${response.status}）`);
  }
  const body = (await response.json()) as {
    access_token?: string;
    expires_in?: number;
  };
  if (!body.access_token) {
    throw new Error('Aidevops 服务令牌响应缺少 access_token');
  }
  const ttlSeconds = Math.max(60, (body.expires_in ?? 7200) - 120);
  cachedToken = body.access_token;
  cachedTokenExp = Date.now() + ttlSeconds * 1000;
  return cachedToken;
}

type AuthHeader = { name: 'Authorization' | 'Cookie'; value: string };

/** 旧通道认证头：优先 M2M 服务令牌，未配置时回落用户名口令会话 cookie（联调）。 */
async function legacyAuthHeader(force = false): Promise<AuthHeader> {
  if (serviceCredentials()) {
    return {
      name: 'Authorization',
      value: `Bearer ${await serviceToken(force)}`,
    };
  }
  return { name: 'Cookie', value: await session(force) };
}

function upstreamPath(path: string): string {
  const prefix = PREFIXES.find(
    (item) => path === item || path.startsWith(`${item}/`),
  );
  if (!prefix) return '/';
  return path.slice(prefix.length) || '/';
}

function isAllowedReadPath(path: string): boolean {
  return (
    path === '/dataset_modelview/api/' ||
    path === '/dataset_modelview/api' ||
    path === '/dataset_modelview/api/_info' ||
    /^\/dataset_modelview\/api\/\d+$/.test(path) ||
    /^\/dataset_modelview\/api\/(?:download|preview)\//.test(path) ||
    /^\/dataset_modelview\/api\/items(?:\/|$)/.test(path) ||
    /^\/(?:metadata_table_modelview|metadata_metric_modelview|dimension_table_modelview)\/api(?:\/|$)/.test(
      path,
    ) ||
    /^\/team_modelview\/api(?:\/|$)/.test(path) ||
    // 训练门户（portal-ui v1.1）：评估任务只读面——上下文/模板/列表/详情/进度/指标/日志
    /^\/api\/v1\/portal\/(?:context|templates)$/.test(path) ||
    /^\/api\/v1\/portal\/tasks(?:\/)?$/.test(path) ||
    /^\/api\/v1\/portal\/tasks\/\d+(?:\/(?:progress|metrics|logs))?$/.test(path)
  );
}

function isAllowedWritePath(path: string): boolean {
  return (
    path === '/dataset_modelview/api/' ||
    path === '/dataset_modelview/api' ||
    /^\/dataset_modelview\/api\/\d+$/.test(path) ||
    /^\/dataset_modelview\/api\/items(?:\/|$)/.test(path) ||
    // 训练门户写操作：创建任务与启停（仍需 AIDEVOPS_ALLOW_WRITE + 角色校验）
    /^\/api\/v1\/portal\/tasks(?:\/)?$/.test(path) ||
    /^\/api\/v1\/portal\/tasks\/\d+\/(?:start|stop)$/.test(path)
  );
}

function isAllowedRequest(
  path: string,
  method: string,
  writeAllowed: boolean,
): boolean {
  if (method === 'GET' || method === 'HEAD') return isAllowedReadPath(path);
  return writeAllowed && isAllowedWritePath(path);
}

function forwardHeaders(
  c: Context,
  auth: { name: 'Authorization' | 'Cookie'; value: string },
  requestId: string,
): Headers {
  const headers = new Headers();
  for (const name of ['content-type', 'accept']) {
    const value = c.req.header(name);
    if (value) headers.set(name, value);
  }
  headers.set(auth.name, auth.value);
  headers.set('X-Request-Id', requestId);
  return headers;
}

async function readBody(
  c: Context,
  limit: number,
): Promise<Uint8Array | undefined> {
  const declared = Number(c.req.header('Content-Length') ?? '0');
  if (Number.isFinite(declared) && declared > limit) {
    throw new RangeError('AIDEVOPS_PAYLOAD_TOO_LARGE');
  }
  if (c.req.method === 'GET' || c.req.method === 'HEAD') return undefined;
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  if (bytes.byteLength > limit) {
    throw new RangeError('AIDEVOPS_PAYLOAD_TOO_LARGE');
  }
  return bytes;
}

function findDataset(
  rows: unknown[],
  id: string,
): Record<string, unknown> | undefined {
  for (const value of rows) {
    if (!value || typeof value !== 'object') continue;
    const row = value as Record<string, unknown>;
    if (String(row.id ?? '') === id) return row;
    if (Array.isArray(row.children)) {
      const child = findDataset(row.children, id);
      if (child) return child;
    }
  }
  return undefined;
}

async function datasetDetailFallback(
  path: string,
  auth: { name: 'Authorization' | 'Cookie'; value: string },
): Promise<Response | null> {
  const match = DATASET_DETAIL_PATH.exec(path);
  if (!match) return null;
  const id = match[1];

  // 命中近期扫描过的列表快照时直接返回，避免缺失 id 反复触发全量翻页。
  if (
    fallbackCache &&
    Date.now() - fallbackCache.at < DATASET_FALLBACK_CACHE_TTL_MS
  ) {
    const cached = findDataset(fallbackCache.rows, id);
    return cached
      ? Response.json({ status: 0, message: 'success', result: cached })
      : null;
  }

  const scanned: unknown[] = [];
  for (let page = 0; page < DATASET_FALLBACK_MAX_PAGES; page += 1) {
    const form = encodeURIComponent(
      JSON.stringify({
        filters: [],
        page,
        page_size: DATASET_FALLBACK_PAGE_SIZE,
        order_column: 'id',
        order_direction: 'desc',
        columns: DATASET_LIST_COLUMNS,
      }),
    );
    let response: Response;
    try {
      response = await fetch(
        `${baseUrl()}/dataset_modelview/api/?form_data=${form}`,
        {
          headers: { Accept: 'application/json', [auth.name]: auth.value },
          redirect: 'manual',
          signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
        },
      );
    } catch {
      return null;
    }
    if (!response.ok) return null;

    const body = (await response.json()) as {
      result?: { data?: unknown[] };
    };
    const rows = Array.isArray(body.result?.data) ? body.result.data : [];
    scanned.push(...rows);
    const row = findDataset(rows, id);
    if (row) {
      fallbackCache = { at: Date.now(), rows: scanned };
      return Response.json({ status: 0, message: 'success', result: row });
    }
    if (rows.length < DATASET_FALLBACK_PAGE_SIZE) break;
  }
  fallbackCache = { at: Date.now(), rows: scanned };
  return null;
}

function htmlToText(value: unknown): string {
  return String(value ?? '')
    .replace(/<(?:br|\/div|\/p)\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function stripHtmlFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripHtmlFields);
  if (!value || typeof value !== 'object') return value;
  const source = value as Record<string, unknown>;
  const output: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(source)) {
    if (key.endsWith('_html')) {
      const fallback = HTML_TEXT_FALLBACKS[key];
      if (fallback && output[fallback] === undefined) {
        const text = htmlToText(item);
        if (text) output[fallback] = text;
      }
      continue;
    }
    output[key] = stripHtmlFields(item);
  }
  return output;
}

async function normalizeResponse(
  response: Response,
  path: string,
): Promise<Response> {
  if (response.status >= 500) {
    return Response.json(
      {
        code: 'AIDEVOPS_UPSTREAM_ERROR',
        message: 'Aidevops 服务返回异常，请稍后重试',
        upstreamStatus: response.status,
      },
      { status: 502 },
    );
  }
  if (DATASET_ITEMS_PATH.test(path) && response.status === 404) {
    return Response.json(
      {
        code: 'UPSTREAM_NOT_IMPLEMENTED',
        message: 'Aidevops 数据集条目接口未就绪',
      },
      { status: 501 },
    );
  }

  const headers = new Headers(response.headers);
  for (const name of [
    'content-encoding',
    'content-length',
    'set-cookie',
    'transfer-encoding',
  ]) {
    headers.delete(name);
  }

  if (headers.get('content-type')?.includes('application/json')) {
    try {
      const body = stripHtmlFields(await response.json());
      return new Response(JSON.stringify(body), {
        status: response.status,
        headers,
      });
    } catch {
      // 非标准 JSON 响应继续按原 body 透传。
    }
  }
  return new Response(response.body, {
    status: response.status,
    headers,
  });
}

async function proxy(c: Context): Promise<Response> {
  if (!isAidevopsEnabled()) {
    return c.json(
      { code: 'AIDEVOPS_DISABLED', message: 'Aidevops 数据能力未启用' },
      503,
    );
  }

  const path = upstreamPath(c.req.path);
  if (path.includes('..') || path.includes('\\')) {
    return c.json({ code: 'INVALID_PATH', message: '非法请求路径' }, 400);
  }
  const writeAllowed = await canWrite(c);
  if (
    !['GET', 'HEAD'].includes(c.req.method) &&
    isAllowedWritePath(path) &&
    !writeAllowed
  ) {
    return c.json(
      { code: 'AIDEVOPS_WRITE_DISABLED', message: 'Aidevops 写操作未授权' },
      403,
    );
  }
  if (!isAllowedRequest(path, c.req.method, writeAllowed)) {
    return c.json(
      { code: 'AIDEVOPS_FORBIDDEN', message: '该 Aidevops 接口或方法未开放' },
      405,
    );
  }

  const requestId = c.req.header('X-Request-Id') || randomUUID();
  let body: Uint8Array | undefined;
  try {
    body = await readBody(c, maxBodyBytes());
  } catch (error) {
    if (error instanceof RangeError) {
      return c.json(
        { code: 'AIDEVOPS_PAYLOAD_TOO_LARGE', message: '请求体超过大小限制' },
        413,
      );
    }
    return c.json({ code: 'INVALID_BODY', message: '无法读取请求体' }, 400);
  }

  const target = new URL(`${baseUrl()}${path}`);
  target.search = new URL(c.req.url).search;
  let currentUserAuth: AidevopsUserAuthResult =
    await resolveAidevopsUserAuth(c);
  const authRequired = (): Response =>
    c.json(
      {
        code: 'AIDEVOPS_AUTH_REQUIRED',
        message: '用户身份校验失败，请重新登录或联系管理员开通训练门户账号',
      },
      401,
    );

  try {
    const authFor = async (
      forceLogin: boolean,
      assertion?: string | null,
    ): Promise<AuthHeader | Response> => {
      const effectiveAssertion = assertion ?? currentUserAuth.assertion;
      if (effectiveAssertion) {
        return { name: 'Authorization', value: `Bearer ${effectiveAssertion}` };
      }
      if (currentUserAuth.requiresUserAuth) return authRequired();
      return legacyAuthHeader(forceLogin);
    };
    const send = async (forceLogin: boolean, assertion?: string | null) => {
      const auth = await authFor(forceLogin, assertion);
      if (auth instanceof Response) return auth;
      return fetch(target, {
        method: c.req.method,
        headers: forwardHeaders(c, auth, requestId),
        body: body as BodyInit | undefined,
        redirect: 'manual',
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
    };

    let response = await send(false);
    if (response.status === 401) {
      if (currentUserAuth.assertion && currentUserAuth.sessionKey) {
        invalidateAidevopsUserAssertion(currentUserAuth);
        currentUserAuth = await resolveAidevopsUserAuth(c);
        if (currentUserAuth.assertion) {
          response = await send(false, currentUserAuth.assertion);
        } else if (currentUserAuth.requiresUserAuth) {
          response = authRequired();
        } else {
          response = await send(true);
        }
      } else if (!currentUserAuth.requiresUserAuth) {
        response = await send(true);
      }
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location') ?? '';
      if (
        location.includes('/login') &&
        !currentUserAuth.assertion &&
        !currentUserAuth.requiresUserAuth
      ) {
        response = await send(true);
      }
    }
    if (c.req.method === 'GET' && response.status === 500) {
      const auth = await authFor(false);
      if (!(auth instanceof Response)) {
        const fallback = await datasetDetailFallback(path, auth);
        if (fallback) {
          console.warn(`[aidevops] dataset detail fallback used for ${path}`);
          response = fallback;
        }
      }
    }
    return normalizeResponse(response, path);
  } catch (error) {
    console.error(
      `[aidevops] ${c.req.method} ${path}: ${(error as Error).message}`,
    );
    return c.json(
      {
        code: 'AIDEVOPS_UNAVAILABLE',
        message: 'Aidevops 服务不可达或登录失败',
        requestId,
      },
      502,
    );
  }
}

for (const pattern of [
  '/aidevops',
  '/aidevops/*',
  '/api/bff/aidevops',
  '/api/bff/aidevops/*',
]) {
  routes.all(pattern, proxy);
}

export const aidevopsRoutes = routes;
