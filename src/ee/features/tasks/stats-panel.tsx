/**
 * 任务统计看板（任务中心页顶部）。
 *
 * 契约：`GET /api/v1/tasks/stats?window=30m|24h|7d`（**仅管理员**）。
 * 非管理员后端返回 403 → 本组件不渲染任何内容（不影响任务列表）。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

import {
  getTgcTaskStats,
  TgcTaskApiError,
  type TgcTaskStats,
  type TgcTaskStatsRow,
  type TgcTaskStatsWindow,
} from './api';

/** 固定状态列顺序，保证不同来源的行可横向对比。 */
const STATUS_COLUMNS = [
  'queued',
  'running',
  'succeeded',
  'failed',
  'cancelled',
  'paused',
] as const;

const WINDOWS: TgcTaskStatsWindow[] = ['30m', '24h', '7d'];

function countOf(row: TgcTaskStatsRow, status: string): number {
  const value = row[status];
  return typeof value === 'number' ? value : Number(value) || 0;
}

function totalOf(row: TgcTaskStatsRow): number {
  return STATUS_COLUMNS.reduce((sum, status) => sum + countOf(row, status), 0);
}

function StatsTable({
  title,
  rows,
}: {
  title: string;
  rows: TgcTaskStatsRow[];
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">{title}</h3>
      <div className="overflow-x-auto rounded-lg border border-border-button">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('models.tasks.stats.name')}</TableHead>
              {STATUS_COLUMNS.map((status) => (
                <TableHead key={status} className="w-20">
                  {t(`models.tasks.status.${status}`, { defaultValue: status })}
                </TableHead>
              ))}
              <TableHead className="w-20">
                {t('models.tasks.stats.total')}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow
                key={row.name}
                data-testid={`task-stats-row-${row.name}`}
              >
                <TableCell>{row.name}</TableCell>
                {STATUS_COLUMNS.map((status) => (
                  <TableCell key={status}>{countOf(row, status)}</TableCell>
                ))}
                <TableCell>{totalOf(row)}</TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={STATUS_COLUMNS.length + 2}
                  className="text-center text-sm text-text-secondary"
                >
                  {t('models.tasks.stats.empty')}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

export function TaskStatsPanel() {
  const { t } = useTranslation();
  const [statsWindow, setStatsWindow] = useState<TgcTaskStatsWindow>('24h');
  const [data, setData] = useState<TgcTaskStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [forbidden, setForbidden] = useState(false);
  // 请求序号：快速切换窗口时丢弃过期响应
  const requestSeq = useRef(0);

  const load = useCallback(async () => {
    const seq = ++requestSeq.current;
    setLoading(true);
    setError('');
    try {
      const stats = await getTgcTaskStats(statsWindow);
      if (seq !== requestSeq.current) return;
      setData(stats);
      setForbidden(false);
    } catch (e) {
      if (seq !== requestSeq.current) return;
      if (e instanceof TgcTaskApiError && e.status === 403) {
        setForbidden(true);
        setData(null);
      } else {
        setError((e as Error).message || String(e));
      }
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [statsWindow]);

  useEffect(() => {
    void load();
  }, [load]);

  const bySource = useMemo(() => data?.bySource ?? [], [data?.bySource]);
  const byDomain = useMemo(() => data?.byDomain ?? [], [data?.byDomain]);

  if (forbidden) return null;

  return (
    <section
      className="flex flex-col gap-3 rounded-lg border border-border-button p-3"
      data-testid="task-stats-panel"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-medium">{t('models.tasks.stats.title')}</h2>
        <div className="flex items-center gap-1">
          {WINDOWS.map((item) => (
            <Button
              key={item}
              size="sm"
              variant={item === statsWindow ? 'default' : 'outline'}
              onClick={() => setStatsWindow(item)}
              data-testid={`task-stats-window-${item}`}
            >
              {t(`models.tasks.stats.window.${item}`)}
            </Button>
          ))}
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={loading}
          onClick={() => void load()}
          className="ml-auto"
          data-testid="task-stats-refresh"
        >
          {t('models.tasks.stats.refresh')}
        </Button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-state-error/40 bg-state-error/5 px-3 py-2 text-sm text-state-error"
        >
          {error}
        </div>
      )}

      {loading && !data ? (
        <p className="py-4 text-sm text-text-secondary">
          {t('models.tasks.stats.loading')}
        </p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <StatsTable
            title={t('models.tasks.stats.bySource')}
            rows={bySource}
          />
          <StatsTable
            title={t('models.tasks.stats.byDomain')}
            rows={byDomain}
          />
        </div>
      )}

      <p className="text-xs text-text-secondary">
        {t('models.tasks.stats.hint')}
      </p>
    </section>
  );
}
