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
import { Textarea } from '@/components/ui/textarea';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LucideChevronDown,
  LucideChevronRight,
  LucidePencil,
  LucidePlus,
  LucideTrash2,
  LucideZap,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { ModelCenterPageFrame } from '../components/page-frame';
import { ModelCenterSectionState } from '../components/section-state';
import { modelCenterKeys } from '../query-keys';
import {
  createCacheService,
  deleteCacheService,
  listCacheProviders,
  listCacheServices,
  updateCacheService,
} from '../service-api/cache';
import type {
  CacheProviderRecord,
  CacheServiceMutationPayload,
  CacheServiceRecord,
} from '../service-api/types';
import {
  ServiceConfirmDialog,
  ServiceFormDialog,
  formatJsonObject,
  parseJsonObject,
} from './service-dialogs';
import {
  ServiceDetailGrid,
  ServiceDetailItem,
  ServicePageState,
  ServicePagination,
  ServiceStateBadge,
  ServiceToolbar,
  formatServiceDate,
} from './service-ui';

interface CacheFormValue {
  name: string;
  providerName: string;
  providerVersion: string;
  clusterId: string;
  workerId: string;
  workerSelectorText: string;
  configText: string;
  restartOnError: boolean;
}

const EMPTY_CACHE_FORM: CacheFormValue = {
  name: '',
  providerName: '',
  providerVersion: '',
  clusterId: '1',
  workerId: '',
  workerSelectorText: '',
  configText: '',
  restartOnError: true,
};

export default function CacheServicesPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { features, isLoading: featuresLoading } = useFeatureFlags();
  const enabled = features?.aistack === true;
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<CacheServiceRecord | null>(null);
  const [formError, setFormError] = useState('');
  const [deleteTargets, setDeleteTargets] = useState<CacheServiceRecord[]>([]);
  const query = { keyword, page, pageSize: 20 };
  const cacheQuery = useQuery({
    queryKey: modelCenterKeys.cacheServices(query),
    queryFn: () => listCacheServices(query),
    enabled,
    retry: false,
  });
  const providersQuery = useQuery({
    queryKey: modelCenterKeys.cacheProviders(),
    queryFn: listCacheProviders,
    enabled,
    retry: false,
  });
  const items = useMemo(
    () => cacheQuery.data?.items ?? [],
    [cacheQuery.data?.items],
  );
  const providers = useMemo(
    () => providersQuery.data ?? [],
    [providersQuery.data],
  );
  const saveMutation = useMutation({
    mutationFn: async (payload: CacheServiceMutationPayload) => {
      if (editing) await updateCacheService(editing.id, payload);
      else await createCacheService(payload);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: modelCenterKeys.cacheServiceLists(),
      });
      toast.success(t('models.center.service.cacheServices.saved'));
      setDialogOpen(false);
      setEditing(null);
      setFormError('');
    },
  });
  const deleteMutation = useMutation({
    mutationFn: async (services: CacheServiceRecord[]) => {
      for (const service of services) await deleteCacheService(service.id);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: modelCenterKeys.cacheServiceLists(),
      });
      toast.success(t('models.center.service.cacheServices.deleted'));
      setDeleteTargets([]);
      setSelectedIds(new Set());
    },
    onError: (error) => toast.error((error as Error).message),
  });

  const saveCache = async (value: CacheFormValue) => {
    if (!value.name.trim()) {
      throw new Error(t('models.center.service.form.nameRequired'));
    }
    if (!value.providerName) {
      throw new Error(t('models.center.service.form.providerRequired'));
    }
    if (!value.clusterId) {
      throw new Error(t('models.center.service.form.clusterRequired'));
    }
    let config: Record<string, unknown> | undefined;
    let workerSelector: Record<string, unknown> = {};
    try {
      config = value.configText.trim()
        ? parseJsonObject(value.configText)
        : undefined;
      workerSelector = parseJsonObject(value.workerSelectorText);
    } catch {
      throw new Error(t('models.center.service.form.invalidJson'));
    }
    await saveMutation.mutateAsync({
      name: value.name,
      providerName: value.providerName,
      providerVersion: value.providerVersion,
      clusterId: value.clusterId,
      workerId: value.workerId,
      workerSelector,
      config,
      restartOnError: value.restartOnError,
    });
  };

  if (featuresLoading) {
    return (
      <ModelCenterSectionState
        kind="loading"
        title={t('models.center.common.loading')}
      />
    );
  }
  if (!enabled) {
    return (
      <ModelCenterSectionState
        kind="disabled"
        title={t('models.center.featureDisabled.aistackTitle')}
        description={t(
          'models.center.featureDisabled.aistackDescription',
        )}
      />
    );
  }

  return (
    <ModelCenterPageFrame
      title={t('models.center.service.cacheServices.title')}
      description={t('models.center.service.cacheServices.description')}
    >
      <ServiceToolbar
        search={keyword}
        onSearchChange={(value) => {
          setKeyword(value);
          setPage(1);
        }}
        searchPlaceholder={t(
          'models.center.service.cacheServices.search',
        )}
        isFetching={cacheQuery.isFetching}
        onRefresh={() => void cacheQuery.refetch()}
      >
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
          {t('models.center.service.cacheServices.add')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={selectedIds.size === 0}
          onClick={() =>
            setDeleteTargets(
              items.filter((service) => selectedIds.has(service.id)),
            )
          }
        >
          <LucideTrash2 />
          {t('models.center.service.cacheServices.delete')}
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
          <Table rootClassName="max-h-[64vh]" className="min-w-[1180px]">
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
                    onCheckedChange={(checked) =>
                      setSelectedIds(
                        checked
                          ? new Set(items.map((service) => service.id))
                          : new Set(),
                      )
                    }
                    aria-label={t('models.center.service.selectAll')}
                  />
                </TableHead>
                <TableHead className="w-10" />
                <TableHead>{t('models.center.service.name')}</TableHead>
                <TableHead>
                  {t('models.center.service.cacheServices.provider')}
                </TableHead>
                <TableHead className="hidden md:table-cell">
                  {t(
                    'models.center.service.cacheServices.providerVersion',
                  )}
                </TableHead>
                <TableHead className="hidden md:table-cell">
                  {t('models.center.service.cluster')}
                </TableHead>
                <TableHead>{t('models.center.common.status')}</TableHead>
                <TableHead className="hidden md:table-cell">
                  {t('models.center.service.cacheServices.healthy')}
                </TableHead>
                <TableHead className="hidden md:table-cell">
                  {t('models.center.common.updatedAt')}
                </TableHead>
                <TableHead className="text-end">
                  {t('models.center.service.actions')}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((service) => (
                <CacheRows
                  key={service.id}
                  service={service}
                  selected={selectedIds.has(service.id)}
                  expanded={expandedId === service.id}
                  onSelect={(checked) =>
                    setSelectedIds((current) => {
                      const next = new Set(current);
                      if (checked) next.add(service.id);
                      else next.delete(service.id);
                      return next;
                    })
                  }
                  onToggle={() =>
                    setExpandedId((current) =>
                      current === service.id ? null : service.id,
                    )
                  }
                  onEdit={() => {
                    setEditing(service);
                    setFormError('');
                    setDialogOpen(true);
                  }}
                  onDelete={() => setDeleteTargets([service])}
                />
              ))}
            </TableBody>
          </Table>
        ) : (
          <ModelCenterSectionState
            kind="empty"
            title={t('models.center.service.cacheServices.empty')}
            description={t(
              'models.center.service.cacheServices.emptyDescription',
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

      <CacheDialog
        open={dialogOpen}
        service={editing}
        providers={providers}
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
            await saveCache(value);
          } catch (error) {
            setFormError((error as Error).message);
          }
        }}
      />
      <ServiceConfirmDialog
        open={deleteTargets.length > 0}
        title={t('models.center.service.cacheServices.deleteTitle')}
        description={t(
          'models.center.service.cacheServices.deleteDescription',
          { count: deleteTargets.length },
        )}
        confirmLabel={t('models.center.common.delete')}
        busy={deleteMutation.isPending}
        onOpenChange={(open) => {
          if (!open) setDeleteTargets([]);
        }}
        onConfirm={() => deleteMutation.mutate(deleteTargets)}
      />
    </ModelCenterPageFrame>
  );
}

