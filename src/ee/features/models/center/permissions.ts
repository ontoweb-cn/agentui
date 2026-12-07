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
  canCreateJobs: boolean;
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

export function buildModelCenterPermissions(
  role: ModelCenterRole,
): ModelCenterPermissions {
  // 产品权限调整：member 继承原管理员界面；viewer 继承原 member 界面。
  // 服务端角色值不变，服务端仍负责最终授权。
  const canManagePlatform = role === 'admin' || role === 'member';

  return {
    role,
    canAccessMyModels: true,
    canAccessFineTuning: true,
    canAccessEvaluation: true,
    canAccessManagement: canManagePlatform,
    canManageModels: canManagePlatform,
    canConfigureProviders: canManagePlatform,
    canCreateJobs: canManagePlatform,
    canOperateJobs: canManagePlatform,
    canManageCatalog: canManagePlatform,
    canUsePlayground: true,
  };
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
    case 'tasks':
      return true;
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
