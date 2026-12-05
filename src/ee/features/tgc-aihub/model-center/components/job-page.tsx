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

import {
  listTgcTasks,
  operateTgcTask,
  parseRowCapabilities,
} from '../../tasks/api';
import { JobCreateDialog } from './job-create-dialog';
import { JobDetailSheet } from './job-detail-sheet';
import { JobFilters } from './job-filters';
import { ModelCenterPageFrame } from './page-frame';
import { ModelCenterSectionState } from './section-state';
import { ModelCenterStatusBadge } from './status-badge';
import { toModelTask } from '../job-utils';
import { modelCenterKeys } from '../query-keys';
import { useModelCenterPermissions } from '../use-permissions';

export function ModelJobPage({
  kind,
}: {
  kind: 'fineTuning' | 'evaluation';
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { permissions } = useModelCenterPermissions();
  const [keyword, setKeyword] = useState('');
  const [status, setStatus] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedTaskUid, setSelectedTaskUid] = useState<string | null>(null);

  const query = useQuery({
    queryKey: modelCenterKeys.jobs(kind, { keyword, status }),
    queryFn: () =>
      listTgcTasks({
        domain: 'training',
        bizType: kind === 'fineTuning' ? 'finetune' : 'evaluation',
        keyword,
        status,
        limit: 50,
      }),
    retry: false,
    refetchInterval: (query) =>
      query.state.data?.items.some((task) =>
        ['queued', 'running', 'paused'].includes(task.status),
      )
        ? 15_000
        : false,
  });
  const stopMutation = useMutation({
    mutationFn: (taskUid: string) => operateTgcTask(taskUid, 'cancel'),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: modelCenterKeys.jobLists(kind),
      });
    },
  });
  const tasks = useMemo(
    () => (query.data?.items ?? []).map(toModelTask),
    [query.data?.items],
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
            <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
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
                <TableHead className="w-40">{t('tgcAihub.modelCenter.jobs.source')}</TableHead>
                <TableHead className="w-28">{t('tgcAihub.modelCenter.jobs.status')}</TableHead>
                <TableHead className="w-28">{t('tgcAihub.modelCenter.jobs.progress')}</TableHead>
                <TableHead className="w-48">{t('tgcAihub.modelCenter.jobs.createdAt')}</TableHead>
                <TableHead className="w-24">
                  {t('tgcAihub.modelCenter.jobs.actions')}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tasks.map((task) => (
                <TableRow key={task.id}>
                  <TableCell className="max-w-lg truncate" title={task.title}>
                    {task.title}
                  </TableCell>
                  <TableCell className="truncate">{task.source || '-'}</TableCell>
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
                      {parseRowCapabilities(
                        query.data?.items.find((item) => item.taskUid === task.id) ??
                          {},
                      ).cancel ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-state-error"
                          disabled={stopMutation.isPending}
                          onClick={() => {
                            if (
                              window.confirm(
                                t('tgcAihub.modelCenter.jobs.cancelConfirm', {
                                  name: task.title,
                                }),
                              )
                            ) {
                              stopMutation.mutate(task.id);
                            }
                          }}
                        >
                          {t('tgcAihub.modelCenter.jobs.cancel')}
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
        onOpenChange={setCreateOpen}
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
