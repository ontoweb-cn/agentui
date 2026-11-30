import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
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

import {
  getTask,
  getTaskEvents,
  operateTask,
  type TaskCapabilityKey,
  type TaskDetail,
  type TaskEvent,
} from './api';
import {
  bizTypeLabelKey,
  describeTaskCenterError,
  formatDateTime,
  formatProgress,
  sourceLabelKey,
  statusBadgeVariant,
  statusLabelKey,
} from './task-center-utils';

interface TaskDetailDialogProps {
  taskUid: string | null;
  onClose: () => void;
  /** 操作成功后通知列表刷新 */
  onChanged: () => void;
}

const OPERATION_LABEL_KEYS: Record<TaskCapabilityKey, string> = {
  cancel: 'tasksCenter.action.cancel',
  pause: 'tasksCenter.action.pause',
  resume: 'tasksCenter.action.resume',
  retry: 'tasksCenter.action.retry',
};

const OPERATION_SUCCESS_KEYS: Record<TaskCapabilityKey, string> = {
  cancel: 'tasksCenter.detail.cancelled',
  pause: 'tasksCenter.detail.paused',
  resume: 'tasksCenter.detail.resumed',
  retry: 'tasksCenter.detail.retried',
};

/** 固定展示顺序：不可用能力置灰，原因取后端 denyReasons（RK-05）。 */
const OPERATIONS: TaskCapabilityKey[] = ['cancel', 'pause', 'resume', 'retry'];

/**
 * 任务详情弹窗：字段 + 能力按钮 + 事件时间线。
 *
 * 按钮显隐完全以详情接口返回的 capabilities 为准（与后端校验同口径）。
 */
