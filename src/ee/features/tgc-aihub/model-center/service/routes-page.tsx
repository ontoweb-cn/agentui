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
  LucideRoute,
  LucideTrash2,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ModelCenterPageFrame } from '../components/page-frame';
import { ModelCenterSectionState } from '../components/section-state';
import { modelCenterKeys } from '../query-keys';
import { listModelRouteTargets, listModelRoutes } from '../service-api/routes';
import type {
  ModelRouteRecord,
  ModelRouteTargetRecord,
} from '../service-api/types';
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

export default function RoutesPage() {
  const { t } = useTranslation();
  const { features, isLoading: featuresLoading } = useFeatureFlags();
  const enabled = features?.aistack === true;
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const query = { keyword, page, pageSize: 20 };
  const routesQuery = useQuery({
    queryKey: modelCenterKeys.routes(query),
    queryFn: () => listModelRoutes(query),
    enabled,
    retry: false,
  });
  const items = routesQuery.data?.items ?? [];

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
      title={t('tgcAihub.modelCenter.service.routes.title')}
      description={t('tgcAihub.modelCenter.service.routes.description')}
    >
      <ServiceReadOnlyNotice />
      <ServiceToolbar
        search={keyword}
        onSearchChange={(value) => {
          setKeyword(value);
          setPage(1);
        }}
        searchPlaceholder={t('tgcAihub.modelCenter.service.routes.search')}
        isFetching={routesQuery.isFetching}
        onRefresh={() => void routesQuery.refetch()}
      >
        <Button
          variant="outline"
          size="sm"
          disabled
          title={t('tgcAihub.modelCenter.service.readOnly')}
        >
          <LucidePlus />
          {t('tgcAihub.modelCenter.service.routes.add')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled
          title={t('tgcAihub.modelCenter.service.readOnly')}
        >
          <LucideTrash2 />
          {t('tgcAihub.modelCenter.service.routes.delete')}
        </Button>
      </ServiceToolbar>

      <ServicePageState
        isLoading={routesQuery.isLoading}
        isError={routesQuery.isError}
        error={routesQuery.error}
        isEmpty={false}
        emptyTitle=""
        emptyDescription=""
        onRetry={() => void routesQuery.refetch()}
      >
        {items.length ? (
          <Table rootClassName="max-h-[64vh]" className="min-w-[1050px]">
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
                <TableHead>{t('tgcAihub.modelCenter.service.type')}</TableHead>
                <TableHead>
                  {t('tgcAihub.modelCenter.service.routes.targets')}
                </TableHead>
                <TableHead>
                  {t('tgcAihub.modelCenter.service.routes.lbMode')}
                </TableHead>
                <TableHead>
                  {t('tgcAihub.modelCenter.service.routes.accessPolicy')}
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
              {items.map((route) => (
                <RouteRows
                  key={route.id}
                  route={route}
                  expanded={expandedId === route.id}
                  onToggle={() =>
                    setExpandedId((current) =>
                      current === route.id ? null : route.id,
                    )
                  }
                />
              ))}
            </TableBody>
          </Table>
        ) : (
          <ModelCenterSectionState
            kind="empty"
            title={t('tgcAihub.modelCenter.service.routes.empty')}
            description={t(
              'tgcAihub.modelCenter.service.routes.emptyDescription',
            )}
          />
        )}
      </ServicePageState>

      <ServicePagination
        page={page}
        total={routesQuery.data?.total ?? 0}
        totalPages={routesQuery.data?.totalPages ?? 1}
        onPageChange={setPage}
      />
    </ModelCenterPageFrame>
  );
}

function RouteRows({
  route,
  expanded,
  onToggle,
}: {
  route: ModelRouteRecord;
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
            <LucideRoute className="size-4 text-text-secondary" />
            <span className="max-w-64 truncate" title={route.name}>
              {route.name}
            </span>
          </span>
        </TableCell>
        <TableCell>
          <div className="flex flex-wrap gap-1">
            {route.categories.length
              ? route.categories.map((category) => (
                  <span
                    key={category}
                    className="rounded bg-bg-card px-1.5 py-0.5 text-xs text-text-secondary"
                  >
                    {category}
                  </span>
                ))
              : '-'}
          </div>
        </TableCell>
        <TableCell>
          {route.readyTargets} / {route.targets}
        </TableCell>
        <TableCell>{route.lbMode || '-'}</TableCell>
        <TableCell>{route.accessPolicy || '-'}</TableCell>
        <TableCell className="whitespace-nowrap text-text-secondary">
          {formatServiceDate(route.createdAt)}
        </TableCell>
        <TableCell className="whitespace-nowrap text-text-secondary">
          {formatServiceDate(route.updatedAt)}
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
          <TableCell colSpan={10} className="py-4">
            <RouteTargetsPanel routeId={route.id} />
          </TableCell>
        </TableRow>
      ) : null}
    </>
  );
}

function RouteTargetsPanel({ routeId }: { routeId: string }) {
  const { t } = useTranslation();
  const targetsQuery = useQuery({
    queryKey: modelCenterKeys.routeTargets(routeId),
    queryFn: () => listModelRouteTargets(routeId),
    retry: false,
  });

  if (targetsQuery.isLoading) {
    return (
      <ModelCenterSectionState
        kind="loading"
        title={t('tgcAihub.modelCenter.common.loading')}
        className="min-h-32"
      />
    );
  }
  if (targetsQuery.isError) {
    return (
      <ModelCenterSectionState
        kind="error"
        title={t('tgcAihub.modelCenter.service.routes.targetsLoadFailed')}
        description={(targetsQuery.error as Error).message}
        className="min-h-32"
      />
    );
  }
  const targets = targetsQuery.data ?? [];
  if (!targets.length) {
    return (
      <ModelCenterSectionState
        kind="empty"
        title={t('tgcAihub.modelCenter.service.routes.targetsEmpty')}
        className="min-h-32"
      />
    );
  }
  return (
    <div className="space-y-3">
      <h4 className="text-sm font-medium text-text-primary">
        {t('tgcAihub.modelCenter.service.routes.targetDetails')}
      </h4>
      <div className="grid gap-2 lg:grid-cols-2">
        {targets.map((target) => (
          <RouteTargetCard key={target.id} target={target} />
        ))}
      </div>
    </div>
  );
}

function RouteTargetCard({ target }: { target: ModelRouteTargetRecord }) {
  const { t } = useTranslation();
  return (
    <ServiceDetailGrid>
      <ServiceDetailItem
        label={t('tgcAihub.modelCenter.service.routes.targetModel')}
      >
        {target.modelName || target.modelId || '-'}
      </ServiceDetailItem>
      <ServiceDetailItem label={t('tgcAihub.modelCenter.common.status')}>
        <ServiceStateBadge
          state={target.state ?? 'unknown'}
          healthy={target.healthy}
        />
      </ServiceDetailItem>
      <ServiceDetailItem
        label={t('tgcAihub.modelCenter.service.routes.weight')}
      >
        {target.weight ?? '-'}
      </ServiceDetailItem>
      <ServiceDetailItem
        label={t('tgcAihub.modelCenter.service.routes.targetType')}
      >
        {target.targetType || '-'}
      </ServiceDetailItem>
    </ServiceDetailGrid>
  );
}
