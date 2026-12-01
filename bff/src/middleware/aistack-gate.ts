/**
 * AIStack 能力总闸中间件。
 *
 * `features.aistack` 为 false（未启用 / 配置不完整）时整段代理不可用。
 * 行为矩阵与 kg 一致返回 404：不向浏览器暴露「存在一个被关闭的后端通道」。
 *
 * 关闭时输出 `aistack.gate.blocked`（stdout 结构化行），reason 区分
 * flag/config/credentials，便于区分「没开开关」与「开了但配置不全」。
 */

import type { Context, Next } from 'hono';

import type { AistackDisabledReason } from '../services/features';
import { describeAistackFeature, isAistackEnabled } from '../services/features';

export type AistackGateChecker = () => boolean;

export interface AistackGateOptions {
  /** 关闭原因（仅用于日志）；默认为 env 解析结果。 */
  resolveReason?: () => AistackDisabledReason;
  /** 日志出口（测试注入）。 */
  sink?: (line: string) => void;
}

export function createAistackGate(
  isEnabled: AistackGateChecker = isAistackEnabled,
  options: AistackGateOptions = {},
) {
  const resolveReason =
    options.resolveReason ??
    (() => describeAistackFeature().reason ?? 'flag_disabled');

  return async (c: Context, next: Next) => {
    if (!isEnabled()) {
      const reason = resolveReason();
      const line = JSON.stringify({
        event: 'aistack.gate.blocked',
        path: c.req.path,
        reason,
      });
      (options.sink ?? console.log)(line);
      return c.json(
        {
          code: 404,
          error: 'FEATURE_DISABLED',
          message: 'aistack feature is disabled',
        },
        404,
      );
    }
    await next();
  };
}

export const aistackGate = createAistackGate();
