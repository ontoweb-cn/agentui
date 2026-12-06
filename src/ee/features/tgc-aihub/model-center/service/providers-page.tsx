import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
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
  LucideFlaskConical,
  LucidePencil,
  LucidePlus,
  LucideTrash2,
  LucideWebhook,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { ModelCenterPageFrame } from '../components/page-frame';
import { ModelCenterSectionState } from '../components/section-state';
import { modelCenterKeys } from '../query-keys';
import {
  createServiceProvider,
  deleteServiceProvider,
  listServiceProviders,
  testServiceProviderModel,
  updateServiceProvider,
} from '../service-api/providers';
import type {
  ProviderMutationPayload,
  ServiceProviderRecord,
} from '../service-api/types';
import {
  ServiceConfirmDialog,
  ServiceFormDialog,
  splitCommaList,
} from './service-dialogs';
import {
  ServicePageState,
  ServicePagination,
  ServiceToolbar,
  formatServiceDate,
  truncateMiddle,
} from './service-ui';

interface ProviderFormValue {
  name: string;
  description: string;
  providerType: string;
  baseUrl: string;
  apiKey: string;
  timeout: string;
  proxyUrl: string;
  proxyTimeout: string;
  modelsText: string;
}

const EMPTY_PROVIDER_FORM: ProviderFormValue = {
  name: '',
  description: '',
  providerType: 'openai',
  baseUrl: '',
  apiKey: '',
  timeout: '120',
  proxyUrl: '',
  proxyTimeout: '',
  modelsText: '',
};

