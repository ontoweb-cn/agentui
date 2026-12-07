// unified-app-access §2.6:「系统服务」API client。
// 仅经 BFF(/api/bff/system-services),不直连各下游服务。

import { bffPath } from '@/utils/bff-base';

/** 服务 ID(与 BFF system-services-store 保持一致)。 */
export const SYSTEM_SERVICE_IDS = [
  'team',
  'kb-app',
  'rag',
  'dsl',
  'mem',
  'aistack',
  'aidevops',
] as const;

export type SystemServiceId = (typeof SYSTEM_SERVICE_IDS)[number];

/** 服务间调用认证方式。 */
export const SYSTEM_SERVICE_AUTH_MODES = [
  'uid_assertion',
  'casdoor_oidc',
  'service_token',
] as const;

export type SystemServiceAuthMode =
  (typeof SYSTEM_SERVICE_AUTH_MODES)[number];

export type SystemServiceHealthStatus =
  | 'healthy'
  | 'reachable'
  | 'unhealthy'
  | 'unknown';

export interface SystemServiceHealth {
  status: SystemServiceHealthStatus;
  checkedAt: string | null;
  latencyMs: number | null;
  message: string | null;
}

export interface SystemService {
  id: SystemServiceId;
  enabled: boolean;
  baseUrl: string;
  authMode: SystemServiceAuthMode;
  audience: string;
  timeoutMs: number;
  /** 仅环境变量名,不是密钥值。 */
  secretEnv: string;
  /** 密钥是否已在部署环境配置(不回显明文)。 */
  secretConfigured: boolean;
  updatedAt: string;
  health: SystemServiceHealth;
}

export interface SystemServiceListResult {
  services: SystemService[];
  canWrite: boolean;
  role: string | null;
}

export interface SystemServiceUpdatePayload {
  baseUrl?: string;
  authMode?: SystemServiceAuthMode;
  audience?: string;
  timeoutMs?: number;
  secretEnv?: string;
}

interface ApiEnvelope<T> {
  code: number;
  message?: string;
  data: T;
}

/** BFF 统一错误:携带 HTTP 状态码,便于页面区分校验失败(400)与权限不足(403)。 */
export class SystemServiceRequestError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'SystemServiceRequestError';
    this.status = status;
  }
}

// 社区版管理员令牌:仅当前浏览器会话有效,由页面显式输入/清除。
const ADMIN_TOKEN_STORAGE_KEY = 'bff.system-services.admin-token';

export function getSystemServicesAdminToken(): string {
  try {
    if (typeof sessionStorage === 'undefined') return '';
    return sessionStorage.getItem(ADMIN_TOKEN_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setSystemServicesAdminToken(token: string): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    if (token) sessionStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, token);
    else sessionStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
  } catch {
    /* 隐私模式禁用存储时按未解锁处理 */
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set('Accept', 'application/json');
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const adminToken = getSystemServicesAdminToken();
  if (adminToken) {
    headers.set('X-System-Services-Admin-Token', adminToken);
  }

  let response: Response;
  try {
    response = await fetch(bffPath(path), {
      credentials: 'include',
      ...init,
      headers,
    });
  } catch (err) {
    throw new SystemServiceRequestError(
      (err as Error).message || '网络请求失败',
      0,
    );
  }

  const body = (await response.json().catch(() => undefined)) as
    | ApiEnvelope<T>
    | undefined;

  if (!response.ok || !body || body.code !== 0) {
    throw new SystemServiceRequestError(
      body?.message || `系统服务请求失败 (${response.status})`,
      response.status,
    );
  }
  return body.data;
}

export async function fetchSystemServices(): Promise<SystemServiceListResult> {
  return requestJson<SystemServiceListResult>('/system-services');
}

function servicePath(id: SystemServiceId, action?: string): string {
  return `/system-services/${encodeURIComponent(id)}${
    action ? `/${action}` : ''
  }`;
}

export async function updateSystemService(
  id: SystemServiceId,
  payload: SystemServiceUpdatePayload,
): Promise<SystemService> {
  const data = await requestJson<{ service: SystemService }>(
    servicePath(id),
    { method: 'PUT', body: JSON.stringify(payload) },
  );
  return data.service;
}

export async function enableSystemService(
  id: SystemServiceId,
): Promise<SystemService> {
  const data = await requestJson<{ service: SystemService }>(
    servicePath(id, 'enable'),
    { method: 'POST' },
  );
  return data.service;
}

export async function disableSystemService(
  id: SystemServiceId,
): Promise<SystemService> {
  const data = await requestJson<{ service: SystemService }>(
    servicePath(id, 'disable'),
    { method: 'POST' },
  );
  return data.service;
}

export async function checkSystemService(
  id: SystemServiceId,
): Promise<SystemServiceHealth> {
  const data = await requestJson<{ health: SystemServiceHealth }>(
    servicePath(id, 'check'),
    { method: 'POST' },
  );
  return data.health;
}
