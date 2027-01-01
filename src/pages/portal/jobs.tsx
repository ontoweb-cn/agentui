import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import { IntellectSelect } from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  api,
  errorMessage,
  isApiError,
  type JobItem,
  type JobsView,
  type OutboxBatchRetryResult,
} from '@/services/uid/api';
import {
  formatCount,
  formatDateTime,
  hasPermission,
} from '@/services/uid/format';
import { Field, MutedText, PageHeader, Panel } from './components/page';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  StatusBadge,
} from './components/state';
import { useMe } from './hooks';

const PAGE_SIZE = 20;

const STATUS_OPTIONS = [
  { value: 'all', labelKey: 'portal.jobs.statusAll' },
  { value: 'pending', labelKey: 'portal.jobs.statusPending' },
  { value: 'manual', labelKey: 'portal.jobs.statusManual' },
  { value: 'done', labelKey: 'portal.jobs.statusDone' },
];

const STAT_CARDS = [
  { key: 'pending', labelKey: 'portal.jobs.statusPending' },
  { key: 'manual', labelKey: 'portal.jobs.statusManual' },
  { key: 'done', labelKey: 'portal.jobs.statusDone' },
] as const;

export default function JobsPage() {
  const { t } = useTranslation();
  const me = useMe();
  const canManage = hasPermission(me.permissions, 'sync:write');
  // U20：批量重试人工队列——后端 POST /api/outbox/retry 要求 role:admin + 校级范围
  //（单条重试只需 sync:write + 校级，与页面门控一致）。
  const canBatchRetry =
    hasPermission(me.permissions, 'role:admin') &&
    me.scopes.some((scope) => scope.all);

  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [view, setView] = useState<JobsView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);

  const [outbox, setOutbox] = useState<JobItem[]>([]);
  const [outboxLoading, setOutboxLoading] = useState(true);
  const [outboxError, setOutboxError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchResult, setBatchResult] = useState<OutboxBatchRetryResult | null>(
    null,
  );
  const [batchError, setBatchError] = useState<string | null>(null);

  // 快速切换筛选/页码时，过期响应不得覆盖新数据（评审 R-race）
  const loadSeqRef = useRef(0);
  const load = useCallback(async () => {
    if (!canManage) return;
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setError(null);
    setErrorStatus(null);
    try {
      const result = await api.jobs({
        status: status || undefined,
        page,
        page_size: PAGE_SIZE,
      });
      if (seq !== loadSeqRef.current) return;
      setView(result.data);
    } catch (err) {
      if (seq !== loadSeqRef.current) return;
      setErrorStatus(isApiError(err) ? err.status : null);
      setError(errorMessage(err));
      setView(null);
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  }, [canManage, page, status]);

  const loadOutbox = useCallback(async () => {
    if (!canManage) return;
    setOutboxLoading(true);
    setOutboxError(null);
    try {
      const result = await api.outbox({ status: 'manual', limit: 100 });
      setOutbox(Array.isArray(result.data) ? result.data : []);
    } catch (err) {
      setOutboxError(errorMessage(err));
      setOutbox([]);
    } finally {
      setOutboxLoading(false);
    }
  }, [canManage]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void loadOutbox();
  }, [loadOutbox]);

  if (!canManage) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader
          title={t('portal.nav.jobs')}
          description={t('portal.jobs.headerDescShort')}
        />
        <ForbiddenState
          message={t('portal.jobs.forbiddenMessage')}
          detail={t('portal.jobs.forbiddenDetail')}
        />
      </div>
    );
  }

  async function retry(item: JobItem) {
    setBusy(true);
    setOutboxError(null);
    try {
      await api.retryOutbox(item.id);
      await Promise.all([load(), loadOutbox()]);
    } catch (err) {
      setOutboxError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  // U20：批量重试全部 manual 队列（空体 {} = 全部 manual；truncated 需再执行）。
  // QA-P4-09：破坏性批量操作先确认。
  async function retryAllManual() {
    if (!canBatchRetry) return;
    const ok = await confirmDialog({
      title: t('portal.jobs.batchRetryConfirm'),
      okClassName:
        'bg-state-error text-white hover:bg-state-error hover:text-white',
    });
    if (!ok) return;
    setBatchBusy(true);
    setBatchError(null);
    setBatchResult(null);
    try {
      const result = await api.retryOutboxBatch({});
      setBatchResult(result.data);
      await Promise.all([load(), loadOutbox()]);
    } catch (err) {
      setBatchError(errorMessage(err));
    } finally {
      setBatchBusy(false);
    }
  }

  async function downloadFailures(item: JobItem, format: 'csv' | 'text') {
    setDownloadError(null);
    try {
      await api.downloadJobFailures(item.id, format);
    } catch (err) {
      setDownloadError(errorMessage(err));
    }
  }

  const counts = view?.counts ?? {};
  const total = view?.total ?? 0;
  const items = view?.items ?? [];
  const hasMore = page * PAGE_SIZE < total;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('portal.nav.jobs')}
        description={t('portal.jobs.headerDesc')}
      />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {STAT_CARDS.map((card) => (
          <article
            key={card.key}
            className="rounded-lg border border-border-button bg-bg-card p-4"
          >
            <span className="text-xs text-text-secondary">
              {t(card.labelKey)}
            </span>
            <strong className="mt-1 block text-2xl font-semibold text-text-primary">
              {formatCount(counts[card.key])}
            </strong>
          </article>
        ))}
      </section>

      <Panel bodyClassName="flex flex-wrap items-end gap-3">
        <Field label={t('portal.jobs.status')} className="w-40">
          <IntellectSelect
            value={status || 'all'}
            onChange={(value) => {
              setStatus(value === 'all' ? '' : String(value ?? ''));
              setPage(1);
            }}
            options={STATUS_OPTIONS.map(({ value, labelKey }) => ({
              value,
              label: t(labelKey),
            }))}
            placeholder={t('portal.jobs.statusAll')}
          />
        </Field>
        <Button
          type="button"
          onClick={() => {
            if (page === 1) {
              void load();
            } else {
              setPage(1); // 页码变化经 effect 触发刷新，避免双请求
            }
          }}
          disabled={loading}
        >
          {t('portal.jobs.refresh')}
        </Button>
      </Panel>

      <Panel>
        {loading ? <LoadingState label={t('portal.jobs.loading')} /> : null}
        {!loading && error ? (
          errorStatus === 403 ? (
            <ForbiddenState
              message={t('portal.jobs.forbiddenListMessage')}
              detail={t('portal.jobs.forbiddenListDetail')}
            />
          ) : (
            <ErrorState message={error} onRetry={() => void load()} />
          )
        ) : null}
        {!loading && !error && items.length === 0 ? (
          <EmptyState
            title={t('portal.jobs.notFound')}
            description={t('portal.jobs.notFoundDesc')}
          />
        ) : null}
        {!loading && !error && items.length > 0 ? (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>ID</TableHead>
                  <TableHead>{t('portal.jobs.type')}</TableHead>
                  <TableHead>{t('portal.jobs.subject')}</TableHead>
                  <TableHead>{t('portal.jobs.status')}</TableHead>
                  <TableHead>{t('portal.jobs.attempts')}</TableHead>
                  <TableHead>{t('portal.jobs.nextRun')}</TableHead>
                  <TableHead>{t('portal.jobs.lastError')}</TableHead>
                  <TableHead>{t('portal.jobs.failures')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>
                      <code className="rounded-md bg-bg-secondary px-1.5 py-0.5 text-xs">
                        #{item.id}
                      </code>
                    </TableCell>
                    <TableCell>{item.kind}</TableCell>
                    <TableCell className="text-text-secondary">
                      {item.subject}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={item.status} />
                    </TableCell>
                    <TableCell>{item.attempts}</TableCell>
                    <TableCell className="text-text-secondary">
                      {formatDateTime(item.next_at)}
                    </TableCell>
                    <TableCell className="text-text-secondary">
                      {item.last_error || '—'}
                    </TableCell>
                    <TableCell>
                      <span className="flex flex-wrap items-center gap-1">
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => void downloadFailures(item, 'csv')}
                        >
                          CSV
                        </Button>
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => void downloadFailures(item, 'text')}
                        >
                          {t('portal.jobs.downloadText')}
                        </Button>
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <footer className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-text-secondary">
              <span>{t('portal.jobs.pageInfo', { page, total })}</span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  disabled={page <= 1 || loading}
                >
                  {t('common.previousPage')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((current) => current + 1)}
                  disabled={!hasMore || loading}
                >
                  {t('common.nextPage')}
                </Button>
              </div>
            </footer>
          </>
        ) : null}
      </Panel>

      {downloadError ? (
        <p role="alert" className="text-sm text-state-error">
          {downloadError}
        </p>
      ) : null}

      <Panel
        title={t('portal.jobs.manualQueue')}
        extra={
          <span className="flex items-center gap-2">
            <MutedText>
              {t('portal.jobs.manualQueueCount', { count: outbox.length })}
            </MutedText>
            {canBatchRetry ? (
              <Button
                variant="outline"
                size="sm"
                disabled={batchBusy || outbox.length === 0}
                onClick={() => void retryAllManual()}
              >
                {batchBusy
                  ? t('portal.jobs.batchRetrying')
                  : t('portal.jobs.retryAllManual')}
              </Button>
            ) : null}
          </span>
        }
      >
        {batchResult ? (
          <p
            role="status"
            className="mb-3 text-sm text-text-secondary"
            data-testid="outbox-batch-result"
          >
            {t('portal.jobs.batchResult', {
              retried: batchResult.retried,
              skipped: batchResult.skipped,
            })}
            {batchResult.truncated ? ` ${t('portal.jobs.batchTruncated')}` : ''}
          </p>
        ) : null}
        {batchError ? (
          <p role="alert" className="mb-3 text-sm text-state-error">
            {batchError}
          </p>
        ) : null}
        {outboxLoading ? (
          <LoadingState label={t('portal.jobs.loadingManualQueue')} />
        ) : null}
        {!outboxLoading && outboxError ? (
          <ErrorState message={outboxError} onRetry={() => void loadOutbox()} />
        ) : null}
        {!outboxLoading && !outboxError && outbox.length === 0 ? (
          <EmptyState
            title={t('portal.jobs.manualQueueEmpty')}
            description={t('portal.jobs.manualQueueEmptyDesc')}
          />
        ) : null}
        {!outboxLoading && !outboxError && outbox.length > 0 ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ID</TableHead>
                <TableHead>{t('portal.jobs.type')}</TableHead>
                <TableHead>{t('portal.jobs.subject')}</TableHead>
                <TableHead>{t('portal.jobs.attempts')}</TableHead>
                <TableHead>{t('portal.jobs.lastError')}</TableHead>
                <TableHead>{t('common.action')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {outbox.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <code className="rounded-md bg-bg-secondary px-1.5 py-0.5 text-xs">
                      #{item.id}
                    </code>
                  </TableCell>
                  <TableCell>{item.kind}</TableCell>
                  <TableCell className="text-text-secondary">
                    {item.subject}
                  </TableCell>
                  <TableCell>{item.attempts}</TableCell>
                  <TableCell className="text-text-secondary">
                    {item.last_error || '—'}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => void retry(item)}
                    >
                      {t('portal.jobs.retry')}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : null}
      </Panel>
    </div>
  );
}
