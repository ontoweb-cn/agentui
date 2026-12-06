import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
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
import { Textarea } from '@/components/ui/textarea';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LucideBox,
  LucideChevronDown,
  LucideChevronRight,
  LucidePencil,
  LucidePlus,
  LucideRotateCw,
  LucideServer,
  LucideTrash2,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { ModelCenterPageFrame } from '../components/page-frame';
import { ModelCenterSectionState } from '../components/section-state';
import { modelCenterKeys } from '../query-keys';
import {
  createDeployment,
  deleteDeployment,
  listDeploymentInstances,
  listDeploymentModels,
  restartDeployment,
  stopModelInstance,
  updateDeployment,
} from '../service-api/deployments';
import type {
  DeploymentInstanceRecord,
  DeploymentModelRecord,
  DeploymentMutationPayload,
} from '../service-api/types';
import {
  ServiceConfirmDialog,
  ServiceFormDialog,
  splitCommaList,
} from './service-dialogs';
import {
  ServiceDetailGrid,
  ServiceDetailItem,
  ServicePageState,
  ServicePagination,
  ServiceStateBadge,
  ServiceToolbar,
  formatServiceDate,
  sourceLabel,
  truncateMiddle,
} from './service-ui';

type DeploymentTab = 'models' | 'instances';

interface DeploymentFormValue {
  name: string;
  source: DeploymentMutationPayload['source'];
  sourceRef: string;
  description: string;
  categoriesText: string;
  clusterId: string;
  replicas: string;
  backend: string;
  backendVersion: string;
  backendParameters: string;
  imageName: string;
  envText: string;
  runCommand: string;
  accessPolicy: NonNullable<DeploymentMutationPayload['accessPolicy']>;
  placementStrategy: NonNullable<
    DeploymentMutationPayload['placementStrategy']
  >;
  restartOnError: boolean;
  revisionHistoryLimit: string;
}

const EMPTY_DEPLOYMENT_FORM: DeploymentFormValue = {
  name: '',
  source: 'local_path',
  sourceRef: '',
  description: '',
  categoriesText: 'llm',
  clusterId: '',
  replicas: '1',
  backend: '',
  backendVersion: '',
  backendParameters: '',
  imageName: '',
  envText: '',
  runCommand: '',
  accessPolicy: 'authed',
  placementStrategy: 'spread',
  restartOnError: true,
  revisionHistoryLimit: '10',
};

