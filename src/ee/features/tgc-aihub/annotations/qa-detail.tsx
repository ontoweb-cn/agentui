/**
 * 标注任务详情（/aihub/dev/annotations/qa/:id）。
 *
 * 四个页签：分配 / 进度 / 审核（审核开启时）/ 设置（管理员或创建者）。
 * 权限由后端判定；前端只按返回的 403/409 提示，不自行推断角色。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

import {
  AnnotationApiError,
  assignAnnotationTask,
  cancelAnnotationAssignment,
  closeAnnotationAssignment,
  deleteAnnotationTask,
  downloadAnnotationExport,
  finishMyAnnotations,
  getAnnotationProgress,
  getAnnotationTask,
  listAnnotationRecords,
  reviewAnnotationBatch,
  reviewAnnotationRecord,
  stopAnnotationTask,
  updateAnnotationTask,
  type AnnotationAssignment,
  type AnnotationProgress,
  type AnnotationRecordView,
  type AnnotationTask,
} from './api';

const STATUS_BADGE: Record<string, string> = {
  draft: 'bg-bg-secondary text-text-secondary',
  assigned: 'bg-accent-primary/10 text-accent-primary',
  annotating: 'bg-accent-primary/10 text-accent-primary',
  reviewing: 'bg-state-warning/10 text-state-warning',
  completed: 'bg-state-success/10 text-state-success',
  stopped: 'bg-bg-secondary text-text-secondary',
};

interface AssignRow {
  userId: string;
  quota: number;
  reviewerId: string;
}

export default function AnnotationTaskDetail() {
  const { t } = useTranslation();
  const { id } = useParams();
  const taskId = Number(id);
  const navigate = useNavigate();

  const [task, setTask] = useState<AnnotationTask | null>(null);
  const [assignees, setAssignees] = useState<AnnotationAssignment[]>([]);
  const [progress, setProgress] = useState<AnnotationProgress | null>(null);
  const [records, setRecords] = useState<AnnotationRecordView[]>([]);
  const [reviewerOf, setReviewerOf] = useState('');
  const [rows, setRows] = useState<AssignRow[]>([{ userId: '', quota: 0, reviewerId: '' }]);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  // 设置页签字段
  const [editTitle, setEditTitle] = useState('');
  const [editInstruction, setEditInstruction] = useState('');
  const [editDeadline, setEditDeadline] = useState('');

  const load = useCallback(async () => {
    if (!Number.isFinite(taskId) || taskId <= 0) {
      setError(t('tgcAihub.annotations.detail.invalidId'));
      return;
    }
    setError('');
    try {
      const d = await getAnnotationTask(taskId);
      setTask(d.task);
      setAssignees(d.assignees ?? []);
      setEditTitle(d.task.title);
      setEditInstruction(d.task.instruction ?? '');
      setEditDeadline(d.task.deadlineAt ? d.task.deadlineAt.slice(0, 10) : '');
      const p = await getAnnotationProgress(taskId);
      setProgress(p);
      if (d.assignees?.length) {
        setRows(
          d.assignees.map((a) => ({
            userId: a.userId,
            quota: a.quota,
            reviewerId: a.reviewerId ?? '',
          })),
        );
        setReviewerOf(d.assignees[0].userId);
      }
    } catch (e) {
      setError((e as AnnotationApiError).message || String(e));
    }
  }, [taskId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadRecords = useCallback(
    async (annotatorId?: string) => {
      if (!taskId) return;
      try {
        const res = await listAnnotationRecords(taskId, {
          annotatorId: annotatorId || undefined,
          limit: 200,
        });
        setRecords(res.items ?? []);
      } catch (e) {
        setError((e as AnnotationApiError).message || String(e));
      }
    },
    [taskId],
  );

  const run = useCallback(
    async (action: () => Promise<unknown>, okMessage: string) => {
      setBusy(true);
      setError('');
      setInfo('');
      try {
        await action();
        setInfo(okMessage);
        await load();
      } catch (e) {
        setError((e as AnnotationApiError).message || String(e));
      } finally {
        setBusy(false);
      }
    },
    [load],
  );

  const totalQuota = useMemo(() => rows.reduce((s, r) => s + (Number(r.quota) || 0), 0), [rows]);

  if (!task) {
    return (
      <div className="p-6" data-testid="annotation-detail-loading">
        {error ? (
          <div className="rounded-md border border-state-error/40 bg-state-error/5 px-3 py-2 text-sm text-state-error">
            {error}
          </div>
        ) : (
          <p className="text-sm text-text-secondary">{t('tgcAihub.annotations.loading')}</p>
        )}
      </div>
    );
  }

  const canWrite = task.status !== 'stopped' && task.status !== 'completed';

  return (
    <div className="flex flex-col gap-4 p-4 md:p-6" data-testid="annotation-detail">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-medium">{task.title}</h2>
            <span
              className={cn(
                'rounded px-1.5 py-0.5 text-xs',
                STATUS_BADGE[task.status] ?? STATUS_BADGE.draft,
              )}
            >
              {t(`tgcAihub.annotations.status.${task.status}`, { defaultValue: task.status })}
            </span>
            {task.reviewEnabled && (
              <Badge variant="outline">{t('tgcAihub.annotations.detail.reviewOn')}</Badge>
            )}
          </div>
          <p className="text-sm text-text-secondary">
            {t('tgcAihub.annotations.detail.meta', {
              dataset: task.datasetId,
              mode: task.mode,
              count: task.itemCount,
            })}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate('annotate')}>
            {t('tgcAihub.annotations.detail.annotate')}
          </Button>
          <Button variant="outline" size="sm" onClick={() => void load()} data-testid="annotation-detail-refresh">
            {t('tgcAihub.annotations.refresh')}
          </Button>
        </div>
      </header>

      {error && (
        <div className="rounded-md border border-state-error/40 bg-state-error/5 px-3 py-2 text-sm text-state-error" data-testid="annotation-detail-error">
          {error}
        </div>
      )}
      {info && (
        <div className="rounded-md border border-state-success/40 bg-state-success/5 px-3 py-2 text-sm text-state-success" data-testid="annotation-detail-info">
          {info}
        </div>
      )}

      <Tabs
        defaultValue="assign"
        onValueChange={(v) => {
          // 审核页签首次进入时自动拉一次记录（否则显示空态，用户以为没数据）
          if (v === 'review') void loadRecords(reviewerOf || undefined);
        }}
      >
        <TabsList>
          <TabsTrigger value="assign">{t('tgcAihub.annotations.tab.assign')}</TabsTrigger>
          <TabsTrigger value="progress">{t('tgcAihub.annotations.tab.progress')}</TabsTrigger>
          {task.reviewEnabled && (
            <TabsTrigger value="review">{t('tgcAihub.annotations.tab.review')}</TabsTrigger>
          )}
          <TabsTrigger value="settings">{t('tgcAihub.annotations.tab.settings')}</TabsTrigger>
        </TabsList>

        {/* 分配 */}
        <TabsContent value="assign" className="flex flex-col gap-3 pt-3">
          <div className="flex flex-col gap-2">
            {rows.map((r, idx) => (
              <div key={idx} className="flex flex-wrap items-center gap-2" data-testid={`annotation-assign-row-${idx}`}>
                <Input
                  className="w-56"
                  placeholder={t('tgcAihub.annotations.assign.userPlaceholder')}
                  value={r.userId}
                  onChange={(e) =>
                    setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, userId: e.target.value } : x)))
                  }
                />
                <Input
                  className="w-24"
                  type="number"
                  min={1}
                  placeholder={t('tgcAihub.annotations.assign.quota')}
                  value={r.quota || ''}
                  onChange={(e) =>
                    setRows((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, quota: Number(e.target.value) } : x)),
                    )
                  }
                />
                {task.reviewEnabled && (
                  <Input
                    className="w-56"
                    placeholder={t('tgcAihub.annotations.assign.reviewerPlaceholder')}
                    value={r.reviewerId}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, reviewerId: e.target.value } : x)),
                      )
                    }
                  />
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                >
                  {t('tgcAihub.annotations.assign.remove')}
                </Button>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setRows((prev) => [...prev, { userId: '', quota: 0, reviewerId: '' }])}
            >
              {t('tgcAihub.annotations.assign.add')}
            </Button>
            <span className="text-text-secondary">
              {t('tgcAihub.annotations.assign.quotaSum', { sum: totalQuota, total: task.itemCount })}
            </span>
            <Button
              size="sm"
              disabled={busy || !canWrite}
              onClick={() =>
                void run(
                  () =>
                    assignAnnotationTask(
                      taskId,
                      rows
                        .filter((r) => r.userId.trim())
                        .map((r) => ({
                          userId: r.userId.trim(),
                          quota: Number(r.quota) || 0,
                          reviewerId: task.reviewEnabled ? r.reviewerId.trim() : undefined,
                        })),
                    ),
                  t('tgcAihub.annotations.assign.saved'),
                )
              }
              data-testid="annotation-assign-save"
            >
              {t('tgcAihub.annotations.assign.save')}
            </Button>
          </div>

          {assignees.length > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('tgcAihub.annotations.assign.user')}</TableHead>
                  <TableHead className="w-20">{t('tgcAihub.annotations.assign.quota')}</TableHead>
                  <TableHead className="w-40">{t('tgcAihub.annotations.assign.reviewer')}</TableHead>
                  <TableHead className="w-24">{t('tgcAihub.annotations.col.status')}</TableHead>
                  <TableHead className="w-40">{t('tgcAihub.annotations.col.actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {assignees.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell>{a.userId}</TableCell>
                    <TableCell>{a.quota}</TableCell>
                    <TableCell>{a.reviewerId || '—'}</TableCell>
                    <TableCell>
                      {t(`tgcAihub.annotations.assignment.${a.status}`, { defaultValue: a.status })}
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={busy || !canWrite}
                          onClick={() =>
                            void run(
                              () => closeAnnotationAssignment(taskId, a.userId),
                              t('tgcAihub.annotations.assign.closed'),
                            )
                          }
                        >
                          {t('tgcAihub.annotations.assign.close')}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={busy || !canWrite}
                          onClick={() =>
                            void run(
                              () => cancelAnnotationAssignment(taskId, a.userId),
                              t('tgcAihub.annotations.assign.canceled'),
                            )
                          }
                        >
                          {t('tgcAihub.annotations.assign.cancel')}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </TabsContent>

        {/* 进度 */}
        <TabsContent value="progress" className="flex flex-col gap-3 pt-3">
          {progress && (
            <p className="text-sm text-text-secondary" data-testid="annotation-progress-summary">
              {t('tgcAihub.annotations.progress.summary', {
                done: progress.completedItems,
                total: progress.itemCount,
                pct: Math.round((progress.totalProgress ?? 0) * 100),
              })}
            </p>
          )}
          {progress && progress.assignees.length === 0 && (
            <p className="text-sm text-text-secondary">{t('tgcAihub.annotations.progress.empty')}</p>
          )}
          {progress && progress.assignees.length > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('tgcAihub.annotations.progress.user')}</TableHead>
                  <TableHead className="w-24">{t('tgcAihub.annotations.progress.submitted')}</TableHead>
                  <TableHead className="w-20">{t('tgcAihub.annotations.progress.quota')}</TableHead>
                  <TableHead className="w-24">{t('tgcAihub.annotations.progress.progress')}</TableHead>
                  {task.reviewEnabled && (
                    <>
                      <TableHead className="w-40">{t('tgcAihub.annotations.progress.reviewer')}</TableHead>
                      <TableHead className="w-28">{t('tgcAihub.annotations.progress.reviewProgress')}</TableHead>
                      <TableHead className="w-28">{t('tgcAihub.annotations.progress.passRate')}</TableHead>
                      <TableHead className="w-28">{t('tgcAihub.annotations.progress.reviewStatus')}</TableHead>
                    </>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {progress.assignees.map((p) => (
                  <TableRow key={p.userId} data-testid={`annotation-progress-${p.userId}`}>
                    <TableCell>{p.userId}</TableCell>
                    <TableCell>{p.submitted}</TableCell>
                    <TableCell>{p.quota}</TableCell>
                    <TableCell>{Math.round((p.progress ?? 0) * 100)}%</TableCell>
                    {task.reviewEnabled && (
                      <>
                        <TableCell>{p.reviewer || '—'}</TableCell>
                        <TableCell>{Math.round((p.reviewProgress ?? 0) * 100)}%</TableCell>
                        <TableCell>{Math.round((p.passRate ?? 0) * 100)}%</TableCell>
                        <TableCell>
                          {t(`tgcAihub.annotations.reviewStatus.${p.reviewStatus ?? 'pending'}`, {
                            defaultValue: p.reviewStatus ?? 'pending',
                          })}
                        </TableCell>
                      </>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </TabsContent>

        {/* 审核 */}
        {task.reviewEnabled && (
          <TabsContent value="review" className="flex flex-col gap-3 pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={reviewerOf || 'all'}
                onValueChange={(v) => {
                  const val = v === 'all' ? '' : v;
                  setReviewerOf(val);
                  void loadRecords(val);
                }}
              >
                <SelectTrigger className="h-8 w-56" data-testid="annotation-review-annotator">
                  <SelectValue placeholder={t('tgcAihub.annotations.review.pickAnnotator')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('tgcAihub.annotations.review.all')}</SelectItem>
                  {assignees.map((a) => (
                    <SelectItem key={a.userId} value={a.userId}>
                      {a.userId}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void loadRecords(reviewerOf || undefined)}
                data-testid="annotation-review-load"
              >
                {t('tgcAihub.annotations.review.load')}
              </Button>
            </div>

            {records.length === 0 && (
              <p className="text-sm text-text-secondary">{t('tgcAihub.annotations.review.empty')}</p>
            )}

            {records.length > 0 && (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-16">#</TableHead>
                    <TableHead>{t('tgcAihub.annotations.review.prompt')}</TableHead>
                    <TableHead>{t('tgcAihub.annotations.review.answer')}</TableHead>
                    <TableHead className="w-20">{t('tgcAihub.annotations.review.round')}</TableHead>
                    <TableHead className="w-24">{t('tgcAihub.annotations.col.status')}</TableHead>
                    <TableHead className="w-40">{t('tgcAihub.annotations.col.actions')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {records.map((r) => (
                    <TableRow key={r.id} data-testid={`annotation-review-row-${r.id}`}>
                      <TableCell>{r.seq}</TableCell>
                      <TableCell className="max-w-[16rem] truncate" title={r.contentPrompt ?? ''}>
                        {r.contentPrompt || '—'}
                      </TableCell>
                      <TableCell className="max-w-[24rem] truncate" title={r.payload ?? ''}>
                        {r.payload || '—'}
                      </TableCell>
                      <TableCell>{r.round}</TableCell>
                      <TableCell>{r.status}</TableCell>
                      <TableCell>
                        <div className="flex gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={busy || !canWrite || r.status === 'approved'}
                            onClick={() =>
                              void run(
                                () => reviewAnnotationRecord(r.id, 'approved'),
                                t('tgcAihub.annotations.review.approved'),
                              ).then(() => loadRecords(reviewerOf || undefined))
                            }
                          >
                            {t('tgcAihub.annotations.review.approve')}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={busy || !canWrite}
                            onClick={() => {
                              const comment = window.prompt(
                                t('tgcAihub.annotations.review.rejectReason'),
                              );
                              if (comment == null) return;
                              void run(
                                () => reviewAnnotationRecord(r.id, 'rejected', comment),
                                t('tgcAihub.annotations.review.rejected'),
                              ).then(() => loadRecords(reviewerOf || undefined));
                            }}
                          >
                            {t('tgcAihub.annotations.review.reject')}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}

            {records.length > 1 && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy || !canWrite}
                onClick={() =>
                  void run(
                    () => reviewAnnotationBatch(records.map((r) => r.id), 'approved'),
                    t('tgcAihub.annotations.review.batchApproved'),
                  ).then(() => loadRecords(reviewerOf || undefined))
                }
                data-testid="annotation-review-batch-approve"
              >
                {t('tgcAihub.annotations.review.batchApprove')}
              </Button>
            )}
          </TabsContent>
        )}

        {/* 设置 */}
        <TabsContent value="settings" className="flex flex-col gap-3 pt-3">
          <label className="flex flex-col gap-1 text-sm">
            <span>{t('tgcAihub.annotations.settings.title')}</span>
            <Input
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              data-testid="annotation-settings-title"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span>{t('tgcAihub.annotations.settings.instruction')}</span>
            <Textarea
              value={editInstruction}
              onChange={(e) => setEditInstruction(e.target.value)}
              rows={3}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span>{t('tgcAihub.annotations.settings.deadline')}</span>
            <Input
              type="date"
              value={editDeadline}
              onChange={(e) => setEditDeadline(e.target.value)}
              data-testid="annotation-settings-deadline"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={busy || !canWrite}
              onClick={() =>
                void run(
                  () =>
                    updateAnnotationTask(taskId, {
                      title: editTitle,
                      instruction: editInstruction,
                      deadlineAt: editDeadline || undefined,
                    }),
                  t('tgcAihub.annotations.settings.saved'),
                )
              }
              data-testid="annotation-settings-save"
            >
              {t('tgcAihub.annotations.settings.save')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={busy || !canWrite}
              onClick={() => {
                if (window.confirm(t('tgcAihub.annotations.settings.stopConfirm'))) {
                  void run(() => stopAnnotationTask(taskId), t('tgcAihub.annotations.settings.stopped'));
                }
              }}
              data-testid="annotation-settings-stop"
            >
              {t('tgcAihub.annotations.settings.stop')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => {
                if (window.confirm(t('tgcAihub.annotations.settings.deleteConfirm'))) {
                  void deleteAnnotationTask(taskId)
                    .then(() => navigate('..'))
                    .catch((e) => setError((e as Error).message || String(e)));
                }
              }}
              data-testid="annotation-settings-delete"
            >
              {t('tgcAihub.annotations.settings.delete')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() =>
                void downloadAnnotationExport(taskId, 'jsonl').catch((e) =>
                  setError((e as Error).message || String(e)),
                )
              }
              data-testid="annotation-export-jsonl"
            >
              {t('tgcAihub.annotations.settings.exportJsonl')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() =>
                void downloadAnnotationExport(taskId, 'csv').catch((e) =>
                  setError((e as Error).message || String(e)),
                )
              }
              data-testid="annotation-export-csv"
            >
              {t('tgcAihub.annotations.settings.exportCsv')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy || !canWrite}
              onClick={() => {
                if (window.confirm(t('tgcAihub.annotations.settings.finishConfirm'))) {
                  void finishMyAnnotations(taskId).then((r) =>
                    setInfo(t('tgcAihub.annotations.settings.finished', { count: r.submitted })),
                  );
                }
              }}
            >
              {t('tgcAihub.annotations.settings.finishMine')}
            </Button>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
