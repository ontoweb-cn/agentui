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
  LucideChevronDown,
  LucideChevronRight,
  LucideMoreHorizontal,
  LucidePlus,
  LucideSettings,
  LucideTrash2,
  LucideZap,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ModelCenterPageFrame } from '../components/page-frame';
import { ModelCenterSectionState } from '../components/section-state';
import { modelCenterKeys } from '../query-keys';
import { listCacheServices } from '../service-api/cache';
import type { CacheServiceRecord } from '../service-api/types';
import {
  ServiceDetailGrid,
  ServiceDetailItem,
  ServicePageState,
  ServicePagination,
  ServiceReadOnlyNotice,
  ServiceStateBadge,
  ServiceToolbar,
  formatServiceDate,
} from './service-ui';

export default function CacheServicesPage() {
  const { t } = useTranslation();
  const { features, isLoading: featuresLoading } = useFeatureFlags();
  const enabled = features?.aistack === true;
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const query = { keyword, page, pageSize: 20 };
  const cacheQuery = useQuery({
    queryKey: modelCenterKeys.cacheServices(query),
    queryFn: () => listCacheServices(query),
    enabled,
    retry: false,
  });
  const items = cacheQuery.data?.items ?? [];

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
      title={t('tgcAihub.modelCenter.service.cacheServices.title')}
      description={t('tgcAihub.modelCenter.service.cacheServices.description')}
    >
      <ServiceReadOnlyNotice />
      <ServiceToolbar
        search={keyword}
        onSearchChange={(value) => {
          setKeyword(value);
          setPage(1);
        }}
        searchPlaceholder={t(
          'tgcAihub.modelCenter.service.cacheServices.search',
        )}
        isFetching={cacheQuery.isFetching}
        onRefresh={() => void cacheQuery.refetch()}
      >
        <Button
          variant="outline"
          size="sm"
          disabled
          title={t('tgcAihub.modelCenter.service.readOnly')}
        >
          <LucideSettings />
          {t('tgcAihub.modelCenter.service.cacheServices.providerSettings')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled
          title={t('tgcAihub.modelCenter.service.readOnly')}
        >
          <LucidePlus />
          {t('tgcAihub.modelCenter.service.cacheServices.add')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled
          title={t('tgcAihub.modelCenter.service.readOnly')}
        >
          <LucideTrash2 />
          {t('tgcAihub.modelCenter.service.cacheServices.delete')}
        </Button>
      </ServiceToolbar>

      <ServicePageState
        isLoading={cacheQuery.isLoading}
        isError={cacheQuery.isError}
        error={cacheQuery.error}
        isEmpty={false}
        emptyTitle=""
        emptyDescription=""
        onRetry={() => void cacheQuery.refetch()}
      >
        {items.length ? (
          <Table rootClassName="max-h-[64vh]" className="min-w-[1280px]">
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    disabled
                    aria-label={t('tgcAihub.modelCenter.service.select')}
                  />
                </TableHead>
                <TableHead className="w-10" />
                <TableHead>{t('tgcAihub.modelCenter.service.name')}</TableHead>
                <TableHead>
                  {t('tgcAihub.modelCenter.service.cacheServices.provider')}
                </TableHead>
                <TableHead>
                  {t(
                    'tgcAihub.modelCenter.service.cacheServices.providerVersion',
                  )}
                </TableHead>
                <TableHead>
                  {t('tgcAihub.modelCenter.service.cluster')}
                </TableHead>
                <TableHead>{t('tgcAihub.modelCenter.common.status')}</TableHead>
                <TableHead>
                  {t('tgcAihub.modelCenter.service.cacheServices.healthy')}
                </TableHead>
                <TableHead>
                  {t('tgcAihub.modelCenter.service.cacheServices.lastCheck')}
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
              {items.map((service) => (
                <CacheRows
                  key={service.id}
                  service={service}
                  expanded={expandedId === service.id}
                  onToggle={() =>
                    setExpandedId((current) =>
                      current === service.id ? null : service.id,
                    )
                  }
                />
              ))}
            </TableBody>
          </Table>
        ) : (
          <ModelCenterSectionState
            kind="empty"
            title={t('tgcAihub.modelCenter.service.cacheServices.empty')}
            description={t(
              'tgcAihub.modelCenter.service.cacheServices.emptyDescription',
            )}
          />
        )}
      </ServicePageState>

      <ServicePagination
        page={page}
        total={cacheQuery.data?.total ?? 0}
        totalPages={cacheQuery.data?.totalPages ?? 1}
        onPageChange={setPage}
      />
    </ModelCenterPageFrame>
  );
}

function CacheRows({
  service,
  expanded,
  onToggle,
}: {
  service: CacheServiceRecord;
  expanded: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <TableRow>
        <TableCell>
          <Checkbox
            disabled
            aria-label={t('tgcAihub.modelCenter.service.select')}
          />
        </TableCell>
        <TableCell>
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={onToggle}
            aria-label={t('tgcAihub.modelCenter.service.details')}
            title={t('tgcAihub.modelCenter.service.details')}
          >
            {expanded ? <LucideChevronDown /> : <LucideChevronRight />}
          </Button>
        </TableCell>
        <TableCell>
          <span className="flex items-center gap-2 font-medium">
            <LucideZap className="size-4 text-text-secondary" />
            <span className="max-w-56 truncate" title={service.name}>
              {service.name}
            </span>
          </span>
        </TableCell>
        <TableCell>{service.providerName || '-'}</TableCell>
        <TableCell>{service.providerVersion || '-'}</TableCell>
        <TableCell>
          {service.clusterId ? `#${service.clusterId}` : '-'}
        </TableCell>
        <TableCell>
          <ServiceStateBadge state={service.state} healthy={service.healthy} />
        </TableCell>
        <TableCell>
          {service.healthy === true
            ? t('tgcAihub.modelCenter.service.cacheServices.healthyYes')
            : service.healthy === false
              ? t('tgcAihub.modelCenter.service.cacheServices.healthyNo')
              : '-'}
        </TableCell>
        <TableCell className="whitespace-nowrap text-text-secondary">
          {formatServiceDate(service.lastCheckAt)}
        </TableCell>
        <TableCell className="whitespace-nowrap text-text-secondary">
          {formatServiceDate(service.createdAt)}
        </TableCell>
        <TableCell className="whitespace-nowrap text-text-secondary">
          {formatServiceDate(service.updatedAt)}
        </TableCell>
        <TableCell className="text-end">
          <Button variant="ghost" size="sm" onClick={onToggle}>
            {t('tgcAihub.modelCenter.service.details')}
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
      {expanded ? (
        <TableRow className="bg-bg-card/30 hover:bg-bg-card/30">
          <TableCell colSpan={12} className="py-4">
            <ServiceDetailGrid>
              <ServiceDetailItem
                label={t('tgcAihub.modelCenter.service.cacheServices.worker')}
              >
                {service.worker || '-'}
              </ServiceDetailItem>
              <ServiceDetailItem
                label={t(
                  'tgcAihub.modelCenter.service.cacheServices.workerSelector',
                )}
              >
                {service.workerSelector || '-'}
              </ServiceDetailItem>
              <ServiceDetailItem
                label={t(
                  'tgcAihub.modelCenter.service.cacheServices.configSummary',
                )}
              >
                {service.configKeys.length
                  ? service.configKeys.join(', ')
                  : '-'}
              </ServiceDetailItem>
              <ServiceDetailItem
                label={t(
                  'tgcAihub.modelCenter.service.cacheServices.restartOnError',
                )}
              >
                {service.restartOnError
                  ? t('tgcAihub.modelCenter.service.yes')
                  : t('tgcAihub.modelCenter.service.no')}
              </ServiceDetailItem>
              <ServiceDetailItem
                label={t(
                  'tgcAihub.modelCenter.service.cacheServices.stateMessage',
                )}
              >
                {service.stateMessage || '-'}
              </ServiceDetailItem>
            </ServiceDetailGrid>
          </TableCell>
        </TableRow>
      ) : null}
    </>
  );
}
