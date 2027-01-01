/**
 * U18-b（D7）：kb-app 运维管理面的 uid 应用权限点判定。
 *
 * 权限点来自 uid 应用契约 `kb-app`（`appContractRegistry`，U18-a）：
 * - `platform-admin`（IdP Role 壳 kb-app-platform-admin）：全量读写；
 * - `ops-read`（壳 kb-app-ops-read）：运维只读（写操作由 kb-app 服务端 403）。
 *
 * uid `/api/me` 的 `permissions` 用带前缀的 RBAC 形式 `app/kb-app:<perm>`，
 * 例如 `app/kb-app:platform-admin`；同时兼容裸权限码（M2M 查询口径）。
 * `*`（uid PermAll）视为 platform-admin。
 */

export const KB_APP_PLATFORM_ADMIN = 'app/kb-app:platform-admin';
export const KB_APP_OPS_READ = 'app/kb-app:ops-read';

export interface KbAppAdminAccess {
  /** 全量管理员（platform-admin / *）：读写均可。 */
  admin: boolean;
  /** 可进入运维面（admin 或 ops-read 任一）。 */
  read: boolean;
}

export function kbAppAdminAccess(
  permissions: string[] | undefined | null,
): KbAppAdminAccess {
  const set = new Set(
    (permissions ?? []).map((item) => item.trim()).filter(Boolean),
  );
  const all = set.has('*');
  const admin =
    all ||
    set.has(KB_APP_PLATFORM_ADMIN) ||
    set.has('platform-admin') ||
    set.has('app/kb-app:platform-admin');
  const read =
    admin ||
    set.has(KB_APP_OPS_READ) ||
    set.has('ops-read') ||
    set.has('app/kb-app:ops-read');
  return { admin, read };
}
