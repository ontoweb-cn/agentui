/**
 * ONTOWEB-KG API 客户端（内置模块 kg）。
 *
 * 全部请求走宿主同源代理 `/api/bff/kg/*`（Vite/nginx rewrite 后为 `/kg/*`），
 * 由 BFF 注入租户/用户头，前端不接触后端地址与凭据。
 *
 * 契约：
 * - 上游 `Result{success,code,message,data}` → 解包 data；
 * - BFF 错误 `{code,error,message}`（如 404 FEATURE_DISABLED / 503 KG_UNAVAILABLE）
 *   → 抛 KgApiError，页面据此展示引导或降级；
 * - 同源 + credentials:'include'（宿主会话），保留 localStorage Authorization 兜底。
 */

import type { KgJsonObject } from './types';
import { bffPath } from '@/utils/bff-base';

export const KG_API_BASE = bffPath('/kg');
/**
 * 前端预算必须大于 BFF 的读超时（bff/src/routes/kg.ts: READ_TIMEOUT_MS = 30s），
 * 否则长请求总是先由浏览器放弃，BFF 侧的 503/504 语义永远看不到。
 */
export const KG_REQUEST_TIMEOUT_MS = 35_000;

export class KgApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'KgApiError';
    this.code = code;
    this.status = status;
  }
}

interface ResultEnvelope {
  success?: boolean;
  /** BFF 错误码（如 KG_UNAVAILABLE） */
  error?: string;
  code?: string | number;
  message?: string;
  data?: unknown;
}

function readToken(): string | null {
  try {
    return localStorage.getItem('Authorization');
  } catch {
    return null;
  }
}

function withBearer(token: string): string {
  if (token.startsWith('Bearer ') || token.split('.').length === 3) {
    return token.startsWith('Bearer ') ? token : `Bearer ${token}`;
  }
  return token;
}

function parseEnvelope(text: string): ResultEnvelope | null {
  try {
    return text ? (JSON.parse(text) as ResultEnvelope) : null;
  } catch {
    return null;
  }
}

export async function requestKg<T>(
  path: string,
  init: RequestInit = {},
  allowRetry = true,
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const token = readToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', withBearer(token));
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), KG_REQUEST_TIMEOUT_MS);
  const callerSignal = init.signal;
  const relayAbort = () => controller.abort();
  if (callerSignal) {
    if (callerSignal.aborted) {
      controller.abort();
    } else {
      callerSignal.addEventListener('abort', relayAbort);
    }
  }

  try {
    const response = await fetch(`${KG_API_BASE}${path}`, {
      ...init,
      headers,
      credentials: 'include',
      signal: controller.signal,
    });

    // 与任务中心客户端同口径：会话过期时重试一次（401 未产生副作用）。
    if (response.status === 401 && allowRetry) {
      return await requestKg<T>(path, init, false);
    }

    const text = await response.text();
    const envelope = parseEnvelope(text);

    if (!response.ok || envelope?.success === false) {
      throw new KgApiError(
        envelope?.message ?? response.statusText ?? 'Request failed',
        String(envelope?.error ?? envelope?.code ?? response.status),
        response.status,
      );
    }
    if (envelope && typeof envelope === 'object' && 'data' in envelope) {
      return envelope.data as T;
    }
    return envelope as T;
  } catch (error) {
    if ((error as { name?: string } | null)?.name === 'AbortError') {
      throw new KgApiError('Request timeout', 'TIMEOUT', 504);
    }
    throw error;
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener('abort', relayAbort);
  }
}

/** sy-kg-mcp 运行状态（登录即可读）。 */
export function getServiceStatus(signal?: AbortSignal): Promise<KgJsonObject> {
  return requestKg<KgJsonObject>('/api/kgmcp/status', { signal });
}
