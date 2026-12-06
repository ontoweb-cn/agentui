/**
 * intellect-uid 总闸中间件（D2=B）。
 *
 * INTELLECT_UID_ENABLED 显式关闭（或 uid 断言代理配置不完整）时，
 * 直接拒绝 uid 代理请求，避免“能力隐藏但接口仍可用”的割裂状态。
 */

import type { Context, Next } from 'hono';
import { isUidEnabled } from '../services/features';

export type UidGateChecker = () => boolean;

export function createUidGate(
  isEnabled: UidGateChecker = isUidEnabled,
) {
  return async (c: Context, next: Next) => {
    if (!isEnabled()) {
      return c.json(
        {
          code: 503,
          error: 'FEATURE_DISABLED',
          message: 'intellect-uid feature is disabled',
        },
        503,
      );
    }
    await next();
  };
}

export const uidGate = createUidGate();
