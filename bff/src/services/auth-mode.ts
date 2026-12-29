// 认证模式解析——单一真源。
//
// authMode 不再作为 BffTenant 的独立存储字段:BFF 的认证与路由分发一律按租户主后端
// (intellectBackendId → HarnessBackendConfig.type)实时推导,不读取也不写入任何副本。
//
// 背景(2026-12-26 生产事故):wizard 第 7.5 步曾把默认租户的 authMode 单独写成
// intellect-community,而主后端仍是企业版 → /auth/config 的 SSO 自动跳转被门控关闭、
// 渠道列表转给 intellect-rag 返回空,登录页退回本地账号密码表单。两份数据只要能分别
// 写就一定会漂移(管理页切主后端的 switch 同样不更新 authMode),所以只留一份真源。

import type { BackendType, HarnessBackendConfig } from '../types/harness';
import type { HarnessStore } from '../types/stores';
import type { AuthMode, BffTenant } from '../types/tenant';

/** 缺省认证模式:租户或主后端解析不到时向后兼容(与历史缺省一致)。 */
export const DEFAULT_AUTH_MODE: AuthMode = 'intellect-community';

/** 主后端类型 → 认证模式:仅 intellect-enterprise 走企业认证链路,其余一律社区版。 */
export function authModeForBackendType(
  type: BackendType | undefined,
): AuthMode {
  return type === 'intellect-enterprise'
    ? 'intellect-enterprise'
    : DEFAULT_AUTH_MODE;
}

/** HarnessStore 的可选扩展:列出全部已配置后端(含 token 未就绪的)。 */
interface HarnessStoreListConfigs {
  listConfigs?(): HarnessBackendConfig[];
}

/**
 * 解析主后端类型。配置优先(token 未就绪时 get() 返回 undefined,配置仍在),
 * listConfigs 未实现或为空时回落已就绪后端。
 */
function resolvePrimaryBackendType(
  harnessStore: HarnessStore,
  backendId: string,
): BackendType | undefined {
  const store = harnessStore as HarnessStore & HarnessStoreListConfigs;
  if (typeof store.listConfigs === 'function') {
    const configs = store.listConfigs();
    const configured =
      configs.length > 0 ? configs.find((c) => c.id === backendId) : undefined;
    if (configured) return configured.type;
  }
  return (
    harnessStore.get(backendId)?.type ??
    harnessStore.list().find((b) => b.id === backendId)?.type
  );
}

/**
 * 租户的有效认证模式(由主后端类型推导)。
 * 租户不存在或主后端解析不到 → DEFAULT_AUTH_MODE。
 */
export function resolveAuthMode(
  tenant: BffTenant | undefined,
  harnessStore: HarnessStore | undefined,
): AuthMode {
  if (!tenant || !harnessStore) return DEFAULT_AUTH_MODE;
  return authModeForBackendType(
    resolvePrimaryBackendType(harnessStore, tenant.intellectBackendId),
  );
}
