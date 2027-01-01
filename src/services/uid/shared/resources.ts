// uid 资源方法(shared 层):契约到 HTTP 的纯映射,不含宿主逻辑。
// 由 api.ts 机械拆分生成;类型为模块级导出,方法经 createResources(client) 组装。

import type { UIDClient } from './client';

import type {
  AccountPreview,
  ApiResult,
  AuditLog,
  ClaimIDPInput,
  ClaimIDPResult,
  ClassUnit,
  DashboardSummary,
  DictItem,
  ExportJob,
  ExternalIdentity,
  ExternalIdentityInput,
  ImportJob,
  ImportPreview,
  Invitation,
  JobItem,
  JobsView,
  Me,
  MeInvitation,
  MeMembership,
  MeSummary,
  OutboxBatchRetryInput,
  OutboxBatchRetryResult,
  PasswordResetResult,
  Person,
  PersonChange,
  PersonPII,
  PersonRelation,
  PersonStatusInput,
  Project,
  ProjectBlacklistInput,
  QueryParams,
  ReconcileSnapshot,
  ReconcileStatus,
  SyncLog,
  Unit,
  UnitImpact,
} from './contract';

// 后端 PersonChange 已声明 JSON tag；兼容旧版首字母大写键以平滑升级。
interface RawPersonChange {
  id?: number;
  ID?: number;
  person_id?: number;
  PersonID?: number;
  field?: string;
  Field?: string;
  old_value?: string | null;
  OldValue?: string | null;
  new_value?: string | null;
  NewValue?: string | null;
  actor?: string;
  Actor?: string;
  created_at?: string;
  CreatedAt?: string;
}

function normalizePersonChange(raw: RawPersonChange): PersonChange {
  return {
    id: raw.id ?? raw.ID ?? 0,
    person_id: raw.person_id ?? raw.PersonID ?? 0,
    field: raw.field ?? raw.Field ?? '',
    old_value: raw.old_value ?? raw.OldValue ?? '',
    new_value: raw.new_value ?? raw.NewValue ?? '',
    actor: raw.actor ?? raw.Actor ?? '',
    created_at: raw.created_at ?? raw.CreatedAt ?? '',
  };
}

// ---------- 资源方法 ----------

export interface CreateUnitBody {
  parent_id?: number;
  unit_code: string;
  name: string;
  short_name?: string;
  category_code: string;
  subtype_code?: string;
  idp_projection?: boolean;
}

export interface UpdateUnitBody {
  name?: string;
  short_name?: string;
  idp_projection?: boolean;
  parent_id?: number;
}

export interface CreatePersonBody {
  person_no: string;
  person_type: string;
  name: string;
  title_code?: string;
  staff_no?: string;
  student_no?: string;
  email?: string;
  department_id?: number;
  position_code?: string;
  no_account?: boolean;
}

export interface UpdatePersonBody {
  name?: string;
  email?: string;
  title_code?: string;
}

export interface TransferBody {
  old_relation?: number;
  new_unit_id?: number;
  position_code?: string;
  end_date?: string;
}

export interface CreateProjectBody {
  project_code: string;
  name: string;
  category_code: string;
  owner_person_id?: number;
  unit_id?: number;
  course_code?: string;
  start_date?: string;
  end_date?: string;
  max_members?: number;
}

export interface ProjectDeleteResult {
  project_id: number;
  project_code: string;
  uid_project_code: string;
  deleted: boolean;
  outbox_enqueued: number;
}

export interface CreateClassBody {
  class_code: string;
  name: string;
  grade_year?: number;
  unit_id?: number;
  head_teacher_person_id?: number;
  status?: string;
}

export interface UpdateClassBody {
  name?: string;
  grade_year?: number;
  unit_id?: number;
  head_teacher_person_id?: number;
  status?: string;
}

export interface SmtpSettingsBody {
  host: string;
  port: number;
  username: string;
  password?: string;
  from: string;
  from_name: string;
  ssl: string;
  locale: string;
  brand_name: string;
  logo_url: string;
  support_email: string;
  support_phone: string;
  footer_text: string;
}

export interface SmtpSettings {
  host: string;
  port: number;
  username: string;
  password_set: boolean;
  from: string;
  from_name: string;
  ssl: string;
  locale: string;
  brand_name: string;
  logo_url: string;
  support_email: string;
  support_phone: string;
  footer_text: string;
  updated_by?: string;
  updated_at?: string;
  env_fallback?: boolean;
  /** 保存时向 auth（Casdoor）侧同步 SMTP provider 的 best-effort 结果（uid-auth-smtp-sync）。 */
  auth_sync?: {
    provider: string;
    created: boolean;
    bound: boolean;
    error?: string;
  };
}

/** 邮件模板预览（服务端渲染，密码为固定占位符）。 */
export interface SmtpPreview {
  subject: string;
  html: string;
}

/** 通知模板编辑视图：is_custom=false 时内容为内置默认源文。 */
export interface NotifyTemplate {
  kind: string;
  locale: string;
  subject: string;
  body: string;
  is_custom: boolean;
  updated_by?: string;
  updated_at?: string;
}

export interface NotifyTemplateBody {
  kind: string;
  locale: string;
  subject: string;
  body: string;
}

/** 最近 password.notify 三态计数（「邮件通知」页可观测性面板）。 */
export interface SmtpStats {
  done: number;
  skipped: number;
  failed: number;
  total: number;
}

export interface UpsertDictBody {
  dict_type: string;
  code: string;
  name: string;
  parent_code?: string;
  attrs?: string;
  sort?: number;
  is_enabled?: boolean;
}