export default function DeploymentsPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { features, isLoading: featuresLoading } = useFeatureFlags();
  const enabled = features?.aistack === true;
  const [tab, setTab] = useState<DeploymentTab>('models');
  const [keyword, setKeyword] = useState('');
  const [clusterId, setClusterId] = useState('');
  const [category, setCategory] = useState('');
  const [state, setState] = useState('');
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<DeploymentModelRecord | null>(null);
  const [formError, setFormError] = useState('');
  const [deleteTargets, setDeleteTargets] = useState<DeploymentModelRecord[]>(
    [],
  );
  const [restartTarget, setRestartTarget] =
    useState<DeploymentModelRecord | null>(null);
  const [stopInstanceTarget, setStopInstanceTarget] =
    useState<DeploymentInstanceRecord | null>(null);

  const query = {
    keyword,
    clusterId: clusterId || undefined,
    category: category || undefined,
    state: state || undefined,
    page,
    pageSize: 20,
  };
  const instanceQuery = { keyword, page, pageSize: 20 };
  const modelsQuery = useQuery({
    queryKey: modelCenterKeys.deployments(query),
    queryFn: () => listDeploymentModels(query),
    enabled: enabled && tab === 'models',
    retry: false,
  });
  const instancesQuery = useQuery({
    queryKey: modelCenterKeys.deploymentInstances(instanceQuery),
    queryFn: () => listDeploymentInstances(instanceQuery),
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
  const saveMutation = useMutation({
    mutationFn: async (payload: DeploymentMutationPayload) => {
      if (editing) await updateDeployment(editing.id, payload);
      else await createDeployment(payload);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: modelCenterKeys.deploymentLists(),
      });
      await queryClient.invalidateQueries({
        queryKey: modelCenterKeys.overview(),
      });
      toast.success(t('tgcAihub.modelCenter.service.deployments.saved'));
      setDialogOpen(false);
      setEditing(null);
      setFormError('');
    },
  });
  const deleteMutation = useMutation({
    mutationFn: async (deployments: DeploymentModelRecord[]) => {
      for (const deployment of deployments) {
        await deleteDeployment(deployment.id);
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: modelCenterKeys.deploymentLists(),
      });
      toast.success(t('tgcAihub.modelCenter.service.deployments.deleted'));
      setDeleteTargets([]);
      setSelectedIds(new Set());
    },
    onError: (error) => toast.error((error as Error).message),
  });
  const restartMutation = useMutation({
    mutationFn: (deployment: DeploymentModelRecord) =>
      restartDeployment(deployment.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: modelCenterKeys.deploymentLists(),
      });
      toast.success(t('tgcAihub.modelCenter.service.deployments.restarted'));
      setRestartTarget(null);
    },
    onError: (error) => toast.error((error as Error).message),
  });
  const stopInstanceMutation = useMutation({
    mutationFn: (instance: DeploymentInstanceRecord) =>
      stopModelInstance(instance.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: modelCenterKeys.deploymentLists(),
      });
      toast.success(
        t('tgcAihub.modelCenter.service.deployments.instanceStopped'),
      );
      setStopInstanceTarget(null);
    },
    onError: (error) => toast.error((error as Error).message),
  });

  const saveDeployment = async (value: DeploymentFormValue) => {
    if (!value.name.trim()) {
      throw new Error(t('tgcAihub.modelCenter.service.form.nameRequired'));
    }
    if (!value.sourceRef.trim()) {
      throw new Error(t('tgcAihub.modelCenter.service.form.sourceRequired'));
    }
    await saveMutation.mutateAsync({
      name: value.name,
      source: value.source,
      sourceRef: value.sourceRef,
      description: value.description,
      categories: splitCommaList(value.categoriesText),
      clusterId: value.clusterId,
      replicas: Number.isFinite(Number(value.replicas))
        ? Number(value.replicas)
        : 1,
      backend: value.backend,
      backendVersion: value.backendVersion,
      backendParameters: value.backendParameters,
      imageName: value.imageName,
      envText: value.envText,
      runCommand: value.runCommand,
      accessPolicy: value.accessPolicy,
      placementStrategy: value.placementStrategy,
      restartOnError: value.restartOnError,
      revisionHistoryLimit: Number(value.revisionHistoryLimit) || 10,
    });
  };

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
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setEditing(null);
                setFormError('');
                setDialogOpen(true);
              }}
            >
              <LucidePlus />
              {t('tgcAihub.modelCenter.service.deployments.deployModel')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={selectedIds.size === 0}
              onClick={() =>
                setDeleteTargets(
                  models.filter((model) => selectedIds.has(model.id)),
                )
              }
            >
              <LucideTrash2 />
              {t('tgcAihub.modelCenter.service.deployments.deleteSelected')}
            </Button>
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
              selectedIds={selectedIds}
              expandedId={expandedId}
              onSelect={(id, checked) =>
                setSelectedIds((current) => {
                  const next = new Set(current);
                  if (checked) next.add(id);
                  else next.delete(id);
                  return next;
                })
              }
              onSelectAll={(checked) =>
                setSelectedIds(
                  checked
                    ? new Set(models.map((model) => model.id))
                    : new Set(),
                )
              }
              onToggle={(id) =>
                setExpandedId((current) => (current === id ? null : id))
              }
              onEdit={(model) => {
                setEditing(model);
                setFormError('');
                setDialogOpen(true);
              }}
              onRestart={setRestartTarget}
              onDelete={(model) => setDeleteTargets([model])}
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
            <DeploymentInstanceTable
              items={instances}
              onStop={setStopInstanceTarget}
            />
          </ServicePageState>
          <ServicePagination
            page={page}
            total={instancesQuery.data?.total ?? 0}
            totalPages={instancesQuery.data?.totalPages ?? 1}
            onPageChange={setPage}
          />
        </TabsContent>
      </Tabs>
      <DeploymentDialog
        open={dialogOpen}
        deployment={editing}
        busy={saveMutation.isPending}
        error={formError}
        onOpenChange={(next) => {
          setDialogOpen(next);
          if (!next) {
            setEditing(null);
            setFormError('');
          }
        }}
        onSave={async (value) => {
          setFormError('');
          try {
            await saveDeployment(value);
          } catch (error) {
            setFormError((error as Error).message);
          }
        }}
      />
      <ServiceConfirmDialog
        open={deleteTargets.length > 0}
        title={t('tgcAihub.modelCenter.service.deployments.deleteTitle')}
        description={t(
          'tgcAihub.modelCenter.service.deployments.deleteDescription',
          { count: deleteTargets.length },
        )}
        confirmLabel={t('tgcAihub.modelCenter.common.delete')}
        busy={deleteMutation.isPending}
        onOpenChange={(open) => {
          if (!open) setDeleteTargets([]);
        }}
        onConfirm={() => deleteMutation.mutate(deleteTargets)}
      />
      <ServiceConfirmDialog
        open={Boolean(restartTarget)}
        title={t('tgcAihub.modelCenter.service.deployments.restartTitle')}
        description={t(
          'tgcAihub.modelCenter.service.deployments.restartDescription',
          { name: restartTarget?.name ?? '' },
        )}
        confirmLabel={t('tgcAihub.modelCenter.service.action.restart')}
        busy={restartMutation.isPending}
        onOpenChange={(open) => {
          if (!open) setRestartTarget(null);
        }}
        onConfirm={() => {
          if (restartTarget) restartMutation.mutate(restartTarget);
        }}
      />
      <ServiceConfirmDialog
        open={Boolean(stopInstanceTarget)}
        title={t('tgcAihub.modelCenter.service.deployments.stopInstanceTitle')}
        description={t(
          'tgcAihub.modelCenter.service.deployments.stopInstanceDescription',
          { name: stopInstanceTarget?.name ?? '' },
        )}
        confirmLabel={t('tgcAihub.modelCenter.service.action.stop')}
        busy={stopInstanceMutation.isPending}
        onOpenChange={(open) => {
          if (!open) setStopInstanceTarget(null);
        }}
        onConfirm={() => {
          if (stopInstanceTarget) {
            stopInstanceMutation.mutate(stopInstanceTarget);
          }
        }}
      />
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

function DeploymentModelTable({
  items,
  selectedIds,
  expandedId,
  onSelect,
  onSelectAll,
  onToggle,
  onEdit,
  onRestart,
  onDelete,
}: {
  items: DeploymentModelRecord[];
  selectedIds: Set<string>;
  expandedId: string | null;
  onSelect: (id: string, checked: boolean) => void;
  onSelectAll: (checked: boolean) => void;
  onToggle: (id: string) => void;
  onEdit: (model: DeploymentModelRecord) => void;
  onRestart: (model: DeploymentModelRecord) => void;
  onDelete: (model: DeploymentModelRecord) => void;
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
              checked={
                selectedIds.size === items.length
                  ? true
                  : selectedIds.size > 0
                    ? 'indeterminate'
                    : false
              }
              onCheckedChange={(checked) => onSelectAll(checked === true)}
              aria-label={t('tgcAihub.modelCenter.service.selectAll')}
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
              selected={selectedIds.has(model.id)}
              expanded={expanded}
              onSelect={(checked) => onSelect(model.id, checked)}
              onToggle={() => onToggle(model.id)}
              onEdit={() => onEdit(model)}
              onRestart={() => onRestart(model)}
              onDelete={() => onDelete(model)}
            />
          );
        })}
      </TableBody>
    </Table>
  );
}