function CacheRows({
  service,
  selected,
  expanded,
  onSelect,
  onToggle,
  onEdit,
  onDelete,
}: {
  service: CacheServiceRecord;
  selected: boolean;
  expanded: boolean;
  onSelect: (checked: boolean) => void;
  onToggle: () => void;
  onEdit: () => void;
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
            aria-label={t('models.center.service.select')}
          />
        </TableCell>
        <TableCell>
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={onToggle}
            aria-label={t('models.center.service.details')}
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
        <TableCell className="hidden md:table-cell">{service.providerVersion || '-'}</TableCell>
        <TableCell className="hidden md:table-cell">
          {service.clusterId ? `#${service.clusterId}` : '-'}
        </TableCell>
        <TableCell>
          <ServiceStateBadge state={service.state} healthy={service.healthy} />
        </TableCell>
        <TableCell className="hidden md:table-cell">
          {service.healthy === true
            ? t('models.center.service.cacheServices.healthyYes')
            : service.healthy === false
              ? t('models.center.service.cacheServices.healthyNo')
              : '-'}
        </TableCell>
        <TableCell className="hidden md:table-cell whitespace-nowrap text-text-secondary">
          {formatServiceDate(service.updatedAt)}
        </TableCell>
        <TableCell className="text-end">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onEdit}
            title={t('models.center.service.action.edit')}
            aria-label={t('models.center.service.action.edit')}
          >
            <LucidePencil />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onDelete}
            title={t('models.center.common.delete')}
            aria-label={t('models.center.common.delete')}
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
                label={t('models.center.service.cacheServices.worker')}
              >
                {service.worker || '-'}
              </ServiceDetailItem>
              <ServiceDetailItem
                label={t(
                  'models.center.service.cacheServices.workerSelector',
                )}
              >
                {service.workerSelector || '-'}
              </ServiceDetailItem>
              <ServiceDetailItem
                label={t(
                  'models.center.service.cacheServices.configSummary',
                )}
              >
                {service.configKeys.length
                  ? service.configKeys.join(', ')
                  : '-'}
              </ServiceDetailItem>
              <ServiceDetailItem
                label={t(
                  'models.center.service.cacheServices.restartOnError',
                )}
              >
                {service.restartOnError
                  ? t('models.center.service.yes')
                  : t('models.center.service.no')}
              </ServiceDetailItem>
              <ServiceDetailItem
                label={t(
                  'models.center.service.cacheServices.stateMessage',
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

function CacheDialog({
  open,
  service,
  providers,
  busy,
  error,
  onOpenChange,
  onSave,
}: {
  open: boolean;
  service: CacheServiceRecord | null;
  providers: CacheProviderRecord[];
  busy: boolean;
  error: string;
  onOpenChange: (open: boolean) => void;
  onSave: (value: CacheFormValue) => void;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState<CacheFormValue>(EMPTY_CACHE_FORM);

  useEffect(() => {
    if (!open) return;
    setValue(
      service
        ? {
            name: service.name,
            providerName: service.providerName ?? '',
            providerVersion: service.providerVersion ?? '',
            clusterId: service.clusterId ?? '1',
            workerId: service.workerId ?? '',
            workerSelectorText: formatJsonObject(service.workerSelectorValue),
            configText: '',
            restartOnError: service.restartOnError,
          }
        : EMPTY_CACHE_FORM,
    );
  }, [open, service]);

  const selectedProvider = providers.find(
    (provider) => provider.name === value.providerName,
  );
  const update = (key: keyof CacheFormValue, next: string | boolean) =>
    setValue((current) => ({ ...current, [key]: next }));

  return (
    <ServiceFormDialog
      open={open}
      title={t(
        service
          ? 'models.center.service.cacheServices.editTitle'
          : 'models.center.service.cacheServices.createTitle',
      )}
      description={t(
        'models.center.service.cacheServices.formDescription',
      )}
      busy={busy}
      error={error}
      submitLabel={t('models.center.service.save')}
      onOpenChange={onOpenChange}
      onSubmit={() => onSave(value)}
    >
      <div className="grid gap-4 md:grid-cols-2">
        <FormField label={t('models.center.service.name')} required>
          <Input
            value={value.name}
            onChange={(e) => update('name', e.target.value)}
          />
        </FormField>
        <FormField
          label={t('models.center.service.cacheServices.provider')}
          required
        >
          <Select
            value={value.providerName}
            onValueChange={(providerName) =>
              setValue((current) => ({
                ...current,
                providerName,
                providerVersion: '',
              }))
            }
          >
            <SelectTrigger>
              <SelectValue
                placeholder={t(
                  'models.center.service.cacheServices.providerPlaceholder',
                )}
              />
            </SelectTrigger>
            <SelectContent>
              {providers.map((provider) => (
                <SelectItem key={provider.name} value={provider.name}>
                  {provider.displayName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <FormField
          label={t(
            'models.center.service.cacheServices.providerVersion',
          )}
        >
          <Select
            value={value.providerVersion || 'default'}
            onValueChange={(providerVersion) =>
              update(
                'providerVersion',
                providerVersion === 'default' ? '' : providerVersion,
              )
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="default">
                {t('models.center.service.form.defaultVersion')}
              </SelectItem>
              {(selectedProvider?.versions ?? []).map((version) => (
                <SelectItem key={version} value={version}>
                  {version}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        <FormField label={t('models.center.service.cluster')} required>
          <Input
            type="number"
            value={value.clusterId}
            onChange={(e) => update('clusterId', e.target.value)}
          />
        </FormField>
        <FormField
          label={t('models.center.service.cacheServices.workerId')}
        >
          <Input
            type="number"
            value={value.workerId}
            onChange={(e) => update('workerId', e.target.value)}
          />
        </FormField>
      </div>
      <FormField
        label={t('models.center.service.cacheServices.workerSelector')}
      >
        <Textarea
          rows={3}
          value={value.workerSelectorText}
          onChange={(e) => update('workerSelectorText', e.target.value)}
          placeholder={'{"gpu": "Ascend"} '}
        />
      </FormField>
      <FormField label={t('models.center.service.cacheServices.config')}>
        <Textarea
          rows={5}
          value={value.configText}
          onChange={(e) => update('configText', e.target.value)}
          placeholder={'{"ram_size": 20}'}
        />
      </FormField>
      <label className="flex items-center gap-2 text-sm">
        <Checkbox
          checked={value.restartOnError}
          onCheckedChange={(checked) =>
            update('restartOnError', checked === true)
          }
        />
        {t('models.center.service.cacheServices.restartOnError')}
      </label>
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