export default function TaskDetailDialog({
  taskUid,
  onClose,
  onChanged,
}: TaskDetailDialogProps) {
  const { t } = useTranslation();
  const [detail, setDetail] = useState<TaskDetail | null>(null);
  const [events, setEvents] = useState<TaskEvent[]>([]);
  const [eventNote, setEventNote] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<TaskCapabilityKey | null>(null);
  const [opError, setOpError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const open = Boolean(taskUid);

  const load = useCallback(async () => {
    if (!taskUid) {
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [detailResult, eventResult] = await Promise.all([
        getTask(taskUid),
        getTaskEvents(taskUid),
      ]);
      setDetail(detailResult);
      setEvents(eventResult.items ?? []);
      setEventNote(eventResult.note ?? null);
    } catch (err) {
      setError(describeTaskCenterError(err, t));
    } finally {
      setLoading(false);
    }
  }, [taskUid, t]);

  useEffect(() => {
    if (!taskUid) {
      setDetail(null);
      setEvents([]);
      setEventNote(null);
      setError(null);
      setOpError(null);
      setNotice(null);
      setBusy(null);
      setConfirmCancel(false);
      return;
    }
    void load();
  }, [taskUid, load]);

  const runOperation = async (operation: TaskCapabilityKey) => {
    if (!taskUid) {
      return;
    }
    setBusy(operation);
    setOpError(null);
    setNotice(null);
    try {
      await operateTask(taskUid, operation);
      setNotice(t(OPERATION_SUCCESS_KEYS[operation]));
      await load();
      onChanged();
    } catch (err) {
      setOpError(describeTaskCenterError(err, t));
    } finally {
      setBusy(null);
    }
  };

  const isOperationDisabled = (operation: TaskCapabilityKey) =>
    Boolean(busy) || detail?.capabilities?.[operation] !== true;

  const fields = useMemo(() => {
    if (!detail) {
      return [];
    }
    return [
      { label: t('tasksCenter.field.taskUid'), value: detail.taskUid },
      { label: t('tasksCenter.field.bizType'), value: t(bizTypeLabelKey(detail.bizType)) },
      { label: t('tasksCenter.field.source'), value: t(sourceLabelKey(detail.source)) },
      { label: t('tasksCenter.field.progress'), value: formatProgress(detail) },
      { label: t('tasksCenter.field.owner'), value: detail.ownerId || '—' },
      { label: t('tasksCenter.field.createdBy'), value: detail.createdBy || '—' },
      { label: t('tasksCenter.field.tenant'), value: detail.tenantId || '—' },
      {
        label: t('tasksCenter.field.space'),
        value: detail.spaceType
          ? `${detail.spaceType}${detail.spaceId ? ` / ${detail.spaceId}` : ''}`
          : '—',
      },
      { label: t('tasksCenter.field.createdAt'), value: formatDateTime(detail.createdAt) },
      { label: t('tasksCenter.field.startedAt'), value: formatDateTime(detail.startedAt) },
      { label: t('tasksCenter.field.doneAt'), value: formatDateTime(detail.doneAt) },
      { label: t('tasksCenter.field.resultRef'), value: detail.resultRef || '—' },
      { label: t('tasksCenter.field.retryOf'), value: detail.retryOf || '—' },
      { label: t('tasksCenter.field.idemKey'), value: detail.idemKey || '—' },
    ];
  }, [detail, t]);

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => (!next ? onClose() : undefined)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {t('tasksCenter.detail.title')}
              {detail && (
                <Badge variant={statusBadgeVariant(detail.displayStatus)}>
                  {t(statusLabelKey(detail.displayStatus))}
                </Badge>
              )}
            </DialogTitle>
            <DialogDescription>
              {detail?.title ?? taskUid ?? ''}
            </DialogDescription>
          </DialogHeader>

          {loading && (
            <p className="py-8 text-center text-sm text-text-secondary">
              {t('tasksCenter.loading')}
            </p>
          )}

          {!loading && error && (
            <div className="space-y-2 py-4 text-sm">
              <p className="text-state-error">{error}</p>
              <Button variant="secondary" size="sm" onClick={() => void load()}>
                {t('tasksCenter.retry')}
              </Button>
            </div>
          )}

          {!loading && !error && detail && (
            <div className="space-y-4">
              {detail.degraded && (
                <div
                  className="rounded-md bg-state-warning/10 px-3 py-2 text-sm text-state-warning"
                  data-testid="task-detail-degraded"
                >
                  <p>{t('tasksCenter.detail.degraded')}</p>
                  {detail.dataAsOf && (
                    <p className="mt-1 text-xs">
                      {t('tasksCenter.detail.dataAsOf')}:{' '}
                      {formatDateTime(detail.dataAsOf)}
                    </p>
                  )}
                </div>
              )}

              <dl className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                {fields.map((field) => (
                  <div
                    key={field.label}
                    className="flex items-start justify-between gap-3 border-b border-border-default/40 pb-1"
                  >
                    <dt className="shrink-0 text-text-secondary">{field.label}</dt>
                    <dd className="break-all text-right text-text-primary">{field.value}</dd>
                  </div>
                ))}
              </dl>

              {detail.error && (
                <div className="rounded-md bg-state-error/5 px-3 py-2 text-sm text-state-error">
                  {detail.error}
                </div>
              )}

              {notice && (
                <p className="text-sm text-state-success" role="status">
                  {notice}
                </p>
              )}
              {opError && (
                <p className="text-sm text-state-error" role="alert">
                  {opError}
                </p>
              )}

              <section>
                <h4 className="mb-2 text-sm font-semibold">
                  {t('tasksCenter.detail.events')}
                </h4>
                {eventNote && (
                  <p className="mb-2 text-xs text-text-secondary">{eventNote}</p>
                )}
                {events.length === 0 ? (
                  <p className="text-xs text-text-secondary">
                    {t('tasksCenter.detail.noEvents')}
                  </p>
                ) : (
                  <ul className="max-h-48 space-y-1 overflow-auto text-xs">
                    {events.map((event) => (
                      <li key={event.id} className="flex gap-2">
                        <span className="shrink-0 text-text-secondary">
                          {formatDateTime(event.ts)}
                        </span>
                        <Badge variant="secondary">{event.level || 'info'}</Badge>
                        <span className="shrink-0 text-text-primary">
                          {event.event || '—'}
                        </span>
                        <span className="text-text-secondary">{event.message || ''}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button variant="secondary" onClick={onClose}>
              {t('tasksCenter.detail.close')}
            </Button>
            {detail &&
              OPERATIONS.map((operation) => {
                const disabled = isOperationDisabled(operation);
                const denyReason = detail.denyReasons?.[operation];
                return operation === 'cancel' ? (
                  <Button
                    key={operation}
                    variant="destructive"
                    loading={busy === operation}
                    disabled={disabled}
                    title={denyReason}
                    onClick={() => setConfirmCancel(true)}
                  >
                    {t(OPERATION_LABEL_KEYS[operation])}
                  </Button>
                ) : (
                  <Button
                    key={operation}
                    loading={busy === operation}
                    disabled={disabled}
                    title={denyReason}
                    onClick={() => void runOperation(operation)}
                  >
                    {t(OPERATION_LABEL_KEYS[operation])}
                  </Button>
                );
              })}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('tasksCenter.confirmCancel.title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('tasksCenter.confirmCancel.description')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('tasksCenter.confirmCancel.back')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirmCancel(false);
                void runOperation('cancel');
              }}
            >
              {t('tasksCenter.confirmCancel.confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