export interface CreateInvitationBody {
  project_id: number;
  inviter_person_id?: number;
  invitee_person_id?: number;
  max_uses?: number;
}

export interface CreateInvitationResult {
  status: string;
  /** 明文 token 仅创建时返回一次，请立即分发保管。 */
  token: string;
}

// ---------- 角色与授权 ----------

export interface Role {
  id?: number;
  org_code: string;
  code: string;
  name: string;
  permissions: string[];
  scope_all: boolean;
  is_system: boolean;
  status: string;
}

export interface RoleSummary extends Role {
  assignment_count: number;
  assigned_person_count: number;
  updated_at?: string;
  /** 角色里已不能经角色授予的权限点（服务端判定；详情接口返回）：保存时会被剔除。 */
  stale_permissions?: string[];
}

export interface RoleInput {
  code: string;
  name: string;
  permissions: string[];
  scope_all?: boolean;
  is_system?: boolean;
  /** 仅创建：编码已存在时后端返回 409，避免覆盖既有角色。 */
  create_only?: boolean;
}

export interface RoleAssignment {
  id?: number;
  org_code?: string;
  person_id: number;
  role_code: string;
  unit_id?: number;
  include_descendants: boolean;
}

export interface RoleAssignmentDetail {
  id: number;
  person_id: number;
  person_no: string;
  person_name: string;
  person_type: string;
  person_status: string;
  role_code: string;
  role_name: string;
  role_status: string;
  scope_all: boolean;
  unit_id?: number;
  unit_name?: string;
  unit_path?: string;
  unit_status?: string;
  include_descendants: boolean;
  created_at: string;
}

export interface AppRegistry {
  id: number;
  org_code: string;
  app_code: string;
  display_name: string;
  status: string;
  /** 只读派生（D-S2 过渡兼容）：由双通道字段反推，新代码以通道字段为准。 */
  sync_mode: string;
  /** 项目/团队档分发通道：none|api_push（S1/D-5≡D-S1 选 a）。 */
  scope_channel: string;
  /** 平台档分发通道：none|idp_role。 */
  platform_channel: string;
  /** 自动建链开关（缺省关闭）：新建部门时建团队映射 / 发布项目时建项目映射。 */
  auto_link_teams?: boolean;
  auto_link_projects?: boolean;
  auto_link_unit_subtypes?: string;
  /** 自动建链的项目范围：team_units（仅所属部门已建团队映射的项目）|all_non_draft。 */
  auto_link_project_scope?: string;
  api_base_url?: string;
  m2m_client_id?: string;
  idp_ref?: string;
  synced_at?: string;
}

/** 应用列表视图：注册行 + 引用计数（应用管理页列表列）。 */
export interface AppSummary extends AppRegistry {
  catalog_count: number;
  link_count: number;
  grant_count: number;
}

export interface AppPermission {
  id: number;
  app_code: string;
  perm_code: string;
  display_name: string;
  kind: string;
  assignable: boolean;
  owner_only: boolean;
  status: string;
  sort?: number;
  description?: string;
}

/** IdP 组织应用目录项（字段白名单，无凭据；managed=已被 uid 纳管）。 */
export interface IdpApplication {
  id: string;
  owner: string;
  name: string;
  display_name: string;
  homepage_url?: string;
  logo?: string;
  tags?: string[];
  managed: boolean;
}

export interface AppPermInput {
  perm_code: string;
  display_name: string;
  kind: string; // platform|project|team
  assignable?: boolean;
  owner_only?: boolean;
  sort?: number;
  description?: string;
  status?: string; // 空=active；revoked 级联吊销该档直授
}

export interface AppRegisterInput {
  app_code: string;
  display_name: string;
  api_base_url?: string;
  m2m_client_id?: string;
  /** 双通道字段（S1/H-R8）：空缺省 none（新应用零分发，显式开启）。 */
  scope_channel?: string; // none|api_push；api_push 需 api_base_url+m2m_client_id（400 ErrChannelPrerequisite）
  platform_channel?: string; // none|idp_role；idp_role 无硬前提（Role 壳部署创建）
  /** 兼容过渡期别名（D-S2）：仅当两通道字段均未给出时按旧枚举映射；新代码传通道字段。 */
  sync_mode?: string;
  idp_ref?: string;
  permissions?: AppPermInput[];
  /** 注册时可选导入角色映射 seed（P10 兜底；app_role 须引用本次目录的 perm_code）。 */
  role_map_seeds?: AppRoleMapInput[];
}

/** 应用角色映射 seed（§3.4 app_role_map；P10：无直授成员按 (entity, local_role) 匹配默认档）。 */
export interface AppRoleMapInput {
  entity: string; // project|team
  /** project: owner|member（结构化推导，硬白名单）；team: 开放枚举（消费端 RoleCode 精确匹配）。 */
  local_role: string;
  /** 引用该应用 active 目录行 perm_code。 */
  app_role: string;
}

/** PUT role-map 响应行（替换后的现值，含 ID）。 */
export interface AppRoleMap extends AppRoleMapInput {
  id: number;
  org_code: string;
  app_code: string;
}

/** 内置应用目录契约的只读权限行（B+）：assignable 恒为布尔值。 */
export interface AppContractPermission {
  perm_code: string;
  display_name: string;
  kind: string;
  assignable: boolean;
  owner_only: boolean;
  sort: number;
  description: string;
}

/** 内置应用目录契约（B+ 后端只读投影）：权限行 + 角色映射 seed。 */
export interface AppContract {
  app_code: string;
  permissions: AppContractPermission[];
  seeds: AppRoleMapInput[];
}

/** POST /api/apps/{code}/permissions/import 结果（整批单事务，任一行失败全量回滚）。 */
export interface AppPermImportResult {
  total: number;
  imported: number;
  revoked: number;
}