export default function ProvidersPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { features, isLoading: featuresLoading } = useFeatureFlags();
  const enabled = features?.aistack === true;
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<ServiceProviderRecord | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleteTargets, setDeleteTargets] = useState<ServiceProviderRecord[]>(
    [],
  );
  const query = { keyword, page, pageSize: 20 };
  const providersQuery = useQuery({
    queryKey: modelCenterKeys.providers(query),
    queryFn: () => listServiceProviders(query),
    enabled,
    retry: false,
  });
  const items = useMemo(
    () => providersQuery.data?.items ?? [],
    [providersQuery.data?.items],
  );
  const saveMutation = useMutation({
    mutationFn: async (payload: ProviderMutationPayload) => {
      if (editing) {
        await updateServiceProvider(editing.id, payload);
      } else {
        await createServiceProvider(payload);
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: modelCenterKeys.providerLists(),
      });
      toast.success(t('tgcAihub.modelCenter.service.providers.saved'));
      setDialogOpen(false);
      setEditing(null);
      setFormError('');
    },
  });
  const deleteMutation = useMutation({
    mutationFn: async (providers: ServiceProviderRecord[]) => {
      for (const provider of providers) {
        await deleteServiceProvider(provider.id);
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: modelCenterKeys.providerLists(),
      });
      toast.success(t('tgcAihub.modelCenter.service.providers.deleted'));
      setDeleteTargets([]);
      setSelectedIds(new Set());
    },
    onError: (error) => toast.error((error as Error).message),
  });
  const testMutation = useMutation({
    mutationFn: (provider: ServiceProviderRecord) => {
      const modelName = provider.models[0]?.name;
      if (!modelName) throw new Error('Provider has no model');
      return testServiceProviderModel(provider.id, modelName);
    },
    onSuccess: () => {
      toast.success(t('tgcAihub.modelCenter.service.providers.testSuccess'));
    },
    onError: (error) => toast.error((error as Error).message),
  });

  const saveProvider = async (value: ProviderFormValue) => {
    if (!value.name.trim()) {
      throw new Error(t('tgcAihub.modelCenter.service.form.nameRequired'));
    }
    if (!value.baseUrl.trim()) {
      throw new Error(t('tgcAihub.modelCenter.service.form.baseUrlRequired'));
    }
    if (!editing && !value.apiKey.trim()) {
      throw new Error(
        t('tgcAihub.modelCenter.service.form.providerKeyRequired'),
      );
    }
    const models = splitCommaList(value.modelsText).map((name) => ({
      name,
      category: 'llm',
    }));
    if (!models.length) {
      throw new Error(t('tgcAihub.modelCenter.service.form.modelRequired'));
    }
    await saveMutation.mutateAsync({
      name: value.name,
      description: value.description,
      providerType: value.providerType,
      baseUrl: value.baseUrl,
      apiKey: value.apiKey,
      timeout: Number(value.timeout) || 120,
      proxyUrl: value.proxyUrl,
      proxyTimeout: value.proxyTimeout ? Number(value.proxyTimeout) : undefined,
      models,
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
      title={t('tgcAihub.modelCenter.service.providers.title')}
      description={t('tgcAihub.modelCenter.service.providers.description')}
    >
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
          onClick={() => {
            setEditing(null);
            setFormError('');
            setDialogOpen(true);
          }}
        >
          <LucidePlus />
          {t('tgcAihub.modelCenter.service.providers.add')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={selectedIds.size === 0}
          onClick={() =>
            setDeleteTargets(
              items.filter((provider) => selectedIds.has(provider.id)),
            )
          }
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
                          ? new Set(items.map((provider) => provider.id))
                          : new Set(),
                      )
                    }
                    aria-label={t('tgcAihub.modelCenter.service.selectAll')}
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
                  {t('tgcAihub.modelCenter.common.updatedAt')}
                </TableHead>
                <TableHead className="text-end">
                  {t('tgcAihub.modelCenter.service.actions')}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((provider) => (
                <ProviderRow
                  key={provider.id}
                  provider={provider}
                  selected={selectedIds.has(provider.id)}
                  testing={
                    testMutation.isPending &&
                    testMutation.variables?.id === provider.id
                  }
                  onSelect={(checked) =>
                    setSelectedIds((current) => {
                      const next = new Set(current);
                      if (checked) next.add(provider.id);
                      else next.delete(provider.id);
                      return next;
                    })
                  }
                  onEdit={() => {
                    setEditing(provider);
                    setFormError('');
                    setDialogOpen(true);
                  }}
                  onTest={() => testMutation.mutate(provider)}
                  onDelete={() => setDeleteTargets([provider])}
                />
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

      <ProviderDialog
        open={dialogOpen}
        provider={editing}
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
            await saveProvider(value);
          } catch (error) {
            setFormError((error as Error).message);
          }
        }}
      />
      <ServiceConfirmDialog
        open={deleteTargets.length > 0}
        title={t('tgcAihub.modelCenter.service.providers.deleteTitle')}
        description={t(
          'tgcAihub.modelCenter.service.providers.deleteDescription',
          { count: deleteTargets.length },
        )}
        confirmLabel={t('tgcAihub.modelCenter.common.delete')}
        busy={deleteMutation.isPending}
        onOpenChange={(next) => {
          if (!next) setDeleteTargets([]);
        }}
        onConfirm={() => deleteMutation.mutate(deleteTargets)}
      />
    </ModelCenterPageFrame>
  );
}

function ProviderRow({
  provider,
  selected,
  testing,
  onSelect,
  onEdit,
  onTest,
  onDelete,
}: {
  provider: ServiceProviderRecord;
  selected: boolean;
  testing: boolean;
  onSelect: (checked: boolean) => void;
  onEdit: () => void;
  onTest: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const visibleModels = provider.models.slice(0, 2);
  const hiddenModelCount = Math.max(0, provider.models.length - 2);
  return (
    <TableRow data-state={selected ? 'selected' : undefined}>
      <TableCell>
        <Checkbox
          checked={selected}
          onCheckedChange={(checked) => onSelect(checked === true)}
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
        {formatServiceDate(provider.updatedAt)}
      </TableCell>
      <TableCell className="text-end">
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onEdit}
          title={t('tgcAihub.modelCenter.service.action.edit')}
          aria-label={t('tgcAihub.modelCenter.service.action.edit')}
        >
          <LucidePencil />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={testing || provider.models.length === 0}
          loading={testing}
          onClick={onTest}
        >
          <LucideFlaskConical />
          {t('tgcAihub.modelCenter.service.providers.test')}
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onDelete}
          title={t('tgcAihub.modelCenter.common.delete')}
          aria-label={t('tgcAihub.modelCenter.common.delete')}
        >
          <LucideTrash2 />
        </Button>
      </TableCell>
    </TableRow>
  );
}

