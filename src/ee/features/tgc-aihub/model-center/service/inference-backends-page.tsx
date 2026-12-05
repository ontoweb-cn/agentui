import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { useQuery } from '@tanstack/react-query';
import {
  LucideBoxes,
  LucideMoreHorizontal,
  LucidePlus,
  LucideStore,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ModelCenterPageFrame } from '../components/page-frame';
import { ModelCenterSectionState } from '../components/section-state';
import { modelCenterKeys } from '../query-keys';
import { listInferenceBackends } from '../service-api/backends';
import type { InferenceBackendRecord } from '../service-api/types';
import {
  ServicePageState,
  ServiceReadOnlyNotice,
  ServiceStateBadge,
  ServiceToolbar,
  formatServiceDate,
} from './service-ui';

const BACKENDS_QUERY = { page: 1, pageSize: 100 };

export default function InferenceBackendsPage() {
  const { t } = useTranslation();
  const { features, isLoading: featuresLoading } = useFeatureFlags();
  const enabled = features?.aistack === true;
  const [keyword, setKeyword] = useState('');
  const [source, setSource] = useState('');
  const backendsQuery = useQuery({
    queryKey: modelCenterKeys.inferenceBackends(BACKENDS_QUERY),
    queryFn: () => listInferenceBackends(BACKENDS_QUERY),
    enabled,
    retry: false,
  });
  const rawItems = useMemo(
    () => backendsQuery.data ?? [],
    [backendsQuery.data],
  );
  const sources = useMemo(
    () => [
      ...new Set(
        rawItems.flatMap((item) => (item.source ? [item.source] : [])),
      ),
    ],
    [rawItems],
  );
  const items = useMemo(() => {
    const normalizedKeyword = keyword.trim().toLowerCase();
    return rawItems.filter((backend) => {
      const matchesKeyword =
        !normalizedKeyword ||
        backend.name.toLowerCase().includes(normalizedKeyword) ||
        backend.frameworks.some((framework) =>
          framework.toLowerCase().includes(normalizedKeyword),
        );
      const matchesSource = !source || backend.source === source;
      return matchesKeyword && matchesSource;
    });
  }, [keyword, rawItems, source]);

  if (featuresLoading) {
    return (
      <ModelCenterSectionState
        kind="loading"
        title={t('tgcAihub.modelCenter.common.loading')}
      />
    );
  }
  if (!enabled) {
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

  return (
    <ModelCenterPageFrame
      title={t('tgcAihub.modelCenter.service.inferenceBackends.title')}
      description={t(
        'tgcAihub.modelCenter.service.inferenceBackends.description',
      )}
    >
      <ServiceReadOnlyNotice />
      <ServiceToolbar
        search={keyword}
        onSearchChange={setKeyword}
        searchPlaceholder={t(
          'tgcAihub.modelCenter.service.inferenceBackends.search',
        )}
        isFetching={backendsQuery.isFetching}
        onRefresh={() => void backendsQuery.refetch()}
      >
        <Select
          value={source || 'all'}
          onValueChange={(value) => setSource(value === 'all' ? '' : value)}
        >
          <SelectTrigger className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">
              {t('tgcAihub.modelCenter.service.inferenceBackends.allSources')}
            </SelectItem>
            {sources.map((item) => (
              <SelectItem key={item} value={item}>
                {item}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          size="sm"
          disabled
          title={t('tgcAihub.modelCenter.service.readOnly')}
        >
          <LucideStore />
          {t('tgcAihub.modelCenter.service.inferenceBackends.community')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled
          title={t('tgcAihub.modelCenter.service.readOnly')}
        >
          <LucidePlus />
          {t('tgcAihub.modelCenter.service.inferenceBackends.add')}
        </Button>
      </ServiceToolbar>

      <ServicePageState
        isLoading={backendsQuery.isLoading}
        isError={backendsQuery.isError}
        error={backendsQuery.error}
        isEmpty={false}
        emptyTitle=""
        emptyDescription=""
        onRetry={() => void backendsQuery.refetch()}
      >
        {items.length ? (
          <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {items.map((backend) => (
              <BackendCard key={backend.id} backend={backend} />
            ))}
          </div>
        ) : (
          <ModelCenterSectionState
            kind="empty"
            title={t('tgcAihub.modelCenter.service.inferenceBackends.empty')}
            description={t(
              'tgcAihub.modelCenter.service.inferenceBackends.emptyDescription',
            )}
          />
        )}
      </ServicePageState>
    </ModelCenterPageFrame>
  );
}

function BackendCard({ backend }: { backend: InferenceBackendRecord }) {
  const { t } = useTranslation();
  return (
    <article className="flex min-w-0 flex-col rounded-lg border border-border-button bg-bg-input p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-bg-card text-text-primary">
          <LucideBoxes className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-base font-medium text-text-primary">
              {backend.name}
            </h3>
            {backend.builtIn ? (
              <Badge variant="secondary">
                {t('tgcAihub.modelCenter.service.inferenceBackends.builtIn')}
              </Badge>
            ) : null}
          </div>
          <p className="mt-1 truncate text-xs text-text-secondary">
            {backend.source || '-'}
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon-sm"
          disabled
          aria-label={t('tgcAihub.modelCenter.service.more')}
          title={t('tgcAihub.modelCenter.service.readOnly')}
        >
          <LucideMoreHorizontal />
        </Button>
      </div>

      <p className="mt-4 line-clamp-2 min-h-10 text-sm text-text-secondary">
        {backend.description || t('tgcAihub.modelCenter.service.noDescription')}
      </p>

      <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border-button pt-4 text-sm">
        <div>
          <dt className="text-xs text-text-secondary">
            {t('tgcAihub.modelCenter.service.inferenceBackends.defaultVersion')}
          </dt>
          <dd className="mt-1 truncate text-text-primary">
            {backend.defaultVersion || '-'}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-text-secondary">
            {t('tgcAihub.modelCenter.common.status')}
          </dt>
          <dd className="mt-1">
            <ServiceStateBadge
              state={backend.enabled ? 'enabled' : 'disabled'}
            />
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-text-secondary">
            {t('tgcAihub.modelCenter.service.inferenceBackends.frameworks')}
          </dt>
          <dd className="mt-1 flex flex-wrap gap-1">
            {backend.frameworks.length
              ? backend.frameworks.slice(0, 4).map((framework) => (
                  <span
                    key={framework}
                    className="rounded bg-bg-card px-1.5 py-0.5 text-xs text-text-secondary"
                  >
                    {framework}
                  </span>
                ))
              : '-'}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-text-secondary">
            {t('tgcAihub.modelCenter.common.updatedAt')}
          </dt>
          <dd className="mt-1 truncate text-text-primary">
            {formatServiceDate(backend.updatedAt)}
          </dd>
        </div>
      </dl>

      <div className="mt-4 flex flex-wrap gap-2 border-t border-border-button pt-4">
        <Button
          variant="outline"
          size="sm"
          disabled
          title={t('tgcAihub.modelCenter.service.readOnly')}
        >
          {t('tgcAihub.modelCenter.service.inferenceBackends.viewConfig')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled
          title={t('tgcAihub.modelCenter.service.readOnly')}
        >
          {t('tgcAihub.modelCenter.service.inferenceBackends.edit')}
        </Button>
      </div>
    </article>
  );
}
