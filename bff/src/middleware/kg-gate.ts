/**
 * ONTOWEB-KG 能力总闸中间件。
 *
 * `features.kg` 为 false（未启用 / baseUrl 缺失 / 解析失败）时整段代理不可用。
 * 与 aihub 的 503 不同，这里按集成方案 §3.3 的行为矩阵返回 404：
 * 不向浏览器暴露「存在一个被关闭的后端通道」。
 */

import type { Context, Next } from 'hono';
import { isKgEnabled } from '../services/features';

export type KgGateChecker = () => boolean;

export function createKgGate(isEnabled: KgGateChecker = isKgEnabled) {
  return async (c: Context, next: Next) => {
    if (!isEnabled()) {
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
