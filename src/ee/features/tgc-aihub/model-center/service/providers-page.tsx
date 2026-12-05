import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { useQuery } from '@tanstack/react-query';
import {
  LucideFlaskConical,
  LucideMoreHorizontal,
  LucidePlus,
  LucideTrash2,
  LucideWebhook,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ModelCenterPageFrame } from '../components/page-frame';
import { ModelCenterSectionState } from '../components/section-state';
import { modelCenterKeys } from '../query-keys';
import { listServiceProviders } from '../service-api/providers';
import type { ServiceProviderRecord } from '../service-api/types';
import {
  ServicePageState,
  ServicePagination,
  ServiceReadOnlyNotice,
  ServiceToolbar,
  formatServiceDate,
  truncateMiddle,
} from './service-ui';

export default function ProvidersPage() {
  const { t } = useTranslation();
  const { features, isLoading: featuresLoading } = useFeatureFlags();
  const enabled = features?.aistack === true;
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const query = { keyword, page, pageSize: 20 };
  const providersQuery = useQuery({
    queryKey: modelCenterKeys.providers(query),
    queryFn: () => listServiceProviders(query),
    enabled,
    retry: false,
  });
  const items = providersQuery.data?.items ?? [];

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
      title={t('tgcAihub.modelCenter.service.providers.title')}
      description={t('tgcAihub.modelCenter.service.providers.description')}
    >
      <ServiceReadOnlyNotice />
      <ServiceToolbar
        search={keyword}
        onSearchChange={(value) => {
          setKeyword(value);
          setPage(1);
        }}
        searchPlaceholder={t('tgcAihub.modelCenter.service.providers.search')}
        isFetching={providersQuery.isFetching}
        onRefresh={() => void providersQuery.refetch()}
      >
        <Button
          variant="outline"
          size="sm"
          disabled
          title={t('tgcAihub.modelCenter.service.readOnly')}
        >
          <LucidePlus />
          {t('tgcAihub.modelCenter.service.providers.add')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled
          title={t('tgcAihub.modelCenter.service.readOnly')}
        >
          <LucideTrash2 />
          {t('tgcAihub.modelCenter.service.providers.delete')}
        </Button>
      </ServiceToolbar>

      <ServicePageState
        isLoading={providersQuery.isLoading}
        isError={providersQuery.isError}
        error={providersQuery.error}
        isEmpty={false}
        emptyTitle=""
        emptyDescription=""
        onRetry={() => void providersQuery.refetch()}
      >
        {items.length ? (
          <Table rootClassName="max-h-[64vh]" className="min-w-[1120px]">
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    disabled
                    aria-label={t('tgcAihub.modelCenter.service.select')}
                  />
                </TableHead>
                <TableHead>{t('tgcAihub.modelCenter.service.name')}</TableHead>
                <TableHead>
                  {t('tgcAihub.modelCenter.service.providers.type')}
                </TableHead>
                <TableHead>
                  {t('tgcAihub.modelCenter.service.providers.baseUrl')}
                </TableHead>
                <TableHead>
                  {t('tgcAihub.modelCenter.service.providers.models')}
                </TableHead>
                <TableHead>
                  {t('tgcAihub.modelCenter.service.providers.modelCount')}
                </TableHead>
                <TableHead>
                  {t('tgcAihub.modelCenter.common.createdAt')}
                </TableHead>
                <TableHead>
                  {t('tgcAihub.modelCenter.common.updatedAt')}
                </TableHead>
                <TableHead className="text-end">
                  {t('tgcAihub.modelCenter.service.actions')}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((provider) => (
                <ProviderRow key={provider.id} provider={provider} />
              ))}
            </TableBody>
          </Table>
        ) : (
          <ModelCenterSectionState
            kind="empty"
            title={t('tgcAihub.modelCenter.service.providers.empty')}
            description={t(
              'tgcAihub.modelCenter.service.providers.emptyDescription',
            )}
          />
        )}
      </ServicePageState>

      <ServicePagination
        page={page}
        total={providersQuery.data?.total ?? 0}
        totalPages={providersQuery.data?.totalPages ?? 1}
        onPageChange={setPage}
      />
    </ModelCenterPageFrame>
  );
}

function ProviderRow({ provider }: { provider: ServiceProviderRecord }) {
  const { t } = useTranslation();
  const visibleModels = provider.models.slice(0, 2);
  const hiddenModelCount = Math.max(0, provider.models.length - 2);
  return (
    <TableRow>
      <TableCell>
        <Checkbox
          disabled
          aria-label={t('tgcAihub.modelCenter.service.select')}
        />
      </TableCell>
      <TableCell>
        <div className="flex items-center gap-2">
          <span className="grid size-8 shrink-0 place-items-center rounded-md bg-bg-card text-text-secondary">
            <LucideWebhook className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="max-w-52 truncate font-medium" title={provider.name}>
              {provider.name}
            </p>
            {provider.description ? (
              <p className="max-w-52 truncate text-xs text-text-secondary">
                {provider.description}
              </p>
            ) : null}
          </div>
        </div>
      </TableCell>
      <TableCell>
        <span className="rounded bg-bg-card px-2 py-0.5 text-xs">
          {provider.providerType || '-'}
        </span>
      </TableCell>
      <TableCell>
        <span
          className="block max-w-64 text-text-secondary"
          title={provider.baseUrl ?? undefined}
        >
          {provider.baseUrl ? truncateMiddle(provider.baseUrl, 44) : '-'}
        </span>
      </TableCell>
      <TableCell>
        <div className="flex max-w-64 flex-wrap gap-1">
          {visibleModels.length
            ? visibleModels.map((model) => (
                <span
                  key={`${provider.id}-${model.name}`}
                  className="rounded-full bg-bg-card px-2 py-0.5 text-xs text-text-secondary"
                >
                  {model.name}
                </span>
              ))
            : '-'}
          {hiddenModelCount ? (
            <span className="rounded-full bg-bg-card px-2 py-0.5 text-xs text-text-secondary">
              +{hiddenModelCount}
            </span>
          ) : null}
        </div>
      </TableCell>
      <TableCell>{provider.models.length}</TableCell>
      <TableCell className="whitespace-nowrap text-text-secondary">
        {formatServiceDate(provider.createdAt)}
      </TableCell>
      <TableCell className="whitespace-nowrap text-text-secondary">
        {formatServiceDate(provider.updatedAt)}
      </TableCell>
      <TableCell className="text-end">
        <Button
          variant="ghost"
          size="sm"
          disabled
          title={t('tgcAihub.modelCenter.service.readOnly')}
        >
          <LucideFlaskConical />
          {t('tgcAihub.modelCenter.service.providers.test')}
        </Button>
        <Button
          variant="ghost"
          size="icon-xs"
          disabled
          aria-label={t('tgcAihub.modelCenter.service.more')}
          title={t('tgcAihub.modelCenter.service.readOnly')}
        >
          <LucideMoreHorizontal />
        </Button>
      </TableCell>
    </TableRow>
  );
}
