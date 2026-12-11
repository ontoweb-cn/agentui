/**
 * 访问日志审计（用户设置 → 访问日志，仅管理员）。
 *
 * 口径（需求 #158）：名称、开始时间、请求时长、请求状态、请求消息、响应消息。
 * 支持按组件/状态/时间范围过滤，查看详情与清理历史日志。
 * 契约：tgc-aihub-backend `internal/accesslogs/handler.go`（读与清理均 admin-only）。
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

import {
  getAccessLog,
  listAccessLogs,
  purgeAccessLogs,
  type AccessLog,
  type AccessLogStatus,
} from '@/ee/features/access-logs/api';
import { readApiMessage } from '@/utils/tgc-api-client';
import { ProfileSettingWrapperCard } from '../components/user-setting-header';

const PAGE_SIZE = 50;

const STATUS_BADGE: Record<AccessLogStatus, string> = {
  ok: 'border-state-success/40 bg-state-success/5 text-state-success',
  error: 'border-state-error/40 bg-state-error/5 text-state-error',
  timeout: 'border-state-warning/40 bg-state-warning/5 text-state-warning',
};

function toRfc3339(localValue: string): string {
  if (!localValue) return '';
  const parsed = new Date(localValue);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString();
}

export default function AccessLogsPage() {
  const { t } = useTranslation();
  const [componentId, setComponentId] = useState('');
  const [debouncedComponentId, setDebouncedComponentId] = useState('');
  const [status, setStatus] = useState<AccessLogStatus | 'all'>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [items, setItems] = useState<AccessLog[]>([]);
  const [nextCursor, setNextCursor] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [detail, setDetail] = useState<AccessLog | null>(null);
  const [detailError, setDetailError] = useState('');
  const [detailOpen, setDetailOpen] = useState(false);
  const [purgeOpen, setPurgeOpen] = useState(false);
  const [purgeBefore, setPurgeBefore] = useState('');
  const [purgeError, setPurgeError] = useState('');
  const [busy, setBusy] = useState(false);
  // 请求序号：时间范围/状态快速切换时丢弃过期响应，避免旧结果覆盖新结果。
  const requestSeq = useRef(0);

  useEffect(() => {
    const timer = setTimeout(
      () => setDebouncedComponentId(componentId.trim()),
      300,
    );
    return () => clearTimeout(timer);
  }, [componentId]);

  const load = useCallback(
    async (cursor = '') => {
      const seq = ++requestSeq.current;
      setError('');
      if (from && to && new Date(from) > new Date(to)) {
        setError(t('setting.accessLogs.rangeInvalid'));
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const data = await listAccessLogs({
          componentId: debouncedComponentId,
          status: status === 'all' ? '' : status,
          from: toRfc3339(from),
          to: toRfc3339(to),
          limit: PAGE_SIZE,
          cursor,
          withTotal: true,
        });
        if (seq !== requestSeq.current) return;
        setItems((prev) =>
          cursor ? [...prev, ...(data.items ?? [])] : (data.items ?? []),
        );
        setNextCursor(data.nextCursor ?? '');
        setHasMore(Boolean(data.hasMore));
      } catch (e) {
        if (seq !== requestSeq.current) return;
        setError(readApiMessage(e, t('setting.accessLogs.loadFailed')));
        if (!cursor) setItems([]);
      } finally {
        if (seq === requestSeq.current) setLoading(false);
      }
    },
    [debouncedComponentId, from, status, t, to],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const openDetail = async (id: number) => {
    setDetailOpen(true);
    setDetail(null);
    setDetailError('');
    try {
      const log = await getAccessLog(id);
      setDetail(log);
    } catch (e) {
      setDetailError(readApiMessage(e, t('setting.accessLogs.detailFailed')));
    }
  };

  const handlePurge = async () => {
    const before = toRfc3339(purgeBefore);
    if (!before) {
      setPurgeError(t('setting.accessLogs.purgeBeforeRequired'));
      return;
    }
    setBusy(true);
    setPurgeError('');
    try {
      const resp = await purgeAccessLogs(before);
      setNotice(
        t('setting.accessLogs.purged', {
          count: resp?.deleted ?? 0,
        }),
      );
      setPurgeOpen(false);
      await load();
    } catch (e) {
      setPurgeError(readApiMessage(e, t('setting.accessLogs.purgeFailed')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ProfileSettingWrapperCard
      header={
        <header>
          <h2 className="text-2xl font-medium text-text-primary">
            {t('setting.accessLogs.title')}
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            {t('setting.accessLogs.description')}
          </p>
        </header>
      }
    >
      <div
        className="flex h-full flex-col gap-4 overflow-y-auto p-7"
        data-testid="access-logs-page"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Input
            className="w-56"
            value={componentId}
            onChange={(event) => setComponentId(event.target.value)}
            placeholder={t('setting.accessLogs.componentPlaceholder')}
            data-testid="access-logs-component"
          />
          <Select
            value={status}
            onValueChange={(value) =>
              setStatus(value as AccessLogStatus | 'all')
            }
          >
            <SelectTrigger className="w-32" data-testid="access-logs-status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">
                {t('setting.accessLogs.statusAll')}
              </SelectItem>
              <SelectItem value="ok">
                {t('setting.accessLogs.statusOk')}
              </SelectItem>
              <SelectItem value="error">
                {t('setting.accessLogs.statusError')}
              </SelectItem>
              <SelectItem value="timeout">
                {t('setting.accessLogs.statusTimeout')}
              </SelectItem>
            </SelectContent>
          </Select>
          <label className="flex items-center gap-1 text-sm text-text-secondary">
            {t('setting.accessLogs.from')}
            <Input
              type="datetime-local"
              className="w-52"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              data-testid="access-logs-from"
            />
          </label>
          <label className="flex items-center gap-1 text-sm text-text-secondary">
            {t('setting.accessLogs.to')}
            <Input
              type="datetime-local"
              className="w-52"
              value={to}
              onChange={(event) => setTo(event.target.value)}
              data-testid="access-logs-to"
            />
          </label>
          <Button
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={() => void load()}
            data-testid="access-logs-refresh"
          >
            {t('setting.accessLogs.refresh')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="ml-auto"
            onClick={() => {
              setPurgeBefore('');
              setPurgeError('');
              setPurgeOpen(true);
            }}
            data-testid="access-logs-purge-open"
          >
            {t('setting.accessLogs.purge')}
          </Button>
        </div>

        {notice && (
          <div
            role="status"
            className="rounded-md border border-state-success/40 bg-state-success/5 px-3 py-2 text-sm text-state-success"
            data-testid="access-logs-notice"
          >
            {notice}
          </div>
        )}
        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-state-error/40 bg-state-error/5 px-3 py-2 text-sm text-state-error"
            data-testid="access-logs-error"
          >
            <span>{error}</span>
            <Button variant="outline" size="sm" onClick={() => void load()}>
              {t('setting.accessLogs.retry')}
            </Button>
          </div>
        )}

        <div className="overflow-x-auto rounded-lg border border-border-button">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('setting.accessLogs.colName')}</TableHead>
                <TableHead className="w-48">
                  {t('setting.accessLogs.colStartedAt')}
                </TableHead>
                <TableHead className="w-24">
                  {t('setting.accessLogs.colDuration')}
                </TableHead>
                <TableHead className="w-24">
                  {t('setting.accessLogs.colStatus')}
                </TableHead>
                <TableHead>{t('setting.accessLogs.colRequest')}</TableHead>
                <TableHead>{t('setting.accessLogs.colResponse')}</TableHead>
                <TableHead className="w-24">
                  {t('setting.accessLogs.colActions')}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((row) => (
                <TableRow key={row.id} data-testid={`access-log-${row.id}`}>
                  <TableCell className="max-w-40 truncate" title={row.name}>
                    {row.name || row.componentId}
                  </TableCell>
                  <TableCell>{row.startedAt || '—'}</TableCell>
                  <TableCell>{row.durationMs} ms</TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={STATUS_BADGE[row.status]}
                    >
                      {row.status}
                    </Badge>
                  </TableCell>
                  <TableCell
                    className="max-w-64 truncate"
                    title={row.request ?? ''}
                  >
                    {row.request || '—'}
                  </TableCell>
                  <TableCell
                    className="max-w-64 truncate"
                    title={row.response ?? ''}
                  >
                    {row.response || '—'}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void openDetail(row.id)}
                      data-testid={`access-log-view-${row.id}`}
                    >
                      {t('setting.accessLogs.view')}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {!loading && items.length === 0 && (
            <p
              className="px-4 py-10 text-center text-sm text-text-secondary"
              data-testid="access-logs-empty"
            >
              {t('setting.accessLogs.empty')}
            </p>
          )}
          {loading && (
            <p className="px-4 py-6 text-center text-sm text-text-secondary">
              {t('setting.accessLogs.loading')}
            </p>
          )}
        </div>

        {hasMore && (
          <div className="flex justify-center">
            <Button
              variant="outline"
              size="sm"
              disabled={loading}
              onClick={() => void load(nextCursor)}
              data-testid="access-logs-load-more"
            >
              {t('setting.accessLogs.loadMore')}
            </Button>
          </div>
        )}
      </div>

      <Sheet open={detailOpen} onOpenChange={setDetailOpen}>
        <SheetContent className="w-[min(720px,96vw)] max-w-none overflow-y-auto">
          <SheetHeader>
            <SheetTitle>{t('setting.accessLogs.detailTitle')}</SheetTitle>
            <SheetDescription>
              {detail?.componentId ?? t('setting.accessLogs.description')}
            </SheetDescription>
          </SheetHeader>
          <div
            className="mt-4 flex flex-col gap-3"
            data-testid="access-log-detail"
          >
            {detailError && (
              <p role="alert" className="text-sm text-state-error">
                {detailError}
              </p>
            )}
            {detail && (
              <>
                <dl className="grid grid-cols-2 gap-2 text-sm">
                  <dt className="text-text-secondary">
                    {t('setting.accessLogs.colName')}
                  </dt>
                  <dd>{detail.name || '—'}</dd>
                  <dt className="text-text-secondary">
                    {t('setting.accessLogs.colStartedAt')}
                  </dt>
                  <dd>{detail.startedAt || '—'}</dd>
                  <dt className="text-text-secondary">
                    {t('setting.accessLogs.colDuration')}
                  </dt>
                  <dd>{detail.durationMs} ms</dd>
                  <dt className="text-text-secondary">
                    {t('setting.accessLogs.colStatus')}
                  </dt>
                  <dd>{detail.status}</dd>
                  <dt className="text-text-secondary">
                    {t('setting.accessLogs.user')}
                  </dt>
                  <dd>{detail.userId || '—'}</dd>
                </dl>
                <section>
                  <h3 className="text-sm font-medium">
                    {t('setting.accessLogs.colRequest')}
                  </h3>
                  <pre className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap rounded-md bg-bg-card p-2 text-xs">
                    {detail.request || '—'}
                  </pre>
                </section>
                <section>
                  <h3 className="text-sm font-medium">
                    {t('setting.accessLogs.colResponse')}
                  </h3>
                  <pre className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap rounded-md bg-bg-card p-2 text-xs">
                    {detail.response || '—'}
                  </pre>
                </section>
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>

      <Dialog open={purgeOpen} onOpenChange={setPurgeOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('setting.accessLogs.purgeTitle')}</DialogTitle>
            <DialogDescription>
              {t('setting.accessLogs.purgeDescription')}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 py-2">
            <label className="flex flex-col gap-1 text-sm">
              <span>{t('setting.accessLogs.purgeBefore')}</span>
              <Input
                type="datetime-local"
                value={purgeBefore}
                onChange={(event) => setPurgeBefore(event.target.value)}
                data-testid="access-logs-purge-before"
              />
            </label>
            {purgeError && (
              <p role="alert" className="text-sm text-state-error">
                {purgeError}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPurgeOpen(false)}>
              {t('setting.accessLogs.cancel')}
            </Button>
            <Button
              loading={busy}
              onClick={() => void handlePurge()}
              data-testid="access-logs-purge-confirm"
            >
              {t('setting.accessLogs.confirmPurge')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ProfileSettingWrapperCard>
  );
}
