import { Hono, type Context } from 'hono';
import { randomUUID } from 'node:crypto';

import { isAidevopsEnabled } from '../services/features';

const routes = new Hono();
const PREFIXES = ['/api/bff/aidevops', '/aidevops'] as const;
const DATASET_DETAIL_PATH = /^\/dataset_modelview\/api\/(\d+)$/;
const DATASET_ITEMS_PATH = /^\/dataset_modelview\/api\/items(?:\/|$)/;
const DATASET_FALLBACK_PAGE_SIZE = 200;
const DATASET_FALLBACK_MAX_PAGES = 10;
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

function allowsWrite(): boolean {
  return process.env.AIDEVOPS_ALLOW_WRITE?.trim().toLowerCase() !== 'false';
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
    /^\/team_modelview\/api(?:\/|$)/.test(path)
  );
}

function isAllowedWritePath(path: string): boolean {
  return (
    path === '/dataset_modelview/api/' ||
    path === '/dataset_modelview/api' ||
    /^\/dataset_modelview\/api\/\d+$/.test(path) ||
    /^\/dataset_modelview\/api\/items(?:\/|$)/.test(path)
  );
}

function isAllowedRequest(path: string, method: string): boolean {
  if (method === 'GET' || method === 'HEAD') return isAllowedReadPath(path);
  return allowsWrite() && isAllowedWritePath(path);
}

function forwardHeaders(
  c: Context,
  cookie: string,
  requestId: string,
): Headers {
  const headers = new Headers();
  for (const name of ['content-type', 'accept']) {
    const value = c.req.header(name);
    if (value) headers.set(name, value);
  }
  headers.set('Cookie', cookie);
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
  cookie: string,
): Promise<Response | null> {
  const match = DATASET_DETAIL_PATH.exec(path);
  if (!match) return null;
  const id = match[1];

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
    const response = await fetch(
      `${baseUrl()}/dataset_modelview/api/?form_data=${form}`,
      {
        headers: { Accept: 'application/json', Cookie: cookie },
        redirect: 'manual',
      },
    );
    if (!response.ok) return null;

    const body = (await response.json()) as {
      result?: { data?: unknown[] };
    };
    const rows = Array.isArray(body.result?.data) ? body.result.data : [];
    const row = findDataset(rows, id);
    if (row) {
      return Response.json({ status: 0, message: 'success', result: row });
    }
    if (rows.length < DATASET_FALLBACK_PAGE_SIZE) break;
  }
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
  if (
    !['GET', 'HEAD'].includes(c.req.method) &&
    isAllowedWritePath(path) &&
    !allowsWrite()
  ) {
    return c.json(
      { code: 'AIDEVOPS_WRITE_DISABLED', message: 'Aidevops 写操作已关闭' },
      403,
    );
  }
  if (!isAllowedRequest(path, c.req.method)) {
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

  try {
    const send = async (forceLogin: boolean) => {
      const cookie = await session(forceLogin);
      return fetch(target, {
        method: c.req.method,
        headers: forwardHeaders(c, cookie, requestId),
        body: body as BodyInit | undefined,
        redirect: 'manual',
      });
    };

    let response = await send(false);
    if (response.status === 401) {
      response = await send(true);
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location') ?? '';
      if (location.includes('/login')) {
        response = await send(true);
      }
    }
    if (c.req.method === 'GET' && response.status === 500) {
      const fallback = await datasetDetailFallback(path, await session(false));
      if (fallback) {
        console.warn(`[aidevops] dataset detail fallback used for ${path}`);
        response = fallback;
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
