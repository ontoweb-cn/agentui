/**
 * uid 代理审计 sink。
 *
 * 认证失败(无 session / token 无效 / memberId 缺失 / 租户不允许)时写 `auth.reject`。
 * 默认实现输出单行结构化 JSON(便于日志采集);测试可注入自定义 sink。
 */

export type UidAuthRejectReason =
  | 'missing_session'
  | 'invalid_session'
  | 'missing_member_id'
  | 'tenant_not_allowed';

export interface UidAuthRejectEvent {
  event: 'auth.reject';
  /** ISO-8601 时间戳 */
  ts: string;
  /** 与转发给 uid 的 X-Request-Id 一致,便于链路追踪 */
  requestId: string;
  method: string;
  path: string;
  reason: UidAuthRejectReason;
}

export type UidAuditSink = (event: UidAuthRejectEvent) => void;

/** 默认 sink:单行 JSON 输出到 stderr(warn),不记录 token/cookie。 */
export const consoleUidAuditSink: UidAuditSink = (event) => {
  console.warn(JSON.stringify(event));
};
