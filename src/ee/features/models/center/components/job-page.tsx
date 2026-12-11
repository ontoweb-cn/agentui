import { Button } from '@/components/ui/button';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  listTgcTasks,
  operateTgcTask,
  parseRowCapabilities,
  type TaskCapabilityKey,
} from '@/ee/features/tasks/api';
import { toModelTask } from '../job-utils';
import { modelCenterKeys } from '../query-keys';
import { useModelCenterPermissions } from '../use-permissions';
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
  const tasks = useMemo(
    () =>
      (query.data?.items ?? [])
        .filter((task) => task.bizType === expectedBizType)
        .map(toModelTask),
    [expectedBizType, query.data?.items],
  );

  return (
    <ModelCenterPageFrame
      title={t(`models.center.${kind}.title`)}
      description={t(`models.center.${kind}.description`)}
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
          title={t('models.center.common.loading')}
        />
      ) : query.isError ? (
        <ModelCenterSectionState
          kind="error"
          title={t('models.center.jobs.loadFailed')}
          description={(query.error as Error).message}
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => void query.refetch()}
            >
              {t('models.center.common.retry')}
            </Button>
          }
        />
      ) : tasks.length === 0 ? (
        <ModelCenterSectionState
          kind="empty"
          title={t('models.center.jobs.empty')}
          description={t('models.center.jobs.emptyDescription')}
        />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border-button">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('models.center.jobs.name')}</TableHead>
                <TableHead className="w-40">
                  {t('models.center.jobs.source')}
                </TableHead>
                <TableHead className="w-36">
                  {t('models.center.jobs.owner')}
                </TableHead>
                <TableHead className="w-28">
                  {t('models.center.jobs.status')}
                </TableHead>
                <TableHead className="w-28">
                  {t('models.center.jobs.progress')}
                </TableHead>
                <TableHead className="w-48">
                  {t('models.center.jobs.createdAt')}
                </TableHead>
                <TableHead className="w-24">
                  {t('models.center.jobs.actions')}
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
                        {t('models.center.jobs.details')}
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
                          onClick={async () => {
                            const ok = await confirmDialog({
                              title: t('models.center.jobs.cancelConfirm', {
                                name: task.title,
                              }),
                              okClassName:
                                'bg-state-error text-white hover:bg-state-error hover:text-white',
                            });
                            if (!ok) return;
                            operateMutation.mutate({
                              taskUid: task.id,
                              operation: 'cancel',
                            });
                          }}
                        >
                          {t('models.center.jobs.cancel')}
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