function FragmentRow({
  model,
  selected,
  expanded,
  onSelect,
  onToggle,
  onEdit,
  onRestart,
  onDelete,
}: {
  model: DeploymentModelRecord;
  selected: boolean;
  expanded: boolean;
  onSelect: (checked: boolean) => void;
  onToggle: () => void;
  onEdit: () => void;
  onRestart: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <TableRow data-state={selected ? 'selected' : undefined}>
        <TableCell>
          <Checkbox
            checked={selected}
            onCheckedChange={(checked) => onSelect(checked === true)}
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
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onEdit}
            title={t('tgcAihub.modelCenter.service.action.edit')}
          >
            <LucidePencil />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onRestart}
            title={t('tgcAihub.modelCenter.service.action.restart')}
          >
            <LucideRotateCw />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onDelete}
            title={t('tgcAihub.modelCenter.common.delete')}
          >
            <LucideTrash2 />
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
  onStop,
}: {
  items: DeploymentInstanceRecord[];
  onStop: (instance: DeploymentInstanceRecord) => void;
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
          <TableHead className="text-end">
            {t('tgcAihub.modelCenter.service.actions')}
          </TableHead>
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
            <TableCell className="text-end">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onStop(instance)}
              >
                {t('tgcAihub.modelCenter.service.action.stop')}
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function DeploymentDialog({
  open,
  deployment,
  busy,
  error,
  onOpenChange,
  onSave,
}: {
  open: boolean;
  deployment: DeploymentModelRecord | null;
  busy: boolean;
  error: string;
  onOpenChange: (open: boolean) => void;
  onSave: (value: DeploymentFormValue) => void;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState<DeploymentFormValue>(
    EMPTY_DEPLOYMENT_FORM,
  );

  useEffect(() => {
    if (!open) return;
    setValue(
      deployment
        ? {
            name: deployment.name,
            source:
              (deployment.source as DeploymentFormValue['source']) ??
              'local_path',
            sourceRef: deployment.sourceRef ?? '',
            description: deployment.description ?? '',
            categoriesText: deployment.categories.join(', '),
            clusterId: deployment.clusterId ?? '',
            replicas: String(deployment.replicas || 1),
            backend: deployment.backend ?? '',
            backendVersion: deployment.backendVersion ?? '',
            backendParameters: deployment.backendParameters ?? '',
            imageName: deployment.imageName ?? '',
            envText: Object.entries(deployment.env ?? {})
              .map(([key, envValue]) => `${key}=${envValue}`)
              .join('\n'),
            runCommand: '',
            accessPolicy:
              (deployment.accessPolicy as DeploymentFormValue['accessPolicy']) ??
              'authed',
            placementStrategy:
              (deployment.placementStrategy as DeploymentFormValue['placementStrategy']) ??
              'spread',
            restartOnError: deployment.restartOnError ?? true,
            revisionHistoryLimit: String(deployment.revisionHistoryLimit ?? 10),
          }
        : EMPTY_DEPLOYMENT_FORM,
    );
  }, [open, deployment]);

  const update = (key: keyof DeploymentFormValue, next: string | boolean) =>
    setValue((current) => ({ ...current, [key]: next }));

  return (
    <ServiceFormDialog
      open={open}
      title={t(
        deployment
          ? 'tgcAihub.modelCenter.service.deployments.editTitle'
          : 'tgcAihub.modelCenter.service.deployments.createTitle',
      )}
      description={t(
        'tgcAihub.modelCenter.service.deployments.formDescription',
      )}
      busy={busy}
      error={error}
      submitLabel={t('tgcAihub.modelCenter.service.save')}
      onOpenChange={onOpenChange}
      onSubmit={() => onSave(value)}
    >
      <div className="grid gap-4 md:grid-cols-2">
        <FormField label={t('tgcAihub.modelCenter.service.name')} required>
          <Input
            value={value.name}
            onChange={(e) => update('name', e.target.value)}
          />
        </FormField>
        <FormField label={t('tgcAihub.modelCenter.service.source')}>
          <Select
            value={value.source}
            onValueChange={(source) =>
              update('source', source as DeploymentFormValue['source'])
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="huggingface">Hugging Face</SelectItem>
              <SelectItem value="model_scope">ModelScope</SelectItem>
              <SelectItem value="local_path">
                {t('tgcAihub.modelCenter.create.localPath')}
              </SelectItem>
            </SelectContent>
          </Select>
        </FormField>
      </div>
      <FormField
        label={t('tgcAihub.modelCenter.service.deployments.sourceRef')}
        required
      >
        <Input
          value={value.sourceRef}
          onChange={(e) => update('sourceRef', e.target.value)}
          placeholder="Qwen/Qwen3 or /var/lib/models/qwen"
        />
      </FormField>
      <div className="grid gap-4 md:grid-cols-3">
        <FormField label={t('tgcAihub.modelCenter.service.type')}>
          <Input
            value={value.categoriesText}
            onChange={(e) => update('categoriesText', e.target.value)}
            placeholder="llm, embedding"
          />
        </FormField>
        <FormField label={t('tgcAihub.modelCenter.service.cluster')}>
          <Input
            type="number"
            value={value.clusterId}
            onChange={(e) => update('clusterId', e.target.value)}
          />
        </FormField>
        <FormField label={t('tgcAihub.modelCenter.service.replicas')}>
          <Input
            type="number"
            min="0"
            value={value.replicas}
            onChange={(e) => update('replicas', e.target.value)}
          />
        </FormField>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <FormField
          label={t('tgcAihub.modelCenter.service.deployments.backend')}
        >
          <Input
            value={value.backend}
            onChange={(e) => update('backend', e.target.value)}
            placeholder="vLLM"
          />
        </FormField>
        <FormField
          label={t('tgcAihub.modelCenter.service.deployments.backendVersion')}
        >
          <Input
            value={value.backendVersion}
            onChange={(e) => update('backendVersion', e.target.value)}
          />
        </FormField>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <FormField label={t('tgcAihub.modelCenter.service.deployments.image')}>
          <Input
            value={value.imageName}
            onChange={(e) => update('imageName', e.target.value)}
          />
        </FormField>
        <FormField
          label={t('tgcAihub.modelCenter.service.routes.accessPolicy')}
        >
          <Select
            value={value.accessPolicy}
            onValueChange={(accessPolicy) =>
              update(
                'accessPolicy',
                accessPolicy as DeploymentFormValue['accessPolicy'],
              )
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="public">public</SelectItem>
              <SelectItem value="authed">authed</SelectItem>
              <SelectItem value="allowed_principals">
                allowed_principals
              </SelectItem>
            </SelectContent>
          </Select>
        </FormField>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <FormField
          label={t('tgcAihub.modelCenter.service.deployments.placement')}
        >
          <Select
            value={value.placementStrategy}
            onValueChange={(placementStrategy) =>
              update(
                'placementStrategy',
                placementStrategy as DeploymentFormValue['placementStrategy'],
              )
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="spread">spread</SelectItem>
              <SelectItem value="binpack">binpack</SelectItem>
            </SelectContent>
          </Select>
        </FormField>
        <FormField
          label={t(
            'tgcAihub.modelCenter.service.deployments.revisionHistoryLimit',
          )}
        >
          <Input
            type="number"
            value={value.revisionHistoryLimit}
            onChange={(e) => update('revisionHistoryLimit', e.target.value)}
          />
        </FormField>
      </div>
      <FormField
        label={t('tgcAihub.modelCenter.service.deployments.environment')}
      >
        <Textarea
          rows={3}
          value={value.envText}
          onChange={(e) => update('envText', e.target.value)}
          placeholder={'VLLM_ENGINE_READY_TIMEOUT_S=600\nHF_HOME=/data/hf'}
        />
      </FormField>
      <div className="grid gap-4 md:grid-cols-2">
        <FormField
          label={t(
            'tgcAihub.modelCenter.service.deployments.backendParameters',
          )}
        >
          <Textarea
            rows={3}
            value={value.backendParameters}
            onChange={(e) => update('backendParameters', e.target.value)}
            placeholder="--max-model-len=32768"
          />
        </FormField>
        <FormField
          label={t('tgcAihub.modelCenter.service.deployments.runCommand')}
        >
          <Textarea
            rows={3}
            value={value.runCommand}
            onChange={(e) => update('runCommand', e.target.value)}
          />
        </FormField>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <Checkbox
          checked={value.restartOnError}
          onCheckedChange={(checked) =>
            update('restartOnError', checked === true)
          }
        />
        {t('tgcAihub.modelCenter.service.deployments.restartOnError')}
      </label>
      <FormField label={t('tgcAihub.modelCenter.service.description')}>
        <Textarea
          rows={3}
          value={value.description}
          onChange={(e) => update('description', e.target.value)}
        />
      </FormField>
    </ServiceFormDialog>
  );
}

function FormField({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="grid gap-1.5 text-sm">
      <span className="text-text-secondary">
        {label}
        {required ? ' *' : ''}
      </span>
      {children}
    </label>
  );
}
