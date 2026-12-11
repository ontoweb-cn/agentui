import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { useTranslation } from 'react-i18next';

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
import {
  api,
  errorMessage,
  isApiError,
  type AuditLog,
} from '@/services/uid/api';
import { formatDateTime, hasPermission } from '@/services/uid/format';
import { AppModal } from './components/modal';
import { Field, PageHeader, Panel } from './components/page';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
} from './components/state';
import { useMe } from './hooks';

const PAGE_SIZE = 30;

interface FilterState {
  actor: string;
  action: string;
  object_type: string;
  object_id: string;
  q: string;
  from: string;
  to: string;
}

const EMPTY_FILTER: FilterState = {
  actor: '',
  action: '',
  object_type: '',
  object_id: '',
  q: '',
  from: '',
  to: '',
};

export default function AuditLogsPage() {
  const { t } = useTranslation();
  const me = useMe();
  const canRead = hasPermission(me.permissions, 'audit:read');

  const [form, setForm] = useState<FilterState>(EMPTY_FILTER);
  const [applied, setApplied] = useState<FilterState>(EMPTY_FILTER);
  const [page, setPage] = useState(1);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [selected, setSelected] = useState<AuditLog | null>(null);

  // 快速切换筛选/页码时，过期响应不得覆盖新数据（评审 R-race）
  const loadSeqRef = useRef(0);
  const load = useCallback(async () => {
    if (!canRead) return;
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setError(null);
    setErrorStatus(null);
    try {
      const result = await api.auditLogs({
        actor: applied.actor || undefined,
        action: applied.action || undefined,
        object_type: applied.object_type || undefined,
        object_id: applied.object_id || undefined,
        q: applied.q || undefined,
        from: applied.from || undefined,
        to: applied.to || undefined,
        page,
        page_size: PAGE_SIZE,
      });
      if (seq !== loadSeqRef.current) return;
      setLogs(Array.isArray(result.data) ? result.data : []);
      setTotal(result.total);
    } catch (err) {
      if (seq !== loadSeqRef.current) return;
      setErrorStatus(isApiError(err) ? err.status : null);
      setError(errorMessage(err));
      setLogs([]);
      setTotal(null);
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  }, [applied, canRead, page]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!canRead) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader
          title={t('portal.nav.auditLogs')}
          description={t('portal.auditLogs.descriptionForbidden')}
        />
        <ForbiddenState
          message={t('portal.auditLogs.forbiddenMessage')}
          detail={t('portal.auditLogs.forbiddenDetail')}
        />
      </div>
    );
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setApplied({ ...form });
  }

  function reset() {
    setForm(EMPTY_FILTER);
    setApplied(EMPTY_FILTER);
    setPage(1);
  }

  const hasMore =
    total !== null ? page * PAGE_SIZE < total : logs.length >= PAGE_SIZE;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('portal.nav.auditLogs')}
        description={t('portal.auditLogs.description')}
      />

      <Panel>
        <form className="flex flex-col gap-4" onSubmit={submit}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field
              label={t('portal.auditLogs.keyword')}
              className="sm:col-span-2"
            >
              <Input
                value={form.q}
                onChange={(event) =>
                  setForm({ ...form, q: event.target.value })
                }
                placeholder={t('portal.auditLogs.keywordPlaceholder')}
              />
            </Field>
            <Field label={t('portal.auditLogs.actor')}>
              <Input
                value={form.actor}
                onChange={(event) =>
                  setForm({ ...form, actor: event.target.value })
                }
              />
            </Field>
            <Field label={t('portal.auditLogs.action')}>
              <Input
                value={form.action}
                onChange={(event) =>
                  setForm({ ...form, action: event.target.value })
                }
                placeholder={t('portal.auditLogs.actionPlaceholder')}
              />
            </Field>
            <Field label={t('portal.auditLogs.objectType')}>
              <Input
                value={form.object_type}
                onChange={(event) =>
                  setForm({ ...form, object_type: event.target.value })
                }
              />
            </Field>
            <Field label={t('portal.auditLogs.objectId')}>
              <Input
                value={form.object_id}
                onChange={(event) =>
                  setForm({ ...form, object_id: event.target.value })
                }
              />
            </Field>
            <Field label={t('portal.auditLogs.fromDate')}>
              <Input
                type="date"
                value={form.from}
                onChange={(event) =>
                  setForm({ ...form, from: event.target.value })
                }
              />
            </Field>
            <Field label={t('portal.auditLogs.toDate')}>
              <Input
                type="date"
                value={form.to}
                onChange={(event) =>
                  setForm({ ...form, to: event.target.value })
                }
              />
            </Field>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit">{t('portal.auditLogs.query')}</Button>
            <Button type="button" variant="outline" onClick={reset}>
              {t('common.reset')}
            </Button>
          </div>
        </form>
      </Panel>

      {loading ? (
        <LoadingState label={t('portal.auditLogs.loading')} />
      ) : null}
      {!loading && error ? (
        errorStatus === 403 ? (
          <ForbiddenState
            message={t('portal.auditLogs.viewForbiddenMessage')}
            detail={t('portal.auditLogs.viewForbiddenDetail')}
          />
        ) : (
          <ErrorState message={error} onRetry={() => void load()} />
        )
      ) : null}

      {!loading && !error ? (
        <Panel>
          {logs.length === 0 ? (
            <EmptyState
              title={t('portal.auditLogs.emptyTitle')}
              description={t('portal.auditLogs.emptyDescription')}
            />
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('portal.auditLogs.colTime')}</TableHead>
                    <TableHead>{t('portal.auditLogs.actor')}</TableHead>
                    <TableHead>{t('portal.auditLogs.action')}</TableHead>
                    <TableHead>{t('portal.auditLogs.colObject')}</TableHead>
                    <TableHead>{t('portal.auditLogs.colSummary')}</TableHead>
                    <TableHead>{t('portal.auditLogs.colSource')}</TableHead>
                    <TableHead>{t('common.action')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {logs.map((log) => (
                    <TableRow key={log.id}>
                      <TableCell className="text-text-secondary">
                        {formatDateTime(log.created_at)}
                      </TableCell>
                      <TableCell>{log.actor || '—'}</TableCell>
                      <TableCell>
                        <code className="text-xs">{log.action}</code>
                      </TableCell>
                      <TableCell className="text-text-secondary">
                        {log.object_type || '—'}{' '}
                        {log.object_id ? `#${log.object_id}` : ''}
                      </TableCell>
                      <TableCell>{log.summary || '—'}</TableCell>
                      <TableCell className="text-text-secondary">
                        {log.ip || '—'}
                        <div className="text-xs text-text-tertiary">
                          {log.request_id || t('portal.auditLogs.noRequestId')}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => setSelected(log)}
                        >
                          {t('portal.auditLogs.detail')}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <footer className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-text-secondary">
                <span>
                  {t('portal.auditLogs.pagination', {
                    page,
                    total: total === null ? '—' : total,
                  })}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setPage((current) => Math.max(1, current - 1))
                    }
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
          )}
        </Panel>
      ) : null}

      {selected ? (
        <AppModal
          title={t('portal.auditLogs.detailTitle')}
          className="max-w-2xl"
          onClose={() => setSelected(null)}
        >
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-text-secondary">
                {t('portal.auditLogs.colTime')}
              </dt>
              <dd className="mt-0.5 text-text-primary">
                {formatDateTime(selected.created_at)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-text-secondary">
                {t('portal.auditLogs.actor')}
              </dt>
              <dd className="mt-0.5 text-text-primary">
                {selected.actor || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-text-secondary">
                {t('portal.auditLogs.action')}
              </dt>
              <dd className="mt-0.5 text-text-primary">
                <code className="text-xs">{selected.action}</code>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-text-secondary">
                {t('portal.auditLogs.colObject')}
              </dt>
              <dd className="mt-0.5 text-text-primary">
                {selected.object_type || '—'}{' '}
                {selected.object_id ? `#${selected.object_id}` : ''}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-text-secondary">
                {t('portal.auditLogs.requestId')}
              </dt>
              <dd className="mt-0.5 text-text-primary">
                <code className="text-xs">{selected.request_id || '—'}</code>
              </dd>
            </div>
            <div>
              <dt className="text-xs text-text-secondary">
                {t('portal.auditLogs.sourceIp')}
              </dt>
              <dd className="mt-0.5 text-text-primary">{selected.ip || '—'}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-text-secondary">
                {t('portal.auditLogs.colSummary')}
              </dt>
              <dd className="mt-0.5 whitespace-pre-wrap text-text-primary">
                {selected.summary || '—'}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-text-secondary">
                {t('portal.auditLogs.detail')}
              </dt>
              <dd className="mt-0.5 whitespace-pre-wrap break-words text-text-primary">
                {selected.detail || '—'}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-text-secondary">User-Agent</dt>
              <dd className="mt-0.5 break-words text-text-primary">
                {selected.ua || '—'}
              </dd>
            </div>
          </dl>
        </AppModal>
      ) : null}
    </div>
  );
}
