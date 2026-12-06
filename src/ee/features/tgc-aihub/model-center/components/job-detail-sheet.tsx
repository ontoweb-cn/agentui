import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import {
  getTgcTaskEvents,
  operateTgcTask,
  refreshTgcTask,
} from '../../tasks/api';
import { normalizeTaskStatus } from '../job-utils';
import { modelCenterKeys } from '../query-keys';
import { ModelCenterSectionState } from './section-state';
import { ModelCenterStatusBadge } from './status-badge';

export function JobDetailSheet({
  taskUid,
  open,
  kind,
  canOperate,
  onOpenChange,
}: {
  taskUid: string | null;
  open: boolean;
  kind: 'fineTuning' | 'evaluation';
  canOperate: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const detailQuery = useQuery({
    queryKey: modelCenterKeys.jobDetail(taskUid),
    queryFn: () => refreshTgcTask(taskUid!),
    enabled: open && Boolean(taskUid),
    retry: false,
    refetchInterval: (query) =>
      ['queued', 'running', 'paused'].includes(
        String(query.state.data?.task.status ?? ''),
      )
        ? 10_000
        : false,
  });
  const eventsQuery = useQuery({
    queryKey: modelCenterKeys.jobEvents(taskUid),
    queryFn: () => getTgcTaskEvents(taskUid!),
    enabled: open && Boolean(taskUid),
    retry: false,
  });
  const cancelMutation = useMutation({
    mutationFn: () => operateTgcTask(taskUid!, 'cancel'),
    onSuccess: async () => {
      await Promise.all([
        detailQuery.refetch(),
        eventsQuery.refetch(),
        queryClient.invalidateQueries({
          queryKey: modelCenterKeys.jobLists(kind),
        }),
      ]);
    },
  });
  const task = detailQuery.data?.task;
  const extra = detailQuery.data?.extra ?? {};
  const outputs = typeof extra.outputs === 'string' ? extra.outputs : null;
  const portalVersion =
    typeof extra.portalVersion === 'string' ? extra.portalVersion : null;
  const portalDescription =
    typeof extra.portalDescription === 'string'
      ? extra.portalDescription
      : null;
  const metricsRef =
    extra.metricsRef && typeof extra.metricsRef === 'object'
      ? (extra.metricsRef as Record<string, unknown>)
      : null;
  const relatedTasks = Array.isArray(extra.tasks) ? extra.tasks : [];
  const outputLocation = outputs ?? task?.resultRef ?? null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-[min(720px,96vw)] max-w-none overflow-y-auto">
        <SheetHeader>
          <div className="flex flex-wrap items-center gap-2 pr-8">
            <SheetTitle className="min-w-0 break-words">
              {task?.title || t('tgcAihub.modelCenter.jobs.detail')}
            </SheetTitle>
            {task ? (
              <ModelCenterStatusBadge
                status={normalizeTaskStatus(task.status)}
              />
            ) : null}
          </div>
          <SheetDescription>
            {task?.bizType} · {taskUid}
          </SheetDescription>
        </SheetHeader>

        {detailQuery.isLoading ? (
          <ModelCenterSectionState
            kind="loading"
            title={t('tgcAihub.modelCenter.common.loading')}
          />
        ) : detailQuery.isError ? (
          <ModelCenterSectionState
            kind="error"
            title={t('tgcAihub.modelCenter.jobs.detailLoadFailed')}
            description={(detailQuery.error as Error).message}
          />
        ) : task ? (
          <div className="mt-5 space-y-5">
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <Detail label={t('tgcAihub.modelCenter.jobs.progress')}>
                {task.progress != null ? `${task.progress}%` : '-'}
              </Detail>
              <Detail label={t('tgcAihub.modelCenter.jobs.source')}>
                {task.source || '-'}
              </Detail>
              <Detail label={t('tgcAihub.modelCenter.jobs.createdAt')}>
                {task.createdAt || '-'}
              </Detail>
              <Detail label={t('tgcAihub.modelCenter.jobs.owner')}>
                {task.ownerName || task.createdBy || '-'}
              </Detail>
              {portalVersion ? (
                <Detail label={t('tgcAihub.modelCenter.jobs.version')}>
                  {portalVersion}
                </Detail>
              ) : null}
              {portalDescription ? (
                <Detail label={t('tgcAihub.modelCenter.jobs.description')}>
                  {portalDescription}
                </Detail>
              ) : null}
              {detailQuery.data?.dataAsOf ? (
                <Detail label={t('tgcAihub.modelCenter.jobs.dataAsOf')}>
                  {detailQuery.data.dataAsOf}
                </Detail>
              ) : null}
              {task.sourceUrl ? (
                <Detail label={t('tgcAihub.modelCenter.jobs.sourceUrl')}>
                  <a
                    className="text-accent-primary underline underline-offset-2"
                    href={task.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {task.sourceUrl}
                  </a>
                </Detail>
              ) : null}
            </dl>

            {detailQuery.data?.degraded ? (
              <p className="rounded-md border border-state-warning/30 bg-state-warning/5 px-3 py-2 text-sm text-state-warning">
                {t('tgcAihub.modelCenter.jobs.degraded')}
              </p>
            ) : null}

            <div>
              <h3 className="mb-2 text-sm font-medium">
                {t('tgcAihub.modelCenter.jobs.events')}
              </h3>
              {(eventsQuery.data?.items ?? []).length === 0 ? (
                <p className="text-sm text-text-secondary">
                  {t('tgcAihub.modelCenter.jobs.noEvents')}
                </p>
              ) : (
                <ul className="space-y-1 rounded-lg bg-bg-card p-3 text-xs">
                  {(eventsQuery.data?.items ?? []).map((event) => (
                    <li key={event.id} className="flex gap-2">
                      <span className="shrink-0 text-text-secondary">
                        {event.ts}
                      </span>
                      <span className="min-w-0 break-words">
                        <LinkedText text={event.message || event.event} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-lg border border-border-button p-4">
              <h3 className="text-sm font-medium">
                {t('tgcAihub.modelCenter.jobs.results')}
              </h3>
              {outputLocation || metricsRef || relatedTasks.length ? (
                <dl className="mt-2 space-y-2 text-sm">
                  {outputLocation ? (
                    <div>
                      <dt className="text-text-secondary">
                        {t('tgcAihub.modelCenter.jobs.outputPath')}
                      </dt>
                      <dd className="break-all font-mono text-xs text-text-primary">
                        {outputLocation}
                      </dd>
                      <ResultActions value={outputLocation} />
                    </div>
                  ) : null}
                  {metricsRef ? (
                    <div>
                      <dt className="text-text-secondary">
                        {t('tgcAihub.modelCenter.jobs.metricsRef')}
                      </dt>
                      <dd className="break-all font-mono text-xs text-text-primary">
                        {JSON.stringify(metricsRef, null, 2)}
                      </dd>
                    </div>
                  ) : null}
                  {relatedTasks.length ? (
                    <div>
                      <dt className="text-text-secondary">
                        {t('tgcAihub.modelCenter.jobs.taskRefs')}
                      </dt>
                      <dd>
                        <pre className="mt-1 max-h-56 overflow-auto whitespace-pre-wrap break-all rounded-md bg-bg-card p-3 font-mono text-xs text-text-primary">
                          {JSON.stringify(relatedTasks, null, 2)}
                        </pre>
                      </dd>
                    </div>
                  ) : null}
                </dl>
              ) : (
                <p className="mt-1 text-sm text-text-secondary">
                  {kind === 'fineTuning'
                    ? t('tgcAihub.modelCenter.jobs.resultsPending')
                    : t('tgcAihub.modelCenter.jobs.evaluationResultsPending')}
                </p>
              )}
            </div>

            {canOperate ? (
              <div className="flex justify-end">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={
                    cancelMutation.isPending ||
                    detailQuery.data?.capabilities?.cancel !== true
                  }
                  onClick={() => {
                    if (
                      window.confirm(
                        t('tgcAihub.modelCenter.jobs.cancelConfirm', {
                          name: task?.title ?? taskUid,
                        }),
                      )
                    ) {
                      cancelMutation.mutate();
                    }
                  }}
                >
                  {t('tgcAihub.modelCenter.jobs.cancel')}
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function LinkedText({ text }: { text: string }) {
  return (
    <>
      {text.split(/(https?:\/\/[^\s]+)/g).map((part, index) =>
        /^https?:\/\//.test(part) ? (
          <a
            key={`${part}-${index}`}
            className="text-accent-primary underline underline-offset-2"
            href={part}
            target="_blank"
            rel="noreferrer"
          >
            {part}
          </a>
        ) : (
          <span key={`${part}-${index}`}>{part}</span>
        ),
      )}
    </>
  );
}

function Detail({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <dt className="text-text-secondary">{label}</dt>
      <dd className="mt-1 break-words text-text-primary">{children || '-'}</dd>
    </div>
  );
}

function ResultActions({ value }: { value: string }) {
  const { t } = useTranslation();
  const isUrl = /^https?:\/\//i.test(value);
  const isGit = /^(git@|https?:\/\/.+\.git$|ssh:\/\/)/i.test(value);
  const cloneCommand = isGit ? `git clone ${value}` : '';
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {isUrl ? (
        <>
          <Button variant="outline" size="sm" asChild>
            <a href={value} target="_blank" rel="noreferrer">
              {t('tgcAihub.modelCenter.jobs.openResult')}
            </a>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <a href={value} download>
              {t('tgcAihub.modelCenter.jobs.downloadResult')}
            </a>
          </Button>
        </>
      ) : isGit ? (
        <Button
          variant="outline"
          size="sm"
          onClick={() => void navigator.clipboard?.writeText(cloneCommand)}
        >
          {t('tgcAihub.modelCenter.jobs.copyCloneCommand')}
        </Button>
      ) : (
        <Button
          variant="outline"
          size="sm"
          onClick={() => void navigator.clipboard?.writeText(value)}
        >
          {t('tgcAihub.modelCenter.jobs.copyResultPath')}
        </Button>
      )}
    </div>
  );
}
