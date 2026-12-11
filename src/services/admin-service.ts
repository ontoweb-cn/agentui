import { history } from '@/utils/simple-history-util';
import axios from 'axios';

import message from '@/components/ui/message';
import { Authorization } from '@/constants/authorization';
import i18n from '@/locales/config';
import { Routes } from '@/routes';
import api from '@/utils/api';
import authorizationUtil, {
  getAuthorization,
} from '@/utils/authorization-util';
import { convertTheKeysOfTheObjectToSnake } from '@/utils/common-util';
import { ResultCode, RetcodeMessage } from '@/utils/request';

// P2 T007:Admin 服务层设计说明(非遗漏,有意分离)
// ------------------------------------------------------------------
// Admin 登录是运维管理后台专用,与用户认证(BFF /api/bff/auth/*)有意分离:
//   - Admin 走 intellect-rag `/api/v1/admin/login`(管理员 token,存 localStorage)
//   - 不走 BFF 统一认证,不涉及企业版 HttpOnly cookie 模式
//   - 不需要多租户隔离(admin 管理所有租户的后端配置)
//   - 401 拦截器跳转到 /admin(非 /login),与用户认证跳转目标分离
// 这是设计决策,不要将其与 BFF auth 流程合并。
const request = axios.create({
  timeout: 300000,
});

request.interceptors.request.use((config) => {
  const data = convertTheKeysOfTheObjectToSnake(config.data);
  const params = convertTheKeysOfTheObjectToSnake(config.params) as any;

  const newConfig = { ...config, data, params };

  // @ts-ignore
  if (!newConfig.skipToken) {
    newConfig.headers.set(Authorization, getAuthorization());
  }

  return newConfig;
});

request.interceptors.response.use(
  (response) => {
    if (response.config.responseType === 'blob') {
      return response;
    }

    const { data } = response ?? {};

    if (data?.code === 100) {
      message.error(data?.message);
    } else if (data?.code === 401) {
      message.error(data?.message, {
        description: data?.message,
      });

      authorizationUtil.removeAll();
      history.push(Routes.Admin);
      window.location.reload();
    } else if (data?.code && data.code !== 0) {
      message.error(`${i18n.t('message.hint')}: ${data?.code}`, {
        description: data?.message,
      });
    }

    return response;
  },
  (error) => {
    const { response } = error;
    const { data } = response ?? {};

    if (error.message === 'Failed to fetch') {
      message.error({
        description: i18n.t('message.networkAnomalyDescription'),
        message: i18n.t('message.networkAnomaly'),
      });
    } else if (data?.code === 100) {
      message.error(data?.message);
    } else if (response.status === 401 || data?.code === 401) {
      message.error({
        message: data?.message || response.statusText,
        description:
          data?.message || RetcodeMessage[response?.status as ResultCode],
        duration: 3,
      });

      authorizationUtil.removeAll();
      history.push(Routes.Admin);
      window.location.reload();
    } else if (data?.code && data.code !== 0) {
      message.error({
        message: `${i18n.t('message.hint')}: ${data?.code}`,
        description: data?.message,
        duration: 3,
      });
    } else if (response.status) {
      message.error({
        message: `${i18n.t('message.requestError')} ${response.status}: ${response.config.url}`,
        description:
          RetcodeMessage[response.status as ResultCode] || response.statusText,
      });
    } else if (response.status === 413 || response?.status === 504) {
      message.error(RetcodeMessage[response?.status as ResultCode]);
    }

    throw error;
  },
);

const {
  adminLogin,
  adminLogout,
  adminListFileShares,
  adminListUsers,
  adminCreateUser,
  adminGetUserDetails,
  adminUpdateUserStatus,
  adminUpdateUserPassword,
  adminDeleteUser,
  adminListUserDatasets,
  adminListUserAgents,

  adminListServices,
  adminShowServiceDetails,

  adminListRoles,
  adminListRolesWithPermission,
  adminCreateRole,
  adminDeleteRole,
  adminUpdateRoleDescription,
  adminGetRolePermissions,
  adminAssignRolePermissions,
  adminRevokeRolePermissions,

  adminGetUserPermissions,
  adminUpdateUserRole,

  adminListResources,

  adminListWhitelist,
  adminCreateWhitelistEntry,
  adminUpdateWhitelistEntry,
  adminDeleteWhitelistEntry,
  adminImportWhitelist,

  adminGetSystemVersion,

  adminListSystemVariables,
  adminUpdateSystemVariable,
  adminListSystemEnvironments,
  adminListConfigs,

  adminListSandboxProviders,
  adminGetSandboxProviderSchema,
  adminGetSandboxConfig,
  adminSetSandboxConfig,
  adminTestSandboxConnection,
} = api;