function ProviderDialog({
  open,
  provider,
  busy,
  error,
  onOpenChange,
  onSave,
}: {
  open: boolean;
  provider: ServiceProviderRecord | null;
  busy: boolean;
  error: string;
  onOpenChange: (open: boolean) => void;
  onSave: (value: ProviderFormValue) => void;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState<ProviderFormValue>(EMPTY_PROVIDER_FORM);

  useEffect(() => {
    if (!open) return;
    setValue(
      provider
        ? {
            name: provider.name,
            description: provider.description ?? '',
            providerType: provider.providerType ?? 'openai',
            baseUrl: provider.baseUrl ?? '',
            apiKey: '',
            timeout: String(provider.timeout ?? 120),
            proxyUrl: provider.proxyUrl ?? '',
            proxyTimeout: provider.proxyTimeout
              ? String(provider.proxyTimeout)
              : '',
            modelsText: provider.models.map((model) => model.name).join(', '),
          }
        : EMPTY_PROVIDER_FORM,
    );
  }, [open, provider]);

  const update = (key: keyof ProviderFormValue, next: string) =>
    setValue((current) => ({ ...current, [key]: next }));

  return (
    <ServiceFormDialog
      open={open}
      title={t(
        provider
          ? 'tgcAihub.modelCenter.service.providers.editTitle'
          : 'tgcAihub.modelCenter.service.providers.createTitle',
      )}
      description={t('tgcAihub.modelCenter.service.providers.formDescription')}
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
        <FormField label={t('tgcAihub.modelCenter.service.providers.type')}>
          <Input
            value={value.providerType}
            onChange={(e) => update('providerType', e.target.value)}
          />
        </FormField>
      </div>
      <FormField
        label={t('tgcAihub.modelCenter.service.providers.baseUrl')}
        required
      >
        <Input
          value={value.baseUrl}
          onChange={(e) => update('baseUrl', e.target.value)}
          placeholder="https://api.example.com/v1"
        />
      </FormField>
      <FormField label={t('tgcAihub.modelCenter.service.providers.apiKey')}>
        <Input
          type="password"
          value={value.apiKey}
          onChange={(e) => update('apiKey', e.target.value)}
          placeholder={t('tgcAihub.modelCenter.service.providers.apiKeyHint')}
        />
      </FormField>
      <FormField
        label={t('tgcAihub.modelCenter.service.providers.models')}
        required
      >
        <Textarea
          rows={3}
          value={value.modelsText}
          onChange={(e) => update('modelsText', e.target.value)}
          placeholder="gpt-4.1, gpt-4.1-mini"
        />
      </FormField>
      <div className="grid gap-4 md:grid-cols-3">
        <FormField label={t('tgcAihub.modelCenter.service.providers.timeout')}>
          <Input
            type="number"
            value={value.timeout}
            onChange={(e) => update('timeout', e.target.value)}
          />
        </FormField>
        <FormField label={t('tgcAihub.modelCenter.service.providers.proxyUrl')}>
          <Input
            value={value.proxyUrl}
            onChange={(e) => update('proxyUrl', e.target.value)}
          />
        </FormField>
        <FormField
          label={t('tgcAihub.modelCenter.service.providers.proxyTimeout')}
        >
          <Input
            type="number"
            value={value.proxyTimeout}
            onChange={(e) => update('proxyTimeout', e.target.value)}
          />
        </FormField>
      </div>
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
