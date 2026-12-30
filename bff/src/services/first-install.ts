/**
 * 首装态判定（渗透整改 4.4.22 评审加固）。
 *
 * 首装向导在「没有任何后端配置」时需要在登录前可用；已配置实例一律 admin 门。
 *
 * 两个关键约束：
 * 1. 必须等 harnessStore.load() 完成（markStoreReady）后才允许判为首装——
 *    否则 Pod 启动/重启窗口内 listConfigs() 为空，匿名请求会被误判首装放行
 *    /admin/wizard/setup（启动竞态，评审 P2-5）。
 * 2. 「已配置」以 listConfigs() 为准（含 token 未就绪的配置）：只要存在任何
 *    后端配置就不再是首装态，与 requireAdminRole / wizardSetupAuth 同口径。
 */
import type { Context } from 'hono';

interface StoreShape {
  list?: () => Array<{ id?: string; type?: string; endpoint?: string }>;
  listConfigs?: () => Array<{ id?: string; type?: string; endpoint?: string }>;
}

const readyStores = new WeakSet<object>();

/** index.ts 在 harnessStore.load() 完成后调用。 */
export function markStoreReady(store: object): void {
  readyStores.add(store);
}

/** 测试/诊断：判断 store 是否已加载完成。 */
export function isStoreReady(store: object | undefined): boolean {
  return !!store && readyStores.has(store);
}

/**
 * 首装态：store 已加载完成 且 无任何后端配置 且 未禁用 bootstrap。
 * 文档与单测场景可显式 markStoreReady 模拟加载完成。
 */
export function isFirstInstallBootstrap(c: Context): boolean {
  if (process.env.BOOTSTRAP_ENABLED === 'false') return false;
  const store = c.get('harnessStore') as (StoreShape & object) | undefined;
  if (!store || !isStoreReady(store)) return false;
  const configs =
    typeof store.listConfigs === 'function' ? store.listConfigs() : undefined;
  const ready = store.list?.() ?? [];
  // 「无配置 且 无就绪后端」才算首装：任一非空都说明实例已不是首装态。
  const configsEmpty =
    configs !== undefined ? configs.length === 0 : ready.length === 0;
  return configsEmpty && ready.length === 0;
}