type ResponseData<D = NonNullable<unknown>> = {
  code: number;
  message: string;
  data: D;
};

export const login = (params: { email: string; password: string }) =>
  request.post<ResponseData<AdminService.LoginData>>(adminLogin, params);
export const logout = () => request.get<ResponseData<boolean>>(adminLogout);
export type ListUsersParams = {
  limit?: number;
  offset?: number;
  q?: string;
  is_active?: '0' | '1';
  is_superuser?: '0' | '1';
};

export type ListUsersResult = {
  items: AdminService.ListUsersItem[];
  /**
   * 服务端匹配行数（响应头 X-Total-Count）。Flask 回退路径不带该头，
   * 此时为 undefined，调用方据此退回本地过滤/切页（1b-rest R6-2）。
   */
  total?: number;
  /**
   * 结果被服务端缺省页大小（5000）截断时由后端标 X-Truncated（1b-residual C5）。
   * 调用方应在列表底部提示用户用搜索缩小范围，而不是把这一页当成全量。
   */
  truncated?: boolean;
};

// 知识「文件」共享范围切片 4（R6-FS-09）：管理端共享审计。
export interface AdminFileShare {
  file_id: string;
  tenant_id: string;
  name: string;
  owner_id: string;
  visibility: string;
  team_id: string;
  create_time: number;
  members: string[];
}

export const listFileShares = async (
  params: { tenant_id?: string; page?: number; page_size?: number } = {},
): Promise<{ items: AdminFileShare[]; total: number }> => {
  const res = await request.get<
    ResponseData<{ items: AdminFileShare[]; total: number }>
  >(adminListFileShares, { params });
  return {
    items: res.data?.data?.items ?? [],
    total: res.data?.data?.total ?? 0,
  };
};

export const listUsers = async (
  params: ListUsersParams = {},
): Promise<ListUsersResult> => {
  const res = await request.get<ResponseData<AdminService.ListUsersItem[]>>(
    adminListUsers,
    { params },
  );
  return {
    items: res.data?.data ?? [],
    total: readTotalHeader(res),
    truncated: readTruncatedHeader(res),
  };
};

function readTruncatedHeader(res: unknown): boolean {
  for (const headers of [
    getProp(getProp(res, 'response'), 'headers'),
    getProp(res, 'headers'),
  ]) {
    const raw = readHeaderValue(headers, 'x-truncated');
    if (raw !== undefined) return raw.toLowerCase() === 'true';
  }
  return false;
}

/**
 * 读取响应头里的 X-Total-Count。umi-request 打开 `getResponse` 后可能把原始
 * Response 挂在 `response` 上，也可能直接展开成 `{ data, headers }`，这里逐个
 * 形态探测；取不到就返回 undefined，调用方退回本地分页。
 */
