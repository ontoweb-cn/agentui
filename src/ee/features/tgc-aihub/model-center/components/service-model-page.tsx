import { Button } from '@/components/ui/button';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { useQuery } from '@tanstack/react-query';
import { LucideRefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { listModels } from '../api';
import { modelCenterKeys } from '../query-keys';
import type { ModelRecord } from '../types';
import { ModelCard } from './model-card';
import { ModelDetailSheet } from './model-detail-sheet';
import { ModelFilters } from './model-filters';
import { ModelPlaygroundSheet } from './model-playground-sheet';
import { ModelCenterSectionState } from './section-state';
import { useModelCenterPermissions } from '../use-permissions';

export function ServiceModelPage() {
  const { t } = useTranslation();
  const { features, isLoading: featuresLoading } = useFeatureFlags();
  const { permissions } = useModelCenterPermissions();
  const [keyword, setKeyword] = useState('');
  const [status, setStatus] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ModelRecord | null>(null);
  const [playgroundModel, setPlaygroundModel] = useState<ModelRecord | null>(
    null,
  );

  const modelsQuery = useQuery({
    queryKey: modelCenterKeys.serviceModels({ keyword, status, tags, page }),
    queryFn: () => listModels({ keyword, status, tags, page }),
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
        .slice(0, 24),
    [modelsQuery.data],
  );

  const clearFilters = () => {
    setKeyword('');
    setStatus('');
    setTags([]);
    setPage(1);
  };

  if (featuresLoading) {
    return (
      <ModelCenterSectionState
        kind="loading"
        title={t('tgcAihub.modelCenter.common.loading')}
      />
    );
  }

  if (features?.aistack !== true) {
    return (
      <ModelCenterSectionState
        kind="disabled"
        title={t('tgcAihub.modelCenter.featureDisabled.aistackTitle')}
        description={t(
          'tgcAihub.modelCenter.featureDisabled.aistackDescription',
        )}
      />
    );
  }

  const items = modelsQuery.data?.items ?? [];
  const inferenceOnly = modelsQuery.data?.readOnly === true;
  return (
    <div className="space-y-4">
      {inferenceOnly ? (
        <div className="rounded-lg border border-state-warning/30 bg-state-warning/5 px-3 py-2 text-sm text-state-warning">
          {t('tgcAihub.modelCenter.management.inferenceOnly')}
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
        onClear={clearFilters}
      />

      {modelsQuery.isLoading ? (
        <ModelCenterSectionState
          kind="loading"
          title={t('tgcAihub.modelCenter.common.loading')}
        />
      ) : modelsQuery.isError ? (
        <ModelCenterSectionState
          kind="error"
          title={t('tgcAihub.modelCenter.management.loadFailed')}
          description={(modelsQuery.error as Error).message}
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => void modelsQuery.refetch()}
            >
              <LucideRefreshCw className="size-4" />
              {t('tgcAihub.modelCenter.common.retry')}
            </Button>
          }
        />
      ) : items.length === 0 ? (
        <ModelCenterSectionState
          kind="empty"
          title={t('tgcAihub.modelCenter.management.empty')}
          description={t('tgcAihub.modelCenter.management.emptyDescription')}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((model) => (
            <ModelCard
              key={model.id}
              model={model}
              onOpen={setSelected}
              onTry={setPlaygroundModel}
            />
          ))}
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-text-secondary">
          {t('tgcAihub.modelCenter.common.total', {
            total: modelsQuery.data?.total ?? 0,
          })}
        </span>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
          >
            {t('tgcAihub.modelCenter.common.previous')}
          </Button>
          <span className="text-xs text-text-secondary">
            {t('tgcAihub.modelCenter.common.page', { page })}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= (modelsQuery.data?.totalPages ?? page)}
            onClick={() => setPage((current) => current + 1)}
          >
            {t('tgcAihub.modelCenter.common.next')}
          </Button>
        </div>
      </div>

      <ModelDetailSheet
        model={selected}
        open={Boolean(selected)}
        mode="owned"
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        onRefresh={() => void modelsQuery.refetch()}
        canManage={permissions.canManageModels && !inferenceOnly}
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
