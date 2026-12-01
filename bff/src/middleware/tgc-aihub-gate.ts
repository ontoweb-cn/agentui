/**
 * tgc-aihub（AI 中台）能力总闸中间件。
 *
 * `features.tgcAihub` 为 false（未启用 / baseUrl 缺失 / 解析失败）时整段
 * 代理不可用。行为矩阵与 kg 一致返回 404：不向浏览器暴露
 * 「存在一个被关闭的后端通道」（上游 tgc-aihub-backend 未部署即此形态）。
 *
 * 关闭时输出 `tgc_aihub.gate.blocked`（stdout 结构化行），reason 区分
 * flag/config，便于区分「没开开关」与「开了但配置不全」。
 */

import type { Context, Next } from 'hono';

import type { TgcAihubDisabledReason } from '../services/features';
import { describeTgcAihubFeature, isTgcAihubEnabled } from '../services/features';

export type TgcAihubGateChecker = () => boolean;

export interface TgcAihubGateOptions {
  /** 关闭原因（仅用于日志）；默认为 env 解析结果。 */
  resolveReason?: () => TgcAihubDisabledReason;
  /** 日志出口（测试注入）。 */
  sink?: (line: string) => void;
}

export function createTgcAihubGate(
  isEnabled: TgcAihubGateChecker = isTgcAihubEnabled,
  options: TgcAihubGateOptions = {},
) {
  const resolveReason =
    options.resolveReason ??
    (() => describeTgcAihubFeature().reason ?? 'flag_disabled');

  return async (c: Context, next: Next) => {
    if (!isEnabled()) {
      const reason = resolveReason();
      const line = JSON.stringify({
        event: 'tgc_aihub.gate.blocked',
        path: c.req.path,
        reason,
      });
      (options.sink ?? console.log)(line);
      return c.json(
        {
          code: 404,
          error: 'FEATURE_DISABLED',
          message: 'tgc-aihub feature is disabled',
        },
        404,
      );
    }
    await next();
  };
}

export const tgcAihubGate = createTgcAihubGate();
