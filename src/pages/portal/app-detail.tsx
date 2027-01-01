/**
 * 应用详情：概览/权限目录/角色引用/项目映射/团队映射/直授授权/对账七个页签。
 *
 * 移植自 intellect-uid/web/src/pages/AppDetail.tsx：
 * - 各页签按权限点独立门控（role:admin → 目录维护；project:write / unit:write → 映射与直授）；
 * - 未激活页签不挂载（Radix Tabs 默认卸载，对齐源页条件渲染），切换即重新拉取；
 * - 目录停用为整行替换（带全量字段 + status=revoked，评审 #11）；直授撤销需确认（评审 #7）；
 * - 下拉数据显式 page_size=500 并给出截断提示（评审 #4）；人员搜索带并发序号防陈旧；
 * - 新增权限点的编码从应用契约选择（方案 B，逻辑见 app-perm-contract.ts）。
 */

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Routes } from '@/constants/routes';
import { cn } from '@/lib/utils';
import {
  api,
  errorMessage,
  type AppBindings,
  type AppContract,
  type AppGrantView,
  type AppPermImportResult,
  type AppPermission,
  type AppReconcileReport,
  type AppRegistry,
  type AutoLinkPreview,
  type GrantInput,
  type Me,
  type Project,
  type ProjectAppLink,
  type Unit,
  type UnitAppLink,
} from '@/services/uid/api';
import { formatDateTime, hasPermission } from '@/services/uid/format';
import type { TFunction } from 'i18next';
import { EditAppModal } from './app-detail-edit';
import {
  PermImportDialog,
  RoleMapSeedsSection,
} from './app-detail-perm-extras';
import {
  contractCandidates,
  formFromContract,
  pairKey,
  registeredStatuses,
  validatePermForm,
} from './app-perm-contract';
import { AppStatusBadge, syncModeLabel } from './apps';
import { AppModal } from './components/modal';
import { Field, PageHeader, Panel } from './components/page';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  StatusBadge,
} from './components/state';
import { useMe } from './hooks';

// 回列表落点：应用管理已并入「系统设置」TAB（门户 D5 后续）。
const APPS_BASE = `${Routes.PortalSettings}?tab=apps`;

// 与 projects.tsx 同款原生 select 样式（下拉需带 disabled 选项与受控 value）。
const SELECT_CLASS =
  'h-8 w-full rounded-md border-0.5 border-border-button bg-bg-input px-2 text-sm text-text-primary outline-hidden transition-colors focus-visible:ring-1 focus-visible:ring-accent-primary disabled:cursor-not-allowed disabled:opacity-50';

// 自动建链项目范围缺省值（与后端缺省一致）。
const DEFAULT_AUTO_LINK_SCOPE = 'team_units';

function autoLinkScopeLabel(scope: string, t: TFunction): string {
  // 未知枚举值回退显示原始值（与 uid 一致），避免掩盖后端新引入的范围值。
  if (scope === 'all_non_draft')
    return t('portal.appDetail.autoLink.scopeAllNonDraft');
  if (scope === 'team_units')
    return t('portal.appDetail.autoLink.scopeTeamUnits');
  return scope;
}

/**
 * 与后端 normalizeLinkName 同口径的 DNS-1123 归一（uid-app-perm-tier F-10）：映射对话框
 * 自动填的名字要能过对话框自己的校验——带下划线的部门/项目编码此前直接填出来会被拦下。
 * 导出仅供单测。
 */
export function normalizeLinkName(raw: string): string {
  let value = raw.trim().toLowerCase().replace(/_/g, '-');
  while (value.includes('--')) value = value.replace(/--/g, '-');
  value = value.replace(/^-+|-+$/g, '');
  if (value.length > 50) value = value.slice(0, 50).replace(/^-+|-+$/g, '');
  return value;
}

// 预览清单最多列出 20 个，其余只报数量（范围选「全部非草稿项目」时清单可能很长）。
function previewCodes(codes: string[], t: TFunction, labelKey: string): string {
  if (codes.length === 0) return '';
  const shown = codes.slice(0, 20).join('、');
  return codes.length > 20
    ? t('portal.appDetail.autoLink.previewListTruncated', {
        label: t(labelKey),
        codes: shown,
        total: codes.length,
      })
    : ` ${t(labelKey)}: ${shown}`;
}

type TabKey =
  | 'overview'
  | 'perms'
  | 'roles'
  | 'plinks'
  | 'ulinks'
  | 'grants'
  | 'reconcile';

// 页签标题走 labelKey：渲染时经 t() 取值，语言切换即时生效（同 my-workspace.tsx）。
const TABS: { key: TabKey; labelKey: string }[] = [
  { key: 'overview', labelKey: 'portal.tab.overview' },
  { key: 'perms', labelKey: 'portal.appDetail.tabs.perms' },
  { key: 'roles', labelKey: 'portal.appDetail.tabs.roles' },
  { key: 'plinks', labelKey: 'portal.appDetail.tabs.plinks' },
  { key: 'ulinks', labelKey: 'portal.appDetail.tabs.ulinks' },
  { key: 'grants', labelKey: 'portal.appDetail.tabs.grants' },
  { key: 'reconcile', labelKey: 'portal.appDetail.tabs.reconcile' },
];

// 档位显示名的词条 key（渲染时经 t() 取值；未知档位回退原始枚举值）。
const KIND_LABEL_KEY: Record<string, string> = {
  platform: 'portal.appDetail.kind.platform',
  project: 'portal.appDetail.kind.project',
  team: 'portal.appDetail.kind.team',
};

const EMPTY_PERM = {
  perm_code: '',
  display_name: '',
  kind: 'project',
  assignable: true,
  owner_only: false,
  sort: 0,
  description: '',
};

/** 对账漂移类别徽标（源页面 badge-warn）。 */
function DriftBadge({ children }: { children: ReactNode }) {
  return (
    <Badge
      variant="secondary"
      className="rounded-md border-transparent bg-state-warning/5 text-state-warning"
    >
      {children}
    </Badge>
  );
}

