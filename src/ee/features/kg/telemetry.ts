/**
 * kg 前端埋点（集成方案 §7）。
 *
 * 仓库内没有前端指标 SDK，与 BFF 采用同一约定：单行结构化 JSON + `[kg.metric]`
 * 前缀，由采集侧统一提取；业务代码不引入额外依赖，也不上传任何用户内容。
 */
export function trackKgEvent(
  event: 'kg.guide.view',
  fields: Record<string, string | number | boolean> = {},
): void {
  if (typeof window === 'undefined') {
    return;
  }
  // eslint-disable-next-line no-console
  console.info(`[kg.metric] ${JSON.stringify({ event, ...fields })}`);
}