/** 通道开启预检单项（三态：pass|warn|fail；只读不落库）。 */
export interface AppPreflightCheck {
  id: string; // P1..P7
  name: string;
  status: string;
  detail?: string;
}

export interface AppPreflightReport {
  app_code: string;
  checks: AppPreflightCheck[];
  fail: number;
  warn: number;
}

/** 自动建链预览（只读）：开启后将建立映射的团队/项目清单。 */
export interface AutoLinkPreview {
  org_code: string;
  app_code: string;
  auto_link_teams: boolean;
  auto_link_projects: boolean;
  auto_link_unit_subtypes?: string;
  /** 本次预览实际使用的项目范围（传了候选 scope 时即该值）。 */
  auto_link_project_scope?: string;
  unit_count: number;
  project_count: number;
  units: Array<{
    id: number;
    unit_code: string;
    name: string;
    subtype_code?: string;
    status: string;
  }>;
  projects: Array<{
    id: number;
    project_code: string;
    name: string;
    unit_id?: number;
    status: string;
  }>;
}

/** PATCH /api/apps/{code} 入参（S4/D-S4 选 a）：undefined=不变更。
 *  可改：display_name/api_base_url/m2m_client_id/scope_channel/platform_channel
 *  及自动建链四字段；不可改（org_code/app_code/status/idp_ref）不接受（传不同值后端 400）。 */
export interface AppPatchInput {
  display_name?: string;
  api_base_url?: string;
  m2m_client_id?: string;
  scope_channel?: string;
  platform_channel?: string;
  auto_link_teams?: boolean;
  auto_link_projects?: boolean;
  auto_link_unit_subtypes?: string;
  auto_link_project_scope?: string;
}

export interface ProjectAppLink {
  id: number;
  org_code: string;
  app_code: string;
  project_id: number;
  app_project_name: string;
  status: string;
  last_synced_at?: string;
  last_error?: string;
}

export interface UnitAppLink {
  id: number;
  org_code: string;
  app_code: string;
  unit_id: number;
  app_unit_name: string;
  status: string;
  last_synced_at?: string;
  last_error?: string;
}

export interface ProjectLinkInput {
  project_id: number;
  app_project_name: string;
  status?: string;
}

export interface UnitLinkInput {
  unit_id: number;
  app_unit_name: string;
  status?: string;
}

export interface AppGrant {
  id: number;
  org_code: string;
  app_code: string;
  person_id: number;
  scope_kind: string; // project|team
  project_id?: number;
  unit_id?: number;
  app_role: string;
  status: string;
  created_by: string;
}

export interface GrantInput {
  person_id: number;
  scope_kind: string;
  project_id?: number;
  unit_id?: number;
  app_role: string;
}

export interface AppRoleRef {
  code: string;
  name: string;
  status: string;
}

export interface AppPermRef {
  perm_code: string;
  display_name?: string;
  kind?: string;
  status: string;
  roles: AppRoleRef[];
}

export interface AppGrantView extends AppGrant {
  person_no?: string;
  person_name?: string;
}

export interface AppBindings {
  app_code: string;
  role_refs: AppPermRef[];
  grants: AppGrantView[];
}

export interface AppGrantDrift {
  grant_id: number;
  app_code: string;
  app_role: string;
  person_id: number;
  scope_kind: string;
  project_id?: number;
  unit_id?: number;
  type: string;
  message?: string;
}

export interface AppLinkDrift {
  app_code: string;
  scope_kind: string;
  project_id?: number;
  unit_id?: number;
  app_object_name: string;
  username: string;
  person_id?: number;
  expected_role?: string;
  actual_role?: string;
  actual_origin?: string;
  type: string;
  message?: string;
}

export interface AppRoleDrift {
  app_code: string;
  perm_code: string;
  role_name: string;
  type: string;
  users?: string;
  message?: string;
}

export interface AppReconcileReport {
  app_code: string;
  grant_drifts: AppGrantDrift[];
  link_drifts: AppLinkDrift[];
  role_drifts: AppRoleDrift[];
}

/** 项目成员行（后端 ProjectMember 无 json 标签，键为 Go 字段名）。 */
export interface ProjectMember {
  ID: number;
  OrgCode: string;
  ProjectID: number;
  PersonID: number;
  RoleCode: string;
  Status: string;
}

