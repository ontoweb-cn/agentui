import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LucidePlus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import {
  createTgcJob,
  listTgcTasks,
  operateTgcTask,
  parseRowCapabilities,
  type TaskCapabilityKey,
  type TgcJobCreateInput,
} from '../../tasks/api';
import { toModelTask } from '../job-utils';
import { modelCenterKeys } from '../query-keys';
import { useModelCenterPermissions } from '../use-permissions';
import { JobCreateDialog } from './job-create-dialog';
import { JobDetailSheet } from './job-detail-sheet';
import { JobFilters } from './job-filters';
import { JobSourceStatus } from './job-source-status';
import { ModelCenterPageFrame } from './page-frame';
import { ModelCenterSectionState } from './section-state';
import { ModelCenterStatusBadge } from './status-badge';

export function ModelJobPage({ kind }: { kind: 'fineTuning' | 'evaluation' }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { permissions } = useModelCenterPermissions();
  const [keyword, setKeyword] = useState('');
  const [status, setStatus] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedTaskUid, setSelectedTaskUid] = useState<string | null>(null);
  const expectedBizType = kind === 'fineTuning' ? 'finetune' : 'evaluation';

  const query = useQuery({
    queryKey: modelCenterKeys.jobs(kind, { keyword, status }),
    queryFn: () =>
      listTgcTasks({
        domain: 'training',
        bizType: expectedBizType,
        keyword,
        status,
        limit: 50,
      }),
    retry: false,
    refetchInterval: (query) =>
      query.state.data?.items.some(
        (task) =>
          task.bizType === expectedBizType &&
          ['queued', 'running', 'paused'].includes(task.status),
      )
        ? 15_000
        : false,
  });
  const operateMutation = useMutation({
    mutationFn: ({
      taskUid,
      operation,
    }: {
      taskUid: string;
      operation: TaskCapabilityKey;
    }) => operateTgcTask(taskUid, operation),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: modelCenterKeys.jobLists(kind),
      });
    },
  });
  const createMutation = useMutation({
    mutationFn: ({
      payload,
      start,
    }: {
      payload: Omit<TgcJobCreateInput, 'start'>;
      start: boolean;
    }) =>
      createTgcJob({
        ...payload,
        start,
      }),
    onSuccess: async (created) => {
      toast.success(
        t('tgcAihub.modelCenter.jobs.createSuccess', {
          id: created.task_id,
          status: created.status,
        }),
      );
      setCreateOpen(false);
      await queryClient.invalidateQueries({
        queryKey: modelCenterKeys.jobLists(kind),
      });
    },
  });
  const tasks = useMemo(
    () =>
      (query.data?.items ?? [])
        .filter((task) => task.bizType === expectedBizType)
        .map(toModelTask),
    [expectedBizType, query.data?.items],
  );

  return (
    <ModelCenterPageFrame
      title={t(`tgcAihub.modelCenter.${kind}.title`)}
      description={t(`tgcAihub.modelCenter.${kind}.description`)}
      actions={
        permissions.canCreateJobs ? (
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <LucidePlus className="size-4" />
            {t('tgcAihub.modelCenter.jobs.create')}
          </Button>
        ) : undefined
      }
    >
      <JobFilters
        keyword={keyword}
        status={status}
        onKeywordChange={setKeyword}
        onStatusChange={setStatus}
        onClear={() => {
          setKeyword('');
          setStatus('');
        }}
      />

      <JobSourceStatus
        sources={query.data?.sources}
        warnings={query.data?.warnings}
        ownerFilterApplied={query.data?.ownerFilterApplied}
      />

      {query.isLoading ? (
        <ModelCenterSectionState
          kind="loading"
          title={t('tgcAihub.modelCenter.common.loading')}
        />
      ) : query.isError ? (
        <ModelCenterSectionState
          kind="error"
          title={t('tgcAihub.modelCenter.jobs.loadFailed')}
          description={(query.error as Error).message}
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => void query.refetch()}
            >
              {t('tgcAihub.modelCenter.common.retry')}
            </Button>
          }
        />
      ) : tasks.length === 0 ? (
        <ModelCenterSectionState
          kind="empty"
          title={t('tgcAihub.modelCenter.jobs.empty')}
          description={t('tgcAihub.modelCenter.jobs.emptyDescription')}
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border-button">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('tgcAihub.modelCenter.jobs.name')}</TableHead>
                <TableHead className="w-40">
                  {t('tgcAihub.modelCenter.jobs.source')}
                </TableHead>
                <TableHead className="w-36">
                  {t('tgcAihub.modelCenter.jobs.owner')}
                </TableHead>
                <TableHead className="w-28">
                  {t('tgcAihub.modelCenter.jobs.status')}
                </TableHead>
                <TableHead className="w-28">
                  {t('tgcAihub.modelCenter.jobs.progress')}
                </TableHead>
                <TableHead className="w-48">
                  {t('tgcAihub.modelCenter.jobs.createdAt')}
                </TableHead>
                <TableHead className="w-24">
                  {t('tgcAihub.modelCenter.jobs.actions')}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tasks.map((task) => (
                <TableRow key={task.id}>
                  <TableCell className="max-w-lg">
                    <div className="truncate" title={task.title}>
                      {task.title}
                    </div>
                    {task.description ? (
                      <div className="mt-1 line-clamp-1 text-xs text-text-secondary">
                        {task.description}
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell className="truncate">
                    {task.source || '-'}
                  </TableCell>
                  <TableCell className="truncate">
                    {task.createdBy || '-'}
                  </TableCell>
                  <TableCell>
                    <ModelCenterStatusBadge status={task.status} />
                  </TableCell>
                  <TableCell>
                    {task.progress != null ? `${task.progress}%` : '-'}
                  </TableCell>
                  <TableCell>{task.createdAt || '-'}</TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedTaskUid(task.id)}
                      >
                        {t('tgcAihub.modelCenter.jobs.details')}
                      </Button>
                      {permissions.canOperateJobs &&
                      parseRowCapabilities(
                        query.data?.items.find(
                          (item) => item.taskUid === task.id,
                        ) ?? {},
                      ).cancel ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-state-error"
                          disabled={operateMutation.isPending}
                          onClick={() => {
                            if (
                              window.confirm(
                                t('tgcAihub.modelCenter.jobs.cancelConfirm', {
                                  name: task.title,
                                }),
                              )
                            ) {
                              operateMutation.mutate({
                                taskUid: task.id,
                                operation: 'cancel',
                              });
                            }
                          }}
                        >
                          {t('tgcAihub.modelCenter.jobs.cancel')}
                        </Button>
                      ) : null}
                      {permissions.canOperateJobs &&
                      parseRowCapabilities(
                        query.data?.items.find(
                          (item) => item.taskUid === task.id,
                        ) ?? {},
                      ).start ? (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={operateMutation.isPending}
                          onClick={() =>
                            operateMutation.mutate({
                              taskUid: task.id,
                              operation: 'start',
                            })
                          }
                        >
                          {t('tgcAihub.modelCenter.jobs.start')}
                        </Button>
                      ) : null}
                      {permissions.canOperateJobs &&
                      parseRowCapabilities(
                        query.data?.items.find(
                          (item) => item.taskUid === task.id,
                        ) ?? {},
                      ).delete ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-state-error"
                          disabled={operateMutation.isPending}
                          onClick={() => {
                            if (
                              window.confirm(
                                t('tgcAihub.modelCenter.jobs.deleteConfirm', {
                                  name: task.title,
                                }),
                              )
                            ) {
                              operateMutation.mutate({
                                taskUid: task.id,
                                operation: 'delete',
                              });
                            }
                          }}
                        >
                          {t('tgcAihub.modelCenter.common.delete')}
                        </Button>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <JobCreateDialog
        kind={kind}
        open={createOpen}
        busy={createMutation.isPending}
        onOpenChange={setCreateOpen}
        onSubmit={async (payload, start) => {
          await createMutation.mutateAsync({ payload, start });
        }}
      />
      <JobDetailSheet
        taskUid={selectedTaskUid}
        kind={kind}
        open={Boolean(selectedTaskUid)}
        canOperate={permissions.canOperateJobs}
        onOpenChange={(open) => {
          if (!open) setSelectedTaskUid(null);
        }}
      />
    </ModelCenterPageFrame>
  );
}
