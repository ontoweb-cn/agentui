/**
 * 应用详情 → 编辑应用对话框（对齐 uid-portal S4/D-S4）：
 * - 可改 display_name / api_base_url / m2m_client_id / scope_channel / platform_channel；
 * - 打开即自动执行通道开启预检（只读探测，P1/P2/P4 失败时阻断开启 API 直连）；
 * - 自动建链仍由概览页的独立设置入口维护，本对话框只提交主档与通道字段。
 */

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  api,
  errorMessage,
  type AppPatchInput,
  type AppPreflightCheck,
  type AppPreflightReport,
  type AppRegistry,
} from '@/services/uid/api';
import { AppModal } from './components/modal';
import { Field } from './components/page';
import { LoadingState } from './components/state';

const SELECT_CLASS =
  'h-8 w-full rounded-md border-0.5 border-border-button bg-bg-input px-2 text-sm text-text-primary outline-hidden transition-colors focus-visible:ring-1 focus-visible:ring-accent-primary disabled:cursor-not-allowed disabled:opacity-50';

const BLOCKING_PREFLIGHT_IDS = new Set(['P1', 'P2', 'P4']);

const CHECK_STATUS_CLASS: Record<string, string> = {
  pass: 'bg-state-success/5 text-state-success',
  warn: 'bg-state-warning/5 text-state-warning',
  fail: 'bg-state-error/5 text-state-error',
};

function checkStatusLabel(status: string, t: (key: string) => string): string {
  if (status === 'pass') return t('portal.appDetail.preflight.pass');
  if (status === 'warn') return t('portal.appDetail.preflight.warn');
  return t('portal.appDetail.preflight.fail');
}

