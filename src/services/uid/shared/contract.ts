// uid 契约类型与错误(shared 层,双门户共享——方案 docs/uid-web与AgentUI复用-方案分析.md)。
// 本文件由 api.ts 机械拆分生成,禁止引入宿主环境读取(import.meta.env、localStorage、SSO 深链)。
// 宿主: uid-web src/api.ts(独立门户) / agentui src/services/uid/api.ts(BFF 代理)。

// ---------- 契约类型 ----------

export interface MePerson {
  id: number;
  name: string;
  person_no?: string;
  person_type?: string;
  staff_no?: string;
  student_no?: string;
}

export interface MeScope {
  unit_id?: number;
  name: string;
  path?: string;
  all?: boolean;
  include_descendants?: boolean;
}

export interface MePII {
  read: boolean;
  write: boolean;
}

export interface Me {
  person: MePerson;
  org_code: string;
  permissions: string[];
  scopes: MeScope[];
  pii: MePII;
  bound: boolean;
  idp_console_url?: string;
}

/** 门户工作台计数（GET /api/me/summary）：仅本人数据，不需要数据范围。 */
export interface MeSummary {
  units: number;
  projects: number;
  invitations: number;
}

/** 「我的成员」条目（GET /api/me/memberships）。 */
export interface MeMembership {
  kind: 'unit' | 'project';
  id: number;
  scope_id: number;
  name?: string;
  role_code?: string;
  status: string;
}

/** 「我的邀请」条目（GET /api/me/invitations）：不含 token。 */
export interface MeInvitation {
  id: number;
  project_id: number;
  project_name?: string;
  status: string;
  expires_at?: string;
  max_uses: number;
  used_count: number;
}

export interface Unit {
  id: number;
  org_code?: string;
  parent_id?: number;
  unit_code: string;
  name: string;
  short_name?: string;
  category_code: string;
  subtype_code?: string;
  level: number;
  path: string;
  idp_projection: boolean;
  idp_group_name?: string;
  status: string;
  merged_into_unit_id?: number;
}

export interface UnitImpact {
  unit_id: number;
  unit_name: string;
  persons_direct: number;
  persons_total: number;
  projects: number;
  classes: number;
  groups: string[];
}

export interface AccountPreview {
  account: string;
  available: boolean;
  reason?: string;
}

export interface Person {
  id: number;
  org_code?: string;
  person_no: string;
  person_type: string;
  name: string;
  title_code?: string;
  email?: string;
  staff_no?: string;
  student_no?: string;
  account_name?: string;
  status: string;
  idp_user_uuid?: string;
  idp_external_id?: string;
  idp_unified_id?: string;
}

export interface PersonChange {
  id: number;
  person_id: number;
  field: string;
  old_value: string;
  new_value: string;
  actor: string;
  created_at: string;
}

export interface PersonPII {
  email?: string;
}

/** POST /api/persons/{id}/password-reset 响应；password 仅在邮件未送达（notify != 'done'）时返回。 */
export interface PasswordResetResult {
  reset: boolean;
  notify: 'done' | 'skipped' | 'failed';
  notify_detail?: string;
  email_masked?: string;
  password?: string;
}

export interface PersonRelation {
  id: number;
  unit_id: number;
  unit_name?: string;
  position_code?: string;
  is_primary: boolean;
  status: string;
  start_date?: string;
  end_date?: string;
}

export type CountValue = number | string | null | undefined;

export interface ReconcileSummary {
  org_code?: string;
  status?: string;
  /** 实际后端字段为 last_run_at；同时兼容契约中的 last_run。 */
  last_run_at?: string;
  last_run?: string;
  total?: CountValue;
  converged?: CountValue;
  diffs?: CountValue;
  errors?: CountValue;
  manual_queue?: CountValue;
  consecutive_unconverged?: CountValue;
}

export interface DashboardSummary {
  units?: CountValue;
  persons?: CountValue;
  projects?: CountValue;
  classes?: CountValue;
  pending_jobs?: CountValue;
  manual_jobs?: CountValue;
  reconcile?: ReconcileSummary | null;
  scopes?: MeScope[];
}

export interface Project {
  id: number;
  org_code?: string;
  project_code: string;
  name: string;
  category_code: string;
  unit_id?: number;
  owner_person_id?: number;
  course_code?: string;
  start_date?: string;
  end_date?: string;
  max_members?: number;
  idp_projection: boolean;
  status: string;
}

export interface ClassUnit {
  id: number;
  org_code?: string;
  class_code: string;
  name: string;
  grade_year?: number;
  unit_id?: number;
  head_teacher_person_id?: number;
  status: string;
}

