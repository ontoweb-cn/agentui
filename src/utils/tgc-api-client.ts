/**
 * tgc-aihub-backend 的通用请求客户端（`/api/bff/tgc-aihub` 经 BFF 代理）。
 *
 * 为什么不复用 `@/utils/next-request`：该实例的请求拦截器会把**顶层键名转成
 * snake_case**（RAG 侧约定），而 tgc-aihub-backend 的 JSON 契约是 camelCase
 * （`appId` / `chunkIds` / `publishedAt`…）。直接复用会把字段改写导致后端取不到值。
 *
 * 约定：
 * - 信封 `{code,message,data}`，`code==='OK'` 为成功；
 * - 失败抛 `TgcApiError`（带 HTTP 状态与业务码），页面按需展示 message；
 * - `credentials: 'include'` 携带宿主会话（BFF 据此注入租户/身份头）；
 * - FormData 不设置 Content-Type（交给浏览器补 boundary）。
 */

import { bffPath } from '@/utils/bff-base';

const BASE = bffPath('/tgc-aihub');

export class TgcApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'TgcApiError';
    this.code = code;
    this.status = status;
  }
}

interface Envelope<T> {
  code?: string;
  message?: string;
  data?: T;
}

function readToken(): string | null {
  try {
    return localStorage.getItem('Authorization');
  } catch {
    return null;
  }
}

/** 发请求并解包 `data`；失败抛 TgcApiError。 */
export async function tgcRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (
    init.body &&
    !(init.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }
  const token = readToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', token);
  }

  const response = await fetch(`${BASE}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });
  const text = await response.text();
  let env: Envelope<T> | null = null;
  try {
    env = text ? (JSON.parse(text) as Envelope<T>) : null;
  } catch {
    env = null;
  }

  if (!response.ok) {
    throw new TgcApiError(
      env?.message || `HTTP ${response.status}`,
      String(env?.code ?? response.status),
      response.status,
    );
  }
  if (env && env.code && env.code !== 'OK') {
    throw new TgcApiError(
      env.message || String(env.code),
      String(env.code),
      response.status || 500,
    );
  }
  return (env?.data ?? (undefined as unknown)) as T;
}

/** 从 Content-Disposition 取文件名（兼容 RFC 5987 与普通引号形态）。 */
function filenameFrom(disposition: string, fallback: string): string {
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  if (encoded?.[1]) {
    try {
      return decodeURIComponent(encoded[1].trim());
    } catch {
      return fallback;
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(disposition);
  return plain?.[1]?.trim() || fallback;
}

/**
 * 下载附件（CSV 等）。
 *
 * 不用 `<a href>` 直连：后端返回 4xx JSON 时浏览器会把当前 SPA 导航到 JSON，
 * 页面状态丢失。这里先校验响应，再用 objectURL 触发下载。
 */
export async function tgcDownload(
  path: string,
  fallbackName: string,
): Promise<void> {
  const headers = new Headers();
  const token = readToken();
  if (token) headers.set('Authorization', token);
  const response = await fetch(`${BASE}${path}`, {
    headers,
    credentials: 'include',
  });
  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    let code = String(response.status);
    try {
      const env = (await response.json()) as Envelope<unknown>;
      if (env?.message) message = env.message;
      if (env?.code) code = String(env.code);
    } catch {
      // 非 JSON 响应保留默认文案
    }
    throw new TgcApiError(message, code, response.status);
  }
  const blob = await response.blob();
  const filename = filenameFrom(
    response.headers.get('Content-Disposition') ?? '',
    fallbackName,
  );
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/** 从任意错误里取可展示的业务 message（后端已脱敏）。 */
export function readApiMessage(error: unknown, fallback: string): string {
  const message = (error as { message?: unknown })?.message;
  return typeof message === 'string' && message ? message : fallback;
}

/** 取 HTTP 状态码（用于区分 403/404 的展示口径）。 */
export function readApiStatus(error: unknown): number | undefined {
  const status = (error as { status?: unknown })?.status;
  return typeof status === 'number' ? status : undefined;
}