export function EditAppModal({
  app,
  onClose,
  onSaved,
}: {
  app: AppRegistry;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const [form, setForm] = useState<AppPatchInput>({
    display_name: app.display_name,
    api_base_url: app.api_base_url || '',
    m2m_client_id: app.m2m_client_id || '',
    scope_channel: app.scope_channel || 'none',
    platform_channel: app.platform_channel || 'none',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [preflight, setPreflight] = useState<AppPreflightReport | null>(null);
  const [preflightBusy, setPreflightBusy] = useState(false);
  const [preflightError, setPreflightError] = useState('');

  async function runPreflight() {
    setPreflightBusy(true);
    setPreflightError('');
    try {
      const result = await api.appPreflight(app.app_code);
      setPreflight(result.data ?? null);
    } catch (err) {
      setPreflight(null);
      setPreflightError(errorMessage(err));
    } finally {
      setPreflightBusy(false);
    }
  }

  useEffect(() => {
    void runPreflight();
    // 仅在打开对话框时自动预检一次；应用编码在对话框生命周期内不变。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submit() {
    setError('');
    const displayName = (form.display_name ?? '').trim();
    if (!displayName) {
      setError(t('portal.appDetail.edit.displayNameRequired'));
      return;
    }
    const scopeChannel = form.scope_channel || 'none';
    const apiBaseUrl = (form.api_base_url ?? '').trim();
    const m2mClientId = (form.m2m_client_id ?? '').trim();
    if (scopeChannel === 'api_push' && (!apiBaseUrl || !m2mClientId)) {
      setError(t('portal.appDetail.edit.channelPrerequisiteHint'));
      return;
    }
    setBusy(true);
    try {
      if (scopeChannel === 'api_push') {
        try {
          const pf = await api.appPreflight(app.app_code);
          setPreflight(pf.data ?? null);
          const blockers = (pf.data?.checks ?? []).filter(
            (check: AppPreflightCheck) =>
              BLOCKING_PREFLIGHT_IDS.has(check.id) && check.status === 'fail',
          );
          if (blockers.length > 0) {
            setError(
              t('portal.appDetail.edit.preflightBlocked', {
                items: blockers
                  .map((check) => `${check.id} ${check.name}`)
                  .join('、'),
              }),
            );
            return;
          }
        } catch {
          // 预检自身失败不阻断主档编辑：后端 PATCH 仍会做权威前提/握手校验。
        }
      }
      await api.patchApp(app.app_code, {
        display_name: displayName,
        api_base_url: apiBaseUrl,
        m2m_client_id: m2mClientId,
        scope_channel: scopeChannel,
        platform_channel: form.platform_channel || 'none',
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
      title={t('portal.appDetail.edit.title')}
      className="sm:max-w-2xl"
      onClose={() => {
        if (!busy) onClose();
      }}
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
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={t('portal.appDetail.edit.displayNameLabel')}>
            <Input
              value={form.display_name ?? ''}
              onChange={(event) =>
                setForm({ ...form, display_name: event.target.value })
              }
              disabled={busy}
            />
          </Field>
          <Field label={t('portal.appDetail.edit.scopeChannelLabel')}>
            <select
              className={SELECT_CLASS}
              value={form.scope_channel || 'none'}
              onChange={(event) =>
                setForm({ ...form, scope_channel: event.target.value })
              }
              disabled={busy}
            >
              <option value="none">
                {t('portal.appDetail.edit.scopeChannelNone')}
              </option>
              <option value="api_push">
                {t('portal.appDetail.edit.scopeChannelApiPush')}
              </option>
            </select>
          </Field>
          <Field label={t('portal.appDetail.edit.platformChannelLabel')}>
            <select
              className={SELECT_CLASS}
              value={form.platform_channel || 'none'}
              onChange={(event) =>
                setForm({ ...form, platform_channel: event.target.value })
              }
              disabled={busy}
            >
              <option value="none">
                {t('portal.appDetail.edit.platformChannelNone')}
              </option>
              <option value="idp_role">
                {t('portal.appDetail.edit.platformChannelIdpRole')}
              </option>
            </select>
          </Field>
          <Field label={t('portal.appDetail.edit.apiBaseLabel')}>
            <Input
              value={form.api_base_url ?? ''}
              onChange={(event) =>
                setForm({ ...form, api_base_url: event.target.value })
              }
              placeholder={t('portal.appDetail.edit.apiBasePlaceholder')}
              disabled={busy}
            />
          </Field>
          <Field
            label={t('portal.appDetail.edit.m2mClientIdLabel')}
            className="sm:col-span-2"
          >
            <Input
              value={form.m2m_client_id ?? ''}
              onChange={(event) =>
                setForm({ ...form, m2m_client_id: event.target.value })
              }
              placeholder={t('portal.appDetail.edit.m2mClientIdPlaceholder')}
              disabled={busy}
            />
          </Field>
        </div>
        {form.scope_channel === 'api_push' ? (
          <p className="text-xs text-text-secondary">
            {t('portal.appDetail.edit.apiPushHint')}
          </p>
        ) : null}
        {app.scope_channel === 'api_push' &&
        form.scope_channel !== 'api_push' ? (
          <p className="rounded-md bg-bg-secondary px-3 py-2 text-xs text-text-secondary">
            {t('portal.appDetail.edit.disableApiPushHint')}
          </p>
        ) : null}

        <section className="border-t border-border-button pt-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-text-secondary">
              {t('portal.appDetail.preflight.hint')}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void runPreflight()}
              disabled={preflightBusy || busy}
            >
              {preflightBusy
                ? t('portal.appDetail.preflight.running')
                : t('portal.appDetail.preflight.rerun')}
            </Button>
          </div>
          {preflightError ? (
            <p className="text-sm text-state-error">{preflightError}</p>
          ) : null}
          {preflight ? (
            <div className="overflow-x-auto rounded-md border border-border-button">
              <table className="w-full text-left text-xs">
                <thead className="bg-bg-secondary text-text-secondary">
                  <tr>
                    <th className="px-2 py-1.5 font-medium">
                      {t('portal.appDetail.preflight.colId')}
                    </th>
                    <th className="px-2 py-1.5 font-medium">
                      {t('portal.appDetail.preflight.colName')}
                    </th>
                    <th className="px-2 py-1.5 font-medium">
                      {t('portal.appDetail.preflight.colStatus')}
                    </th>
                    <th className="px-2 py-1.5 font-medium">
                      {t('portal.appDetail.preflight.colDetail')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {preflight.checks.map((check) => (
                    <tr
                      key={check.id}
                      className="border-t border-border-button align-top"
                    >
                      <td className="px-2 py-1.5">
                        <code className="rounded-md bg-bg-secondary px-1">
                          {check.id}
                        </code>
                      </td>
                      <td className="px-2 py-1.5 text-text-primary">
                        {check.name}
                      </td>
                      <td className="px-2 py-1.5">
                        <Badge
                          variant="secondary"
                          className={`rounded-md border-transparent ${
                            CHECK_STATUS_CLASS[check.status] ??
                            'bg-bg-secondary text-text-secondary'
                          }`}
                        >
                          {checkStatusLabel(check.status, t)}
                        </Badge>
                      </td>
                      <td className="px-2 py-1.5 text-text-secondary">
                        {check.detail || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : preflightBusy ? (
            <LoadingState label={t('portal.appDetail.preflight.running')} />
          ) : (
            <p className="text-xs text-text-secondary">
              {t('portal.appDetail.preflight.notRun')}
            </p>
          )}
        </section>

        {error ? <p className="text-sm text-state-error">{error}</p> : null}
        <p className="text-xs text-text-secondary">
          {t('portal.appDetail.edit.immutableNote', {
            code: app.app_code,
            status: app.status,
            idpRef: app.idp_ref || '—',
          })}
        </p>
      </div>
    </AppModal>
  );
}
