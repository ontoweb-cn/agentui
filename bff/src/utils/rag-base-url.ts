/** Intellect RAG 上游 origin。未设置时默认本地 9380。尾部斜杠会被去掉。 */
const DEFAULT_RAG_URL = 'http://localhost:9380';

export function getRagBaseUrl(): string {
  const raw = process.env.INTELLECT_RAG_URL?.trim() || DEFAULT_RAG_URL;
  return raw.replace(/\/+$/, '');
}

// ---------------------------------------------------------------------------
// 统一单上游解析（2027-01-01，RAG_GO_RULES 退役）
// ---------------------------------------------------------------------------
// 历史上这里有一张 RAG_GO_RULES（`前缀=上游`）逐前缀分流表（D10 灰度），
// 供迁移期间把不同前缀分别指向 rag-go / kb-platform。统一由 kb-app 门面接管
// 路由后，路由规则只在 kb-app chart 的门面（helm/templates/facade-configmap.yaml
// 的 location 表）里维护；BFF 只认「一个 origin」：
//
//   1. 调用方传入的租户级 endpoint（多租户 harness 绑定）优先；
//   2. 否则回落 INTELLECT_RAG_URL（生产=kb-app 门面 / 本地默认 9380）。
//
// 保留 pathname 参数只为兼容既有调用点签名（不再参与分流）。

export function resolveRagBaseUrl(
  pathname: string,
  fallbackBaseUrl?: string,
): string {
  void pathname;
  return (fallbackBaseUrl ?? '').trim().replace(/\/+$/, '') || getRagBaseUrl();
}