export function createResources(c: UIDClient) {
  // 契约清单按客户端实例单飞缓存：静态部署级数据，多组件共享一次请求；
  // 失败时清空，下一次挂载可重试；页面刷新会重新拉取。
  let appContractsCache: Promise<ApiResult<AppContract[]>> | null = null;
  const api = {
    me(): Promise<ApiResult<Me>> {
      return c.requestJSON<Me>('/api/me');
    },

    /** 门户工作台计数（本人数据，普通用户可访问）。 */
    meSummary(): Promise<ApiResult<MeSummary>> {
      return c.requestJSON<MeSummary>('/api/me/summary');
    },

    /** 本人 active 的团队/部门与项目成员关系。 */
    meMemberships(): Promise<ApiResult<MeMembership[]>> {
      return c.requestJSON<MeMembership[]>('/api/me/memberships');
    },

    /** 发给本人的 open 邀请（不含 token）。 */
    meInvitations(): Promise<ApiResult<MeInvitation[]>> {
      return c.requestJSON<MeInvitation[]>('/api/me/invitations');
    },

    dashboardSummary(): Promise<ApiResult<DashboardSummary>> {
      return c.requestJSON<DashboardSummary>('/api/dashboard/summary');
    },

    units(params?: QueryParams): Promise<ApiResult<Unit[]>> {
      return c.requestJSON<Unit[]>('/api/units', { params });
    },

    unit(id: number): Promise<ApiResult<Unit>> {
      return c.requestJSON<Unit>(
        `/api/units/${encodeURIComponent(String(id))}`,
      );
    },

    createUnit(body: CreateUnitBody): Promise<ApiResult<Unit>> {
      return c.requestJSON<Unit>('/api/units', { method: 'POST', body });
    },

    updateUnit(
      id: number,
      body: UpdateUnitBody,
      ifMatch?: string,
    ): Promise<ApiResult<Unit>> {
      return c.requestJSON<Unit>(
        `/api/units/${encodeURIComponent(String(id))}`,
        {
          method: 'PUT',
          body,
          ifMatch,
        },
      );
    },
    getSmtpSettings(): Promise<ApiResult<SmtpSettings>> {
      return c.requestJSON<SmtpSettings>('/api/settings/smtp');
    },
    updateSmtpSettings(
      body: SmtpSettingsBody,
    ): Promise<ApiResult<SmtpSettings>> {
      return c.requestJSON<SmtpSettings>('/api/settings/smtp', {
        method: 'PUT',
        body,
      });
    },
    testSmtpSettings(to: string): Promise<ApiResult<{ status: string }>> {
      return c.requestJSON<{ status: string }>('/api/settings/smtp/test', {
        method: 'POST',
        body: { to },
      });
    },
    getSmtpStats(): Promise<ApiResult<SmtpStats>> {
      return c.requestJSON<SmtpStats>('/api/settings/smtp/stats');
    },
    getSmtpPreview(kind: string): Promise<ApiResult<SmtpPreview>> {
      return c.requestJSON<SmtpPreview>(
        `/api/settings/smtp/preview?kind=${encodeURIComponent(kind)}`,
      );
    },
    getNotifyTemplate(
      kind: string,
      locale: string,
    ): Promise<ApiResult<NotifyTemplate>> {
      return c.requestJSON<NotifyTemplate>(
        `/api/settings/notify-templates?kind=${encodeURIComponent(kind)}&locale=${encodeURIComponent(locale)}`,
      );
    },
    saveNotifyTemplate(
      body: NotifyTemplateBody,
    ): Promise<ApiResult<NotifyTemplate>> {
      return c.requestJSON<NotifyTemplate>('/api/settings/notify-templates', {
        method: 'PUT',
        body,
      });
    },
    resetNotifyTemplate(
      kind: string,
      locale: string,
    ): Promise<ApiResult<NotifyTemplate>> {
      return c.requestJSON<NotifyTemplate>(
        `/api/settings/notify-templates?kind=${encodeURIComponent(kind)}&locale=${encodeURIComponent(locale)}`,
        { method: 'DELETE' },
      );
    },
    previewNotifyTemplate(
      body: NotifyTemplateBody,
    ): Promise<ApiResult<SmtpPreview>> {
      return c.requestJSON<SmtpPreview>(
        '/api/settings/notify-templates/preview',
        { method: 'POST', body },
      );
    },

    unitImpact(id: number): Promise<ApiResult<UnitImpact>> {
      return c.requestJSON<UnitImpact>(
        `/api/units/${encodeURIComponent(String(id))}/impact`,
      );
    },

    disableUnit(id: number): Promise<ApiResult<null>> {
      return c.requestJSON<null>(
        `/api/units/${encodeURIComponent(String(id))}/disable`,
        {
          method: 'POST',
        },
      );
    },

    mergeUnit(id: number, toUnitID: number): Promise<ApiResult<null>> {
      return c.requestJSON<null>(
        `/api/units/${encodeURIComponent(String(id))}/merge`,
        {
          method: 'POST',
          body: { to_unit_id: toUnitID },
        },
      );
    },

    dissolveUnit(id: number): Promise<ApiResult<null>> {
      return c.requestJSON<null>(
        `/api/units/${encodeURIComponent(String(id))}/dissolve`,
        {
          method: 'POST',
        },
      );
    },

    accountPreview(
      type: string,
      no: string,
    ): Promise<ApiResult<AccountPreview>> {
      return c.requestJSON<AccountPreview>('/api/persons/account-preview', {
        params: { type, no },
      });
    },

    persons(params?: QueryParams): Promise<ApiResult<Person[]>> {
      return c.requestJSON<Person[]>('/api/persons', { params });
    },

    person(id: number): Promise<ApiResult<Person>> {
      return c.requestJSON<Person>(
        `/api/persons/${encodeURIComponent(String(id))}`,
      );
    },

    createPerson(body: CreatePersonBody): Promise<ApiResult<Person>> {
      return c.requestJSON<Person>('/api/persons', { method: 'POST', body });
    },

    updatePerson(
      id: number,
      body: UpdatePersonBody,
      ifMatch?: string,
    ): Promise<ApiResult<Person>> {
      return c.requestJSON<Person>(
        `/api/persons/${encodeURIComponent(String(id))}`,
        {
          method: 'PUT',
          body,
          ifMatch,
        },
      );
    },

    transferPerson(id: number, body: TransferBody): Promise<ApiResult<null>> {
      return c.requestJSON<null>(
        `/api/persons/${encodeURIComponent(String(id))}/transfer`,
        {
          method: 'POST',
          body,
        },
      );
    },

    resetPersonPassword(id: number): Promise<ApiResult<PasswordResetResult>> {
      return c.requestJSON<PasswordResetResult>(
        `/api/persons/${encodeURIComponent(String(id))}/password-reset`,
        { method: 'POST' },
      );
    },

    /** U20：人员状态变更（left 离职 / suspended 暂停；无恢复 active 的 API）。 */
    setPersonStatus(
      id: number,
      body: PersonStatusInput,
    ): Promise<ApiResult<null>> {
      return c.requestJSON<null>(
        `/api/persons/${encodeURIComponent(String(id))}/status`,
        { method: 'POST', body },
      );
    },

    /** U20：认领 IdP 账号（待开通人员绑定 IdP 身份；需 role:admin + 校级范围）。 */
    claimPersonIDP(
      id: number,
      body: ClaimIDPInput,
    ): Promise<ApiResult<ClaimIDPResult>> {
      return c.requestJSON<ClaimIDPResult>(
        `/api/persons/${encodeURIComponent(String(id))}/claim-idp`,
        { method: 'POST', body },
      );
    },

    /** U20：外部身份绑定列表（external_identity，需 role:admin）。 */
    externalIdentities(): Promise<ApiResult<ExternalIdentity[]>> {
      return c.requestJSON<ExternalIdentity[]>('/api/external-identities');
    },

    /** U20：绑定外部身份（provider 缺省 intellect）。 */
    bindExternalIdentity(
      body: ExternalIdentityInput,
    ): Promise<ApiResult<ExternalIdentity>> {
      return c.requestJSON<ExternalIdentity>('/api/external-identities', {
        method: 'POST',
        body,
      });
    },

    /** U20：解绑外部身份（DELETE /api/external-identities?id=）。 */
    unbindExternalIdentity(id: number): Promise<ApiResult<null>> {
      return c.requestJSON<null>('/api/external-identities', {
        method: 'DELETE',
        params: { id },
      });
    },

    updatePersonRelation(
      personID: number,
      relationID: number,
      body: { status?: string; end_date?: string; position_code?: string },
    ): Promise<ApiResult<null>> {
      return c.requestJSON<null>(
        `/api/persons/${encodeURIComponent(String(personID))}/units/${encodeURIComponent(String(relationID))}`,
        { method: 'PUT', body },
      );
    },

    async personHistory(id: number): Promise<ApiResult<PersonChange[]>> {
      const result = await c.requestJSON<RawPersonChange[]>(
        `/api/persons/${encodeURIComponent(String(id))}/history`,
      );
      const data = Array.isArray(result.data)
        ? result.data.map(normalizePersonChange)
        : [];
      return { ...result, data };
    },

    personPII(id: number): Promise<ApiResult<PersonPII>> {
      return c.requestJSON<PersonPII>(
        `/api/persons/${encodeURIComponent(String(id))}/pii`,
      );
    },

    personRelations(id: number): Promise<ApiResult<PersonRelation[]>> {
      return c.requestJSON<PersonRelation[]>(
        `/api/persons/${encodeURIComponent(String(id))}/relations`,
      );
    },

    projects(params?: QueryParams): Promise<ApiResult<Project[]>> {
      return c.requestJSON<Project[]>('/api/projects', { params });
    },

    project(id: number): Promise<ApiResult<Project>> {
      return c.requestJSON<Project>(
        `/api/projects/${encodeURIComponent(String(id))}`,
      );
    },

    createProject(body: CreateProjectBody): Promise<ApiResult<Project>> {
      return c.requestJSON<Project>('/api/projects', { method: 'POST', body });
    },

    publishProject(id: number): Promise<ApiResult<null>> {
      return c.requestJSON<null>(
        `/api/projects/${encodeURIComponent(String(id))}/publish`,
        {
          method: 'POST',
        },
      );
    },

    /** U20：关闭项目（仅 active 可关；成员置 left / 直授撤销）。 */
    closeProject(id: number): Promise<ApiResult<null>> {
      return c.requestJSON<null>(
        `/api/projects/${encodeURIComponent(String(id))}/close`,
        { method: 'POST' },
      );
    },

    /** P2-1 阶段4：删除已关闭项目（服务端仅允许 closed，并级联清理从属数据/派发 tombstone）。 */
    deleteProject(id: number): Promise<ApiResult<ProjectDeleteResult>> {
      return c.requestJSON<ProjectDeleteResult>(
        `/api/projects/${encodeURIComponent(String(id))}`,
        { method: 'DELETE' },
      );
    },

    /** U20：转移项目负责人（需 project:transfer_owner）。 */
    transferProjectOwner(
      id: number,
      ownerPersonId: number,
    ): Promise<ApiResult<null>> {
      return c.requestJSON<null>(
        `/api/projects/${encodeURIComponent(String(id))}/transfer-owner`,
        {
          method: 'POST',
          body: { owner_person_id: ownerPersonId },
        },
      );
    },

    /** U20：加入项目黑名单。 */
    addProjectBlacklist(
      id: number,
      body: ProjectBlacklistInput,
    ): Promise<ApiResult<null>> {
      return c.requestJSON<null>(
        `/api/projects/${encodeURIComponent(String(id))}/blacklist`,
        { method: 'POST', body },
      );
    },

    /** U20：移出项目黑名单。 */
    removeProjectBlacklist(
      id: number,
      personId: number,
    ): Promise<ApiResult<null>> {
      return c.requestJSON<null>(
        `/api/projects/${encodeURIComponent(String(id))}/blacklist/${encodeURIComponent(String(personId))}`,
        { method: 'DELETE' },
      );
    },

    classes(params?: QueryParams): Promise<ApiResult<ClassUnit[]>> {
      return c.requestJSON<ClassUnit[]>('/api/classes', { params });
    },

    class(id: number): Promise<ApiResult<ClassUnit>> {
      return c.requestJSON<ClassUnit>(
        `/api/classes/${encodeURIComponent(String(id))}`,
      );
    },

    createClass(body: CreateClassBody): Promise<ApiResult<ClassUnit>> {
      return c.requestJSON<ClassUnit>('/api/classes', { method: 'POST', body });
    },

    updateClass(
      id: number,
      body: UpdateClassBody,
      ifMatch?: string,
    ): Promise<ApiResult<ClassUnit>> {
      return c.requestJSON<ClassUnit>(
        `/api/classes/${encodeURIComponent(String(id))}`,
        {
          method: 'PUT',
          body,
          ifMatch,
        },
      );
    },

    dicts(params?: QueryParams): Promise<ApiResult<DictItem[]>> {
      return c.requestJSON<DictItem[]>('/api/dicts', { params });
    },

    upsertDict(body: UpsertDictBody): Promise<ApiResult<DictItem>> {
      return c.requestJSON<DictItem>('/api/dicts', { method: 'POST', body });
    },

    setDictEnabled(id: number, enabled: boolean): Promise<ApiResult<null>> {
      return c.requestJSON<null>(
        `/api/dicts/${encodeURIComponent(String(id))}/enable`,
        {
          method: 'POST',
          body: { is_enabled: enabled },
        },
      );
    },

    invitations(params?: QueryParams): Promise<ApiResult<Invitation[]>> {
      return c.requestJSON<Invitation[]>('/api/invitations', { params });
    },

    createInvitation(
      body: CreateInvitationBody,
    ): Promise<ApiResult<CreateInvitationResult>> {
      return c.requestJSON<CreateInvitationResult>('/api/invitations', {
        method: 'POST',
        body,
      });
    },

    revokeInvitation(id: number): Promise<ApiResult<Invitation>> {
      return c.requestJSON<Invitation>('/api/invitations', {
        method: 'DELETE',
        params: { id },
      });
    },

    jobs(params?: QueryParams): Promise<ApiResult<JobsView>> {
      return c.requestJSON<JobsView>('/api/jobs', { params });
    },

    /** 失败明细为文本/CSV；走 fetch 下载，以便携带租户头（链接无法自定义请求头）。 */
    downloadJobFailures(
      id: number,
      format: 'csv' | 'text' = 'csv',
    ): Promise<void> {
      const path = c.buildURL(
        `/api/jobs/${encodeURIComponent(String(id))}/failures`,
        {
          format,
        },
      );
      return c.downloadFile(
        path,
        `job-${id}-failures.${format === 'csv' ? 'csv' : 'txt'}`,
      );
    },

    outbox(params?: QueryParams): Promise<ApiResult<JobItem[]>> {
      return c.requestJSON<JobItem[]>('/api/outbox', { params });
    },

    retryOutbox(id: number): Promise<ApiResult<null>> {
      return c.requestJSON<null>(
        `/api/outbox/${encodeURIComponent(String(id))}/retry`,
        {
          method: 'POST',
        },
      );
    },

    /** U20：批量重试人工队列（需 role:admin + 校级范围；空体=全部 manual）。 */
    retryOutboxBatch(
      body: OutboxBatchRetryInput = {},
    ): Promise<ApiResult<OutboxBatchRetryResult>> {
      return c.requestJSON<OutboxBatchRetryResult>('/api/outbox/retry', {
        method: 'POST',
        body,
      });
    },

    reconcileSnapshot(): Promise<ApiResult<ReconcileSnapshot>> {
      return c.requestJSON<ReconcileSnapshot>('/api/reconcile');
    },

    reconcileRun(): Promise<ApiResult<SyncLog[]>> {
      return c.requestJSON<SyncLog[]>('/api/reconcile/run', { method: 'POST' });
    },

    reconcileStatus(): Promise<ApiResult<ReconcileStatus>> {
      return c.requestJSON<ReconcileStatus>('/api/reconcile/status');
    },

    repairDiff(id: number): Promise<ApiResult<unknown>> {
      return c.requestJSON<unknown>(
        `/api/reconcile/diffs/${encodeURIComponent(String(id))}/repair`,
        {
          method: 'POST',
        },
      );
    },

    ignoreDiff(id: number, reason: string): Promise<ApiResult<null>> {
      return c.requestJSON<null>(
        `/api/reconcile/diffs/${encodeURIComponent(String(id))}/ignore`,
        {
          method: 'POST',
          body: { reason },
        },
      );
    },

    auditLogs(params?: QueryParams): Promise<ApiResult<AuditLog[]>> {
      return c.requestJSON<AuditLog[]>('/api/audit-logs', { params });
    },

    importPreview(
      kind: string,
      csv: string,
    ): Promise<ApiResult<ImportPreview>> {
      return c.requestJSON<ImportPreview>('/api/imports/preview', {
        method: 'POST',
        body: { kind, csv },
      });
    },

    importCommit(
      kind: string,
      csv: string,
      skipNotify = false,
    ): Promise<ApiResult<ImportJob>> {
      return c.requestJSON<ImportJob>('/api/imports/commit', {
        method: 'POST',
        body: { kind, csv, skip_notify: skipNotify },
      });
    },

    getImport(id: string): Promise<ApiResult<ImportJob>> {
      return c.requestJSON<ImportJob>(`/api/imports/${encodeURIComponent(id)}`);
    },

    createExport(kind: string, pii: boolean): Promise<ApiResult<ExportJob>> {
      return c.requestJSON<ExportJob>('/api/exports', {
        method: 'POST',
        body: { kind, pii },
      });
    },

    getExport(id: string): Promise<ApiResult<ExportJob>> {
      return c.requestJSON<ExportJob>(`/api/exports/${encodeURIComponent(id)}`);
    },

    approveExport(id: string): Promise<ApiResult<ExportJob>> {
      return c.requestJSON<ExportJob>(
        `/api/exports/${encodeURIComponent(id)}/approve`,
        {
          method: 'POST',
        },
      );
    },

    rejectExport(id: string): Promise<ApiResult<ExportJob>> {
      return c.requestJSON<ExportJob>(
        `/api/exports/${encodeURIComponent(id)}/reject`,
        {
          method: 'POST',
        },
      );
    },

    downloadExport(id: string): Promise<void> {
      return c.downloadFile(
        `/api/exports/${encodeURIComponent(id)}/download`,
        `export-${id}.csv`,
      );
    },

    roles(): Promise<ApiResult<RoleSummary[]>> {
      return c.requestJSON<RoleSummary[]>('/api/roles');
    },

    role(code: string): Promise<ApiResult<RoleSummary>> {
      return c.requestJSON<RoleSummary>(
        `/api/roles/${encodeURIComponent(code)}`,
      );
    },

    upsertRole(
      body: RoleInput,
      ifMatch?: string,
    ): Promise<ApiResult<RoleSummary>> {
      return c.requestJSON<RoleSummary>('/api/roles', {
        method: 'POST',
        body,
        ifMatch,
      });
    },

    setRoleEnabled(code: string, enabled: boolean): Promise<ApiResult<null>> {
      return c.requestJSON<null>(
        `/api/roles/${encodeURIComponent(code)}/${enabled ? 'enable' : 'disable'}`,
        { method: 'POST' },
      );
    },

    roleAssignmentsByRole(
      code: string,
      params?: QueryParams,
    ): Promise<ApiResult<RoleAssignmentDetail[]>> {
      return c.requestJSON<RoleAssignmentDetail[]>(
        `/api/roles/${encodeURIComponent(code)}/assignments`,
        { params },
      );
    },

    rolePermissions(): Promise<ApiResult<{ local: string[] }>> {
      return c.requestJSON<{ local: string[] }>('/api/role-permissions');
    },

    roleAssignments(personID: number): Promise<ApiResult<RoleAssignment[]>> {
      return c.requestJSON<RoleAssignment[]>('/api/role-assignments', {
        params: { person_id: personID },
      });
    },

    assignRole(body: RoleAssignment): Promise<ApiResult<null>> {
      return c.requestJSON<null>('/api/role-assignments', {
        method: 'POST',
        body,
      });
    },

    revokeRoleAssignment(
      personID: number,
      roleCode: string,
      unitID?: number,
    ): Promise<ApiResult<null>> {
      return c.requestJSON<null>('/api/role-assignments', {
        method: 'DELETE',
        params: {
          person_id: personID,
          role_code: roleCode,
          ...(unitID ? { unit_id: unitID } : {}),
        },
      });
    },

    apps(): Promise<ApiResult<AppSummary[]>> {
      return c.requestJSON<AppSummary[]>('/api/apps');
    },

    /** 内置应用目录契约清单（B+：下拉/注册预填/批量导入模板的只读权威源）。 */
    appContracts(): Promise<ApiResult<AppContract[]>> {
      if (appContractsCache) return appContractsCache;
      appContractsCache = c
        .requestJSON<AppContract[]>('/api/app-contracts')
        .then((result) => ({
          ...result,
          // 空 seed/权限在旧产物里可能是 null；在边界归一为数组，assignable 归一布尔。
          data: (result.data ?? []).map((contract) => ({
            ...contract,
            permissions: (contract.permissions ?? []).map((permission) => ({
              ...permission,
              assignable: permission.assignable ?? true,
            })),
            seeds: contract.seeds ?? [],
          })),
        }))
        .catch((err) => {
          appContractsCache = null;
          throw err;
        });
      return appContractsCache;
    },

    app(appCode: string): Promise<ApiResult<AppRegistry>> {
      return c.requestJSON<AppRegistry>(
        `/api/apps/${encodeURIComponent(appCode)}`,
      );
    },

    appPermissions(appCode: string): Promise<ApiResult<AppPermission[]>> {
      return c.requestJSON<AppPermission[]>(
        `/api/apps/${encodeURIComponent(appCode)}/permissions`,
      );
    },

    // ---------- 应用管理页（方案 §4.2.2） ----------

    idpApplications(): Promise<ApiResult<IdpApplication[]>> {
      return c.requestJSON<IdpApplication[]>('/api/idp-applications');
    },

    registerApp(body: AppRegisterInput): Promise<ApiResult<AppRegistry>> {
      return c.requestJSON<AppRegistry>('/api/apps', { method: 'POST', body });
    },

    /** 应用主档在线更新（S4/D-S4 选 a，R-2 闭环）：响应为更新后注册行全量；
     *  幂等重放（同值）返回 200 且不追加审计。开启 scope_channel=api_push 时
     *  服务端做租户握手（不匹配 400 ErrTenantBindingMismatch）。 */
    patchApp(
      appCode: string,
      body: AppPatchInput,
    ): Promise<ApiResult<AppRegistry>> {
      return c.requestJSON<AppRegistry>(
        `/api/apps/${encodeURIComponent(appCode)}`,
        {
          method: 'PATCH',
          body,
        },
      );
    },

    deregisterApp(appCode: string): Promise<ApiResult<null>> {
      return c.requestJSON<null>(
        `/api/apps/${encodeURIComponent(appCode)}/deregister`,
        {
          method: 'POST',
        },
      );
    },

    purgeApp(appCode: string): Promise<ApiResult<null>> {
      return c.requestJSON<null>(
        `/api/apps/${encodeURIComponent(appCode)}/purge`,
        {
          method: 'POST',
        },
      );
    },

    appBindings(appCode: string): Promise<ApiResult<AppBindings>> {
      return c.requestJSON<AppBindings>(
        `/api/apps/${encodeURIComponent(appCode)}/bindings`,
      );
    },

    upsertAppPermission(
      appCode: string,
      body: AppPermInput,
    ): Promise<ApiResult<AppPermission>> {
      return c.requestJSON<AppPermission>(
        `/api/apps/${encodeURIComponent(appCode)}/permissions`,
        {
          method: 'POST',
          body,
        },
      );
    },

    /** 批量导入目录行（整批单事务，任一行失败全量回滚；400 错误带 perms[i] 行号）。 */
    importAppPermissions(
      appCode: string,
      perms: AppPermInput[],
    ): Promise<ApiResult<AppPermImportResult>> {
      return c.requestJSON<AppPermImportResult>(
        `/api/apps/${encodeURIComponent(appCode)}/permissions/import`,
        { method: 'POST', body: { perms } },
      );
    },

    /** 列出应用角色映射 seed（P10 兜底默认档）。 */
    appRoleMap(appCode: string): Promise<ApiResult<AppRoleMap[]>> {
      return c.requestJSON<AppRoleMap[]>(
        `/api/apps/${encodeURIComponent(appCode)}/role-map`,
      );
    },

    /** 全量替换角色映射 seed（D1 替换语义：空数组=清空；响应为替换后现值）。 */
    upsertAppRoleMap(
      appCode: string,
      seeds: AppRoleMapInput[],
    ): Promise<ApiResult<AppRoleMap[]>> {
      return c.requestJSON<AppRoleMap[]>(
        `/api/apps/${encodeURIComponent(appCode)}/role-map`,
        {
          method: 'PUT',
          body: { seeds },
        },
      );
    },

    /** 通道开启预检（只读、不落库；P1-P7 三态清单）。 */
    appPreflight(appCode: string): Promise<ApiResult<AppPreflightReport>> {
      return c.requestJSON<AppPreflightReport>(
        `/api/apps/${encodeURIComponent(appCode)}/preflight`,
      );
    },

    /** 自动建链预览（只读、不落库）。params.scope 为候选项目范围，省略按应用已存配置。 */
    appAutoLinkPreview(
      appCode: string,
      params?: { scope?: string },
    ): Promise<ApiResult<AutoLinkPreview>> {
      return c.requestJSON<AutoLinkPreview>(
        `/api/apps/${encodeURIComponent(appCode)}/autolink/preview`,
        { params },
      );
    },

    appProjectLinks(appCode: string): Promise<ApiResult<ProjectAppLink[]>> {
      return c.requestJSON<ProjectAppLink[]>(
        `/api/apps/${encodeURIComponent(appCode)}/project-links`,
      );
    },

    upsertAppProjectLink(
      appCode: string,
      body: ProjectLinkInput,
    ): Promise<ApiResult<ProjectAppLink>> {
      return c.requestJSON<ProjectAppLink>(
        `/api/apps/${encodeURIComponent(appCode)}/project-links`,
        {
          method: 'POST',
          body,
        },
      );
    },

    appUnitLinks(appCode: string): Promise<ApiResult<UnitAppLink[]>> {
      return c.requestJSON<UnitAppLink[]>(
        `/api/apps/${encodeURIComponent(appCode)}/unit-links`,
      );
    },

    upsertAppUnitLink(
      appCode: string,
      body: UnitLinkInput,
    ): Promise<ApiResult<UnitAppLink>> {
      return c.requestJSON<UnitAppLink>(
        `/api/apps/${encodeURIComponent(appCode)}/unit-links`,
        {
          method: 'POST',
          body,
        },
      );
    },

    appGrants(
      appCode: string,
      params?: QueryParams,
    ): Promise<ApiResult<AppGrant[]>> {
      return c.requestJSON<AppGrant[]>(
        `/api/apps/${encodeURIComponent(appCode)}/grants`,
        { params },
      );
    },

    grantAppRole(
      appCode: string,
      body: GrantInput,
    ): Promise<ApiResult<AppGrant>> {
      return c.requestJSON<AppGrant>(
        `/api/apps/${encodeURIComponent(appCode)}/grants`,
        {
          method: 'POST',
          body,
        },
      );
    },

    revokeAppGrant(appCode: string, id: number): Promise<ApiResult<null>> {
      return c.requestJSON<null>(
        `/api/apps/${encodeURIComponent(appCode)}/grants/${id}`,
        {
          method: 'DELETE',
        },
      );
    },

    reconcileApp(appCode: string): Promise<ApiResult<AppReconcileReport>> {
      return c.requestJSON<AppReconcileReport>(
        `/api/apps/${encodeURIComponent(appCode)}/reconcile`,
        {
          method: 'POST',
        },
      );
    },

    projectMembers(projectId: number): Promise<ApiResult<ProjectMember[]>> {
      return c.requestJSON<ProjectMember[]>(
        `/api/projects/${encodeURIComponent(String(projectId))}/members`,
      );
    },

    addProjectMember(
      projectId: number,
      body: { person_id: number; role_code: string },
    ): Promise<ApiResult<null>> {
      return c.requestJSON<null>(
        `/api/projects/${encodeURIComponent(String(projectId))}/members`,
        {
          method: 'POST',
          body,
        },
      );
    },

    removeProjectMember(
      projectId: number,
      personId: number,
    ): Promise<ApiResult<null>> {
      return c.requestJSON<null>(
        `/api/projects/${encodeURIComponent(String(projectId))}/members/${encodeURIComponent(String(personId))}`,
        { method: 'DELETE' },
      );
    },
  };

  return api;
}
