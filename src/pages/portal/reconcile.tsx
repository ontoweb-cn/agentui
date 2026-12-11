import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import {
  api,
  errorMessage,
  isApiError,
  type ReconcileSnapshot,
  type SyncLog,
} from '@/services/uid/api';
import {
  formatCount,
  formatDateTime,
  hasPermission,
} from '@/services/uid/format';
import { AppModal } from './components/modal';
import { Field, MutedText, PageHeader, Panel } from './components/page';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  StatusBadge,
} from './components/state';
import { useMe } from './hooks';

// labelKey 在渲染期经 t() 解析（词条见 src/pages/portal/locales）。
const METRICS = [
  { key: 'total', labelKey: 'portal.reconcile.metricTotal' },
  { key: 'converged', labelKey: 'portal.reconcile.metricConverged' },
  { key: 'diffs', labelKey: 'portal.reconcile.metricDiffs' },
  { key: 'errors', labelKey: 'portal.reconcile.metricErrors' },
  { key: 'manual_queue', labelKey: 'portal.reconcile.metricManualQueue' },
  {
    key: 'consecutive_unconverged',
    labelKey: 'portal.reconcile.metricConsecutiveUnconverged',
  },
] as const;

export default function ReconcilePage() {
  const { t } = useTranslation();
  const me = useMe();
  const canRead = hasPermission(me.permissions, 'reconcile:read');
  const isOrgScope = me.scopes.some((scope) => scope.all);
  const canRepair =
    isOrgScope && hasPermission(me.permissions, 'reconcile:repair');

  const [snapshot, setSnapshot] = useState<ReconcileSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [ignoring, setIgnoring] = useState<SyncLog | null>(null);
  const [reason, setReason] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!canRead) return;
    setLoading(true);
    setError(null);
    setErrorStatus(null);
    try {
      const result = await api.reconcileSnapshot();
      setSnapshot(result.data);
    } catch (err) {
      setErrorStatus(isApiError(err) ? err.status : null);
      setError(errorMessage(err));
      setSnapshot(null);
    } finally {
      setLoading(false);
    }
  }, [canRead]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!canRead) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader
          title={t('portal.nav.reconcile')}
          description={t('portal.reconcile.description')}
        />
        <ForbiddenState
          message={t('portal.reconcile.forbiddenMessage')}
          detail={t('portal.reconcile.forbiddenDetail')}
        />
      </div>
    );
  }

  async function run() {
    setBusy(true);
    setError(null);
    try {
      await api.reconcileRun();
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function repair(diff: SyncLog) {
    setBusy(true);
    setError(null);
    try {
      await api.repairDiff(diff.id);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function submitIgnore() {
    if (!ignoring) return;
    if (!reason.trim()) {
      setFormError(t('portal.reconcile.reasonRequired'));
      return;
    }
    setBusy(true);
    try {
      await api.ignoreDiff(ignoring.id, reason.trim());
      setIgnoring(null);
      setReason('');
      setFormError(null);
      await load();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const status = snapshot?.status;
  const diffs = snapshot?.diffs ?? [];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('portal.nav.reconcile')}
        description={t('portal.reconcile.description')}
        actions={
          <Button onClick={() => void run()} disabled={busy || loading}>
            {busy
              ? t('portal.reconcile.running')
              : t('portal.reconcile.runNow')}
          </Button>
        }
      />

      {loading ? (
        <LoadingState label={t('portal.reconcile.loadingSnapshot')} />
      ) : null}
      {!loading && error ? (
        errorStatus === 403 ? (
          <ForbiddenState
            message={t('portal.reconcile.snapshotForbiddenMessage')}
            detail={t('portal.reconcile.snapshotForbiddenDetail')}
          />
        ) : (
          <ErrorState message={error} onRetry={() => void load()} />
        )
      ) : null}

      {!loading && !error ? (
        <>
          <Panel
            title={t('portal.reconcile.statusPanel')}
            extra={<StatusBadge status={status?.status ?? 'no_run'} />}
          >
            {status ? (
              <div className="flex flex-col gap-4">
                <div className="flex flex-col gap-1">
                  <span className="text-xs text-text-secondary">
                    {t('portal.reconcile.lastRun')}
                  </span>
                  <strong className="text-sm text-text-primary">
                    {formatDateTime(status.last_run_at)}
                  </strong>
                </div>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
                  {METRICS.map((metric) => (
                    <div key={metric.key} className="flex flex-col gap-1">
                      <span className="text-xs text-text-secondary">
                        {t(metric.labelKey)}
                      </span>
                      <strong className="text-sm text-text-primary">
                        {formatCount(status[metric.key])}
                      </strong>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <EmptyState
                title={t('portal.reconcile.noRunTitle')}
                description={t('portal.reconcile.noRunDescription')}
              />
            )}
          </Panel>

          <Panel
            title={t('portal.reconcile.diffsPanel')}
            extra={
              <MutedText>
                {t('portal.reconcile.diffsCount', { count: diffs.length })}
              </MutedText>
            }
          >
            {diffs.length === 0 ? (
              <EmptyState
                title={t('portal.reconcile.noDiffsTitle')}
                description={t('portal.reconcile.noDiffsDescription')}
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('portal.reconcile.colEntity')}</TableHead>
                    <TableHead>{t('portal.reconcile.colAction')}</TableHead>
                    <TableHead>{t('portal.reconcile.colStatus')}</TableHead>
                    <TableHead>{t('portal.reconcile.colConflict')}</TableHead>
                    <TableHead>{t('portal.reconcile.colMessage')}</TableHead>
                    <TableHead>{t('portal.reconcile.colTime')}</TableHead>
                    <TableHead>{t('common.action')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {diffs.map((diff) => (
                    <TableRow key={diff.id}>
                      <TableCell>
                        <span className="block text-sm font-medium text-text-primary">
                          {diff.entity_type}
                        </span>
                        <code className="text-xs text-text-secondary">
                          {diff.entity_id || '—'}
                        </code>
                      </TableCell>
                      <TableCell>{diff.action}</TableCell>
                      <TableCell>
                        <StatusBadge status={diff.status} />
                      </TableCell>
                      <TableCell className="text-text-secondary">
                        {diff.conflict_type || '—'}
                      </TableCell>
                      <TableCell className="text-text-secondary">
                        {diff.message || '—'}
                      </TableCell>
                      <TableCell className="text-text-secondary">
                        {formatDateTime(diff.created_at)}
                      </TableCell>
                      <TableCell>
                        {canRepair && diff.status === 'diff' ? (
                          <span className="flex flex-wrap items-center gap-1">
                            <Button
                              variant="ghost"
                              size="xs"
                              disabled={busy}
                              onClick={() => void repair(diff)}
                            >
                              {t('portal.reconcile.repair')}
                            </Button>
                            <Button
                              variant="ghost"
                              size="xs"
                              className="text-state-error hover:text-state-error"
                              disabled={busy}
                              onClick={() => {
                                setIgnoring(diff);
                                setReason('');
                                setFormError(null);
                              }}
                            >
                              {t('portal.reconcile.ignore')}
                            </Button>
                          </span>
                        ) : (
                          <span className="text-xs text-text-secondary">
                            {diff.status === 'diff'
                              ? t('portal.reconcile.readonly')
                              : t('portal.reconcile.processed')}
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Panel>
        </>
      ) : null}

      {ignoring ? (
        <AppModal
          title={t('portal.reconcile.ignoreTitle')}
          onClose={() => {
            if (busy) return;
            setIgnoring(null);
            setFormError(null);
          }}
          footer={
            <>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setIgnoring(null);
                  setFormError(null);
                }}
              >
                {t('common.cancel')}
              </Button>
              <Button disabled={busy} onClick={() => void submitIgnore()}>
                {busy
                  ? t('portal.reconcile.submitting')
                  : t('portal.reconcile.ignoreConfirm')}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3">
            <p className="text-sm text-text-secondary">
              {t('portal.reconcile.ignoreTarget', {
                type: ignoring.entity_type,
                id: ignoring.entity_id,
                action: ignoring.action,
              })}
            </p>
            <Field label={t('portal.reconcile.reasonLabel')}>
              <Textarea
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                rows={4}
              />
            </Field>
            {formError ? (
              <p role="alert" className="text-sm text-state-error">
                {formError}
              </p>
            ) : null}
          </div>
        </AppModal>
      ) : null}
    </div>
  );
}
