/**
 * 应用管理：已纳管应用列表与注册/注销/清除，以及 IdP 未纳管应用目录。
 *
 * 移植自 intellect-uid/web/src/pages/Apps.tsx：
 * - 手动刷新与注销/清除后的并发重载用 loadSeqRef 防陈旧响应覆盖新数据（评审 #6）；
 * - IdP 目录不可达仅降级本面板，不阻塞已纳管列表（方案 §4.2.2 B1）；
 * - 清除为物理删除，需输入应用编码确认；syncModeLabel 供应用详情页复用（同源导出）。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import i18next from 'i18next';
import { useTranslation } from 'react-i18next';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Routes } from '@/constants/routes';
import { cn } from '@/lib/utils';
import {
  api,
  errorMessage,
  type AppRegisterInput,
  type AppSummary,
  type IdpApplication,
} from '@/services/uid/api';
import { hasPermission, statusLabel, statusTone } from '@/services/uid/format';
import { AppModal } from './components/modal';
import { Field, PageHeader, Panel } from './components/page';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
} from './components/state';
import { useMe } from './hooks';

// 分发模式文案走 i18n；syncModeLabel 供应用详情页（非 React 上下文）同源复用，
// 故用 i18next 单例而非 useTranslation。
const SYNC_MODE_LABEL_KEYS: Record<string, string> = {
  api_push: 'portal.apps.apiPush',
  idp_role: 'portal.apps.idpRole',
  manual: 'portal.apps.manual',
};

export function syncModeLabel(mode: string): string {
  const key = SYNC_MODE_LABEL_KEYS[mode];
  return key ? i18next.t(key) : mode;
}

// 状态徽标色调：与 components/state.tsx 的 StatusBadge 同口径。
const TONE_CLASS: Record<string, string> = {
  ok: 'bg-state-success/5 text-state-success',
  warn: 'bg-state-warning/5 text-state-warning',
  danger: 'bg-state-error/5 text-state-error',
  muted: 'bg-bg-secondary text-text-secondary',
};

/** 应用状态徽标：active 用页面专属文案（在管/有效），其余沿用 statusLabel。 */
export function AppStatusBadge({
  status,
  activeLabel,
}: {
  status: string;
  activeLabel: string;
}) {
  const tone = statusTone(status);
  return (
    <Badge
      variant="secondary"
      className={cn('rounded-md border-transparent', TONE_CLASS[tone])}
    >
      {status === 'active' ? activeLabel : statusLabel(status)}
    </Badge>
  );
}

const APPS_BASE = Routes.PortalApps;

// 与 projects.tsx 同款原生 select 样式（下拉需带 disabled 选项与受控 value）。
const SELECT_CLASS =
  'h-8 w-full rounded-md border-0.5 border-border-button bg-bg-input px-2 text-sm text-text-primary outline-hidden transition-colors focus-visible:ring-1 focus-visible:ring-accent-primary disabled:cursor-not-allowed disabled:opacity-50';

const EMPTY_FORM: AppRegisterInput = {
  app_code: '',
  display_name: '',
  api_base_url: '',
  m2m_client_id: '',
  sync_mode: 'manual',
  idp_ref: '',
};

