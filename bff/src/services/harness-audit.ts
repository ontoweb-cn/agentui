/**
 * Harness 后端管理审计（渗透整改 4.4.20：切换活跃后端需审计）。
 *
 * 现网 BFF 无统一审计中心，沿用 system-services-audit 的模式：结构化单行日志，
 * 测试可注入 sink。事件不含任何令牌值。
 */
export interface HarnessAuditEvent {
  event: 'harness.backend.switch';
  ts: string;
  backendId: string;
  tenantId: string;
  role: 'primary' | 'canvas';
  actorMemberId?: string | null;
  actorRole?: string | null;
  /** 被拒绝的切换（安全/状态面信号）。 */
  rejected?: 'active_runs' | 'invalid_body';
}

export type HarnessAuditSink = (event: HarnessAuditEvent) => void;

export const consoleHarnessAuditSink: HarnessAuditSink = (event) => {
  console.info(`[harness][audit] ${JSON.stringify(event)}`);
};

let auditSink: HarnessAuditSink = consoleHarnessAuditSink;

/** 测试注入 sink；传 null 恢复默认。 */
export function setHarnessAuditSink(sink: HarnessAuditSink | null): void {
  auditSink = sink ?? consoleHarnessAuditSink;
}

export function emitHarnessAudit(event: Omit<HarnessAuditEvent, 'ts'>): void {
  auditSink({ ...event, ts: new Date().toISOString() });
}
