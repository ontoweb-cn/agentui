import i18n from '@/locales/config';

/**
 * rag-go v2 业务信封码 → 用户可读文案（model-page-error-copy 批，2026-12-21）。
 *
 * 背景：rag-go 非 0 信封码经拦截器通用分支渲染成「提示 : 40401」，产线用户
 * 误读为 401（F-MP-01）。本模块把已知五码（intellect-rag internal/httpapi/
 * envelope.go：CodeValidation=40001/CodeUnauthorized=40101/CodeForbidden=40301/
 * CodeNotFound=40401/CodeInternal=50001）映射为通俗标题；未知码维持旧形态。
 *
 * 注意：40401 同时承载「不存在」与「权限类拒绝」（rag-go writeFileError 对
 * 不可见资源统一 404，防存在性泄漏），文案必须两头覆盖。
 */

// 键值=i18n message 命名空间键；惰性取 t()（运行时语言切换正确），不建模块级缓存。
const RAG_V2_CODE_I18N_KEY: Record<number, string> = {
  40001: 'message.ragCode40001',
  40101: 'message.ragCode40101',
  40301: 'message.ragCode40301',
  40401: 'message.ragCode40401',
  50001: 'message.ragCode50001',
};

/** 已知码返回友好标题；未知码返回 undefined（调用方回落旧形态）。 */
export function ragV2CodeTitle(code: number): string | undefined {
  const key = RAG_V2_CODE_I18N_KEY[code];
  return key ? i18n.t(key) : undefined;
}

/** 通用分支标题：已知码友好文案，未知码维持「提示 : <code>」。 */
export function envelopeCodeTitle(code: number): string {
  return ragV2CodeTitle(code) ?? `${i18n.t('message.hint')} : ${code}`;
}

/**
 * 详情行：已知码=上游 message + 原码（诊断不丢真）；未知码=上游 message 原样。
 * 上游 message 可能缺失（rag-go 部分信封 message 为空串）。
 */
export function ragV2CodeDescription(code: number, upstream?: string): string {
  const text = upstream || '';
  if (!RAG_V2_CODE_I18N_KEY[code]) return text;
  return text ? `${text} (code ${code})` : `code ${code}`;
}
