/**
 * 标注任务详情（/aihub/dev/annotations/qa/:id）。
 *
 * 三个页签：分配 / 进度 / 设置（管理员或创建者）。
 * 权限由后端判定；前端只按返回的 403/409 提示，不自行推断角色。
 */
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { confirmDialog } from '@/components/ui/confirm-dialog';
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
  listAidevopsTeamMembers,
  listAidevopsTeams,
} from '../datasets/aidevops-api';
import {
  AnnotationApiError,
  assignAnnotationTask,
  cancelAnnotationAssignment,
  closeAnnotationAssignment,
  deleteAnnotationTask,
  downloadAnnotationExport,
  getAnnotationProgress,
  getAnnotationTask,
  stopAnnotationTask,
  updateAnnotationTask,
  type AnnotationAssignment,
  type AnnotationProgress,
  type AnnotationTask,
} from './api';
import { AnnotationReviewPanel } from './components/review-panel';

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
  const [rows, setRows] = useState<AssignRow[]>([
    { userId: '', quota: 0, reviewerId: '' },
  ]);
  const [teamId, setTeamId] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  // 设置页签字段
  const [editTitle, setEditTitle] = useState('');
  const [editInstruction, setEditInstruction] = useState('');
  const [editDeadline, setEditDeadline] = useState('');
  const teams = useQuery({
    queryKey: ['aidevops-teams'],
    queryFn: listAidevopsTeams,
  });
  const teamMembers = useQuery({
    queryKey: ['aidevops-team-members', teamId],
    queryFn: () => listAidevopsTeamMembers(Number(teamId)),
    enabled: Boolean(teamId),
  });

  const load = useCallback(async () => {
    if (!Number.isFinite(taskId) || taskId <= 0) {
      setError(t('data.annotations.detail.invalidId'));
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
      }
    } catch (e) {
      setError((e as AnnotationApiError).message || String(e));
    }
  }, [taskId, t]);

  useEffect(() => {
    void load();
  }, [load]);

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

  const totalQuota = useMemo(
    () => rows.reduce((s, r) => s + (Number(r.quota) || 0), 0),
    [rows],
  );

  if (!task) {
    return (
      <div className="p-6" data-testid="annotation-detail-loading">
        {error ? (
          <div className="rounded-md border border-state-error/40 bg-state-error/5 px-3 py-2 text-sm text-state-error">
            {error}
          </div>
        ) : (
          <p className="text-sm text-text-secondary">
            {t('data.annotations.loading')}
          </p>
        )}
      </div>
    );
  }

  const canWrite = task.status !== 'stopped' && task.status !== 'completed';

  return (
    <div
      className="flex flex-col gap-4 p-4 md:p-6"
      data-testid="annotation-detail"
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-medium">{task.title}</h2>
            <span
              className={cn(
                'rounded-md px-1.5 py-0.5 text-xs',
                STATUS_BADGE[task.status] ?? STATUS_BADGE.draft,
              )}
            >
              {t(`data.annotations.status.${task.status}`, {
                defaultValue: task.status,
              })}
            </span>
            {task.reviewEnabled && (
              <Badge variant="outline">
                {t('data.annotations.detail.reviewOn')}
              </Badge>
            )}
          </div>
          <p className="text-sm text-text-secondary">
            {t('data.annotations.detail.meta', {
              dataset: task.datasetId,
              mode: task.mode,
              count: task.itemCount,
            })}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('annotate')}
          >
            {t('data.annotations.detail.annotate')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() =>
              void run(
                () => downloadAnnotationExport(taskId, 'jsonl'),
                t('data.annotations.settings.exportJsonl'),
              )
            }
          >
            {t('data.annotations.settings.exportJsonl')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() =>
              void run(
                () => downloadAnnotationExport(taskId, 'csv'),
                t('data.annotations.settings.exportCsv'),
              )
            }
          >
            {t('data.annotations.settings.exportCsv')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void load()}
            data-testid="annotation-detail-refresh"
          >
            {t('data.annotations.refresh')}
          </Button>
        </div>
      </header>

      {error && (
        <div
          className="rounded-md border border-state-error/40 bg-state-error/5 px-3 py-2 text-sm text-state-error"
          data-testid="annotation-detail-error"
        >
          {error}
        </div>
      )}
      {info && (
        <div
          className="rounded-md border border-state-success/40 bg-state-success/5 px-3 py-2 text-sm text-state-success"
          data-testid="annotation-detail-info"
        >
          {info}
        </div>
      )}

      <Tabs defaultValue="assign">
        <TabsList>
          <TabsTrigger value="assign">
            {t('data.annotations.tab.assign')}
          </TabsTrigger>
          <TabsTrigger value="progress">
            {t('data.annotations.tab.progress')}
          </TabsTrigger>
          {task.reviewEnabled && (
            <TabsTrigger value="review">
              {t('data.annotations.tab.review')}
            </TabsTrigger>
          )}
          <TabsTrigger value="settings">
            {t('data.annotations.tab.settings')}
          </TabsTrigger>
        </TabsList>

        {/* 分配 */}
        <TabsContent value="assign" className="flex flex-col gap-3 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-text-secondary">
              {t('data.annotations.assign.team')}
            </span>
            <Select
              value={teamId || 'none'}
              onValueChange={(value) =>
                setTeamId(value === 'none' ? '' : value)
              }
            >
              <SelectTrigger className="w-56">
                <SelectValue
                  placeholder={t('data.annotations.assign.teamPlaceholder')}
                />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">
                  {t('data.annotations.assign.teamPlaceholder')}
                </SelectItem>
                {(teams.data ?? []).map((team) => (
                  <SelectItem key={team.id} value={String(team.id)}>
                    {team.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            {rows.map((r, idx) => (
              <div
                key={idx}
                className="flex flex-wrap items-center gap-2"
                data-testid={`annotation-assign-row-${idx}`}
              >
                {(teamMembers.data ?? []).length > 0 ? (
                  <Select
                    value={r.userId || 'none'}
                    onValueChange={(value) =>
                      setRows((prev) =>
                        prev.map((x, i) =>
                          i === idx
                            ? { ...x, userId: value === 'none' ? '' : value }
                            : x,
                        ),
                      )
                    }
                  >
                    <SelectTrigger className="w-56">
                      <SelectValue
                        placeholder={t(
                          'data.annotations.assign.userPlaceholder',
                        )}
                      />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">
                        {t('data.annotations.assign.userPlaceholder')}
                      </SelectItem>
                      {(teamMembers.data ?? []).map((member) => (
                        <SelectItem key={member.userId} value={member.userId}>
                          {member.username || member.userId}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    className="w-56"
                    placeholder={t('data.annotations.assign.userPlaceholder')}
                    value={r.userId}
                    onChange={(e) =>
                      setRows((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, userId: e.target.value } : x,
                        ),
                      )
                    }
                  />
                )}
                <Input
                  className="w-24"
                  type="number"
                  min={1}
                  placeholder={t('data.annotations.assign.quota')}
                  value={r.quota || ''}
                  onChange={(e) =>
                    setRows((prev) =>
                      prev.map((x, i) =>
                        i === idx ? { ...x, quota: Number(e.target.value) } : x,
                      ),
                    )
                  }
                />
                {task.reviewEnabled &&
                  ((teamMembers.data ?? []).length > 0 ? (
                    <Select
                      value={r.reviewerId || 'none'}
                      onValueChange={(value) =>
                        setRows((prev) =>
                          prev.map((x, i) =>
                            i === idx
                              ? {
                                  ...x,
                                  reviewerId: value === 'none' ? '' : value,
                                }
                              : x,
                          ),
                        )
                      }
                    >
                      <SelectTrigger className="w-56">
                        <SelectValue
                          placeholder={t(
                            'data.annotations.assign.reviewerPlaceholder',
                          )}
                        />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">
                          {t('data.annotations.assign.reviewerPlaceholder')}
                        </SelectItem>
                        {(teamMembers.data ?? []).map((member) => (
                          <SelectItem key={member.userId} value={member.userId}>
                            {member.username || member.userId}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      className="w-56"
                      placeholder={t(
                        'data.annotations.assign.reviewerPlaceholder',
                      )}
                      value={r.reviewerId}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((x, i) =>
                            i === idx
                              ? { ...x, reviewerId: e.target.value }
                              : x,
                          ),
                        )
                      }
                    />
                  ))}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setRows((prev) => prev.filter((_, i) => i !== idx))
                  }
                >
                  {t('data.annotations.assign.remove')}
                </Button>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setRows((prev) => [
                  ...prev,
                  { userId: '', quota: 0, reviewerId: '' },
                ])
              }
            >
              {t('data.annotations.assign.add')}
            </Button>
            <span className="text-text-secondary">
              {t('data.annotations.assign.quotaSum', {
                sum: totalQuota,
                total: task.itemCount,
              })}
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
                          reviewerId: task.reviewEnabled
                            ? r.reviewerId.trim()
                            : undefined,
                        })),
                    ),
                  t('data.annotations.assign.saved'),
                )
              }
              data-testid="annotation-assign-save"
            >
              {t('data.annotations.assign.save')}
            </Button>
          </div>

          {assignees.length > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('data.annotations.assign.user')}</TableHead>
                  <TableHead className="w-20">
                    {t('data.annotations.assign.quota')}
                  </TableHead>
                  <TableHead className="w-40">
                    {t('data.annotations.assign.reviewer')}
                  </TableHead>
                  <TableHead className="w-24">
                    {t('data.annotations.col.status')}
                  </TableHead>
                  <TableHead className="w-40">
                    {t('data.annotations.col.actions')}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {assignees.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell>{a.userId}</TableCell>
                    <TableCell>{a.quota}</TableCell>
                    <TableCell>{a.reviewerId || '—'}</TableCell>
                    <TableCell>
                      {t(`data.annotations.assignment.${a.status}`, {
                        defaultValue: a.status,
                      })}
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
                              t('data.annotations.assign.closed'),
                            )
                          }
                        >
                          {t('data.annotations.assign.close')}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={busy || !canWrite}
                          onClick={() =>
                            void run(
                              () =>
                                cancelAnnotationAssignment(taskId, a.userId),
                              t('data.annotations.assign.canceled'),
                            )
                          }
                        >
                          {t('data.annotations.assign.cancel')}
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
            <p
              className="text-sm text-text-secondary"
              data-testid="annotation-progress-summary"
            >
              {t('data.annotations.progress.summary', {
                done: progress.completedItems,
                total: progress.itemCount,
                pct: Math.round((progress.totalProgress ?? 0) * 100),
              })}
            </p>
          )}
          {progress && progress.assignees.length === 0 && (
            <p className="text-sm text-text-secondary">
              {t('data.annotations.progress.empty')}
            </p>
          )}
          {progress && progress.assignees.length > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('data.annotations.progress.user')}</TableHead>
                  <TableHead className="w-24">
                    {t('data.annotations.progress.submitted')}
                  </TableHead>
                  <TableHead className="w-20">
                    {t('data.annotations.progress.quota')}
                  </TableHead>
                  <TableHead className="w-24">
                    {t('data.annotations.progress.progress')}
                  </TableHead>
                  {task.reviewEnabled && (
                    <>
                      <TableHead className="w-40">
                        {t('data.annotations.progress.reviewer')}
                      </TableHead>
                      <TableHead className="w-28">
                        {t('data.annotations.progress.reviewProgress')}
                      </TableHead>
                      <TableHead className="w-28">
                        {t('data.annotations.progress.passRate')}
                      </TableHead>
                      <TableHead className="w-28">
                        {t('data.annotations.progress.reviewStatus')}
                      </TableHead>
                    </>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {progress.assignees.map((p) => (
                  <TableRow
                    key={p.userId}
                    data-testid={`annotation-progress-${p.userId}`}
                  >
                    <TableCell>{p.userId}</TableCell>
                    <TableCell>{p.submitted}</TableCell>
                    <TableCell>{p.quota}</TableCell>
                    <TableCell>
                      {Math.round((p.progress ?? 0) * 100)}%
                    </TableCell>
                    {task.reviewEnabled && (
                      <>
                        <TableCell>{p.reviewer || '—'}</TableCell>
                        <TableCell>
                          {Math.round((p.reviewProgress ?? 0) * 100)}%
                        </TableCell>
                        <TableCell>
                          {Math.round((p.passRate ?? 0) * 100)}%
                        </TableCell>
                        <TableCell>
                          {t(
                            `data.annotations.reviewStatus.${p.reviewStatus ?? 'pending'}`,
                            {
                              defaultValue: p.reviewStatus ?? 'pending',
                            },
                          )}
                        </TableCell>
                      </>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </TabsContent>

        {task.reviewEnabled && (
          <TabsContent value="review">
            <AnnotationReviewPanel taskId={taskId} />
          </TabsContent>
        )}

        {/* 设置 */}
        <TabsContent value="settings" className="flex flex-col gap-3 pt-3">
          <label className="flex flex-col gap-1 text-sm">
            <span>{t('data.annotations.settings.title')}</span>
            <Input
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              data-testid="annotation-settings-title"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span>{t('data.annotations.settings.instruction')}</span>
            <Textarea
              value={editInstruction}
              onChange={(e) => setEditInstruction(e.target.value)}
              rows={3}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span>{t('data.annotations.settings.deadline')}</span>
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
                  t('data.annotations.settings.saved'),
                )
              }
              data-testid="annotation-settings-save"
            >
              {t('data.annotations.settings.save')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={busy || !canWrite}
              onClick={async () => {
                const ok = await confirmDialog({
                  title: t('data.annotations.settings.stopConfirm'),
                });
                if (!ok) return;
                void run(
                  () => stopAnnotationTask(taskId),
                  t('data.annotations.settings.stopped'),
                );
              }}
              data-testid="annotation-settings-stop"
            >
              {t('data.annotations.settings.stop')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={async () => {
                const ok = await confirmDialog({
                  title: t('data.annotations.settings.deleteConfirm'),
                  okClassName:
                    'bg-state-error text-white hover:bg-state-error hover:text-white',
                });
                if (!ok) return;
                void deleteAnnotationTask(taskId)
                  .then(() => navigate('..'))
                  .catch((e) => setError((e as Error).message || String(e)));
              }}
              data-testid="annotation-settings-delete"
            >
              {t('data.annotations.settings.delete')}
            </Button>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
