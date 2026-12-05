// AgentUI 宿主适配层:uid 契约/传输/资源方法位于 ./shared
// (快照自 intellect-uid web/src/shared,见 docs/analysis/
// 2026-12-05-agentui-uid-portal-integration-design.md §6.3)。
// 本文件只做宿主注入:basePath = /api/bff/uid(BFF 断言代理,
// bff/src/routes/uid.ts 注入 X-UID-Assertion);无租户头。
// 401/会话语义由 shared 派发 UNAUTHORIZED_EVENT,门户布局监听后引导重新登录。
// 门户侧对应适配层:intellect-uid web/src/api.ts(同源 + X-Backend-Id)。

import { createUIDClient, createResources } from './shared';
import { bffPath } from '@/utils/bff-base';

export * from './shared';

const client = createUIDClient({
  basePath: bffPath('/uid'),
});

export const api = createResources(client);