export default function AppsPage() {
  const { t } = useTranslation();
  const me = useMe();
  // 页内权限门控(模块约定:路由常驻、页面内门控;对齐 roles.tsx 与源仓 PermissionGate)。
  const canAdmin = hasPermission(me.permissions, 'role:admin');
  const orgScope = me.scopes.some((scope) => scope.all);
  const [apps, setApps] = useState<AppSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [idpApps, setIdpApps] = useState<IdpApplication[] | null>(null);
  const [idpError, setIdpError] = useState<string | null>(null);
  const [idpLoading, setIdpLoading] = useState(true);

  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');

  const [registerOpen, setRegisterOpen] = useState(false);
  const [form, setForm] = useState<AppRegisterInput>(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<'deregister' | 'purge' | null>(null);
  const [target, setTarget] = useState<AppSummary | null>(null);
  const [purgeConfirm, setPurgeConfirm] = useState('');

  // 手动刷新与注销/清除后的并发重载：陈旧响应不得覆盖新数据（评审 #6）。
  const loadSeqRef = useRef(0);
  const load = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const result = await api.apps();
      if (seq !== loadSeqRef.current) return;
      setApps(Array.isArray(result.data) ? result.data : []);
    } catch (err) {
      if (seq !== loadSeqRef.current) return;
      setError(errorMessage(err));
      setApps([]);
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  }, []);

  const idpSeqRef = useRef(0);
  const loadIdpApps = useCallback(async () => {
    const seq = ++idpSeqRef.current;
    setIdpLoading(true);
    setIdpError(null);
    try {
      const result = await api.idpApplications();
      if (seq !== idpSeqRef.current) return;
      setIdpApps(Array.isArray(result.data) ? result.data : []);
    } catch (err) {
      // IdP 目录不可达仅降级本面板，不阻塞已纳管列表（方案 §4.2.2 B1）。
      if (seq !== idpSeqRef.current) return;
      setIdpApps(null);
      setIdpError(errorMessage(err));
    } finally {
      if (seq === idpSeqRef.current) setIdpLoading(false);
    }
  }, []);

  useEffect(() => {
    // 未授权不发业务请求(避免噪音 403),仅呈现无权限态。
    if (!canAdmin || !orgScope) return;
    void load();
    void loadIdpApps();
  }, [load, loadIdpApps, canAdmin, orgScope]);

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return apps.filter((app) => {
      if (status && app.status !== status) return false;
      if (!needle) return true;
      return (
        app.app_code.toLowerCase().includes(needle) ||
        app.display_name.toLowerCase().includes(needle)
      );
    });
  }, [apps, q, status]);

  const unmanaged = useMemo(
    () => (idpApps ?? []).filter((app) => !app.managed),
    [idpApps],
  );

  function closeDialog() {
    if (busy) return;
    setDialog(null);
    setTarget(null);
    setPurgeConfirm('');
  }

  async function confirmDeregister() {
    if (!target) return;
    setBusy(true);
    try {
      await api.deregisterApp(target.app_code);
      setDialog(null);
      setTarget(null);
      await Promise.all([load(), loadIdpApps()]);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function confirmPurge() {
    if (!target || purgeConfirm !== target.app_code) return;
    setBusy(true);
    try {
      await api.purgeApp(target.app_code);
      setDialog(null);
      setTarget(null);
      setPurgeConfirm('');
      await Promise.all([load(), loadIdpApps()]);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function openRegister(prefill?: Partial<AppRegisterInput>) {
    setForm({ ...EMPTY_FORM, ...prefill });
    setFormError('');
    setRegisterOpen(true);
  }

  async function submitRegister() {
    setFormError('');
    if (!/^[a-z0-9][a-z0-9-]{1,30}$/.test(form.app_code)) {
      setFormError(t('portal.apps.appCodeInvalid'));
      return;
    }
    if (!form.display_name.trim()) {
      setFormError(t('portal.apps.displayNameRequired'));
      return;
    }
    setBusy(true);
    try {
      await api.registerApp({
        ...form,
        display_name: form.display_name.trim(),
      });
      setRegisterOpen(false);
      await Promise.all([load(), loadIdpApps()]);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (!canAdmin || !orgScope) {
    return (
      <ForbiddenState
        message={t('portal.apps.forbiddenMessage')}
        detail={t('portal.apps.forbiddenDetail')}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('portal.nav.apps')}
        description={t('portal.apps.description')}
        actions={
          <Button size="sm" onClick={() => openRegister()}>
            {t('portal.apps.registerApp')}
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
        <Field label={t('common.search')} className="min-w-48 flex-1">
          <Input
            type="search"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder={t('portal.apps.searchPlaceholder')}
          />
        </Field>
        <Field label={t('portal.apps.status')} className="w-36">
          <select
            className={SELECT_CLASS}
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="">{t('portal.apps.all')}</option>
            <option value="active">{t('portal.apps.managed')}</option>
            <option value="deregistered">
              {t('portal.apps.deregistered')}
            </option>
          </select>
        </Field>
        <Button type="submit" size="sm" disabled={loading}>
          {t('portal.apps.refresh')}
        </Button>
      </form>

      {loading ? <LoadingState label={t('portal.apps.loading')} /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : null}

      {!loading && !error ? (
        <Panel className="overflow-hidden" bodyClassName="p-0">
          {visible.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('portal.apps.colAppCode')}</TableHead>
                  <TableHead>{t('common.name')}</TableHead>
                  <TableHead>{t('portal.apps.status')}</TableHead>
                  <TableHead>{t('portal.apps.colSyncMode')}</TableHead>
                  <TableHead>{t('portal.apps.colPermissions')}</TableHead>
                  <TableHead>{t('portal.apps.colMappings')}</TableHead>
                  <TableHead>{t('portal.apps.colDirectGrants')}</TableHead>
                  <TableHead>{t('portal.apps.colIdpRef')}</TableHead>
                  <TableHead>{t('common.action')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((app) => (
                  <TableRow key={app.app_code}>
                    <TableCell>
                      <code className="rounded-md bg-bg-secondary px-1 text-xs text-text-secondary">
                        {app.app_code}
                      </code>
                    </TableCell>
                    <TableCell className="font-medium">
                      {app.display_name}
                    </TableCell>
                    <TableCell>
                      <AppStatusBadge
                        status={app.status}
                        activeLabel={t('portal.apps.managed')}
                      />
                    </TableCell>
                    <TableCell className="text-text-secondary">
                      {syncModeLabel(app.sync_mode)}
                    </TableCell>
                    <TableCell>{app.catalog_count}</TableCell>
                    <TableCell>{app.link_count}</TableCell>
                    <TableCell>{app.grant_count}</TableCell>
                    <TableCell>
                      {app.idp_ref ? (
                        <code className="rounded-md bg-bg-secondary px-1 text-xs text-text-secondary">
                          {app.idp_ref}
                        </code>
                      ) : (
                        <span className="text-text-secondary">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <Button
                          asLink
                          variant="ghost"
                          size="sm"
                          to={`${APPS_BASE}/${encodeURIComponent(app.app_code)}`}
                        >
                          {t('portal.apps.detail')}
                        </Button>
                        {app.status === 'active' ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setTarget(app);
                              setDialog('deregister');
                            }}
                          >
                            {t('portal.apps.deregister')}
                          </Button>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setTarget(app);
                              setDialog('purge');
                            }}
                          >
                            {t('portal.apps.purge')}
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="p-4">
              <EmptyState
                title={t('portal.apps.emptyTitle')}
                description={t('portal.apps.emptyDescription')}
              />
            </div>
          )}
        </Panel>
      ) : null}

      <Panel
        title={t('portal.apps.idpTitle')}
        className="overflow-hidden"
        bodyClassName="p-0"
        extra={
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void loadIdpApps()}
            disabled={idpLoading}
          >
            {t('portal.apps.refreshCatalog')}
          </Button>
        }
      >
        <p className="px-4 pt-4 text-sm text-text-secondary">
          {t('portal.apps.idpDescription', { org: me.org_code })}
        </p>
        {idpLoading ? (
          <div className="p-4">
            <LoadingState label={t('portal.apps.idpLoading')} />
          </div>
        ) : null}
        {!idpLoading && idpError ? (
          <div className="p-4">
            <ErrorState
              message={t('portal.apps.idpError', { error: idpError })}
              onRetry={() => void loadIdpApps()}
            />
          </div>
        ) : null}
        {!idpLoading && !idpError ? (
          unmanaged.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('portal.apps.colAppName')}</TableHead>
                  <TableHead>{t('portal.apps.colDisplayName')}</TableHead>
                  <TableHead>{t('portal.apps.colHomepage')}</TableHead>
                  <TableHead>{t('portal.apps.colTags')}</TableHead>
                  <TableHead>{t('common.action')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {unmanaged.map((app) => (
                  <TableRow key={app.name}>
                    <TableCell>
                      <code className="rounded-md bg-bg-secondary px-1 text-xs text-text-secondary">
                        {app.name}
                      </code>
                    </TableCell>
                    <TableCell>{app.display_name}</TableCell>
                    <TableCell className="text-text-secondary">
                      {app.homepage_url || '—'}
                    </TableCell>
                    <TableCell className="text-text-secondary">
                      {(app.tags ?? []).join('、') || '—'}
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          openRegister({
                            app_code: /^[a-z0-9][a-z0-9-]{1,30}$/.test(app.name)
                              ? app.name
                              : '',
                            display_name: app.display_name || app.name,
                            idp_ref: app.name,
                          })
                        }
                      >
                        {t('portal.apps.manage')}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="p-4">
              <EmptyState
                title={t('portal.apps.idpEmptyTitle')}
                description={t('portal.apps.idpEmptyDescription')}
              />
            </div>
          )
        ) : null}
      </Panel>

      {registerOpen ? (
        <AppModal
          title={t('portal.apps.registerApp')}
          className="sm:max-w-xl"
          onClose={() => {
            if (!busy) setRegisterOpen(false);
          }}
          footer={
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setRegisterOpen(false)}
                disabled={busy}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                size="sm"
                loading={busy}
                onClick={() => void submitRegister()}
              >
                {busy
                  ? t('portal.apps.registering')
                  : t('portal.apps.register')}
              </Button>
            </>
          }
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t('portal.apps.appCodeLabel')}>
              <Input
                value={form.app_code}
                onChange={(event) =>
                  setForm({ ...form, app_code: event.target.value })
                }
                placeholder={t('portal.apps.appCodePlaceholder')}
                disabled={busy}
              />
            </Field>
            <Field label={t('portal.apps.displayNameLabel')}>
              <Input
                value={form.display_name}
                onChange={(event) =>
                  setForm({ ...form, display_name: event.target.value })
                }
                disabled={busy}
              />
            </Field>
            <Field label={t('portal.apps.colSyncMode')}>
              <select
                className={SELECT_CLASS}
                value={form.sync_mode}
                onChange={(event) =>
                  setForm({ ...form, sync_mode: event.target.value })
                }
                disabled={busy}
              >
                <option value="manual">{t('portal.apps.manual')}</option>
                <option value="api_push">{t('portal.apps.apiPush')}</option>
                <option value="idp_role">{t('portal.apps.idpRole')}</option>
              </select>
            </Field>
            <Field label={t('portal.apps.idpRefLabel')}>
              <Input
                value={form.idp_ref}
                onChange={(event) =>
                  setForm({ ...form, idp_ref: event.target.value })
                }
                placeholder={t('portal.apps.idpRefPlaceholder')}
                disabled={busy}
              />
            </Field>
            <Field label={t('portal.apps.apiUrlLabel')}>
              <Input
                value={form.api_base_url}
                onChange={(event) =>
                  setForm({ ...form, api_base_url: event.target.value })
                }
                placeholder={t('portal.apps.apiUrlPlaceholder')}
                disabled={busy}
              />
            </Field>
            <Field label="M2M Client ID">
              <Input
                value={form.m2m_client_id}
                onChange={(event) =>
                  setForm({ ...form, m2m_client_id: event.target.value })
                }
                placeholder={t('portal.apps.m2mPlaceholder')}
                disabled={busy}
              />
            </Field>
            {formError ? (
              <p className="text-sm text-state-error sm:col-span-2">
                {formError}
              </p>
            ) : null}
            <p className="text-xs text-text-secondary sm:col-span-2">
              {t('portal.apps.registerHint')}
            </p>
          </div>
        </AppModal>
      ) : null}

      {dialog === 'deregister' && target ? (
        <AppModal
          title={t('portal.apps.deregisterTitle')}
          className="sm:max-w-lg"
          onClose={closeDialog}
          footer={
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={closeDialog}
                disabled={busy}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                size="sm"
                loading={busy}
                onClick={() => void confirmDeregister()}
              >
                {busy
                  ? t('portal.apps.processing')
                  : t('portal.apps.deregisterConfirm')}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3">
            <p className="text-sm text-text-primary">
              {t('portal.apps.deregisterDescription')}
            </p>
            <p className="text-xs text-text-secondary">
              {t('portal.apps.targetPrefix')}{' '}
              <code className="rounded-md bg-bg-secondary px-1 text-text-secondary">
                {target.app_code}
              </code>{' '}
              · {target.display_name}
            </p>
          </div>
        </AppModal>
      ) : null}

      {dialog === 'purge' && target ? (
        <AppModal
          title={t('portal.apps.purgeTitle')}
          className="sm:max-w-lg"
          onClose={closeDialog}
          footer={
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={closeDialog}
                disabled={busy}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={busy || purgeConfirm !== target.app_code}
                onClick={() => void confirmPurge()}
              >
                {busy
                  ? t('portal.apps.processing')
                  : t('portal.apps.purgeConfirm')}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3">
            <p className="text-sm text-text-primary">
              {t('portal.apps.purgeNoticePrefix')}{' '}
              <code className="rounded-md bg-bg-secondary px-1 text-xs text-text-secondary">
                app/{target.app_code}:*
              </code>{' '}
              {t('portal.apps.purgeNoticeSuffix')}
            </p>
            <Field label={t('portal.apps.purgeConfirmLabel')}>
              <Input
                value={purgeConfirm}
                onChange={(event) => setPurgeConfirm(event.target.value)}
                placeholder={target.app_code}
                disabled={busy}
              />
            </Field>
          </div>
        </AppModal>
      ) : null}
    </div>
  );
}
