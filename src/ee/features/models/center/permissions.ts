import type { ModelCenterNavKey } from './nav';

export type ModelCenterRole = 'admin' | 'member' | 'viewer';

export interface ModelCenterSubject {
  role?: unknown;
  memberRole?: unknown;
  isSuperuser?: unknown;
}

export interface ModelCenterPermissions {
  role: ModelCenterRole;
  canAccessMyModels: boolean;
  canAccessFineTuning: boolean;
  canAccessEvaluation: boolean;
  canAccessManagement: boolean;
  canManageModels: boolean;
  canConfigureProviders: boolean;
  canOperateJobs: boolean;
  canManageCatalog: boolean;
  canUsePlayground: boolean;
}

const ADMIN_ROLES = new Set([
  'owner',
  'admin',
  'administrator',
  'super_admin',
  'superadmin',
]);
const MEMBER_ROLES = new Set(['member', 'user']);
const VIEWER_ROLES = new Set(['viewer', 'readonly', 'read_only', 'guest']);

function normalizedRole(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function resolveModelCenterRole(
  subject: ModelCenterSubject = {},
): ModelCenterRole {
  if (
    subject.isSuperuser === true ||
    subject.isSuperuser === 'true' ||
    subject.isSuperuser === 1
  ) {
    return 'admin';
  }

  const candidates = [subject.role, subject.memberRole];
  for (const candidate of candidates) {
    const role = normalizedRole(candidate);
    if (ADMIN_ROLES.has(role)) return 'admin';
    if (MEMBER_ROLES.has(role)) return 'member';
    if (VIEWER_ROLES.has(role)) return 'viewer';
  }

  // Unknown or missing roles use the least-privileged frontend surface.
  return 'viewer';
}

/**
 * 模型中心能力矩阵（角色来源：企业版 `/api/bff/auth/me` 的全局角色）。
 *
 * - admin（owner/admin/superuser）：模型全生命周期、外部 Provider、任务操作、
 *   服务管理全部可用；
 * - member（普通成员）：可浏览模型、查看任务、使用模型体验（Playground）；
 *   新建/编辑/删除/发布模型、配置 Provider、操作任务与服务管理均不可用；
 * - viewer（viewer/readonly/guest/未知角色）：只读浏览，不可体验模型。
 *
 * 角色值不在本模块扩展；如需更细粒度（例如只授予「创建模型」但不授予服务管理），
 * 应由身份侧下发权限点并在此映射，而不是在组件里硬编码角色判断。
 * 后端 BFF（aistack 写门控）仍执行同口径的最终授权。
 */
const ADMIN_CAPABILITIES: Omit<ModelCenterPermissions, 'role'> = {
  canAccessMyModels: true,
  canAccessFineTuning: true,
  canAccessEvaluation: true,
  canAccessManagement: true,
  canManageModels: true,
  canConfigureProviders: true,
  canOperateJobs: true,
  canManageCatalog: true,
  canUsePlayground: true,
};

const MEMBER_CAPABILITIES: Omit<ModelCenterPermissions, 'role'> = {
  canAccessMyModels: true,
  canAccessFineTuning: true,
  canAccessEvaluation: true,
  canAccessManagement: false,
  canManageModels: false,
  canConfigureProviders: false,
  canOperateJobs: false,
  canManageCatalog: false,
  canUsePlayground: true,
};

const VIEWER_CAPABILITIES: Omit<ModelCenterPermissions, 'role'> = {
  ...MEMBER_CAPABILITIES,
  canUsePlayground: false,
};

export function buildModelCenterPermissions(
  role: ModelCenterRole,
): ModelCenterPermissions {
  const capabilities =
    role === 'admin'
      ? ADMIN_CAPABILITIES
      : role === 'member'
        ? MEMBER_CAPABILITIES
        : VIEWER_CAPABILITIES;
  return { role, ...capabilities };
}

export function canAccessModelCenterModule(
  key: ModelCenterNavKey,
  permissions: ModelCenterPermissions,
): boolean {
  switch (key) {
    case 'overview':
    case 'models':
    case 'myModels':
      return permissions.canAccessMyModels;
    case 'management':
    case 'service':
    case 'deployments':
    case 'routes':
    case 'providers':
    case 'inferenceBackends':
    case 'cacheServices':
      return permissions.canAccessManagement;
    case 'evaluation':
      return permissions.canAccessEvaluation;
    // 资源域（aistack 资源视图）沿用 models 模块原有可见性，不受模型中心角色限制。
    case 'resources':
    case 'market':
    case 'benchmark':
    case 'files':
    case 'gpuInstances':
    case 'gpuInstanceTypes':
    case 'gpuTemplates':
    case 'gpuStorage':
    case 'gpuStorageTypes':
    case 'gpuPublicKeys':
      return true;
  }
}
