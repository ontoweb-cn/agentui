/**
 * ONTOWEB-KG 上游可达性探测（R6-10 的 fail-closed 兜底）。
 *
 * 配置只保证 baseUrl 语法合法；若 BFF 与 ONTOWEB server 不同宿主、地址填错，
 * 仅靠配置会出现「入口可见但代理全 503」。因此启动探测一次并周期刷新：
 * 连接失败/超时 → `features.kg=false`（入口隐藏、代理 404）；恢复后自动放开。
 *
 * 口径：只看「上游是否有 HTTP 响应」——401/404 也算可达（网络与端口通），
 * 避免把鉴权/路由差异误判为不可用。不做每请求探测（进程内状态 + 定时器）。
 */

import { describeKgFeature, setKgProbeFailed } from './features';
import { loadKgConfig } from './kg-config';
import type { KgLogSink } from './kg-telemetry';
import { logKgHealthProbe, redactBaseUrl } from './kg-telemetry';

export const KG_PROBE_PATH = '/api/kgmcp/status';
export const KG_PROBE_TIMEOUT_MS = 2_000;
export const KG_PROBE_INTERVAL_MS = 60_000;

export interface KgProbeOptions {
  baseUrl: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/** 探测上游可达性：任何 HTTP 响应都算可达，连接失败/超时算不可达。 */
export async function probeKgUpstream(
  options: KgProbeOptions,
): Promise<boolean> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? KG_PROBE_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  timer.unref?.();
  try {
    await fetchImpl(`${options.baseUrl.replace(/\/+$/, '')}${KG_PROBE_PATH}`, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export interface KgHealthMonitorOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  intervalMs?: number;
  sink?: KgLogSink;
  env?: NodeJS.ProcessEnv;
}

/**
 * 启动探测循环（立即探测一次 + 周期刷新）。
 * 未启用/配置不完整时不启动（无上游可探），返回 undefined。
 */
export function startKgHealthMonitor(
  options: KgHealthMonitorOptions = {},
): { stop: () => void } | undefined {
  const env = options.env ?? process.env;
  const diagnostics = describeKgFeature(env);
  if (!diagnostics.enabled) {
    return undefined;
  }
  const config = loadKgConfig(env);
  if (!config.ok) {
    return undefined;
  }

  const origin = redactBaseUrl(config.config.baseUrl);
  let last: boolean | undefined;
  const run = async () => {
    const ok = await probeKgUpstream({
      baseUrl: config.config.baseUrl,
      fetchImpl: options.fetchImpl,
      timeoutMs: options.timeoutMs,
    });
    setKgProbeFailed(!ok);
    // 只在状态翻转（含首次）时打点，避免每 60s 一条噪声
    if (last !== ok) {
      logKgHealthProbe({ ok, origin }, options.sink);
      last = ok;
    }
  };

  void run();
  const timer = setInterval(() => {
    void run();
  }, options.intervalMs ?? KG_PROBE_INTERVAL_MS);
  timer.unref?.();

  return { stop: () => clearInterval(timer) };
}