function readTotalHeader(res: unknown): number | undefined {
  const candidates: unknown[] = [
    getProp(getProp(res, 'response'), 'headers'),
    getProp(res, 'headers'),
  ];
  for (const headers of candidates) {
    const raw = readHeaderValue(headers, 'x-total-count');
    if (raw === undefined) continue;
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function getProp(value: unknown, key: string): unknown {
  if (typeof value !== 'object' || value === null) return undefined;
  return (value as Record<string, unknown>)[key];
}

function readHeaderValue(headers: unknown, name: string): string | undefined {
  if (!headers) return undefined;
  if (typeof (headers as Headers).get === 'function') {
    const got = (headers as Headers).get(name);
    return got === null ? undefined : got;
  }
  const raw = getProp(headers, name) ?? getProp(headers, toTitleCase(name));
  return typeof raw === 'string' ? raw : undefined;
}

function toTitleCase(name: string): string {
  return name.replace(
    /(^|-)([a-z])/g,
    (_, prefix: string, ch: string) => `${prefix}${ch.toUpperCase()}`,
  );
}

export const createUser = (email: string, password: string) =>
  request.post<ResponseData<boolean>>(adminCreateUser, {
    username: email,
    password,
  });

export const grantSuperuser = (email: string) =>
  request.put<ResponseData<void>>(api.adminSetSuperuser(email));

export const revokeSuperuser = (email: string) =>
  request.delete<ResponseData<void>>(api.adminSetSuperuser(email));

export const getUserDetails = (email: string) =>
  request.get<ResponseData<[AdminService.UserDetail]>>(
    adminGetUserDetails(email),
  );
export const listUserDatasets = (email: string) =>
  request.get<ResponseData<AdminService.ListUserDatasetItem[]>>(
    adminListUserDatasets(email),
  );
export const listUserAgents = (email: string) =>
  request.get<ResponseData<AdminService.ListUserAgentItem[]>>(
    adminListUserAgents(email),
  );
export const updateUserStatus = (email: string, status: 'on' | 'off') =>
  request.put(adminUpdateUserStatus(email), { activate_status: status });
export const updateUserPassword = (email: string, password: string) =>
  request.put(adminUpdateUserPassword(email), { new_password: password });
export const deleteUser = (email: string) =>
  request.delete(adminDeleteUser(email));

export const listServices = () =>
  request.get<ResponseData<AdminService.ListServicesItem[]>>(adminListServices);
export const showServiceDetails = (serviceId: number) =>
  request.get<ResponseData<AdminService.ServiceDetail>>(
    adminShowServiceDetails(String(serviceId)),
  );

export const createRole = (params: {
  roleName: string;
  description?: string;
}) =>
  request.post<ResponseData<AdminService.RoleDetail>>(adminCreateRole, params);
export const updateRoleDescription = (role: string, description: string) =>
  request.put<ResponseData<AdminService.RoleDetail>>(
    adminUpdateRoleDescription(role),
    { description },
  );
export const deleteRole = (role: string) =>
  request.delete<ResponseData<ResponseData<never>>>(adminDeleteRole(role));
export const listRoles = () =>
  request.get<
    ResponseData<{ roles: AdminService.ListRoleItem[]; total: number }>
  >(adminListRoles);
export const listRolesWithPermission = () =>
  request.get<
    ResponseData<{
      roles: AdminService.ListRoleItemWithPermission[];
      total: number;
    }>
  >(adminListRolesWithPermission);
export const getRolePermissions = (role: string) =>
  request.get<ResponseData<AdminService.RoleDetailWithPermission>>(
    adminGetRolePermissions(role),
  );
export const assignRolePermissions = (
  role: string,
  permissions: Partial<AdminService.AssignRolePermissionsInput>,
) =>
  request.post<ResponseData<never>>(adminAssignRolePermissions(role), {
    new_permissions: permissions,
  });
export const revokeRolePermissions = (
  role: string,
  permissions: Partial<AdminService.RevokeRolePermissionInput>,
) =>
  request.delete<ResponseData<never>>(adminRevokeRolePermissions(role), {
    data: { revoke_permissions: permissions },
  });

export const updateUserRole = (username: string, role: string) =>
  request.put<ResponseData<never>>(adminUpdateUserRole(username), {
    role_name: role,
  });
export const getUserPermissions = (username: string) =>
  request.get<ResponseData<AdminService.UserDetailWithPermission>>(
    adminGetUserPermissions(username),
  );
export const listResources = () =>
  request.get<ResponseData<AdminService.ResourceType>>(adminListResources);

export const listWhitelist = () =>
  request.get<
    ResponseData<{
      total: number;
      white_list: AdminService.ListWhitelistItem[];
    }>
  >(adminListWhitelist);

export const createWhitelistEntry = (email: string) =>
  request.post<ResponseData<never>>(adminCreateWhitelistEntry, { email });

export const updateWhitelistEntry = (id: number, email: string) =>
  request.put<ResponseData<never>>(adminUpdateWhitelistEntry(id), { email });

export const deleteWhitelistEntry = (email: string) =>
  request.delete<ResponseData<never>>(adminDeleteWhitelistEntry(email));

export const importWhitelistFromExcel = (file: File) => {
  const fd = new FormData();

  fd.append('file', file);

  return request.post<ResponseData<never>>(adminImportWhitelist, fd);
};

export const getSystemVersion = () =>
  request.get<ResponseData<{ version: string }>>(adminGetSystemVersion);

// 1b-rest：只读运行时配置（系统变量 / 运行环境 / 服务配置）。
export interface AdminSystemVariable {
  name: string;
  data_type: string;
  setting_type: string;
  value: string;
}

export interface AdminSystemEnvironment {
  env: string;
  value: string | null;
}

export interface AdminServiceConfig {
  id: number;
  name: string;
  host: string;
  port: number | string;
  service_type: string;
  extra: Record<string, unknown>;
}

export const listSystemVariables = () =>
  request.get<ResponseData<AdminSystemVariable[]>>(adminListSystemVariables);

/**
 * PUT /variables：只改同名设置项的 value（name/data_type 由后端维护）。
 * BFF 把 Go 的真实状态码压成 200 + 业务 code，所以校验失败不会抛异常，
 * 调用方要按 `data.code !== 0` 判断并原样展示 `data.message`（1b-residual A6）。
 */
export const updateSystemVariable = (params: {
  varName: string;
  varValue: string;
}) => request.put<ResponseData<null>>(adminUpdateSystemVariable, params);

export const listSystemEnvironments = () =>
  request.get<ResponseData<AdminSystemEnvironment[]>>(
    adminListSystemEnvironments,
  );

export const listServiceConfigs = () =>
  request.get<ResponseData<AdminServiceConfig[]>>(adminListConfigs);

// Sandbox settings APIs
export const listSandboxProviders = () =>
  request.get<ResponseData<AdminService.SandboxProvider[]>>(
    adminListSandboxProviders,
  );

export const getSandboxProviderSchema = (providerId: string) =>
  request.get<ResponseData<Record<string, AdminService.SandboxConfigField>>>(
    adminGetSandboxProviderSchema(providerId),
  );

export const getSandboxConfig = () =>
  request.get<ResponseData<AdminService.SandboxConfig>>(adminGetSandboxConfig);

export const setSandboxConfig = (params: {
  providerType: string;
  config: Record<string, unknown>;
}) =>
  request.post<ResponseData<AdminService.SandboxConfig>>(
    adminSetSandboxConfig,
    {
      provider_type: params.providerType,
      config: params.config,
    },
  );

export const testSandboxConnection = (params: {
  providerType: string;
  config: Record<string, unknown>;
}) =>
  request.post<
    ResponseData<{
      success: boolean;
      message: string;
      details?: {
        exit_code: number;
        execution_time: number;
        stdout: string;
        stderr: string;
      };
    }>
  >(adminTestSandboxConnection, {
    provider_type: params.providerType,
    config: params.config,
  });

// ── 邀请码管理(企业版注册治理,2026-10-14)────────────────────────────

export interface AdminInviteItem {
  code: string;
  email: string | null;
  reserved_member_id: string | null;
  created_by: string;
  expires_at: number | null;
  accepted_by: string | null;
  revoked_at: number | null;
  created_at: number;
  status: 'pending' | 'accepted' | 'expired' | 'revoked';
}

export const listAdminInvites = (status?: string) =>
  request.get<ResponseData<{ invites: AdminInviteItem[]; count: number }>>(
    api.adminListInvites,
    status ? { params: { status } } : undefined,
  );

export const createAdminInvite = (payload: {
  email?: string;
  ttl_seconds?: number;
  reserved_member_id?: string;
}) =>
  request.post<ResponseData<{ code: string; expires_at: number | null }>>(
    api.adminCreateInvite,
    payload,
  );

export const revokeAdminInvite = (code: string) =>
  request.delete<ResponseData<{ revoked: boolean }>>(
    api.adminRevokeInvite(code),
  );
