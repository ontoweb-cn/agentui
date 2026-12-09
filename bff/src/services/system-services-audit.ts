/**
 * 系统服务配置变更审计。
 *
 * 现网 BFF 无统一审计中心，这里以结构化单行日志落地，便于日志采集侧检索，
 * 并允许测试注入自定义 sink。审计内容仅包含服务 id、动作、操作者与变更字段名，
 * 不包含任何密钥值。
 */
export type SystemServiceAuditAction =
  | 'update'
  | 'enable'
  | 'disable'
  | 'check';

export interface SystemServiceAuditEvent {
  action: SystemServiceAuditAction;
  serviceId: string;
  actorRole: string | null;
  actorMemberId: string | null;
  /** 仅 update：本次提交涉及的字段名（不含值）。 */
  fields?: string[];
  /** true = 探测未通过但管理员显式 force 保存（配置中心 P1，评审 R1/D9「未经验证」）。 */
  unverified?: boolean;
  /**
   * 被拒绝的尝试（代码评审 CR-4）：安全面信号，与成功事件同一 sink 落盘。
   * forbidden=无写权限；revision_conflict=乐观锁冲突；probe_failed=探测门拦截；
   * rate_limited=写端点限流（CR-8）。
   */
  rejected?: 'forbidden' | 'revision_conflict' | 'probe_failed' | 'rate_limited';
  at: string;
}

export type SystemServiceAuditSink = (event: SystemServiceAuditEvent) => void;

export const consoleSystemServiceAuditSink: SystemServiceAuditSink = (event) => {
  console.info(`[system-services][audit] ${JSON.stringify(event)}`);
};
