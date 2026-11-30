/**
 * ONTOWEB-KG 能力总闸中间件。
 *
 * `features.kg` 为 false（未启用 / baseUrl 缺失 / 解析失败）时整段代理不可用。
 * 与 aihub 的 503 不同，这里按集成方案 §3.3 的行为矩阵返回 404：
 * 不向浏览器暴露「存在一个被关闭的后端通道」。
 *
 * 关闭时输出 `kg.gate.blocked`（§7 埋点），reason 区分 flag/config，便于区分
 * 「没开开关」与「开了但配置不全」。
 */

import type { Context, Next } from 'hono';

import type { KgDisabledReason } from '../services/features';
import { describeKgFeature, isKgEnabled } from '../services/features';
import type { KgLogSink } from '../services/kg-telemetry';
import { logKgGateBlocked } from '../services/kg-telemetry';

export type KgGateChecker = () => boolean;

export interface KgGateOptions {
  /** 关闭原因（仅用于埋点）；默认为 env 解析结果。 */
  resolveReason?: () => KgDisabledReason;
  /** 日志出口（测试注入）。 */
  sink?: KgLogSink;
}

export function createKgGate(
  isEnabled: KgGateChecker = isKgEnabled,
  options: KgGateOptions = {},
) {
  const resolveReason =
    options.resolveReason ??
    (() => describeKgFeature().reason ?? 'flag_disabled');

  return async (c: Context, next: Next) => {
    if (!isEnabled()) {
      logKgGateBlocked(resolveReason(), options.sink);
      return c.json(
        {
          code: 404,
          error: 'FEATURE_DISABLED',
          message: 'kg feature is disabled',
        },
        404,
      );
    }
    await next();
  };
}

export const kgGate = createKgGate();
