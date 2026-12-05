import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { useQuery } from '@tanstack/react-query';
import {
  LucideActivity,
  LucideBox,
  LucideChevronDown,
  LucideChevronRight,
  LucideMoreHorizontal,
  LucidePlay,
  LucideRocket,
  LucideServer,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ModelCenterPageFrame } from '../components/page-frame';
import { ModelCenterSectionState } from '../components/section-state';
import { modelCenterKeys } from '../query-keys';
import {
  listDeploymentInstances,
  listDeploymentModels,
} from '../service-api/deployments';
import type {
  DeploymentInstanceRecord,
  DeploymentModelRecord,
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
  sourceLabel,
  truncateMiddle,
} from './service-ui';

type DeploymentTab = 'models' | 'instances';

export default function DeploymentsPage() {
  const { t } = useTranslation();
  const { features, isLoading: featuresLoading } = useFeatureFlags();
  const enabled = features?.aistack === true;
  const [tab, setTab] = useState<DeploymentTab>('models');
  const [keyword, setKeyword] = useState('');
  const [clusterId, setClusterId] = useState('');
  const [category, setCategory] = useState('');
  const [state, setState] = useState('');
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const query = {
    keyword,
    clusterId: clusterId || undefined,
    category: category || undefined,
    state: state || undefined,
    page,
    pageSize: 20,
  };
  const modelsQuery = useQuery({
    queryKey: modelCenterKeys.deployments(query),
    queryFn: () => listDeploymentModels(query),
    enabled: enabled && tab === 'models',
    retry: false,
  });
  const instancesQuery = useQuery({
    queryKey: modelCenterKeys.deploymentInstances(query),
    queryFn: () => listDeploymentInstances(query),
    enabled: enabled && tab === 'instances',
    retry: false,
  });

  const models = useMemo(
    () => modelsQuery.data?.items ?? [],
    [modelsQuery.data?.items],
  );
  const instances = useMemo(
    () => instancesQuery.data?.items ?? [],
    [instancesQuery.data?.items],
  );
  const clusters = useMemo(
    () =>
      [
        ...new Set(models.map((model) => model.clusterId).filter(Boolean)),
      ] as string[],
    [models],
  );
  const categories = useMemo(
    () => [...new Set(models.flatMap((model) => model.categories))].sort(),
    [models],
  );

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
      title={t('tgcAihub.modelCenter.service.deployments.title')}
      description={t('tgcAihub.modelCenter.service.deployments.description')}
    >
      <ServiceReadOnlyNotice />
      <Tabs
        value={tab}
        onValueChange={(value) => {
          setTab(value as DeploymentTab);
          setExpandedId(null);
          setPage(1);
        }}
      >
        <TabsList className="w-fit">
          <TabsTrigger value="models">
            {t('tgcAihub.modelCenter.service.deployments.modelsTab')}
          </TabsTrigger>
          <TabsTrigger value="instances">
            {t('tgcAihub.modelCenter.service.deployments.instancesTab')}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="models" className="space-y-4">
          <ServiceToolbar
            search={keyword}
            onSearchChange={(value) => {
              setKeyword(value);
              setPage(1);
            }}
            searchPlaceholder={t(
              'tgcAihub.modelCenter.service.deployments.search',
            )}
            isFetching={modelsQuery.isFetching}
            onRefresh={() => void modelsQuery.refetch()}
          >
            <FilterSelect
              value={clusterId}
              onChange={(value) => {
                setClusterId(value);
                setPage(1);
              }}
              allLabel={t(
                'tgcAihub.modelCenter.service.deployments.allClusters',
              )}
              options={clusters.map((value) => ({
                value,
                label: `#${value}`,
              }))}
            />
            <FilterSelect
              value={category}
              onChange={(value) => {
                setCategory(value);
                setPage(1);
              }}
              allLabel={t(
                'tgcAihub.modelCenter.service.deployments.allCategories',
              )}
              options={categories.map((value) => ({
                value,
                label: value,
              }))}
            />
            <FilterSelect
              value={state}
              onChange={(value) => {
                setState(value);
                setPage(1);
              }}
              allLabel={t('tgcAihub.modelCenter.service.deployments.allStates')}
              options={[
                {
                  value: 'ready',
                  label: t('tgcAihub.modelCenter.service.states.running'),
                },
                {
                  value: 'not_ready',
                  label: t('tgcAihub.modelCenter.service.states.not_ready'),
                },
                {
                  value: 'stopped',
                  label: t('tgcAihub.modelCenter.service.states.stopped'),
                },
              ]}
            />
            <ReadOnlyActions />
          </ServiceToolbar>

          <ServicePageState
            isLoading={modelsQuery.isLoading}
            isError={modelsQuery.isError}
            error={modelsQuery.error}
            isEmpty={false}
            emptyTitle=""
            emptyDescription=""
            onRetry={() => void modelsQuery.refetch()}
          >
            <DeploymentModelTable
              items={models}
              expandedId={expandedId}
              onToggle={(id) =>
                setExpandedId((current) => (current === id ? null : id))
              }
            />
          </ServicePageState>
          <ServicePagination
            page={page}
            total={modelsQuery.data?.total ?? 0}
            totalPages={modelsQuery.data?.totalPages ?? 1}
            onPageChange={setPage}
          />
        </TabsContent>

        <TabsContent value="instances" className="space-y-4">
          <ServiceToolbar
            search={keyword}
            onSearchChange={(value) => {
              setKeyword(value);
              setPage(1);
            }}
            searchPlaceholder={t(
              'tgcAihub.modelCenter.service.deployments.instanceSearch',
            )}
            isFetching={instancesQuery.isFetching}
            onRefresh={() => void instancesQuery.refetch()}
          />
          <ServicePageState
            isLoading={instancesQuery.isLoading}
            isError={instancesQuery.isError}
            error={instancesQuery.error}
            isEmpty={false}
            emptyTitle=""
            emptyDescription=""
            onRetry={() => void instancesQuery.refetch()}
          >
            <DeploymentInstanceTable items={instances} />
          </ServicePageState>
          <ServicePagination
            page={page}
            total={instancesQuery.data?.total ?? 0}
            totalPages={instancesQuery.data?.totalPages ?? 1}
            onPageChange={setPage}
          />
        </TabsContent>
      </Tabs>
    </ModelCenterPageFrame>
  );
}

