/**
 * 评估任务详情（状态 / 进度 / 指标 / 产物 / 日志 / 启停）。
 *
 * 迁移自 aidevops `TaskDetail.tsx`，改用 AgentUI 的 Sheet 与表格组件。
 */

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import {
  Sheet,
  SheetContent,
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

import { aidevopsPortalUrl } from '../portal-url';
import type {
  MetricsInfo,
  PortalTask,
  ProgressInfo,
  TaskLogsResult,
} from './api';
import {
  getLogs,
  getMetrics,
  getProgress,
  getTask,
  portalErrorMessage,
  startTask,
  stopTask,
} from './api';
import { statusText } from './schema';

const METRIC_KEYS = ['accuracy', 'recall', 'f1', 'auc'];

function progressReason(reason: string | undefined, t: (k: string) => string) {
  const map: Record<string, string> = {
    not_started: 'data.ml.eval.detail.progressNotStarted',
    not_found: 'data.ml.eval.detail.progressNotFound',
    not_applicable: 'data.ml.eval.detail.progressNotApplicable',
    storage_unreachable: 'data.ml.eval.detail.storageUnreachable',
    invalid_json: 'data.ml.eval.detail.invalidJson',
    too_large: 'data.ml.eval.detail.tooLarge',
  };
  return reason && map[reason]
    ? t(map[reason])
    : t('data.ml.eval.detail.noProgress');
}

function metricsReason(reason: string | undefined, t: (k: string) => string) {
  const map: Record<string, string> = {
    not_started: 'data.ml.eval.detail.metricsNotStarted',
    not_found: 'data.ml.eval.detail.metricsNotFound',
    not_applicable: 'data.ml.eval.detail.metricsNotApplicable',
    storage_unreachable: 'data.ml.eval.detail.storageUnreachable',
    invalid_json: 'data.ml.eval.detail.invalidJson',
    too_large: 'data.ml.eval.detail.tooLarge',
  };
  return reason && map[reason]
    ? t(map[reason])
    : t('data.ml.eval.detail.noMetrics');
}

function InfoRow({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2 text-sm">
      <span className="text-text-secondary">{label}</span>
      <span className="break-all text-text-primary">{value || '-'}</span>
    </div>
  );
}

export function EvaluationDetailSheet({
  taskId,
  open,
  onOpenChange,
  onChanged,
}: {
  taskId: number | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const [task, setTask] = useState<PortalTask | null>(null);
  const [progress, setProgress] = useState<ProgressInfo | null>(null);
  const [metrics, setMetrics] = useState<MetricsInfo | null>(null);
  const [logs, setLogs] = useState<TaskLogsResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !taskId) {
      setTask(null);
      setProgress(null);
      setMetrics(null);
      setLogs(null);
      setError('');
      return;
    }
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const [nextTask, nextProgress, nextMetrics, nextLogs] =
          await Promise.all([
            getTask(taskId),
            getProgress(taskId),
            getMetrics(taskId),
            getLogs(taskId),
          ]);
        if (cancelled) return;
        setTask(nextTask);
        setProgress(nextProgress);
        setMetrics(nextMetrics);
        setLogs(nextLogs);
      } catch (loadError) {
        if (!cancelled) setError(portalErrorMessage(loadError));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [open, taskId]);

  // 运行中任务每 10s 轮询一次，结束后停止。
  useEffect(() => {
    if (!open || !taskId || !task) return undefined;
    if (!['pending', 'running'].includes(task.status)) return undefined;
    const timer = setInterval(async () => {
      try {
        const [nextTask, nextProgress, nextMetrics, nextLogs] =
          await Promise.all([
            getTask(taskId),
            getProgress(taskId),
            getMetrics(taskId),
            getLogs(taskId),
          ]);
        setTask(nextTask);
        setProgress(nextProgress);
        setMetrics(nextMetrics);
        setLogs(nextLogs);
      } catch {
        // 轮询失败静默，保留上一次快照
      }
    }, 10_000);
    return () => clearInterval(timer);
  }, [open, taskId, task]);

  const operate = async (operation: 'start' | 'stop') => {
    if (!taskId) return;
    setBusy(true);
    try {
      if (operation === 'start') {
        await startTask(taskId);
      } else {
        await stopTask(taskId);
      }
      const nextTask = await getTask(taskId);
      setTask(nextTask);
      onChanged();
    } catch (operateError) {
      setError(portalErrorMessage(operateError));
    } finally {
      setBusy(false);
    }
  };

  const metricRows = METRIC_KEYS.filter(
    (key) => metrics?.available && metrics.metrics && key in metrics.metrics,
  ).map((key) => ({ key, value: metrics?.metrics?.[key] ?? null }));

  // 后端返回的日志页地址是 aidevops 内部路径，需拼到门户基址；已是绝对地址则直接用。
  const rawLogUrl = logs?.ref?.view_url ?? '';
  const logHref = rawLogUrl
    ? /^https?:\/\//.test(rawLogUrl) || rawLogUrl.startsWith('/devops')
      ? rawLogUrl
      : aidevopsPortalUrl(rawLogUrl)
    : '';

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-4 overflow-y-auto sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>
            {task
              ? t('data.ml.eval.detail.titleWithId', {
                  id: task.task_id,
                  name: task.name,
                })
              : t('data.ml.eval.detail.title')}
          </SheetTitle>
        </SheetHeader>

        {loading && (
          <p className="text-sm text-text-secondary">
            {t('data.ml.eval.detail.loading')}
          </p>
        )}
        {error && (
          <p className="rounded-lg border border-state-error/20 bg-state-error/10 px-3 py-2 text-sm text-state-error">
            {error}
          </p>
        )}

        {task && (
          <div className="flex flex-col gap-5">
            <div className="grid gap-2 rounded-lg border border-border-default p-3">
              <InfoRow
                label={t('data.ml.eval.detail.status')}
                value={statusText(task.status)}
              />
              <InfoRow
                label={t('data.ml.eval.detail.rawStatus')}
                value={task.raw_status}
              />
              <InfoRow
                label={t('data.ml.eval.detail.template')}
                value={task.template}
              />
              <InfoRow
                label={t('data.ml.eval.detail.creator')}
                value={task.creator}
              />
              <InfoRow
                label={t('data.ml.eval.detail.version')}
                value={task.version}
              />
              <InfoRow label="run_id" value={task.run_id} />
              <InfoRow
                label={t('data.ml.eval.detail.createdAt')}
                value={task.created_on}
              />
              <InfoRow
                label={t('data.ml.eval.detail.updatedAt')}
                value={task.changed_on}
              />
              <InfoRow
                label={t('data.ml.eval.detail.description')}
                value={task.description}
              />
            </div>

            <section className="flex flex-col gap-2">
              <h4 className="text-sm font-medium text-text-primary">
                {t('data.ml.eval.detail.progress')}
              </h4>
              {progress?.available ? (
                <>
                  <Progress value={progress.percent ?? 0} />
                  <span className="text-xs text-text-secondary">
                    phase={progress.phase || '-'}
                    {progress.samples_total != null
                      ? ` · ${progress.samples_done || 0}/${progress.samples_total}`
                      : ''}
                    {progress.updated_at ? ` · ${progress.updated_at}` : ''}
                  </span>
                </>
              ) : (
                <p className="text-sm text-text-secondary">
                  {progressReason(progress?.reason, t)}
                </p>
              )}
            </section>

            <section className="flex flex-col gap-2">
              <h4 className="text-sm font-medium text-text-primary">
                {t('data.ml.eval.detail.metrics')}
              </h4>
              {metrics?.available ? (
                <>
                  <div className="overflow-hidden rounded-lg border border-border-default">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>
                            {t('data.ml.eval.detail.metricName')}
                          </TableHead>
                          <TableHead>
                            {t('data.ml.eval.detail.metricValue')}
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {metricRows.map((row) => (
                          <TableRow key={row.key}>
                            <TableCell>{row.key}</TableCell>
                            <TableCell>
                              {row.value === null
                                ? t('data.ml.eval.detail.metricNull')
                                : String(row.value)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  {metrics.auc_note && (
                    <span className="text-xs text-text-secondary">
                      {metrics.auc_note}
                    </span>
                  )}
                </>
              ) : (
                <p className="text-sm text-text-secondary">
                  {metricsReason(metrics?.reason, t)}
                </p>
              )}
            </section>

            <section className="flex flex-col gap-2">
              <h4 className="text-sm font-medium text-text-primary">
                {t('data.ml.eval.detail.outputs')}
              </h4>
              {task.outputs ? (
                <code className="break-all rounded-md bg-bg-card px-2 py-1 text-xs text-text-primary">
                  {task.outputs}
                </code>
              ) : (
                <p className="text-sm text-text-secondary">
                  {t('data.ml.eval.detail.noOutputs')}
                </p>
              )}
            </section>

            <section className="flex flex-col gap-2">
              <h4 className="text-sm font-medium text-text-primary">
                {t('data.ml.eval.detail.logs')}
              </h4>
              {logHref ? (
                <a
                  className="text-sm text-accent-primary hover:underline"
                  href={logHref}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  {t('data.ml.eval.detail.openLogs')}
                </a>
              ) : (
                <p className="text-sm text-text-secondary">
                  {t('data.ml.eval.detail.noLogs')}
                </p>
              )}
              {logs?.logs && (
                <pre className="max-h-60 overflow-auto rounded-md bg-bg-card p-2 text-xs text-text-primary">
                  {logs.logs}
                </pre>
              )}
            </section>

            <div className="flex gap-2 pb-4">
              {['pending', 'failed', 'stopped'].includes(task.status) && (
                <Button disabled={busy} onClick={() => void operate('start')}>
                  {t('data.ml.eval.actions.start')}
                </Button>
              )}
              {['pending', 'running'].includes(task.status) && (
                <Button
                  variant="danger"
                  disabled={busy}
                  onClick={() => void operate('stop')}
                >
                  {t('data.ml.eval.actions.stop')}
                </Button>
              )}
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
