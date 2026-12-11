import { Button } from '@/components/ui/button';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LucidePlus, LucideRefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  createModel,
  deleteModel,
  listMyModels,
  type CreateModelPayload,
} from '../api';
import { modelCenterKeys } from '../query-keys';
import type { ModelRecord } from '../types';
import { useModelCenterPermissions } from '../use-permissions';
import { CreateModelDialog } from './create-model-dialog';
import { ModelCard } from './model-card';
import { ModelDetailSheet } from './model-detail-sheet';
import { ModelFilters } from './model-filters';
import { ModelPlaygroundSheet } from './model-playground-sheet';
import { ModelCenterSectionState } from './section-state';

export function PlatformModelPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { features, isLoading: featuresLoading } = useFeatureFlags();
  const { permissions, principalId } = useModelCenterPermissions();
  const [keyword, setKeyword] = useState('');
  const [status, setStatus] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<ModelRecord | null>(null);
  const [playgroundModel, setPlaygroundModel] = useState<ModelRecord | null>(
    null,
  );

  const modelsQuery = useQuery({
    queryKey: modelCenterKeys.myModels({ keyword, status, tags, page }),
    queryFn: () => listMyModels({ keyword, status, tags, page }),
    enabled: features?.aistack === true,
    retry: false,
  });

  const availableTags = useMemo(
    () =>
      [
        ...new Set(
          (modelsQuery.data?.items ?? []).flatMap((model) => model.tags ?? []),
        ),
      ]
        .sort()
        .slice(0, 20),
    [modelsQuery.data],
  );

  const createMutation = useMutation({
    mutationFn: (payload: CreateModelPayload) => createModel(payload),
    onSuccess: async () => {
      setCreateOpen(false);
      await queryClient.invalidateQueries({
        queryKey: modelCenterKeys.myModels({}),
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (model: ModelRecord) => deleteModel(model.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: modelCenterKeys.myModels({}),
      });
    },
  });

  if (featuresLoading) {
    return (
      <ModelCenterSectionState
        kind="loading"
        title={t('models.center.common.loading')}
      />
    );
  }

  if (features?.aistack !== true) {
    return (
      <ModelCenterSectionState
        kind="disabled"
        title={t('models.center.featureDisabled.aistackTitle')}
        description={t('models.center.featureDisabled.aistackDescription')}
      />
    );
  }

  const items = modelsQuery.data?.items ?? [];
  const inferenceOnly = modelsQuery.data?.readOnly === true;
  const canManageModels = permissions.canManageModels && !inferenceOnly;
  // 归属判定 fail-closed：解析不到 principalId 时不再走「拥有者」路径。
  const canManageModel = (model: ModelRecord) =>
    canManageModels &&
    !model.readOnly &&
    Boolean(principalId) &&
    (!model.ownerPrincipalId || principalId === model.ownerPrincipalId);
  return (
    <div className="space-y-4">
      {inferenceOnly ? (
        <div className="rounded-lg border border-state-warning/30 bg-state-warning/5 px-3 py-2 text-sm text-state-warning">
          {t('models.center.management.inferenceOnly')}
        </div>
      ) : !permissions.canManageModels ? (
        <div className="rounded-lg border border-border-button bg-bg-card px-3 py-2 text-sm text-text-secondary">
          {t('models.center.permissions.readOnly')}
        </div>
      ) : null}
      {permissions.canManageModels ? (
        <div className="flex justify-end">
          <Button
            size="sm"
            disabled={inferenceOnly}
            onClick={() => setCreateOpen(true)}
            data-testid="create-model-open"
          >
            <LucidePlus className="size-4" />
            {t('models.center.myModels.create')}
          </Button>
        </div>
      ) : null}
      <ModelFilters
        keyword={keyword}
        status={status}
        tags={tags}
        availableTags={availableTags}
        onKeywordChange={(value) => {
          setKeyword(value);
          setPage(1);
        }}
        onStatusChange={(value) => {
          setStatus(value);
          setPage(1);
        }}
        onTagToggle={(tag) => {
          setTags((current) =>
            current.includes(tag)
              ? current.filter((item) => item !== tag)
              : [...current, tag],
          );
          setPage(1);
        }}
        onClear={() => {
          setKeyword('');
          setStatus('');
          setTags([]);
          setPage(1);
        }}
      />

      {modelsQuery.isLoading ? (
        <ModelCenterSectionState
          kind="loading"
          title={t('models.center.common.loading')}
        />
      ) : modelsQuery.isError ? (
        <ModelCenterSectionState
          kind="error"
          title={t('models.center.myModels.loadFailed')}
          description={(modelsQuery.error as Error).message}
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => void modelsQuery.refetch()}
            >
              <LucideRefreshCw className="size-4" />
              {t('models.center.common.retry')}
            </Button>
          }
        />
      ) : items.length === 0 ? (
        <ModelCenterSectionState
          kind="empty"
          title={t('models.center.myModels.empty')}
          description={t('models.center.myModels.emptyDescription')}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((model) => (
            <ModelCard
              key={model.id}
              model={model}
              onOpen={setSelected}
              onTry={
                permissions.canUsePlayground && model.status === 'online'
                  ? setPlaygroundModel
                  : undefined
              }
              onDelete={
                !canManageModel(model)
                  ? undefined
                  : async (item) => {
                      const ok = await confirmDialog({
                        title: t('models.center.myModels.deleteConfirm', {
                          name: item.name,
                        }),
                        okClassName:
                          'bg-state-error text-white hover:bg-state-error hover:text-white',
                      });
                      if (!ok) return;
                      deleteMutation.mutate(item);
                    }
              }
            />
          ))}
        </div>
      )}

      <Pagination
        page={page}
        total={modelsQuery.data?.total ?? 0}
        totalPages={modelsQuery.data?.totalPages ?? page}
        onPage={setPage}
      />

      <CreateModelDialog
        open={createOpen}
        busy={createMutation.isPending}
        onOpenChange={setCreateOpen}
        onSubmit={async (payload) => {
          await createMutation.mutateAsync(payload);
        }}
      />
      <ModelDetailSheet
        model={selected}
        open={Boolean(selected)}
        mode="owned"
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        onRefresh={() => void modelsQuery.refetch()}
        canManage={selected ? canManageModel(selected) : false}
      />
      <ModelPlaygroundSheet
        model={playgroundModel}
        open={Boolean(playgroundModel)}
        onOpenChange={(open) => {
          if (!open) setPlaygroundModel(null);
        }}
      />
    </div>
  );
}

function Pagination({
  page,
  total,
  totalPages,
  onPage,
}: {
  page: number;
  total: number;
  totalPages: number;
  onPage: (page: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs text-text-secondary">
        {t('models.center.common.total', { total })}
      </span>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPage(Math.max(1, page - 1))}
        >
          {t('models.center.common.previous')}
        </Button>
        <span className="text-xs text-text-secondary">
          {t('models.center.common.page', { page })}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPage(page + 1)}
        >
          {t('models.center.common.next')}
        </Button>
      </div>
    </div>
  );
}
