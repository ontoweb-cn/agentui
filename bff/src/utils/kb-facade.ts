// KB 统一门面 Step 2（C9，v2 §3.6）：BFF 走 /kb/platform/* 腿的开关与路径判定。
//
// 背景：BFF 的 platform 业务前缀（agents/agentbots/memories/messages/searches/
// tenants/mcp）当前（Step 1 后）仍经门面默认/正则 location，以 X-Intellect-*
// 身份头 + 服务令牌过 kb-platform 的 header-trust 通道。Step 2 改为：BFF 用
// 成员会话 token 向 gateway `POST /v1/kb/token` 换 gkbt_，以
// `Authorization: Bearer <gkbt>` 走门面 `/kb/platform/api/v1/*`（kbgate 裁决
// 身份，不再自注入 X-Intellect-*）。
//
// 开关：BFF_KB_FACADE=1（默认关闭；关闭时行为与 Step 1 完全一致，一键回滚）。

/** 门面 /kb/platform/ 腿白名单前缀（与 kb-app facade kbPlatformPathRegex 同源）。 */
export const KB_PLATFORM_PREFIXES = [
  'agents',
  'agentbots',
  'memories',
  'messages',
  'searches',
  'tenants',
  'mcp',
] as const;

/** BFF_KB_FACADE 开关是否开启（1/true/yes/on，默认关）。 */
export function isBffKbFacadeEnabled(): boolean {
  const raw = (process.env.BFF_KB_FACADE ?? '').trim().toLowerCase();
  return raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on';
}

/** 相对路径（/proxy/v1/ 之后）是否落在 /kb/platform/ 腿的业务前缀内。 */
export function isKbPlatformPath(relativePath: string): boolean {
  const path = (relativePath || '').split(/[?#]/)[0] ?? '';
  const first = path.split('/')[0] ?? '';
  return (KB_PLATFORM_PREFIXES as readonly string[]).includes(first);
}