export default function AppDetailPage() {
  const { t } = useTranslation();
  const me = useMe();
  const params = useParams<{ code: string }>();
  const code = params.code ?? '';
  // 页内权限门控:role:admin + 校级(对齐源仓 PermissionGate requireOrgScope)。
  const canAdmin = hasPermission(me.permissions, 'role:admin');
  const orgScope = me.scopes.some((scope) => scope.all);
  const [app, setApp] = useState<AppRegistry | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>('overview');
  const [editOpen, setEditOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.app(code);
      setApp(result.data);
    } catch (err) {
      setError(errorMessage(err));
      setApp(null);
    } finally {
      setLoading(false);
    }
  }, [code]);

  useEffect(() => {
    // 未授权不发业务请求(避免噪音 403)。
    if (!canAdmin || !orgScope) return;
    void load();
  }, [load, canAdmin, orgScope]);

  if (!canAdmin || !orgScope) {
    return (
      <ForbiddenState
        message={t('portal.appDetail.forbiddenMessage')}
        detail={t('portal.appDetail.forbiddenDetail')}
      />
    );
  }

  if (loading) {
    return (
      <div className="flex flex-col gap-4">
        <LoadingState label={t('portal.appDetail.loadingApp')} />
      </div>
    );
  }
  if (error || !app) {
    return (
      <div className="flex flex-col gap-4">
        <ErrorState
          message={error ?? t('portal.appDetail.notFound')}
          onRetry={() => void load()}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="flex items-center gap-1 text-sm text-text-secondary">
        <Link className="text-accent-primary hover:underline" to={APPS_BASE}>
          {t('portal.nav.apps')}
        </Link>
        <span>/</span>
        <code className="rounded-md bg-bg-secondary px-1 text-xs">
          {app.app_code}
        </code>
      </p>
      <PageHeader
        title={app.display_name}
        description={t('portal.appDetail.syncSummary', {
          mode: syncModeLabel(app.sync_mode),
          time: formatDateTime(app.synced_at),
        })}
        actions={
          <>
            <AppStatusBadge
              status={app.status}
              activeLabel={t('portal.appDetail.statusManaged')}
            />
            {canAdmin && app.status === 'active' ? (
              <Button type="button" size="sm" onClick={() => setEditOpen(true)}>
                {t('portal.appDetail.edit.button')}
              </Button>
            ) : null}
          </>
        }
      />

      <Tabs value={tab} onValueChange={(value) => setTab(value as TabKey)}>
        <TabsList
          className="flex-wrap"
          aria-label={t('portal.appDetail.tabs.label')}
        >
          {TABS.map((item) => (
            <TabsTrigger key={item.key} value={item.key}>
              {t(item.labelKey)}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="overview">
          <OverviewTab app={app} onChanged={() => void load()} />
        </TabsContent>
        <TabsContent value="perms">
          <PermsTab
            appCode={app.app_code}
            active={app.status === 'active'}
            me={me}
          />
        </TabsContent>
        <TabsContent value="roles">
          <BindingsTab appCode={app.app_code} />
        </TabsContent>
        <TabsContent value="plinks">
          <ProjectLinksTab
            appCode={app.app_code}
            active={app.status === 'active'}
            me={me}
            autoLinkProjects={!!app.auto_link_projects}
            autoLinkScope={
              app.auto_link_project_scope || DEFAULT_AUTO_LINK_SCOPE
            }
          />
        </TabsContent>
        <TabsContent value="ulinks">
          <UnitLinksTab
            appCode={app.app_code}
            active={app.status === 'active'}
            me={me}
          />
        </TabsContent>
        <TabsContent value="grants">
          <GrantsTab
            appCode={app.app_code}
            active={app.status === 'active'}
            me={me}
          />
        </TabsContent>
        <TabsContent value="reconcile">
          <ReconcileTab appCode={app.app_code} me={me} />
        </TabsContent>
      </Tabs>
      {editOpen ? (
        <EditAppModal
          app={app}
          onClose={() => setEditOpen(false)}
          onSaved={() => {
            setEditOpen(false);
            void load();
          }}
        />
      ) : null}
    </div>
  );
}

function OverviewTab({
  app,
  onChanged,
}: {
  app: AppRegistry;
  /** 自动建链设置保存后刷新应用详情（父级 load）。 */
  onChanged?: () => void;
}) {
  const { t } = useTranslation();
  const [autoLinkOpen, setAutoLinkOpen] = useState(false);
  const rows: [string, string][] = [
    [t('portal.appDetail.overview.appCode'), app.app_code],
    [t('portal.appDetail.overview.displayName'), app.display_name],
    [t('portal.appDetail.statusLabel'), app.status],
    [t('portal.appDetail.overview.syncMode'), syncModeLabel(app.sync_mode)],
    [t('portal.appDetail.overview.idpRef'), app.idp_ref || '—'],
    [t('portal.appDetail.overview.apiBase'), app.api_base_url || '—'],
    ['M2M Client ID', app.m2m_client_id || '—'],
    [
      'M2M Secret',
      app.m2m_client_id ? t('portal.appDetail.overview.m2mSecretHint') : '—',
    ],
    [t('portal.appDetail.lastSynced'), formatDateTime(app.synced_at)],
  ];
  return (
    <Panel>
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-text-secondary">{label}</dt>
            <dd className="mt-1 text-sm text-text-primary">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-xs text-text-secondary">
        {t('portal.appDetail.overview.channelNotePrefix')}
        <code className="rounded-md bg-bg-secondary px-1">user.app_roles</code>
        {t('portal.appDetail.overview.channelNoteSuffix')}
      </p>
      {/* 自动建链（uid-app-perm-tier 功能③）：开关此前只能走接口，页面上没有入口。 */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border-button pt-3">
        <p className="mb-0 text-xs text-text-secondary">
          {t('portal.appDetail.autoLink.overviewLine', {
            projects: app.auto_link_projects
              ? t('portal.appDetail.autoLink.scopeOn', {
                  scope: autoLinkScopeLabel(
                    app.auto_link_project_scope || DEFAULT_AUTO_LINK_SCOPE,
                    t,
                  ),
                })
              : t('portal.appDetail.autoLink.off'),
            teams: app.auto_link_teams
              ? t('portal.appDetail.autoLink.on')
              : t('portal.appDetail.autoLink.off'),
          })}
        </p>
        {app.status === 'active' ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setAutoLinkOpen(true)}
          >
            {t('portal.appDetail.autoLink.settings')}
          </Button>
        ) : null}
      </div>
      {autoLinkOpen ? (
        <AutoLinkSettingsModal
          app={app}
          onClose={() => setAutoLinkOpen(false)}
          onSaved={() => {
            setAutoLinkOpen(false);
            onChanged?.();
          }}
        />
      ) : null}
    </Panel>
  );
}

/** 自动建链设置（uid-app-perm-tier 功能③）：开关与项目范围按表单当前值预览，保存走 PATCH。 */
function AutoLinkSettingsModal({
  app,
  onClose,
  onSaved,
}: {
  app: AppRegistry;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const [autoLinkTeams, setAutoLinkTeams] = useState(!!app.auto_link_teams);
  const [autoLinkProjects, setAutoLinkProjects] = useState(
    !!app.auto_link_projects,
  );
  const [scope, setScope] = useState(
    app.auto_link_project_scope || DEFAULT_AUTO_LINK_SCOPE,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // 自动建链预览（功能③）：按表单当前值计算，只读、不落库。
  const [linkPreview, setLinkPreview] = useState<AutoLinkPreview | null>(null);
  const [linkPreviewBusy, setLinkPreviewBusy] = useState(false);
  const [linkPreviewError, setLinkPreviewError] = useState('');

  async function runLinkPreview() {
    setLinkPreviewBusy(true);
    setLinkPreviewError('');
    try {
      const result = await api.appAutoLinkPreview(app.app_code, {
        scope: scope || DEFAULT_AUTO_LINK_SCOPE,
      });
      setLinkPreview(result.data ?? null);
    } catch (err) {
      setLinkPreview(null);
      setLinkPreviewError(errorMessage(err));
    } finally {
      setLinkPreviewBusy(false);
    }
  }

  async function submit() {
    setBusy(true);
    setError('');
    try {
      await api.patchApp(app.app_code, {
        auto_link_teams: autoLinkTeams,
        auto_link_projects: autoLinkProjects,
        auto_link_project_scope: scope || DEFAULT_AUTO_LINK_SCOPE,
      });
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppModal
      title={t('portal.appDetail.autoLink.title')}
      className="sm:max-w-2xl"
      onClose={onClose}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={busy}
          >
            {t('common.cancel')}
          </Button>
          <Button
            type="button"
            size="sm"
            loading={busy}
            onClick={() => void submit()}
          >
            {busy ? t('portal.appDetail.saving') : t('common.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <label className="flex items-start gap-2 text-sm text-text-primary">
          <Checkbox
            checked={autoLinkProjects}
            disabled={busy}
            onCheckedChange={(checked) => {
              setAutoLinkProjects(checked === true);
              setLinkPreview(null);
            }}
            className="mt-0.5"
          />
          {t('portal.appDetail.autoLink.projectsSwitch')}
        </label>
        <Field label={t('portal.appDetail.autoLink.scope')}>
          <select
            className={SELECT_CLASS}
            value={scope || DEFAULT_AUTO_LINK_SCOPE}
            disabled={busy}
            onChange={(event) => {
              setScope(event.target.value);
              setLinkPreview(null);
            }}
          >
            <option value="team_units">
              {t('portal.appDetail.autoLink.scopeTeamUnits')}
            </option>
            <option value="all_non_draft">
              {t('portal.appDetail.autoLink.scopeAllNonDraft')}
            </option>
          </select>
        </Field>
        <p className="mb-0 text-xs text-text-secondary">
          {scope === 'all_non_draft'
            ? t('portal.appDetail.autoLink.scopeAllHint')
            : t('portal.appDetail.autoLink.scopeTeamUnitsHint')}
        </p>
        <label className="flex items-start gap-2 text-sm text-text-primary">
          <Checkbox
            checked={autoLinkTeams}
            disabled={busy}
            onCheckedChange={(checked) => {
              setAutoLinkTeams(checked === true);
              setLinkPreview(null);
            }}
            className="mt-0.5"
          />
          {t('portal.appDetail.autoLink.teamsSwitch')}
        </label>
        <p className="mb-0 text-xs text-text-secondary">
          {t('portal.appDetail.autoLink.noBackfillNote')}
        </p>
        {app.scope_channel !== 'api_push' ? (
          <p className="mb-0 rounded-md bg-bg-secondary px-3 py-2 text-xs text-text-secondary">
            {t('portal.appDetail.autoLink.channelOffNote')}
          </p>
        ) : null}
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void runLinkPreview()}
            disabled={linkPreviewBusy || busy}
          >
            {t('portal.appDetail.autoLink.preview')}
          </Button>
        </div>
        {linkPreviewError ? (
          <p className="mb-0 text-sm text-state-error">{linkPreviewError}</p>
        ) : null}
        {linkPreview ? (
          <p className="mb-0 text-xs text-text-secondary">
            {t('portal.appDetail.autoLink.previewSummary', {
              units: linkPreview.unit_count,
              projects: linkPreview.project_count,
            })}
            {previewCodes(
              linkPreview.projects.map((item) => item.project_code),
              t,
              'portal.appDetail.autoLink.previewProjectsLabel',
            )}
            {previewCodes(
              linkPreview.units.map((item) => item.unit_code),
              t,
              'portal.appDetail.autoLink.previewUnitsLabel',
            )}
            {t('portal.appDetail.autoLink.previewSwitchState', {
              projects: autoLinkProjects
                ? t('portal.appDetail.autoLink.on')
                : t('portal.appDetail.autoLink.off'),
              teams: autoLinkTeams
                ? t('portal.appDetail.autoLink.on')
                : t('portal.appDetail.autoLink.off'),
            })}
          </p>
        ) : null}
        {error ? (
          <p className="mb-0 text-sm text-state-error">{error}</p>
        ) : null}
      </div>
    </AppModal>
  );
}

function PermsTab({
  appCode,
  active,
  me,
}: {
  appCode: string;
  active: boolean;
  me: Me;
}) {
  const { t } = useTranslation();
  const canAdmin = hasPermission(me.permissions, 'role:admin');
  const [perms, setPerms] = useState<AppPermission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<typeof EMPTY_PERM>(EMPTY_PERM);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  // 撤销目录行（评审 #11）：upsert 为整行替换，需带全量现有字段 + status=revoked。
  const [revokeTarget, setRevokeTarget] = useState<AppPermission | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [notice, setNotice] = useState('');
  // 内置权限契约（与 uid-portal 同源：GET /api/app-contracts）。三态区分加载中 /
  // 加载失败 / 真实无契约，避免把接口故障误报成"未登记契约"。
  const [contract, setContract] = useState<AppContract | undefined>(undefined);
  const [contractLoading, setContractLoading] = useState(true);
  const [contractError, setContractError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.appPermissions(appCode);
      setPerms(Array.isArray(result.data) ? result.data : []);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [appCode]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    let cancelled = false;
    setContract(undefined);
    setContractLoading(true);
    setContractError(null);
    api
      .appContracts()
      .then((result) => {
        if (cancelled) return;
        const list = Array.isArray(result.data) ? result.data : [];
        setContract(list.find((item) => item.app_code === appCode));
      })
      .catch((err) => {
        if (cancelled) return;
        setContract(undefined);
        setContractError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setContractLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [appCode]);

  const candidates = contractCandidates(contract);
  // 未登记契约的应用退回手填：agentui 没有移植批量导入，不像 uid-portal 那样直接停用入口。
  const manualCode =
    !contractLoading && !contractError && candidates.length === 0;
  const addPermDisabled = contractLoading || !!contractError;
  let addPermTitle: string | undefined;
  if (contractLoading)
    addPermTitle = t('portal.appDetail.perms.contractLoading');
  else if (contractError)
    addPermTitle = t('portal.appDetail.perms.contractFailedTitle');
  const registered = registeredStatuses(perms);
  // 同码可跨 kind 各一行：seed 下拉与直授引用按 perm_code 去重（platform 优先）。
  const activePermCodes = (() => {
    const byCode = new Map<string, AppPermission>();
    for (const permission of perms) {
      if (permission.status !== 'active') continue;
      const hit = byCode.get(permission.perm_code);
      if (!hit || (permission.kind === 'platform' && hit.kind !== 'platform')) {
        byCode.set(permission.perm_code, permission);
      }
    }
    return Array.from(byCode.values()).map(
      (permission) => permission.perm_code,
    );
  })();
  const selectedIndex = candidates.findIndex(
    (permission) =>
      permission.perm_code === form.perm_code && permission.kind === form.kind,
  );

  function selectContractPerm(value: string) {
    setFormError('');
    // 选回占位项（value=''）时清空表单；注意 Number('') === 0，不能直接索引。
    if (value === '') {
      setForm(EMPTY_PERM);
      return;
    }
    const picked = candidates[Number(value)];
    if (picked) setForm(formFromContract(picked, perms));
  }

  async function submit() {
    setFormError('');
    const invalid = validatePermForm(form, {
      candidates,
      contractFailed: !!contractError,
    });
    if (invalid) {
      setFormError(invalid);
      return;
    }
    setBusy(true);
    try {
      await api.upsertAppPermission(appCode, {
        ...form,
        perm_code: form.perm_code.trim(),
        display_name: form.display_name.trim(),
        assignable: form.kind === 'platform' ? false : form.assignable,
      });
      setOpen(false);
      await load();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function confirmRevoke() {
    if (!revokeTarget) return;
    setBusy(true);
    try {
      await api.upsertAppPermission(appCode, {
        perm_code: revokeTarget.perm_code,
        display_name: revokeTarget.display_name,
        kind: revokeTarget.kind,
        assignable: revokeTarget.assignable,
        owner_only: revokeTarget.owner_only,
        sort: revokeTarget.sort,
        description: revokeTarget.description,
        status: 'revoked',
      });
      setRevokeTarget(null);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function handleImported(result: AppPermImportResult) {
    setImportOpen(false);
    setNotice(
      t('portal.appDetail.perms.importedNotice', {
        imported: result.imported,
        revoked: result.revoked,
      }),
    );
    void load();
  }

  return (
    <Panel className="overflow-hidden" bodyClassName="p-0">
      <div className="flex flex-wrap items-start justify-between gap-2 px-4 py-3">
        <p className="max-w-2xl text-sm text-text-secondary">
          {t('portal.appDetail.perms.intro')}
        </p>
        {active && canAdmin ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setImportOpen(true);
                setNotice('');
              }}
            >
              {t('portal.appDetail.perms.import')}
            </Button>
            <Button
              size="sm"
              disabled={addPermDisabled}
              aria-describedby={
                addPermDisabled ? 'perm-contract-hint' : undefined
              }
              title={addPermTitle}
              onClick={() => {
                setForm(EMPTY_PERM);
                setFormError('');
                setOpen(true);
              }}
            >
              {t('portal.appDetail.perms.addPerm')}
            </Button>
          </div>
        ) : null}
      </div>
      {notice ? (
        <p className="px-4 pb-3 text-xs text-text-secondary">{notice}</p>
      ) : null}
      {contractLoading || contractError || manualCode ? (
        <div className="px-4 pb-3">
          {contractLoading ? (
            <p
              id="perm-contract-hint"
              role="status"
              className="text-sm text-text-secondary"
            >
              {t('portal.appDetail.perms.contractLoading')}
            </p>
          ) : null}
          {!contractLoading && contractError ? (
            <p
              id="perm-contract-hint"
              role="alert"
              className="text-sm text-state-error"
            >
              {t('portal.appDetail.perms.contractFailedHint', {
                error: contractError,
              })}
            </p>
          ) : null}
          {manualCode ? (
            <p className="text-sm text-text-secondary">
              {t('portal.appDetail.perms.manualCodeHint')}
            </p>
          ) : null}
        </div>
      ) : null}
      {loading ? (
        <div className="px-4 pb-4">
          <LoadingState />
        </div>
      ) : null}
      {!loading && error ? (
        <div className="px-4 pb-4">
          <ErrorState message={error} onRetry={() => void load()} />
        </div>
      ) : null}
      {!loading && !error ? (
        perms.length > 0 ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('portal.appDetail.perms.colCode')}</TableHead>
                <TableHead>{t('common.name')}</TableHead>
                <TableHead>{t('portal.appDetail.kindLabel')}</TableHead>
                <TableHead>
                  {t('portal.appDetail.perms.colAssignable')}
                </TableHead>
                <TableHead>
                  {t('portal.appDetail.perms.colOwnerOnly')}
                </TableHead>
                <TableHead>{t('portal.appDetail.statusLabel')}</TableHead>
                <TableHead>{t('portal.appDetail.descriptionLabel')}</TableHead>
                <TableHead>{t('common.action')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {perms.map((p) => (
                <TableRow key={p.perm_code}>
                  <TableCell>
                    <code className="rounded-md bg-bg-secondary px-1 text-xs text-text-secondary">
                      {p.perm_code}
                    </code>
                  </TableCell>
                  <TableCell className="font-medium">
                    {p.display_name}
                  </TableCell>
                  <TableCell className="text-text-secondary">
                    {t(KIND_LABEL_KEY[p.kind] ?? p.kind)}
                  </TableCell>
                  <TableCell>
                    {p.assignable ? t('common.yes') : t('common.no')}
                  </TableCell>
                  <TableCell className="text-text-secondary">
                    {p.owner_only
                      ? t('portal.appDetail.perms.ownerOnlyYes')
                      : '—'}
                  </TableCell>
                  <TableCell>
                    <AppStatusBadge
                      status={p.status}
                      activeLabel={t('portal.appDetail.statusActive')}
                    />
                  </TableCell>
                  <TableCell className="text-text-secondary">
                    {p.description || '—'}
                  </TableCell>
                  <TableCell>
                    {active && canAdmin && p.status === 'active' ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-state-error"
                        disabled={busy}
                        onClick={() => setRevokeTarget(p)}
                      >
                        {t('portal.appDetail.perms.revoke')}
                      </Button>
                    ) : (
                      <span className="text-text-secondary">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <div className="p-4">
            <EmptyState
              title={t('portal.appDetail.perms.emptyTitle')}
              description={t('portal.appDetail.perms.emptyDescription')}
            />
          </div>
        )
      ) : null}

      {revokeTarget ? (
        <AppModal
          title={t('portal.appDetail.perms.revokeTitle')}
          className="sm:max-w-lg"
          onClose={() => {
            if (!busy) setRevokeTarget(null);
          }}
          footer={
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setRevokeTarget(null)}
                disabled={busy}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                size="sm"
                loading={busy}
                onClick={() => void confirmRevoke()}
              >
                {busy
                  ? t('portal.appDetail.processing')
                  : t('portal.appDetail.perms.confirmRevoke')}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3">
            <p className="text-sm text-text-primary">
              {t('portal.appDetail.perms.revokeBodyPrefix')}{' '}
              <code className="rounded-md bg-bg-secondary px-1 text-xs text-text-secondary">
                app/{appCode}:{revokeTarget.perm_code}
              </code>{' '}
              {t('portal.appDetail.perms.revokeBodySuffix')}
            </p>
            <p className="text-xs text-text-secondary">
              {t('portal.appDetail.permLabel')}{' '}
              <code className="rounded-md bg-bg-secondary px-1 text-text-secondary">
                {revokeTarget.perm_code}
              </code>
              （{revokeTarget.display_name}）
            </p>
          </div>
        </AppModal>
      ) : null}

      {open ? (
        <AppModal
          title={t('portal.appDetail.perms.addPerm')}
          className="sm:max-w-lg"
          onClose={() => {
            if (!busy) setOpen(false);
          }}
          footer={
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setOpen(false)}
                disabled={busy}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                size="sm"
                loading={busy}
                onClick={() => void submit()}
              >
                {busy ? t('portal.appDetail.saving') : t('common.save')}
              </Button>
            </>
          }
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {manualCode ? (
              <Field label={t('portal.appDetail.perms.codeLabel')}>
                <Input
                  value={form.perm_code}
                  onChange={(event) =>
                    setForm({ ...form, perm_code: event.target.value })
                  }
                  placeholder={t('portal.appDetail.perms.codePlaceholder')}
                  disabled={busy}
                />
              </Field>
            ) : (
              <Field label={t('portal.appDetail.perms.codeFromContract')}>
                <select
                  className={SELECT_CLASS}
                  value={selectedIndex >= 0 ? String(selectedIndex) : ''}
                  onChange={(event) => selectContractPerm(event.target.value)}
                  disabled={busy || candidates.length === 0}
                >
                  <option value="">
                    {t('portal.appDetail.perms.selectCode')}
                  </option>
                  {candidates.map((permission, index) => {
                    const status = registered.get(
                      pairKey(permission.perm_code, permission.kind),
                    );
                    let note = '';
                    if (status === 'active')
                      note = ` · ${t('portal.appDetail.perms.noteRegisteredOverwrite')}`;
                    else if (status === 'revoked')
                      note = ` · ${t('portal.appDetail.perms.noteRevokedRestore')}`;
                    return (
                      <option
                        key={pairKey(permission.perm_code, permission.kind)}
                        value={String(index)}
                      >
                        {permission.perm_code}（
                        {t(KIND_LABEL_KEY[permission.kind] ?? permission.kind)}
                        ） · {permission.display_name}
                        {note}
                      </option>
                    );
                  })}
                </select>
              </Field>
            )}
            <Field label={t('portal.appDetail.perms.displayNameLabel')}>
              <Input
                value={form.display_name}
                onChange={(event) =>
                  setForm({ ...form, display_name: event.target.value })
                }
                disabled={busy}
              />
            </Field>
            <Field
              label={
                manualCode
                  ? t('portal.appDetail.kindLabel')
                  : t('portal.appDetail.perms.kindFromCode')
              }
            >
              <select
                className={SELECT_CLASS}
                value={form.kind}
                onChange={(event) =>
                  setForm({ ...form, kind: event.target.value })
                }
                disabled={busy || !manualCode}
              >
                <option value="platform">
                  {t('portal.appDetail.kind.platformRbacOption')}
                </option>
                <option value="project">
                  {t('portal.appDetail.kind.project')}
                </option>
                <option value="team">{t('portal.appDetail.kind.team')}</option>
              </select>
            </Field>
            <Field label={t('portal.appDetail.descriptionLabel')}>
              <Input
                value={form.description}
                onChange={(event) =>
                  setForm({ ...form, description: event.target.value })
                }
                disabled={busy}
              />
            </Field>
            {form.kind !== 'platform' ? (
              <Field
                label={t('portal.appDetail.perms.ownerOnlyField')}
                className="sm:col-span-2"
              >
                <select
                  className={SELECT_CLASS}
                  value={form.owner_only ? '1' : '0'}
                  onChange={(event) =>
                    setForm({ ...form, owner_only: event.target.value === '1' })
                  }
                  disabled={busy}
                >
                  <option value="0">{t('common.no')}</option>
                  <option value="1">{t('common.yes')}</option>
                </select>
              </Field>
            ) : null}
            {formError ? (
              <p className="text-sm text-state-error sm:col-span-2">
                {formError}
              </p>
            ) : null}
          </div>
        </AppModal>
      ) : null}

      <RoleMapSeedsSection
        appCode={appCode}
        active={active}
        canAdmin={canAdmin}
        activePermCodes={activePermCodes}
      />

      {importOpen ? (
        <PermImportDialog
          appCode={appCode}
          contract={contract}
          onClose={() => setImportOpen(false)}
          onImported={handleImported}
        />
      ) : null}
    </Panel>
  );
}

function BindingsTab({ appCode }: { appCode: string }) {
  const { t } = useTranslation();
  const [bindings, setBindings] = useState<AppBindings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .appBindings(appCode)
      .then((result) => {
        if (!cancelled) setBindings(result.data);
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [appCode]);

  if (loading)
    return <LoadingState label={t('portal.appDetail.bindings.loading')} />;
  if (error) return <ErrorState message={error} />;
  if (!bindings) return null;

  return (
    <Panel className="overflow-hidden" bodyClassName="p-0">
      <p className="px-4 pt-4 text-sm text-text-secondary">
        {t('portal.appDetail.bindings.intro')}
        {t('portal.appDetail.bindings.introNonRoleTier')}
      </p>
      {bindings.role_refs.length > 0 ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('portal.appDetail.permLabel')}</TableHead>
              <TableHead>{t('portal.appDetail.kindLabel')}</TableHead>
              <TableHead>{t('portal.appDetail.statusLabel')}</TableHead>
              <TableHead>{t('portal.appDetail.bindings.colRoles')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {bindings.role_refs.map((ref) => (
              <TableRow key={ref.perm_code}>
                <TableCell>
                  <code className="rounded-md bg-bg-secondary px-1 text-xs text-text-secondary">
                    {ref.perm_code}
                  </code>
                  {ref.display_name ? `（${ref.display_name}）` : ''}
                </TableCell>
                <TableCell className="text-text-secondary">
                  {ref.kind
                    ? t(KIND_LABEL_KEY[ref.kind] ?? ref.kind)
                    : ref.kind}
                </TableCell>
                <TableCell>
                  <AppStatusBadge
                    status={ref.status}
                    activeLabel={t('portal.appDetail.statusActive')}
                  />
                </TableCell>
                <TableCell>
                  {ref.kind && ref.kind !== 'platform' ? (
                    // 存量角色可能还带着同码权限点，但不会生效：这里不列引用。
                    <span className="text-text-secondary">
                      {t('portal.appDetail.bindings.notRoleGrantable', {
                        kind: t(KIND_LABEL_KEY[ref.kind] ?? ref.kind),
                      })}
                    </span>
                  ) : ref.roles.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1">
                      {ref.roles.map((role) => (
                        <span
                          key={role.code}
                          className={cn(
                            'rounded-md px-1 text-xs',
                            role.status === 'active'
                              ? 'bg-accent-primary/5 text-accent-primary'
                              : 'bg-bg-secondary text-text-secondary',
                          )}
                        >
                          {role.name}（{role.code}）
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-text-secondary">—</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <div className="p-4">
          <EmptyState
            title={t('portal.appDetail.bindings.emptyTitle')}
            description={t('portal.appDetail.bindings.emptyDescription')}
          />
        </div>
      )}
    </Panel>
  );
}

function ProjectLinksTab({
  appCode,
  active,
  me,
  autoLinkProjects,
  autoLinkScope,
}: {
  appCode: string;
  active: boolean;
  me: Me;
  autoLinkProjects: boolean;
  autoLinkScope: string;
}) {
  const { t } = useTranslation();
  const canWrite = hasPermission(me.permissions, 'project:write');
  const [links, setLinks] = useState<ProjectAppLink[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectsTruncated, setProjectsTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [projectId, setProjectId] = useState('');
  const [name, setName] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [linkResult, projectResult] = await Promise.all([
        api.appProjectLinks(appCode),
        // 显式 page_size=500（后端上限，评审 #4）：避免默认 50 静默截断下拉。
        api.projects({ page: 1, page_size: 500 }),
      ]);
      setLinks(Array.isArray(linkResult.data) ? linkResult.data : []);
      setProjects(Array.isArray(projectResult.data) ? projectResult.data : []);
      setProjectsTruncated(
        projectResult.total !== null &&
          projectResult.total > (projectResult.data?.length ?? 0),
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [appCode]);

  useEffect(() => {
    void load();
  }, [load]);

  const activeProjects = projects.filter((p) => p.status === 'active');

  async function submit() {
    setFormError('');
    const pid = Number(projectId);
    if (!pid) {
      setFormError(t('portal.appDetail.plinks.errorSelectProject'));
      return;
    }
    if (!/^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/.test(name)) {
      setFormError(t('portal.appDetail.plinks.errorDnsFormat'));
      return;
    }
    setBusy(true);
    try {
      await api.upsertAppProjectLink(appCode, {
        project_id: pid,
        app_project_name: name,
      });
      setOpen(false);
      await load();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel className="overflow-hidden" bodyClassName="p-0">
      <div className="flex flex-wrap items-start justify-between gap-2 px-4 py-3">
        <p className="max-w-2xl text-sm text-text-secondary">
          {t('portal.appDetail.plinks.intro')}
          {canWrite ? '' : t('portal.appDetail.plinks.noWriteHint')}
        </p>
        {active && canWrite ? (
          <Button
            size="sm"
            onClick={() => {
              setProjectId('');
              setName('');
              setFormError('');
              setOpen(true);
            }}
          >
            {t('portal.appDetail.plinks.add')}
          </Button>
        ) : null}
      </div>
      {/* 自动建链开启时说明来路（uid-app-perm-tier 功能③）：新出现的映射不是有人手工建的。 */}
      {autoLinkProjects ? (
        <p className="px-4 pb-3 mb-0 text-sm text-text-secondary">
          {t('portal.appDetail.autoLink.plinksNotice', {
            scope: autoLinkScopeLabel(autoLinkScope, t),
          })}
        </p>
      ) : null}
      {loading ? (
        <div className="px-4 pb-4">
          <LoadingState />
        </div>
      ) : null}
      {!loading && error ? (
        <div className="px-4 pb-4">
          <ErrorState message={error} onRetry={() => void load()} />
        </div>
      ) : null}
      {!loading && !error ? (
        links.length > 0 ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>
                  {t('portal.appDetail.plinks.colProjectId')}
                </TableHead>
                <TableHead>{t('portal.appDetail.plinks.colAppName')}</TableHead>
                <TableHead>{t('portal.appDetail.statusLabel')}</TableHead>
                <TableHead>{t('portal.appDetail.lastSynced')}</TableHead>
                <TableHead>{t('portal.appDetail.lastError')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {links.map((link) => (
                <TableRow key={link.id}>
                  <TableCell>{link.project_id}</TableCell>
                  <TableCell>
                    <code className="rounded-md bg-bg-secondary px-1 text-xs text-text-secondary">
                      {link.app_project_name}
                    </code>
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={link.status} />
                  </TableCell>
                  <TableCell className="text-text-secondary">
                    {formatDateTime(link.last_synced_at)}
                  </TableCell>
                  <TableCell className="text-text-secondary">
                    {link.last_error || '—'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <div className="p-4">
            <EmptyState title={t('portal.appDetail.plinks.empty')} />
          </div>
        )
      ) : null}

      {open ? (
        <AppModal
          title={t('portal.appDetail.plinks.addTitle')}
          className="sm:max-w-lg"
          onClose={() => {
            if (!busy) setOpen(false);
          }}
          footer={
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setOpen(false)}
                disabled={busy}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                size="sm"
                loading={busy}
                onClick={() => void submit()}
              >
                {busy ? t('portal.appDetail.saving') : t('common.save')}
              </Button>
            </>
          }
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t('portal.appDetail.projectLabel')}>
              <select
                className={SELECT_CLASS}
                value={projectId}
                onChange={(event) => {
                  setProjectId(event.target.value);
                  const project = activeProjects.find(
                    (p) => String(p.id) === event.target.value,
                  );
                  if (project)
                    setName(
                      normalizeLinkName(`uid-prj-${project.project_code}`),
                    );
                }}
                disabled={busy}
              >
                <option value="">{t('common.selectPlaceholder')}</option>
                {activeProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.project_code} · {p.name}
                  </option>
                ))}
              </select>
            </Field>
            {projectsTruncated ? (
              <p className="text-xs text-text-secondary sm:col-span-2">
                {t('portal.appDetail.plinks.truncated', {
                  count: activeProjects.length,
                })}
              </p>
            ) : null}
            <Field
              label={t('portal.appDetail.plinks.nameLabel')}
              className="sm:col-span-2"
            >
              <Input
                value={name}
                onChange={(event) => setName(event.target.value)}
                disabled={busy}
              />
            </Field>
            {formError ? (
              <p className="text-sm text-state-error sm:col-span-2">
                {formError}
              </p>
            ) : null}
          </div>
        </AppModal>
      ) : null}
    </Panel>
  );
}

function UnitLinksTab({
  appCode,
  active,
  me,
}: {
  appCode: string;
  active: boolean;
  me: Me;
}) {
  const { t } = useTranslation();
  const canWrite = hasPermission(me.permissions, 'unit:write');
  const [links, setLinks] = useState<UnitAppLink[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [unitsTruncated, setUnitsTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [unitId, setUnitId] = useState('');
  const [name, setName] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [linkResult, unitResult] = await Promise.all([
        api.appUnitLinks(appCode),
        api.units({ include_inactive: 'false', page: 1, page_size: 500 }),
      ]);
      setLinks(Array.isArray(linkResult.data) ? linkResult.data : []);
      setUnits(Array.isArray(unitResult.data) ? unitResult.data : []);
      setUnitsTruncated(
        unitResult.total !== null &&
          unitResult.total > (unitResult.data?.length ?? 0),
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [appCode]);

  useEffect(() => {
    void load();
  }, [load]);

  const activeUnits = units.filter((u) => u.status === 'active');

  async function submit() {
    setFormError('');
    const uid = Number(unitId);
    if (!uid) {
      setFormError(t('portal.appDetail.ulinks.errorSelectUnit'));
      return;
    }
    if (!/^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/.test(name)) {
      setFormError(t('portal.appDetail.ulinks.errorDnsFormat'));
      return;
    }
    setBusy(true);
    try {
      await api.upsertAppUnitLink(appCode, {
        unit_id: uid,
        app_unit_name: name,
      });
      setOpen(false);
      await load();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel className="overflow-hidden" bodyClassName="p-0">
      <div className="flex flex-wrap items-start justify-between gap-2 px-4 py-3">
        <p className="max-w-2xl text-sm text-text-secondary">
          {t('portal.appDetail.ulinks.intro')}
          {canWrite ? '' : t('portal.appDetail.ulinks.noWriteHint')}
        </p>
        {active && canWrite ? (
          <Button
            size="sm"
            onClick={() => {
              setUnitId('');
              setName('');
              setFormError('');
              setOpen(true);
            }}
          >
            {t('portal.appDetail.ulinks.add')}
          </Button>
        ) : null}
      </div>
      {loading ? (
        <div className="px-4 pb-4">
          <LoadingState />
        </div>
      ) : null}
      {!loading && error ? (
        <div className="px-4 pb-4">
          <ErrorState message={error} onRetry={() => void load()} />
        </div>
      ) : null}
      {!loading && !error ? (
        links.length > 0 ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('portal.appDetail.ulinks.colUnitId')}</TableHead>
                <TableHead>
                  {t('portal.appDetail.ulinks.colGroupName')}
                </TableHead>
                <TableHead>{t('portal.appDetail.statusLabel')}</TableHead>
                <TableHead>{t('portal.appDetail.lastSynced')}</TableHead>
                <TableHead>{t('portal.appDetail.lastError')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {links.map((link) => (
                <TableRow key={link.id}>
                  <TableCell>{link.unit_id}</TableCell>
                  <TableCell>
                    <code className="rounded-md bg-bg-secondary px-1 text-xs text-text-secondary">
                      {link.app_unit_name}
                    </code>
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={link.status} />
                  </TableCell>
                  <TableCell className="text-text-secondary">
                    {formatDateTime(link.last_synced_at)}
                  </TableCell>
                  <TableCell className="text-text-secondary">
                    {link.last_error || '—'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <div className="p-4">
            <EmptyState title={t('portal.appDetail.ulinks.empty')} />
          </div>
        )
      ) : null}

      {open ? (
        <AppModal
          title={t('portal.appDetail.ulinks.addTitle')}
          className="sm:max-w-lg"
          onClose={() => {
            if (!busy) setOpen(false);
          }}
          footer={
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setOpen(false)}
                disabled={busy}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                size="sm"
                loading={busy}
                onClick={() => void submit()}
              >
                {busy ? t('portal.appDetail.saving') : t('common.save')}
              </Button>
            </>
          }
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t('portal.appDetail.teamLabel')}>
              <select
                className={SELECT_CLASS}
                value={unitId}
                onChange={(event) => {
                  setUnitId(event.target.value);
                  const unit = activeUnits.find(
                    (u) => String(u.id) === event.target.value,
                  );
                  if (unit)
                    setName(normalizeLinkName(`uid-team-${unit.unit_code}`));
                }}
                disabled={busy}
              >
                <option value="">{t('common.selectPlaceholder')}</option>
                {activeUnits.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.unit_code} · {u.name}
                  </option>
                ))}
              </select>
            </Field>
            {unitsTruncated ? (
              <p className="text-xs text-text-secondary sm:col-span-2">
                {t('portal.appDetail.ulinks.truncated', {
                  count: activeUnits.length,
                })}
              </p>
            ) : null}
            <Field
              label={t('portal.appDetail.ulinks.nameLabel')}
              className="sm:col-span-2"
            >
              <Input
                value={name}
                onChange={(event) => setName(event.target.value)}
                disabled={busy}
              />
            </Field>
            {formError ? (
              <p className="text-sm text-state-error sm:col-span-2">
                {formError}
              </p>
            ) : null}
          </div>
        </AppModal>
      ) : null}
    </Panel>
  );
}

function GrantsTab({
  appCode,
  active,
  me,
}: {
  appCode: string;
  active: boolean;
  me: Me;
}) {
  const { t } = useTranslation();
  // 直授写权限按档位切分（后端服务层同口径，评审 #2）：路由 requireAny 放行查看。
  const canGrantProject = hasPermission(me.permissions, 'project:write');
  const canGrantUnit = hasPermission(me.permissions, 'unit:write');
  const canSearchPersons = hasPermission(me.permissions, 'person:read');
  const [grants, setGrants] = useState<AppBindings['grants']>([]);
  const [perms, setPerms] = useState<AppPermission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [open, setOpen] = useState(false);
  const [personQ, setPersonQ] = useState('');
  const [personHits, setPersonHits] = useState<
    { id: number; name: string; person_no: string }[]
  >([]);
  const [form, setForm] = useState<GrantInput>({
    person_id: 0,
    scope_kind: 'project',
    app_role: '',
  });
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  // 撤销确认（评审 #7）与项目/团队下拉（评审 #8）。
  const [revokeTarget, setRevokeTarget] = useState<AppGrantView | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const searchSeqRef = useRef(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [grantResult, permResult] = await Promise.all([
        api.appBindings(appCode),
        api.appPermissions(appCode),
      ]);
      setGrants(grantResult.data?.grants ?? []);
      setPerms(Array.isArray(permResult.data) ? permResult.data : []);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [appCode]);

  useEffect(() => {
    void load();
  }, [load]);

  // 打开授权弹窗时拉取项目/团队下拉数据（显式 page_size=500，评审 #4）。
  useEffect(() => {
    if (!open) return;
    api
      .projects({ status: 'active', page: 1, page_size: 500 })
      .then((result) =>
        setProjects(Array.isArray(result.data) ? result.data : []),
      )
      .catch(() => setProjects([]));
    api
      .units({ include_inactive: 'false', page: 1, page_size: 500 })
      .then((result) => setUnits(Array.isArray(result.data) ? result.data : []))
      .catch(() => setUnits([]));
  }, [open]);

  const assignablePerms = perms.filter(
    (p) => p.status === 'active' && p.assignable && p.kind === form.scope_kind,
  );
  const canWriteScope =
    form.scope_kind === 'project' ? canGrantProject : canGrantUnit;

  async function searchPersons() {
    const needle = personQ.trim();
    if (!needle) {
      setPersonHits([]);
      return;
    }
    if (!canSearchPersons) {
      setFormError(t('portal.appDetail.grants.searchNoPerm'));
      return;
    }
    const seq = ++searchSeqRef.current;
    try {
      const result = await api.persons({ q: needle, page_size: '10' });
      if (seq !== searchSeqRef.current) return;
      setPersonHits(
        (Array.isArray(result.data) ? result.data : []).map((p) => ({
          id: p.id,
          name: p.name,
          person_no: p.person_no,
        })),
      );
    } catch (err) {
      if (seq !== searchSeqRef.current) return;
      setFormError(errorMessage(err));
    }
  }

  async function submit() {
    setFormError('');
    if (!form.person_id) {
      setFormError(t('portal.appDetail.grants.errorSelectPerson'));
      return;
    }
    if (!form.app_role) {
      setFormError(t('portal.appDetail.grants.errorSelectRole'));
      return;
    }
    if (form.scope_kind === 'project' && !form.project_id) {
      setFormError(t('portal.appDetail.grants.errorSelectProject'));
      return;
    }
    if (form.scope_kind === 'team' && !form.unit_id) {
      setFormError(t('portal.appDetail.grants.errorSelectUnit'));
      return;
    }
    setBusy(true);
    try {
      await api.grantAppRole(appCode, form);
      setOpen(false);
      await load();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function confirmRevoke() {
    if (!revokeTarget) return;
    setBusy(true);
    try {
      await api.revokeAppGrant(appCode, revokeTarget.id);
      setRevokeTarget(null);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel className="overflow-hidden" bodyClassName="p-0">
      <div className="flex flex-wrap items-start justify-between gap-2 px-4 py-3">
        <p className="max-w-2xl text-sm text-text-secondary">
          {t('portal.appDetail.grants.intro')}
          {canGrantProject || canGrantUnit
            ? ''
            : t('portal.appDetail.grants.noWriteHint')}
        </p>
        {active && (canGrantProject || canGrantUnit) ? (
          <Button
            size="sm"
            onClick={() => {
              setForm({
                person_id: 0,
                scope_kind: canGrantProject ? 'project' : 'team',
                project_id: undefined,
                unit_id: undefined,
                app_role: '',
              });
              setPersonQ('');
              setPersonHits([]);
              setFormError('');
              setOpen(true);
            }}
          >
            {t('portal.appDetail.grants.add')}
          </Button>
        ) : null}
      </div>
      {loading ? (
        <div className="px-4 pb-4">
          <LoadingState />
        </div>
      ) : null}
      {!loading && error ? (
        <div className="px-4 pb-4">
          <ErrorState message={error} onRetry={() => void load()} />
        </div>
      ) : null}
      {!loading && !error ? (
        grants.length > 0 ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('portal.appDetail.grants.colPerson')}</TableHead>
                <TableHead>{t('portal.appDetail.kindLabel')}</TableHead>
                <TableHead>{t('portal.appDetail.grants.colScope')}</TableHead>
                <TableHead>{t('portal.appDetail.grants.appRole')}</TableHead>
                <TableHead>
                  {t('portal.appDetail.grants.colGrantedBy')}
                </TableHead>
                <TableHead>{t('common.action')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {grants.map((grant) => {
                const mayRevoke =
                  grant.scope_kind === 'project'
                    ? canGrantProject
                    : canGrantUnit;
                return (
                  <TableRow key={grant.id}>
                    <TableCell className="font-medium">
                      {grant.person_name || '—'}{' '}
                      <span className="text-xs text-text-secondary">
                        ({grant.person_no || grant.person_id})
                      </span>
                    </TableCell>
                    <TableCell className="text-text-secondary">
                      {t(KIND_LABEL_KEY[grant.scope_kind] ?? grant.scope_kind)}
                    </TableCell>
                    <TableCell className="text-text-secondary">
                      {grant.scope_kind === 'project'
                        ? t('portal.appDetail.grants.scopeProject', {
                            id: grant.project_id,
                          })
                        : t('portal.appDetail.grants.scopeTeam', {
                            id: grant.unit_id,
                          })}
                    </TableCell>
                    <TableCell>
                      <code className="rounded-md bg-bg-secondary px-1 text-xs text-text-secondary">
                        {grant.app_role}
                      </code>
                    </TableCell>
                    <TableCell className="text-text-secondary">
                      {grant.created_by || '—'}
                    </TableCell>
                    <TableCell>
                      {mayRevoke ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-state-error"
                          disabled={busy}
                          onClick={() => setRevokeTarget(grant)}
                        >
                          {t('portal.appDetail.grants.revoke')}
                        </Button>
                      ) : (
                        <span className="text-text-secondary">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        ) : (
          <div className="p-4">
            <EmptyState
              title={t('portal.appDetail.grants.emptyTitle')}
              description={t('portal.appDetail.grants.emptyDescription')}
            />
          </div>
        )
      ) : null}

      {revokeTarget ? (
        <AppModal
          title={t('portal.appDetail.grants.revokeTitle')}
          className="sm:max-w-md"
          onClose={() => {
            if (!busy) setRevokeTarget(null);
          }}
          footer={
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setRevokeTarget(null)}
                disabled={busy}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                size="sm"
                loading={busy}
                onClick={() => void confirmRevoke()}
              >
                {busy
                  ? t('portal.appDetail.processing')
                  : t('portal.appDetail.grants.confirmRevoke')}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3">
            <p className="text-sm text-text-primary">
              {t('portal.appDetail.grants.revokeBody')}
            </p>
            <p className="text-xs text-text-secondary">
              {revokeTarget.person_name || `#${revokeTarget.person_id}`} ·{' '}
              <code className="rounded-md bg-bg-secondary px-1 text-text-secondary">
                {revokeTarget.app_role}
              </code>
            </p>
          </div>
        </AppModal>
      ) : null}

      {open ? (
        <AppModal
          title={t('portal.appDetail.grants.add')}
          className="sm:max-w-xl"
          onClose={() => {
            if (!busy) setOpen(false);
          }}
          footer={
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setOpen(false)}
                disabled={busy}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                size="sm"
                loading={busy}
                onClick={() => void submit()}
              >
                {busy
                  ? t('portal.appDetail.grants.granting')
                  : t('portal.appDetail.grants.confirmGrant')}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3">
            {canSearchPersons ? (
              <>
                <Field label={t('portal.appDetail.grants.searchLabel')}>
                  <div className="flex gap-2">
                    <Input
                      className="flex-1"
                      value={personQ}
                      onChange={(event) => setPersonQ(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                          event.preventDefault();
                          void searchPersons();
                        }
                      }}
                      disabled={busy}
                    />
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy}
                      onClick={() => void searchPersons()}
                    >
                      {t('common.search')}
                    </Button>
                  </div>
                </Field>
                {personHits.length > 0 ? (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>
                          {t('portal.appDetail.grants.colName')}
                        </TableHead>
                        <TableHead>
                          {t('portal.appDetail.grants.colNo')}
                        </TableHead>
                        <TableHead>{t('common.action')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {personHits.map((p) => (
                        <TableRow
                          key={p.id}
                          className={
                            form.person_id === p.id
                              ? 'outline outline-2 -outline-offset-2 outline-accent-primary'
                              : undefined
                          }
                        >
                          <TableCell>{p.name}</TableCell>
                          <TableCell>
                            <code className="rounded-md bg-bg-secondary px-1 text-xs text-text-secondary">
                              {p.person_no}
                            </code>
                          </TableCell>
                          <TableCell>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                setForm({ ...form, person_id: p.id })
                              }
                            >
                              {form.person_id === p.id
                                ? t('common.selected')
                                : t('portal.appDetail.grants.choose')}
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : null}
              </>
            ) : (
              <p className="rounded-md bg-bg-secondary px-3 py-2 text-sm text-text-secondary">
                {t('portal.appDetail.grants.noPersonRead')}
              </p>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label={t('portal.appDetail.kindLabel')}>
                <select
                  className={SELECT_CLASS}
                  value={form.scope_kind}
                  onChange={(event) =>
                    setForm({
                      ...form,
                      scope_kind: event.target.value,
                      project_id: undefined,
                      unit_id: undefined,
                      app_role: '',
                    })
                  }
                  disabled={busy}
                >
                  <option value="project" disabled={!canGrantProject}>
                    {t('portal.appDetail.kind.project')}
                    {canGrantProject
                      ? ''
                      : t('portal.appDetail.grants.noProjectWrite')}
                  </option>
                  <option value="team" disabled={!canGrantUnit}>
                    {t('portal.appDetail.kind.team')}
                    {canGrantUnit
                      ? ''
                      : t('portal.appDetail.grants.noUnitWrite')}
                  </option>
                </select>
              </Field>
              {form.scope_kind === 'project' ? (
                <Field label={t('portal.appDetail.projectLabel')}>
                  <select
                    className={SELECT_CLASS}
                    value={form.project_id ?? ''}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        project_id: event.target.value
                          ? Number(event.target.value)
                          : undefined,
                      })
                    }
                    disabled={busy || !canWriteScope}
                  >
                    <option value="">{t('common.selectPlaceholder')}</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.project_code} · {p.name}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : (
                <Field label={t('portal.appDetail.teamLabel')}>
                  <select
                    className={SELECT_CLASS}
                    value={form.unit_id ?? ''}
                    onChange={(event) =>
                      setForm({
                        ...form,
                        unit_id: event.target.value
                          ? Number(event.target.value)
                          : undefined,
                      })
                    }
                    disabled={busy || !canWriteScope}
                  >
                    <option value="">{t('common.selectPlaceholder')}</option>
                    {units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.unit_code} · {u.name}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              <Field label={t('portal.appDetail.grants.appRole')}>
                <select
                  className={SELECT_CLASS}
                  value={form.app_role}
                  onChange={(event) =>
                    setForm({ ...form, app_role: event.target.value })
                  }
                  disabled={busy}
                >
                  <option value="">{t('common.selectPlaceholder')}</option>
                  {assignablePerms.map((p) => (
                    <option key={p.perm_code} value={p.perm_code}>
                      {p.display_name}（{p.perm_code}）
                      {p.owner_only
                        ? ` · ${t('portal.appDetail.grants.ownerOnlyNote')}`
                        : ''}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {formError ? (
              <p className="text-sm text-state-error">{formError}</p>
            ) : null}
            <p className="text-xs text-text-secondary">
              {t('portal.appDetail.grants.grantNote')}
            </p>
          </div>
        </AppModal>
      ) : null}
    </Panel>
  );
}

function ReconcileTab({ appCode, me }: { appCode: string; me: Me }) {
  const { t } = useTranslation();
  const [report, setReport] = useState<AppReconcileReport | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setRunning(true);
    setError(null);
    try {
      const result = await api.reconcileApp(appCode);
      setReport(result.data);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setRunning(false);
    }
  }

  const driftTotal = report
    ? report.grant_drifts.length +
      report.link_drifts.length +
      report.role_drifts.length
    : 0;

  return (
    <Panel>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="max-w-3xl text-sm text-text-secondary">
          {t('portal.appDetail.reconcile.intro')}
        </p>
        <Button
          size="sm"
          loading={running}
          disabled={running || !me.person.id}
          onClick={() => void run()}
        >
          {running
            ? t('portal.appDetail.reconcile.running')
            : t('portal.appDetail.reconcile.run')}
        </Button>
      </div>
      {error ? (
        <div className="mt-3">
          <ErrorState message={error} onRetry={() => void run()} />
        </div>
      ) : null}
      {report ? (
        driftTotal === 0 ? (
          <p className="mt-3 text-sm text-text-secondary">
            {t('portal.appDetail.reconcile.noDriftPrefix')}{' '}
            <code className="rounded-md bg-bg-secondary px-1 text-xs text-text-secondary">
              {report.app_code}
            </code>
            {t('portal.appDetail.reconcile.noDriftSuffix')}
          </p>
        ) : (
          <ul className="mt-3 flex flex-col gap-1.5 text-sm text-text-primary">
            {report.grant_drifts.map((d, index) => (
              <li
                key={`g-${index}`}
                className="flex flex-wrap items-center gap-1.5"
              >
                <DriftBadge>
                  {t('portal.appDetail.reconcile.badgeGrants')}
                </DriftBadge>
                <code className="rounded-md bg-bg-secondary px-1 text-xs text-text-secondary">
                  {d.app_role}
                </code>
                <span>
                  person #{d.person_id} · {d.type} {d.message ?? ''}
                </span>
              </li>
            ))}
            {report.link_drifts.map((d, index) => (
              <li
                key={`l-${index}`}
                className="flex flex-wrap items-center gap-1.5"
              >
                <DriftBadge>
                  {t('portal.appDetail.reconcile.badgeLinks')}
                </DriftBadge>
                <span>
                  {d.scope_kind === 'project'
                    ? t('portal.appDetail.reconcile.projectWord')
                    : t('portal.appDetail.reconcile.teamWord')}{' '}
                  <code className="rounded-md bg-bg-secondary px-1 text-xs text-text-secondary">
                    {d.app_object_name}
                  </code>{' '}
                  {d.username} · {t('portal.appDetail.reconcile.expected')}{' '}
                  {d.expected_role || t('portal.appDetail.reconcile.none')} /{' '}
                  {t('portal.appDetail.reconcile.actual')}{' '}
                  {d.actual_role || t('portal.appDetail.reconcile.none')}
                  （origin={d.actual_origin || '—'}）· {d.type}
                </span>
              </li>
            ))}
            {report.role_drifts.map((d, index) => (
              <li
                key={`r-${index}`}
                className="flex flex-wrap items-center gap-1.5"
              >
                <DriftBadge>
                  {t('portal.appDetail.reconcile.badgeRoles')}
                </DriftBadge>
                <span>
                  <code className="rounded-md bg-bg-secondary px-1 text-xs text-text-secondary">
                    {d.role_name}
                  </code>{' '}
                  · {d.type} {d.users ? `(${d.users})` : ''} {d.message ?? ''}
                </span>
              </li>
            ))}
          </ul>
        )
      ) : (
        <p className="mt-3 text-sm text-text-secondary">
          {t('portal.appDetail.reconcile.hint')}
        </p>
      )}
    </Panel>
  );
}