function FilterSelect({
  value,
  onChange,
  allLabel,
  options,
}: {
  value: string;
  onChange: (value: string) => void;
  allLabel: string;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <Select
      value={value || 'all'}
      onValueChange={(next) => onChange(next === 'all' ? '' : next)}
    >
      <SelectTrigger className="w-36">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{allLabel}</SelectItem>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function ReadOnlyActions() {
  const { t } = useTranslation();
  const readOnlyTitle = t('tgcAihub.modelCenter.service.readOnly');
  return (
    <>
      <Button variant="outline" size="sm" disabled title={readOnlyTitle}>
        <LucideActivity />
        {t('tgcAihub.modelCenter.service.deployments.monitor')}
      </Button>
      <Button variant="outline" size="sm" disabled title={readOnlyTitle}>
        <LucideRocket />
        {t('tgcAihub.modelCenter.service.deployments.deployModel')}
      </Button>
      <Button variant="outline" size="sm" disabled title={readOnlyTitle}>
        <LucidePlay />
        {t('tgcAihub.modelCenter.service.deployments.start')}
      </Button>
      <Button
        variant="outline"
        size="icon-sm"
        disabled
        title={readOnlyTitle}
        aria-label={readOnlyTitle}
      >
        <LucideMoreHorizontal />
      </Button>
    </>
  );
}

function DeploymentModelTable({
  items,
  expandedId,
  onToggle,
}: {
  items: DeploymentModelRecord[];
  expandedId: string | null;
  onToggle: (id: string) => void;
}) {
  const { t } = useTranslation();
  if (!items.length) {
    return (
      <ModelCenterSectionState
        kind="empty"
        title={t('tgcAihub.modelCenter.service.deployments.empty')}
        description={t(
          'tgcAihub.modelCenter.service.deployments.emptyDescription',
        )}
      />
    );
  }

  return (
    <Table rootClassName="max-h-[64vh]" className="min-w-[1100px]">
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
          <TableHead>{t('tgcAihub.modelCenter.service.cluster')}</TableHead>
          <TableHead>{t('tgcAihub.modelCenter.service.source')}</TableHead>
          <TableHead>{t('tgcAihub.modelCenter.service.replicas')}</TableHead>
          <TableHead>{t('tgcAihub.modelCenter.common.status')}</TableHead>
          <TableHead>{t('tgcAihub.modelCenter.common.createdAt')}</TableHead>
          <TableHead className="text-end">
            {t('tgcAihub.modelCenter.service.actions')}
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((model) => {
          const expanded = expandedId === model.id;
          return (
            <FragmentRow
              key={model.id}
              model={model}
              expanded={expanded}
              onToggle={() => onToggle(model.id)}
            />
          );
        })}
      </TableBody>
    </Table>
  );
}

function FragmentRow({
  model,
  expanded,
  onToggle,
}: {
  model: DeploymentModelRecord;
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
          <div className="flex min-w-0 items-center gap-2">
            <span className="grid size-8 shrink-0 place-items-center rounded-md bg-bg-card text-text-secondary">
              <LucideBox className="size-4" />
            </span>
            <span className="max-w-64 truncate font-medium" title={model.name}>
              {model.name}
            </span>
          </div>
        </TableCell>
        <TableCell>
          <div className="flex flex-wrap gap-1">
            {model.categories.length ? (
              model.categories.map((item) => (
                <span
                  key={item}
                  className="rounded bg-bg-card px-1.5 py-0.5 text-xs text-text-secondary"
                >
                  {item}
                </span>
              ))
            ) : (
              <span className="text-text-secondary">-</span>
            )}
          </div>
        </TableCell>
        <TableCell>{model.clusterId ? `#${model.clusterId}` : '-'}</TableCell>
        <TableCell>
          <span className="text-text-primary">{sourceLabel(model.source)}</span>
          {model.sourceRef ? (
            <p
              className="max-w-52 truncate text-xs text-text-secondary"
              title={model.sourceRef}
            >
              {truncateMiddle(model.sourceRef)}
            </p>
          ) : null}
        </TableCell>
        <TableCell>
          {model.readyReplicas} / {model.replicas}
        </TableCell>
        <TableCell>
          <ServiceStateBadge state={model.state} />
        </TableCell>
        <TableCell className="whitespace-nowrap text-text-secondary">
          {formatServiceDate(model.createdAt)}
        </TableCell>
        <TableCell className="text-end">
          <Button variant="ghost" size="sm" onClick={onToggle}>
            {t('tgcAihub.modelCenter.service.details')}
          </Button>
        </TableCell>
      </TableRow>
      {expanded ? (
        <TableRow className="bg-bg-card/30 hover:bg-bg-card/30">
          <TableCell colSpan={10} className="py-4">
            <ServiceDetailGrid>
              <ServiceDetailItem
                label={t('tgcAihub.modelCenter.service.deployments.backend')}
              >
                {model.backend || '-'}
              </ServiceDetailItem>
              <ServiceDetailItem
                label={t(
                  'tgcAihub.modelCenter.service.deployments.backendVersion',
                )}
              >
                {model.backendVersion || '-'}
              </ServiceDetailItem>
              <ServiceDetailItem
                label={t('tgcAihub.modelCenter.service.deployments.image')}
              >
                {model.imageName || '-'}
              </ServiceDetailItem>
              <ServiceDetailItem
                label={t('tgcAihub.modelCenter.service.deployments.sourcePath')}
              >
                {model.sourceRef || '-'}
              </ServiceDetailItem>
              <ServiceDetailItem
                label={t(
                  'tgcAihub.modelCenter.service.deployments.distributed',
                )}
              >
                {model.distributedInference || '-'}
              </ServiceDetailItem>
              <ServiceDetailItem
                label={t(
                  'tgcAihub.modelCenter.service.deployments.environment',
                )}
              >
                {model.envNames.length ? model.envNames.join(', ') : '-'}
              </ServiceDetailItem>
              <ServiceDetailItem
                label={t('tgcAihub.modelCenter.common.updatedAt')}
              >
                {formatServiceDate(model.updatedAt)}
              </ServiceDetailItem>
              <ServiceDetailItem
                label={t(
                  'tgcAihub.modelCenter.service.deployments.stateMessage',
                )}
              >
                {model.stateMessage || '-'}
              </ServiceDetailItem>
            </ServiceDetailGrid>
          </TableCell>
        </TableRow>
      ) : null}
    </>
  );
}

function DeploymentInstanceTable({
  items,
}: {
  items: DeploymentInstanceRecord[];
}) {
  const { t } = useTranslation();
  if (!items.length) {
    return (
      <ModelCenterSectionState
        kind="empty"
        title={t('tgcAihub.modelCenter.service.deployments.instanceEmpty')}
        description={t(
          'tgcAihub.modelCenter.service.deployments.instanceEmptyDescription',
        )}
      />
    );
  }
  return (
    <Table className="min-w-[780px]">
      <TableHeader>
        <TableRow>
          <TableHead>{t('tgcAihub.modelCenter.service.name')}</TableHead>
          <TableHead>
            {t('tgcAihub.modelCenter.service.deployments.model')}
          </TableHead>
          <TableHead>{t('tgcAihub.modelCenter.common.status')}</TableHead>
          <TableHead>
            {t('tgcAihub.modelCenter.service.deployments.worker')}
          </TableHead>
          <TableHead>{t('tgcAihub.modelCenter.common.createdAt')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((instance) => (
          <TableRow key={instance.id}>
            <TableCell>
              <span className="flex items-center gap-2">
                <LucideServer className="size-4 text-text-secondary" />
                {instance.name}
              </span>
            </TableCell>
            <TableCell>
              {instance.modelName || instance.modelId || '-'}
            </TableCell>
            <TableCell>
              <ServiceStateBadge state={instance.state ?? 'unknown'} />
            </TableCell>
            <TableCell>{instance.worker || '-'}</TableCell>
            <TableCell className="whitespace-nowrap text-text-secondary">
              {formatServiceDate(instance.createdAt)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
