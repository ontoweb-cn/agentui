// AgentUI 宿主适配层:uid 契约/传输/资源方法位于 ./shared
// (快照自 intellect-uid web/src/shared,见 docs/analysis/
// 2026-12-05-agentui-uid-portal-integration-design.md §6.3)。
// 本文件只做宿主注入:basePath = /api/bff/uid(BFF 断言代理,
// bff/src/routes/uid.ts 注入 X-UID-Assertion);无租户头。
// 401/会话语义由 shared 派发 UNAUTHORIZED_EVENT,门户布局监听后引导重新登录。
// 门户侧对应适配层:intellect-uid web/src/api.ts(同源 + X-Backend-Id)。

import { bffPath } from '@/utils/bff-base';
import { createResources, createUIDClient, isApiError } from './shared';

export * from './shared';

const client = createUIDClient({
  basePath: bffPath('/uid'),
});

export const api = createResources(client);

/**
 * BFF uid 代理自身鉴权拒绝（imt_token 缺失/失效）时响应体的固定标记
 * （bff/src/routes/uid.ts reject()：error='UID_AUTH_REJECTED'）。
 *
 * shared client 把响应体 error 字段映射到 ApiError.message。只有带该标记的 401
 * 才是「用户会话失效」；其余 401 来自上游 uid（如断言验签失败 unknown assertion
 * key），属「门户校验异常」——此时登录会话仍可能有效，重新登录解决不了问题。
 */
const BFF_SESSION_REJECT_ERROR = 'UID_AUTH_REJECTED';

/** 401 是否来自 BFF 自身会话拒绝（真会话失效，需重新登录）。 */
export function isSessionRejectedError(error: unknown): boolean {
  return (
    isApiError(error) &&
    error.status === 401 &&
    error.message === BFF_SESSION_REJECT_ERROR
  );
}