export interface DictItem {
  id: number;
  org_code?: string;
  dict_type: string;
  code: string;
  name: string;
  parent_code?: string;
  attrs?: string;
  sort: number;
  is_enabled: boolean;
}

export interface Invitation {
  id: number;
  org_code?: string;
  project_id: number;
  inviter_person_id: number;
  invitee_person_id: number;
  max_uses: number;
  used_count: number;
  expires_at?: string;
  status: string;
  /** 列表接口附带：当前主体能否撤销这条邀请（与撤销接口同一判定）。 */
  can_manage?: boolean;
}

export interface JobItem {
  id: number;
  kind: string;
  subject: string;
  status: string;
  attempts: number;
  next_at?: string;
  last_error?: string;
}

export interface JobsView {
  items: JobItem[];
  counts: Record<string, number>;
  total: number;
}

export interface SyncLog {
  id: number;
  org_code: string;
  entity_type: string;
  entity_id: string;
  idp_object: string;
  action: string;
  status: string;
  conflict_type?: string;
  message?: string;
  created_at: string;
}

export interface ReconcileStatus {
  org_code: string;
  status: string;
  last_run_at?: string;
  total: number;
  converged: number;
  diffs: number;
  errors: number;
  manual_queue: number;
  consecutive_unconverged: number;
}

export interface ReconcileSnapshot {
  status: ReconcileStatus | null;
  diffs: SyncLog[];
}

export interface AuditLog {
  id: number;
  org_code: string;
  actor: string;
  action: string;
  object_type: string;
  object_id: string;
  summary: string;
  detail: string;
  request_id: string;
  ip: string;
  ua: string;
  created_at: string;
}

export interface ImportRowError {
  row: number;
  field?: string;
  message: string;
}

export interface ImportPreview {
  kind: string;
  total: number;
  valid: number;
  invalid: number;
  errors: ImportRowError[];
  rows?: Array<{
    row: number;
    data: Record<string, string>;
    errors?: string[];
  }>;
}

export interface ImportJob {
  id: string;
  org_code: string;
  kind: string;
  status: string;
  total: number;
  valid: number;
  invalid: number;
  errors: ImportRowError[];
  created_at: string;
  actor?: string;
  /** 开通邮件三态汇总（后端按 sync_log 现算）；pending=尚未产生通知记录。 */
  notify?: { done: number; skipped: number; failed: number; pending: number };
}

export interface ExportJob {
  id: string;
  org_code: string;
  kind: string;
  status: string;
  pii: boolean;
  requested_by: string;
  approved_by?: string;
  approved_at?: string;
  file_name?: string;
  created_at: string;
}

export interface QueryParams {
  [key: string]: string | number | boolean | null | undefined;
}

export interface ApiResult<T> {
  data: T;
  total: number | null;
  status: number;
  etag: string | null;
}

// ---------- 错误 ----------

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export function errorMessage(error: unknown): string {
  if (isApiError(error)) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return '请求失败，请稍后重试';
}

// ---------- U20：UID 门户 API-only 页面的契约类型 ----------

/** POST /api/persons/{id}/status 请求（仅 left / suspended；无恢复 active 的 API）。 */
export interface PersonStatusInput {
  status: 'left' | 'suspended';
}

/** POST /api/persons/{id}/claim-idp 请求（认领 IdP 账号，绑定 pending_account 人员）。 */
export interface ClaimIDPInput {
  idp_name: string;
  write_cas?: boolean;
  confirm_merge?: boolean;
}

/** POST /api/persons/{id}/claim-idp 响应（person 已脱敏）。 */
export interface ClaimIDPResult {
  person?: Person;
  account_name_changed?: boolean;
  cas_written?: boolean;
  cas_aligned?: boolean;
  closed_tasks?: number;
  idp_display_name?: string;
  matched_by?: string;
}

/** GET/POST /api/external-identities 的外部身份绑定行。 */
export interface ExternalIdentity {
  id: number;
  org_code?: string;
  provider: string;
  external_id: string;
  person_id: number;
  status: string;
}

/** POST /api/external-identities 请求（provider 缺省 intellect）。 */
export interface ExternalIdentityInput {
  person_id: number;
  provider?: string;
  external_id: string;
}

/** POST /api/projects/{id}/blacklist 请求。 */
export interface ProjectBlacklistInput {
  person_id: number;
  reason?: string;
}

/** POST /api/outbox/retry 请求（按 ids 或按 app_code 过滤，空体=全部 manual）。 */
export interface OutboxBatchRetryInput {
  app_code?: string;
  ids?: number[];
}

/** POST /api/outbox/retry 响应；truncated=true 表示积压未清完需再执行。 */
export interface OutboxBatchRetryResult {
  retried: number;
  skipped: number;
  truncated: boolean;
}
