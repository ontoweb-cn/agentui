import { Button } from '@/components/ui/button';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { useQuery } from '@tanstack/react-query';
import { LucideRefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  listCatalogModels,
  type CatalogModelRecord,
} from '../catalog-api';
import { modelCenterKeys } from '../query-keys';
import { CatalogModelDetailSheet } from './catalog-model-detail-sheet';
import { ModelCard } from './model-card';
import { ModelFilters } from './model-filters';
import { ModelCenterSectionState } from './section-state';

export function CatalogModelPage() {
  const { t } = useTranslation();
  const { features, isLoading: featuresLoading } = useFeatureFlags();
  const [keyword, setKeyword] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<CatalogModelRecord | null>(null);

  const modelsQuery = useQuery({
    queryKey: modelCenterKeys.catalogModels({ keyword, tags, page }),
    queryFn: () => listCatalogModels({ keyword, tags, page }),
    enabled: features?.aihub === true,
    retry: false,
  });

  const availableTags = useMemo(
    () =>
      [
        ...new Set(
          (modelsQuery.data?.items ?? []).flatMap((model) => model.domains),
        ),
      ]
        .sort()
        .slice(0, 24),
    [modelsQuery.data],
  );

  if (featuresLoading) {
    return (
      <ModelCenterSectionState
        kind="loading"
        title={t('models.center.common.loading')}
      />
    );
  }

  if (features?.aihub !== true) {
    return (
      <ModelCenterSectionState
        kind="disabled"
        title={t('models.center.featureDisabled.aihubTitle')}
        description={t(
          'models.center.featureDisabled.aihubDescription',
        )}
      />
    );
  }

  const items = modelsQuery.data?.items ?? [];
  return (
    <div className="space-y-4">
      <ModelFilters
        keyword={keyword}
        status=""
        tags={tags}
        availableTags={availableTags}
        hideStatus
        onKeywordChange={(value) => {
          setKeyword(value);
          setPage(1);
        }}
        onStatusChange={() => undefined}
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
          title={t('models.center.management.catalogLoadFailed')}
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
          title={t('models.center.management.catalogEmpty')}
          description={t(
            'models.center.management.catalogEmptyDescription',
          )}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((model) => (
            <ModelCard
              key={model.id}
              model={model}
              onOpen={(value) => setSelected(value as CatalogModelRecord)}
            />
          ))}
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-text-secondary">
          {t('models.center.common.total', {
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
            {t('models.center.common.previous')}
          </Button>
          <span className="text-xs text-text-secondary">
            {t('models.center.common.page', { page })}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= (modelsQuery.data?.totalPages ?? page)}
            onClick={() => setPage((current) => current + 1)}
          >
            {t('models.center.common.next')}
          </Button>
        </div>
      </div>

      <CatalogModelDetailSheet
        model={selected}
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      />
    </div>
  );
}
