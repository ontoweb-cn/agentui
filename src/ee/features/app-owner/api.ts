/**
 * 应用 owner 自动登记：实例级配置客户端（D37）。
 *
 * 打 `tgc-aihub-backend` 的 `/api/v1/admin/app-owner`（经 BFF 代理）：
 * - 读：管理员；写：仅实例 owner
 * - **凭证不落库**：`setAppOwnerToken` 只把 token 写进服务进程内存
 * - 开启开关必须带两次探测确认（后端现场重跑，前端不能"声称通过"）
 *
 * 注意：必须走 `tgcRequest`。`@/utils/next-request` 的拦截器会把顶层键转
 * snake_case（RAG 侧约定），而本域后端契约是 camelCase（`baseUrl`/`agentId`/
 * `memberId`），复用会导致地址保存静默失效、探测接口 400。
 */

import { tgcRequest } from '@/utils/tgc-api-client';

const BASE = '/api/v1/admin/app-owner';

export type SettingSource = 'ui' | 'env' | 'none';

export interface AppOwnerState {
  baseUrl: string;
  baseSource: SettingSource;
  tokenConfigured: boolean;
  tokenSource: SettingSource;
  enabled: boolean;
  /** 地址与凭证是否都齐（不做网络探测） */
  reachable: boolean;
}

export interface ProbePair {
  agentId: string;
  memberId: string;
}

export interface ProbeResult {
  agentId: string;
  memberId: string;
  reachable: boolean;
  ownerUserId: string;
  matchesCaller: boolean;
  error?: string;
}

export interface SaveAppOwnerPayload {
  baseUrl?: string;
  /** 省略表示「只改地址，不动开关」；显式 false/true 才变更开关。 */
  enabled?: boolean;
  /** enabled=true 时必填：两个不同创建者的应用 */
  confirm?: { a: ProbePair; b: ProbePair };
}

export interface SaveAppOwnerResult {
  enabled: boolean;
  baseUrl: string;
  tokenConfigured: boolean;
  probes?: { a: ProbeResult; b: ProbeResult };
}

const json = (body: unknown): RequestInit => ({
  method: 'POST',
  body: JSON.stringify(body),
});

export const getAppOwnerState = () => tgcRequest<AppOwnerState>(BASE);

export const saveAppOwner = (payload: SaveAppOwnerPayload) =>
  tgcRequest<SaveAppOwnerResult>(BASE, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });

/** 单次探测；可带临时地址/凭证（仅本次请求生效，不落库、不改运行时设置）。 */
export const probeAppOwner = (
  pair: ProbePair & { baseUrl?: string; token?: string },
) => tgcRequest<ProbeResult>(`${BASE}/probe`, json(pair));

/** 设置服务凭证（只写进程内存）。clear=true 时回退环境变量。 */
export const setAppOwnerToken = (token: string, clear = false) =>
  tgcRequest<{
    tokenConfigured: boolean;
    tokenSource: SettingSource;
    warning?: string;
  }>(`${BASE}/token`, json(clear ? { clear: true } : { token }));

export type AppOwnerErrorCode =
  | 'PROBE_UNREACHABLE'
  | 'PROBE_NOT_MATCHED'
  | 'PROBE_SAME_OWNER'
  | 'FORBIDDEN'
  | 'INVALID_PARAMS';

/** 从后端错误响应里取业务错误码（下次探测提示用）。 */
export function readAppOwnerErrorCode(
  error: unknown,
): AppOwnerErrorCode | undefined {
  const code =
    (error as { code?: unknown })?.code ??
    (error as { response?: { data?: { code?: unknown } } })?.response?.data
      ?.code;
  switch (code) {
    case 'PROBE_UNREACHABLE':
    case 'PROBE_NOT_MATCHED':
    case 'PROBE_SAME_OWNER':
    case 'FORBIDDEN':
    case 'INVALID_PARAMS':
      return code;
    default:
      return undefined;
  }
}

export function readAppOwnerErrorMessage(
  error: unknown,
  fallback: string,
): string {
  const data = (error as { response?: { data?: { message?: unknown } } })
    ?.response?.data;
  if (typeof data?.message === 'string' && data.message) return data.message;
  const message = (error as { message?: unknown })?.message;
  return typeof message === 'string' && message ? message : fallback;
}

/** 取 HTTP 状态码（403 判定用）；兼容 fetch 客户端的 `status` 与 axios 形态。 */
export function readAppOwnerStatus(error: unknown): number | undefined {
  const status =
    (error as { status?: unknown })?.status ??
    (error as { response?: { status?: unknown } })?.response?.status;
  return typeof status === 'number' ? status : undefined;
}
