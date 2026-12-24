/**
 * 角色与授权：本地 RBAC 角色列表、创建/编辑（同页内联）、权限点配置与分配面板。
 *
 * 移植自 intellect-uid/web/src/pages/Roles.tsx 与 RoleDetail.tsx：
 * - 创建走 create_only，编码冲突由后端 409 兜底；编辑沿用 ETag/If-Match；
 * - 系统角色编码收敛白名单，创建后类型/范围不可改（后端固化）；
 * - 只能授予自己已持有的本地权限点，应用权限点（app/*）由应用侧执行。
 */

import { type TFunction } from 'i18next';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import message from '@/components/ui/message';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Routes } from '@/constants/routes';
import {
  api,
  errorMessage,
  isApiError,
  type AppPermission,
  type AppRegistry,
  type Me,
  type RoleAssignmentDetail,
  type RoleSummary,
} from '@/services/uid/api';
import { formatDateTime, hasPermission } from '@/services/uid/format';
import {
  PERMISSIONS,
  PERMISSION_GROUP_ORDER,
  permissionMeta,
  type PermissionMeta,
} from '@/services/uid/permissions';
import { PageHeader, Panel } from './components/page';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  StatusBadge,
} from './components/state';
import { useMe } from './hooks';

/** 应用权限徽标：从角色权限点拆出 app/<code>:<perm> 分组计数（对齐 uid-web Roles.tsx）。 */
function appPermBadges(permissions: string[] | undefined) {
  const counts = new Map<string, number>();
  for (const perm of permissions ?? []) {
    if (!perm.startsWith('app/')) continue;
    const code = perm.slice('app/'.length).split(':')[0];
    if (code) counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  return [...counts.entries()];
}

// 系统角色承担平台级授权，编码收敛到固定集合，避免铸造永久不可治理的角色。
const SYSTEM_ROLE_CODES = ['ORG_ADMIN', 'AUDITOR'];

// 应用目录/权限点变更低频：短 TTL 缓存，避免重复打开编辑器时 N+1 拉取。仅缓存成功响应。
const CATALOG_TTL_MS = 30_000;
const catalogCache = new Map<string, { at: number; data: unknown }>();

async function cachedCatalog<T>(
  key: string,
  loader: () => Promise<T>,
): Promise<T> {
  const hit = catalogCache.get(key);
  if (hit && Date.now() - hit.at < CATALOG_TTL_MS) return hit.data as T;
  const data = await loader();
  catalogCache.set(key, { at: Date.now(), data });
  return data;
}

interface AppGroupState {
  app: AppRegistry;
  /** 该应用在用目录行（status=active）；读取失败时为空且 loadFailed=true。 */
  perms: AppPermission[];
  /** 目录读取失败：无法判定档位，保持权限点原样（由后端判定），不置灰也不剔除。 */
  loadFailed?: boolean;
}

interface PermissionOption {
  code: string;
  label: string;
  checked: boolean;
  disabled?: boolean;
  note?: string;
  badges: string[];
}

interface PermissionGroupView {
  key: string;
  title: string;
  emptyHint?: string;
  items: PermissionOption[];
}

export default function RolesPage() {
  const { t } = useTranslation();
  const me = useMe();
  const navigate = useNavigate();
  const canRead = hasPermission(me.permissions, 'role:admin');
  const orgScope = me.scopes.some((scope) => scope.all);

  const [roles, setRoles] = useState<RoleSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [kind, setKind] = useState('');

  // 同页内联编辑：不跳转路由，编辑器直接展开在列表下方。
  const [editing, setEditing] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const editorRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async () => {
    if (!canRead) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await api.roles();
      setRoles(Array.isArray(result.data) ? result.data : []);
    } catch (err) {
      setError(errorMessage(err));
      setRoles([]);
    } finally {
      setLoading(false);
    }
  }, [canRead]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (editing || creating) {
      editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [editing, creating]);

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return roles.filter((role) => {
      if (status && role.status !== status) return false;
      if (kind === 'system' && !role.is_system) return false;
      if (kind === 'custom' && role.is_system) return false;
      if (!needle) return true;
      return (
        role.code.toLowerCase().includes(needle) ||
        role.name.toLowerCase().includes(needle)
      );
    });
  }, [roles, q, status, kind]);

  function closeEditor() {
    setCreating(false);
    setEditing(null);
  }

  if (!canRead || !orgScope) {
    return (
      <ForbiddenState
        message={t('portal.roles.forbiddenMessage')}
        detail={t('portal.roles.forbiddenDetail')}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('portal.nav.roles')}
        description={t('portal.roles.headerDesc')}
        actions={
          <Button
            size="sm"
            onClick={() => {
              setEditing(null);
              setCreating(true);
            }}
          >
            {t('portal.roles.createRole')}
          </Button>
        }
      />

      <form
        className="flex flex-wrap items-end gap-3 rounded-lg border border-border-button bg-bg-card p-3"
        onSubmit={(event) => {
          event.preventDefault();
          void load();
        }}
      >
        <label className="min-w-48 flex-1">
          <span className="mb-1 block text-xs text-text-secondary">
            {t('common.search')}
          </span>
          <Input
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder={t('portal.roles.searchPlaceholder')}
          />
        </label>
        <label className="w-36">
          <span className="mb-1 block text-xs text-text-secondary">
            {t('portal.roles.status')}
          </span>
          <Select value={status} onValueChange={(value) => setStatus(value)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('portal.roles.all')}</SelectItem>
              <SelectItem value="active">{t('portal.roles.enable')}</SelectItem>
              <SelectItem value="disabled">
                {t('portal.roles.disable')}
              </SelectItem>
            </SelectContent>
          </Select>
        </label>
        <label className="w-36">
          <span className="mb-1 block text-xs text-text-secondary">
            {t('portal.roles.type')}
          </span>
          <Select value={kind} onValueChange={(value) => setKind(value)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('portal.roles.all')}</SelectItem>
              <SelectItem value="system">
                {t('portal.roles.systemRole')}
              </SelectItem>
              <SelectItem value="custom">
                {t('portal.roles.customRole')}
              </SelectItem>
            </SelectContent>
          </Select>
        </label>
        <Button type="submit" size="sm" disabled={loading}>
          {t('portal.roles.refresh')}
        </Button>
      </form>

      {loading ? <LoadingState label={t('portal.roles.loading')} /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : null}

      {!loading && !error ? (
        <Panel className="overflow-hidden" bodyClassName="p-0">
          {visible.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('portal.roles.code')}</TableHead>
                  <TableHead>{t('common.name')}</TableHead>
                  <TableHead>{t('portal.roles.permissions')}</TableHead>
                  <TableHead>{t('portal.roles.type')}</TableHead>
                  <TableHead>{t('portal.roles.scope')}</TableHead>
                  <TableHead>{t('portal.roles.assignedCount')}</TableHead>
                  <TableHead>{t('portal.roles.status')}</TableHead>
                  <TableHead>{t('common.action')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((role) => (
                  <TableRow key={role.code}>
                    <TableCell>
                      <code className="rounded-md bg-bg-secondary px-1 text-xs text-text-secondary">
                        {role.code}
                      </code>
                    </TableCell>
                    <TableCell className="font-medium">{role.name}</TableCell>
                    <TableCell>{role.permissions?.length ?? 0}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1">
                        {role.is_system ? (
                          <span className="text-xs text-text-secondary">
                            {t('portal.roles.systemRole')}
                          </span>
                        ) : (
                          <span className="text-xs text-text-tertiary">
                            {t('portal.roles.customRole')}
                          </span>
                        )}
                        {appPermBadges(role.permissions).map(
                          ([code, count]) => (
                            <span
                              key={code}
                              className="rounded-md bg-state-warning/10 px-1 text-xs text-state-warning"
                              title={t('portal.roles.appPermBadgeTitle', {
                                code,
                                count,
                              })}
                            >
                              {code} ×{count}
                            </span>
                          ),
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-text-secondary">
                      {role.scope_all
                        ? t('portal.roles.scopeAll')
                        : t('portal.roles.scopeByAssignment')}
                    </TableCell>
                    <TableCell
                      title={t('portal.roles.assignmentCountTitle', {
                        count: role.assignment_count,
                      })}
                    >
                      {role.assigned_person_count}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={role.status} />
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            navigate(`${Routes.PortalRoles}/${role.code}`)
                          }
                        >
                          {t('portal.roles.detail')}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setCreating(false);
                            setEditing(role.code);
                          }}
                        >
                          {t('common.edit')}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={role.is_system}
                          title={
                            role.is_system
                              ? t('portal.roles.systemRoleDisableHint')
                              : undefined
                          }
                          onClick={() => {
                            void toggleRole(role, t, () => void load());
                          }}
                        >
                          {role.status === 'active'
                            ? t('portal.roles.disable')
                            : t('portal.roles.enable')}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="p-4">
              <EmptyState
                title={t('portal.roles.notFound')}
                description={t('portal.roles.notFoundDesc')}
              />
            </div>
          )}
        </Panel>
      ) : null}

      {creating || editing ? (
        <div ref={editorRef}>
          <RoleEditor
            key={creating ? '__create__' : editing}
            code={creating ? '' : (editing ?? '')}
            onClose={closeEditor}
            onSaved={() => void load()}
            onCreated={(created) => {
              setCreating(false);
              setEditing(created);
              void load();
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

async function toggleRole(
  role: RoleSummary,
  t: TFunction,
  refresh: () => void,
) {
  const enable = role.status !== 'active';
  const ok = await confirmDialog({
    title: enable
      ? t('portal.roles.confirmEnable', { name: role.name })
      : t('portal.roles.confirmDisable', {
          count: role.assigned_person_count,
          name: role.name,
        }),
    okClassName: enable
      ? undefined
      : 'bg-state-error text-white hover:bg-state-error hover:text-white',
  });
  if (!ok) return;
  try {
    await api.setRoleEnabled(role.code, enable);
    refresh();
  } catch (err) {
    message.error(errorMessage(err));
  }
}

interface RoleEditorProps {
  code: string;
  onClose: () => void;
  onSaved: () => void;
  onCreated: (code: string) => void;
}

export function RoleEditor({
  code,
  onClose,
  onSaved,
  onCreated,
}: RoleEditorProps) {
  const { t } = useTranslation();
  const me: Me = useMe();
  const isCreate = !code;

  const [role, setRole] = useState<RoleSummary | null>(null);
  const [roleEtag, setRoleEtag] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [appsWarning, setAppsWarning] = useState('');

  const [name, setName] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [initial, setInitial] = useState<string[]>([]);
  // 角色里已不能经角色授予的权限点（服务端判定，随角色详情返回）：保存时不提交、由服务端剔除。
  const [stalePerms, setStalePerms] = useState<string[]>([]);
  const [catalog, setCatalog] = useState<string[]>([]);
  const [appGroups, setAppGroups] = useState<AppGroupState[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  // 创建模式：编码与类型/范围仅在创建时可选，创建后由后端固化。
  const [codeInput, setCodeInput] = useState('');
  const [isSystem, setIsSystem] = useState(false);
  const [scopeAll, setScopeAll] = useState(false);

  const grantable = useMemo(() => new Set(me.permissions), [me.permissions]);
  const hasWildcard = me.permissions.includes('*');

  // 角色只能携带平台档应用权限点（通道② 只认平台档、通道③ 不读角色）。已选的权限点是否失效
  // 以服务端判定为准（角色详情的 stale_permissions）；应用目录在这里只用来决定「没选的行能不能
  // 勾」——目录读不到、应用已注销时，前端自己反推不出失效。
  const staleSet = useMemo(() => new Set(stalePerms), [stalePerms]);

  // 提交给后端的权限清单：失效点不提交，保存即从角色移除（存量清理路径）。
  const effective = useMemo(
    () => selected.filter((code) => !staleSet.has(code)),
    [selected, staleSet],
  );
  const staleCount = selected.length - effective.length;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [roleRes, permsRes] = await Promise.all([
        code ? api.role(code) : Promise.resolve(null),
        api.rolePermissions(),
      ]);
      // 应用目录属辅助信息：读取失败时降级为空，不影响角色本身编辑。
      let activeApps: AppRegistry[] = [];
      let warning = '';
      try {
        const appsRes = await cachedCatalog('apps', () => api.apps());
        activeApps = (appsRes.data ?? []).filter(
          (app) => app.status === 'active',
        );
      } catch (err) {
        warning = t('portal.roles.appsWarning', {
          error: errorMessage(err),
        });
      }
      setAppsWarning(warning);
      const details = await Promise.all(
        activeApps.map(async (app) => {
          try {
            const perms = await cachedCatalog(`app-perms:${app.app_code}`, () =>
              api.appPermissions(app.app_code),
            );
            return { app, perms: perms.data ?? [] };
          } catch {
            // 单个应用目录不可读不影响角色本身的加载。
            return { app, perms: [] as AppPermission[], loadFailed: true };
          }
        }),
      );
      if (roleRes) {
        setRole(roleRes.data);
        setRoleEtag(roleRes.etag);
        setName(roleRes.data.name);
        setSelected([...(roleRes.data.permissions ?? [])]);
        setInitial([...(roleRes.data.permissions ?? [])]);
        setStalePerms(roleRes.data.stale_permissions ?? []);
      } else {
        // 创建模式：角色本体留空，权限点从零开始勾选。
        setRole(null);
        setRoleEtag(null);
        setName('');
        setSelected([]);
        setInitial([]);
        setStalePerms([]);
      }
      setCatalog(permsRes.data.local ?? []);
      setAppGroups(details);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [code, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const refreshRole = useCallback(async () => {
    const result = await api.role(code);
    setRole(result.data);
    setRoleEtag(result.etag);
  }, [code]);

  const permissionGroups = useMemo<PermissionGroupView[]>(() => {
    const allowed = new Set(catalog);
    const known = new Set(PERMISSIONS.map((item) => item.code));
    const groups: PermissionGroupView[] = [];
    const localOption = (item: PermissionMeta): PermissionOption => {
      const disabled = !hasWildcard && !grantable.has(item.code);
      const badges: string[] = [];
      if (item.risk) badges.push(t('portal.roles.badgeRisk'));
      if (item.orgScopeOnly) badges.push(t('portal.roles.badgeOrgScope'));
      return {
        code: item.code,
        label: item.label,
        checked: selected.includes(item.code),
        disabled,
        note: disabled ? t('portal.roles.outOfScope') : undefined,
        badges,
      };
    };
    for (const group of PERMISSION_GROUP_ORDER) {
      const items = PERMISSIONS.filter(
        (item) => item.group === group && allowed.has(item.code),
      );
      if (items.length > 0) {
        groups.push({
          key: group,
          title: group,
          items: items.map(localOption),
        });
      }
    }
    const extra = catalog.filter((item) => !known.has(item));
    if (extra.length > 0) {
      const otherTitle = t('portal.roles.otherGroup');
      groups.push({
        key: otherTitle,
        title: otherTitle,
        items: extra.map((code) =>
          localOption({ code, label: code, group: otherTitle }),
        ),
      });
    }
    // 已在各分组里显示过的权限点；剩下的失效点单独成组（所属应用已注销、权限点已停用等）。
    const shown = new Set<string>();
    for (const { app, perms, loadFailed } of appGroups) {
      // 平台档经 IdP 角色壳（通道②）下发；未开启该通道的应用，角色里的平台档点只登记、
      // 不会到达应用（分发与否由通道决定）。
      const channelNote =
        app.platform_channel === 'idp_role'
          ? ''
          : t('portal.roles.appGroupChannelNote');
      // 空态区分与指引：目录 0 行=未登记；有行但无 active=全停用；读取失败=无法判定档位。
      const emptyHint = loadFailed
        ? t('portal.roles.appGroupEmptyLoadFailed')
        : perms.length === 0
          ? t('portal.roles.appGroupEmpty')
          : t('portal.roles.appGroupEmptyAllRevoked');
      // 同码可跨 kind 各一行（platform admin + team admin）——RBAC 权限点
      // app/<code>:<perm> 语义唯一，按 perm_code 去重且 platform 行优先；输出保持目录序。
      const byCode = new Map<
        string,
        { perm: AppPermission; badges: string[] }
      >();
      const ordered: { perm: AppPermission; badges: string[] }[] = [];
      for (const item of perms) {
        if (item.status !== 'active') continue;
        const hit = byCode.get(item.perm_code);
        if (!hit) {
          const entry = { perm: item, badges: [item.kind] };
          byCode.set(item.perm_code, entry);
          ordered.push(entry);
        } else {
          hit.badges.push(item.kind);
          if (item.kind === 'platform') hit.perm = item;
        }
      }
      const items: PermissionOption[] = ordered.map(({ perm, badges }) => {
        const code = `app/${app.app_code}:${perm.perm_code}`;
        shown.add(code);
        // 服务端判定失效的（角色里带着的存量点）保持显示、保存时移除；其余行有在用的平台档
        // 目录行才能进角色。
        const stale = staleSet.has(code);
        // loadFailed 时 perms 必为空数组，该分支实际不可达；保留是与 uid 对齐的语义
        //（目录读不到时前端不自行判失效），非死代码清理对象。
        const roleGrantable =
          !stale && (loadFailed || badges.includes('platform'));
        return {
          code,
          label: perm.display_name || perm.perm_code,
          checked: selected.includes(code),
          disabled: !roleGrantable,
          badges,
          note: roleGrantable
            ? undefined
            : stale
              ? t('portal.roles.staleNote')
              : t('portal.roles.otherTierNote'),
        };
      });
      // 角色里还带着、目录里却已没有这一行的应用权限点：补一行。是否失效同样以服务端判定为准；
      // 目录读取失败且服务端没判失效的，原样提交、由服务端校验。
      const prefix = `app/${app.app_code}:`;
      for (const code of selected) {
        if (!code.startsWith(prefix) || shown.has(code)) continue;
        shown.add(code);
        items.push({
          code,
          label: code,
          checked: true,
          disabled: true,
          badges: [],
          note: staleSet.has(code)
            ? t('portal.roles.staleNote')
            : t('portal.roles.staleFallbackNote'),
        });
      }
      groups.push({
        key: app.app_code,
        title:
          t('portal.roles.appGroupTitle', {
            name: app.display_name || app.app_code,
          }) + channelNote,
        emptyHint: items.length > 0 ? undefined : emptyHint,
        items,
      });
    }
    const orphanStale = [...staleSet].filter((code) => !shown.has(code));
    if (orphanStale.length > 0) {
      groups.push({
        // 固定 key（uid 同款）：标题走 t()，key 不随语言切换变化，避免无谓重挂载。
        key: 'stale',
        title: t('portal.roles.staleGroupTitle'),
        items: orphanStale.map((code) => ({
          code,
          label: code,
          checked: true,
          disabled: true,
          badges: [],
          note: t('portal.roles.staleGroupNote'),
        })),
      });
    }
    return groups;
  }, [catalog, appGroups, selected, grantable, hasWildcard, staleSet, t]);

  // 增删对比只看会提交的权限点：失效项不计入「新增/移除」，不触发高风险确认。
  const added = effective.filter((item) => !initial.includes(item));
  const removed = initial.filter(
    (item) => !effective.includes(item) && !staleSet.has(item),
  );

  function toggle(code: string) {
    setSelected((current) =>
      current.includes(code)
        ? current.filter((item) => item !== code)
        : [...current, code],
    );
  }

  async function save() {
    const trimmed = name.trim();
    if (!trimmed) {
      setMessage(t('portal.roles.nameRequired'));
      return;
    }
    // 编辑沿用既有编码；创建取输入值并归一为大写。
    const targetCode = code || codeInput.trim().toUpperCase();
    if (!targetCode) {
      setMessage(t('portal.roles.codeRequired'));
      return;
    }
    if (!code && isSystem && !SYSTEM_ROLE_CODES.includes(targetCode)) {
      setMessage(
        t('portal.roles.systemCodeAllowed', {
          codes: SYSTEM_ROLE_CODES.join(' / '),
        }),
      );
      return;
    }
    const riskyAdded = added.filter(
      (perm) => permissionMeta(perm)?.risk || perm.startsWith('app/'),
    );
    const riskyRemoved = removed.filter(
      (perm) => permissionMeta(perm)?.risk || perm.startsWith('app/'),
    );
    if (riskyAdded.length > 0 || riskyRemoved.length > 0) {
      const removalWarning = removed.includes('role:admin')
        ? t('portal.roles.removeAdminWarning')
        : '';
      const ok = await confirmDialog({
        title: t('portal.roles.confirmRiskyChange', {
          added: riskyAdded.length,
          removed: riskyRemoved.length,
          removalWarning,
        }),
      });
      if (!ok) return;
    }
    setBusy(true);
    setMessage('');
    try {
      if (!code) {
        // 创建：编码查重交由后端 create_only 兜底（409），避免与列表快照不同步。
        await api.upsertRole({
          code: targetCode,
          name: trimmed,
          permissions: effective,
          is_system: isSystem,
          scope_all: isSystem ? scopeAll : false,
          create_only: true,
        });
        // 切换编辑模式与列表刷新由父级 onCreated 一并负责；无父级回调时兜底关闭。
        if (onCreated) onCreated(targetCode);
        else {
          onSaved();
          onClose();
        }
        return;
      }
      if (!role) return;
      await api.upsertRole(
        {
          code: role.code,
          name: trimmed,
          permissions: effective,
          scope_all: role.scope_all,
          is_system: role.is_system,
        },
        roleEtag ?? undefined,
      );
      // 失效点已随保存移除：编辑器同步收起，不必刷新页面。
      setSelected([...effective]);
      setInitial([...effective]);
      setStalePerms([]);
      await refreshRole();
      setMessage(
        staleCount > 0
          ? t('portal.roles.savedWithStaleRemoved', { count: staleCount })
          : t('portal.roles.saved'),
      );
      onSaved();
    } catch (err) {
      if (isApiError(err) && err.status === 409) {
        setMessage(
          code
            ? t('portal.roles.conflictModified')
            : t('portal.roles.conflictDuplicate'),
        );
      } else {
        setMessage(errorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <LoadingState
        label={
          isCreate
            ? t('portal.roles.loadingCatalog')
            : t('portal.roles.loading')
        }
      />
    );
  }

  if (!isCreate && (error || !role)) {
    return (
      <ErrorState
        message={error || t('portal.roles.notExist')}
        onRetry={() => void load()}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={
          role
            ? t('portal.roles.editorTitle', { code: role.code })
            : t('portal.roles.createRole')
        }
        description={
          role
            ? role.is_system
              ? t('portal.roles.systemRoleDesc')
              : t('portal.roles.customRoleDesc')
            : t('portal.roles.createRoleDesc')
        }
        actions={
          <>
            <Button variant="outline" size="sm" onClick={onClose}>
              {isCreate ? t('common.cancel') : t('common.close')}
            </Button>
            <Button size="sm" loading={busy} onClick={() => void save()}>
              {busy
                ? isCreate
                  ? t('portal.roles.creating')
                  : t('portal.roles.saving')
                : isCreate
                  ? t('common.create')
                  : t('common.save')}
            </Button>
          </>
        }
      />

      {message ? (
        <p className="rounded-md border border-border-button bg-bg-card px-3 py-2 text-sm text-text-secondary">
          {message}
        </p>
      ) : null}

      <Panel title={t('portal.roles.basicInfo')}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label>
            <span className="mb-1 block text-xs text-text-secondary">
              {t('portal.roles.roleCode')}
            </span>
            {role ? (
              <code className="inline-block rounded-md bg-bg-secondary px-2 py-1 text-sm text-text-primary">
                {role.code}
              </code>
            ) : (
              <Input
                aria-label={t('portal.roles.roleCode')}
                value={codeInput}
                onChange={(event) => setCodeInput(event.target.value)}
                placeholder={t('portal.roles.codePlaceholder')}
              />
            )}
          </label>
          <label>
            <span className="mb-1 block text-xs text-text-secondary">
              {t('portal.roles.roleNameRequired')}
            </span>
            <Input
              aria-label={t('portal.roles.roleName')}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          {role ? (
            <>
              <div>
                <span className="mb-1 block text-xs text-text-secondary">
                  {t('portal.roles.type')}
                </span>
                <p className="text-sm text-text-primary">
                  {role.is_system
                    ? t('portal.roles.systemRole')
                    : t('portal.roles.customRole')}
                </p>
              </div>
              <div>
                <span className="mb-1 block text-xs text-text-secondary">
                  {t('portal.roles.dataScope')}
                </span>
                <p className="text-sm text-text-primary">
                  {role.scope_all
                    ? t('portal.roles.scopeAllDetail')
                    : t('portal.roles.scopeByDept')}
                </p>
              </div>
              <div>
                <span className="mb-1 block text-xs text-text-secondary">
                  {t('portal.roles.assignedCount')}
                </span>
                <p className="text-sm text-text-primary">
                  {t('portal.roles.assignmentStats', {
                    persons: role.assigned_person_count,
                    records: role.assignment_count,
                  })}
                </p>
              </div>
              <div>
                <span className="mb-1 block text-xs text-text-secondary">
                  {t('portal.roles.status')}
                </span>
                <StatusBadge status={role.status} />
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <Checkbox
                  id="role-is-system"
                  checked={isSystem}
                  onCheckedChange={(checked) => {
                    setIsSystem(checked === true);
                    if (checked !== true) setScopeAll(false);
                  }}
                />
                <Label htmlFor="role-is-system">
                  {t('portal.roles.systemRole')}
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  id="role-scope-all"
                  checked={scopeAll}
                  disabled={!isSystem}
                  onCheckedChange={(checked) => setScopeAll(checked === true)}
                />
                <Label
                  htmlFor="role-scope-all"
                  className={isSystem ? '' : 'text-text-disabled'}
                >
                  {t('portal.roles.scopeAllCheckbox')}
                </Label>
              </div>
              <p className="text-xs text-text-secondary sm:col-span-2">
                {t('portal.roles.systemRoleHint', {
                  codes: SYSTEM_ROLE_CODES.join(' / '),
                })}
              </p>
            </>
          )}
        </div>
      </Panel>

      <Panel
        title={t('portal.roles.permissions')}
        extra={
          <span className="text-xs text-text-secondary">
            {t('portal.roles.selectedCount', { count: effective.length })}
            {staleCount > 0
              ? t('portal.roles.selectedStaleSuffix', { count: staleCount })
              : ''}
            {added.length || removed.length
              ? t('portal.roles.changeCount', {
                  added: added.length,
                  removed: removed.length,
                })
              : ''}
          </span>
        }
      >
        <p className="mb-3 text-xs text-text-secondary">
          {t('portal.roles.grantHint')}
        </p>
        <p className="mb-3 text-xs text-text-secondary">
          {t('portal.roles.appGroupNote')}
        </p>
        {appsWarning ? (
          <p className="mb-3 rounded-md bg-bg-secondary px-3 py-2 text-xs text-text-secondary">
            {appsWarning}
          </p>
        ) : null}
        <div className="flex flex-col gap-4">
          {permissionGroups.map((group) => (
            <div key={group.key}>
              <h3 className="mb-2 text-sm font-medium text-text-primary">
                {group.title}
              </h3>
              {group.items.length > 0 ? (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {group.items.map((item) => (
                    <label
                      key={item.code}
                      className={`flex items-start gap-2 rounded-md border border-border-button bg-bg-base p-2 ${
                        item.disabled ? 'opacity-60' : 'cursor-pointer'
                      }`}
                    >
                      <Checkbox
                        checked={item.checked}
                        disabled={item.disabled}
                        onCheckedChange={() => toggle(item.code)}
                        className="mt-0.5"
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-sm text-text-primary">
                          {item.label}
                        </span>
                        <code className="block truncate text-xs text-text-tertiary">
                          {item.code}
                        </code>
                        {item.badges.length > 0 ? (
                          <span className="mt-0.5 flex flex-wrap gap-1">
                            {item.badges.map((badge) => (
                              <span
                                key={badge}
                                className="rounded-md bg-bg-secondary px-1 text-xs text-text-secondary"
                              >
                                {badge}
                              </span>
                            ))}
                          </span>
                        ) : null}
                        {item.note ? (
                          <span className="block text-xs text-state-error">
                            {item.note}
                          </span>
                        ) : null}
                      </span>
                    </label>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-text-secondary">{group.emptyHint}</p>
              )}
            </div>
          ))}
        </div>
      </Panel>

      {role ? (
        <RoleAssignmentsPanel
          code={role.code}
          onChanged={() => void refreshRole()}
        />
      ) : null}
    </div>
  );
}

const ASSIGNMENT_PAGE_SIZE = 20;

// 已分配人员面板：分页数据与撤销操作内聚于此，编辑器只提供角色编码。
function RoleAssignmentsPanel({
  code,
  onChanged,
}: {
  code: string;
  onChanged?: () => void;
}) {
  const { t } = useTranslation();
  const [rows, setRows] = useState<RoleAssignmentDetail[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [busyRow, setBusyRow] = useState<number | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const result = await api.roleAssignmentsByRole(code, {
        page,
        page_size: ASSIGNMENT_PAGE_SIZE,
      });
      setRows(Array.isArray(result.data) ? result.data : []);
      setTotal(result.total ?? 0);
    } catch (err) {
      setError(errorMessage(err));
      setRows([]);
      setTotal(0);
    }
  }, [code, page]);

  useEffect(() => {
    void load();
  }, [load]);

  async function revoke(row: RoleAssignmentDetail) {
    const ok = await confirmDialog({
      title: t('portal.roles.confirmRevoke', {
        person: row.person_name || row.person_no,
        role: row.role_name,
      }),
      okClassName:
        'bg-state-error text-white hover:bg-state-error hover:text-white',
    });
    if (!ok) return;
    setBusyRow(row.id);
    try {
      await api.revokeRoleAssignment(
        row.person_id,
        row.role_code,
        row.scope_all ? undefined : row.unit_id,
      );
      await load();
      onChanged?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyRow(null);
    }
  }

  const hasMore = page * ASSIGNMENT_PAGE_SIZE < total;

  return (
    <Panel
      title={t('portal.roles.assignedPeople')}
      extra={
        <span className="text-xs text-text-secondary">
          {t('portal.roles.totalRecords', { total })}
        </span>
      }
      bodyClassName="p-0"
    >
      <div className="p-4 pb-0">
        {error ? (
          <ErrorState message={error} onRetry={() => void load()} />
        ) : null}
      </div>
      {rows.length > 0 ? (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('portal.roles.person')}</TableHead>
                <TableHead>{t('portal.roles.department')}</TableHead>
                <TableHead>{t('portal.roles.includeDescendants')}</TableHead>
                <TableHead>{t('portal.roles.personStatus')}</TableHead>
                <TableHead>{t('portal.roles.assignedAt')}</TableHead>
                <TableHead>{t('common.action')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>
                    <span className="font-medium">
                      {row.person_name || row.person_no}
                    </span>
                    <span className="ml-1 text-xs text-text-tertiary">
                      {' '}
                      {row.person_no || '—'}
                    </span>
                  </TableCell>
                  <TableCell>
                    {row.scope_all ? (
                      t('portal.roles.scopeAll')
                    ) : (
                      <span>
                        {row.unit_name || '—'}
                        {row.unit_status && row.unit_status !== 'active' ? (
                          <span className="ml-1 text-xs text-state-error">
                            {t('portal.roles.department')}
                            {row.unit_status === 'disabled'
                              ? t('portal.roles.disabledLabel')
                              : row.unit_status}
                          </span>
                        ) : null}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-text-secondary">
                    {row.scope_all
                      ? '—'
                      : row.include_descendants
                        ? t('portal.roles.includeDescendants')
                        : t('portal.roles.thisDeptOnly')}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={row.person_status} />
                  </TableCell>
                  <TableCell className="text-xs text-text-tertiary">
                    {formatDateTime(row.created_at)}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-state-error"
                      disabled={busyRow === row.id}
                      onClick={() => void revoke(row)}
                    >
                      {t('portal.roles.revoke')}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <footer className="flex items-center justify-between px-4 py-3">
            <span className="text-xs text-text-secondary">
              {t('portal.roles.pageInfo', { page, total })}
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                disabled={page <= 1}
              >
                {t('common.previousPage')}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((current) => current + 1)}
                disabled={!hasMore}
              >
                {t('common.nextPage')}
              </Button>
            </div>
          </footer>
        </>
      ) : (
        <div className="p-4">
          <EmptyState
            title={t('portal.roles.notAssigned')}
            description={t('portal.roles.notAssignedDesc')}
          />
        </div>
      )}
    </Panel>
  );
}
