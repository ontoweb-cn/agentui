/**
 * ONTOWEB-KG 可观测性（集成方案 §7）。
 *
 * 仓库内既无指标 SDK 也无日志门面（aihub 同样只用 console），因此埋点统一输出
 * **单行结构化 JSON**：`[kg.metric]` 为事件、`[kg]` 为启动诊断，采集侧按
 * `event` / `reason` / `prefix` 聚合即可换算启用率、引导页访问量与 5xx 率。
 *
 * 脱敏红线：不记录完整 URL、查询串、Cookie/Authorization，也不记录 baseUrl 的
 * path/query/凭据；租户与上游前缀只作为低基数分类标签。
 */

import { describeKgFeature } from './features';
import type { KgDisabledReason } from './features';

export type KgLogSink = {
  info: (line: string) => void;
};

export const consoleKgSink: KgLogSink = {
  info: (line) => console.info(line),
};

/** 上游前缀聚合桶：`/api/taskcenter/tasks/1` → `/api/taskcenter`。 */
export function kgPrefixBucket(upstreamPath: string): string {
  const segments = upstreamPath.split('/').filter(Boolean);
  return segments.length === 0 ? '/' : `/${segments.slice(0, 2).join('/')}`;
}

/** 只保留 origin（scheme://host[:port]），丢弃 path/query/凭据。 */
export function redactBaseUrl(raw: string | undefined): string | undefined {
  const value = (raw ?? '').trim();
  if (!value) {
    return undefined;
  }
  try {
    return new URL(value).origin;
  } catch {
    return 'invalid';
  }
}

export interface KgProxyErrorFields {
  reason:
    | 'upstream_unreachable'
    | 'connect_timeout'
    | 'read_timeout'
    | 'upstream_5xx'
    | 'breaker_open'
    | 'misconfigured';
  /** 上游前缀桶（`/api/taskcenter` 等），避免高基数路径。 */
  prefix: string;
  /** 租户选择值，便于定位单租户故障。 */
  tenant?: string;
  /** 对应 HTTP 状态（503/500 等）。 */
  status?: number;
}

function emit(sink: KgLogSink, event: string, fields: object = {}): void {
  sink.info(`[kg.metric] ${JSON.stringify({ event, ...fields })}`);
}

/** kg.gate.blocked：总闸关闭时的 404 计数（reason 区分未启用/配置不完整/探测失败）。 */
export function logKgGateBlocked(
  reason: KgDisabledReason,
  sink: KgLogSink = consoleKgSink,
): void {
  emit(sink, 'kg.gate.blocked', { reason });
}

/** kg.proxy.error：代理失败按上游前缀聚合。 */
export function logKgProxyError(
  fields: KgProxyErrorFields,
  sink: KgLogSink = consoleKgSink,
): void {
  emit(sink, 'kg.proxy.error', fields);
}

/** kg.health.probe：上游可达性探测（仅状态翻转时输出）。 */
export function logKgHealthProbe(
  fields: { ok: boolean; origin?: string },
  sink: KgLogSink = consoleKgSink,
): void {
  const line = fields.ok
    ? 'kg upstream reachable'
    : 'kg upstream unreachable: entry disabled (check ONTOWEB_KG_BASE_URL / host)';
  emit(sink, 'kg.health.probe', { ok: fields.ok, origin: fields.origin, message: line });
}

/** BFF 启动时打印一次 kg 解析结果（脱敏），确认部署开关与配置是否生效。 */
export function logKgStartup(
  env: NodeJS.ProcessEnv = process.env,
  sink: KgLogSink = consoleKgSink,
): void {
  const diagnostics = describeKgFeature(env);
  sink.info(
    `[kg] ${JSON.stringify({
      event: 'kg.feature.resolved',
      enabled: diagnostics.enabled,
      reason: diagnostics.reason,
      origin: diagnostics.enabled
        ? redactBaseUrl(env.ONTOWEB_KG_BASE_URL)
        : undefined,
    })}`,
  );
}
