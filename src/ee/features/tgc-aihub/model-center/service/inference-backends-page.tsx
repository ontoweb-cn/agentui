import { Badge } from '@/components/ui/badge';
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
import { Textarea } from '@/components/ui/textarea';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LucideBoxes,
  LucideEye,
  LucidePencil,
  LucidePlus,
  LucidePower,
  LucideTrash2,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { ModelCenterPageFrame } from '../components/page-frame';
import { ModelCenterSectionState } from '../components/section-state';
import { modelCenterKeys } from '../query-keys';
import {
  createInferenceBackend,
  deleteInferenceBackend,
  listInferenceBackends,
  setInferenceBackendEnabled,
  updateInferenceBackend,
} from '../service-api/backends';
import type {
  BackendMutationPayload,
  InferenceBackendRecord,
} from '../service-api/types';
import {
  ServiceConfirmDialog,
  ServiceFormDialog,
  formatJsonObject,
  parseJsonObject,
} from './service-dialogs';
import {
  ServicePageState,
  ServiceStateBadge,
  ServiceToolbar,
  formatServiceDate,
} from './service-ui';

const BACKENDS_QUERY = { page: 1, pageSize: 100 };

interface BackendFormValue {
  backendName: string;
  backendSource: string;
  description: string;
  enabled: boolean;
  defaultVersion: string;
  versionConfigsText: string;
  defaultRunCommand: string;
  defaultEntrypoint: string;
  healthCheckPath: string;
}

const EMPTY_BACKEND_FORM: BackendFormValue = {
  backendName: '',
  backendSource: 'custom',
  description: '',
  enabled: true,
  defaultVersion: '',
  versionConfigsText: '',
  defaultRunCommand: '',
  defaultEntrypoint: '',
  healthCheckPath: '/health',
};

export default function InferenceBackendsPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { features, isLoading: featuresLoading } = useFeatureFlags();
  const enabled = features?.aistack === true;
  const [keyword, setKeyword] = useState('');
  const [source, setSource] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<InferenceBackendRecord | null>(null);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] =
    useState<InferenceBackendRecord | null>(null);
  const [detailTarget, setDetailTarget] =
    useState<InferenceBackendRecord | null>(null);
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
      return matchesKeyword && (!source || backend.source === source);
    });
  }, [keyword, rawItems, source]);
  const saveMutation = useMutation({
    mutationFn: async (payload: BackendMutationPayload) => {
      if (editing) await updateInferenceBackend(editing.id, payload);
      else await createInferenceBackend(payload);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: modelCenterKeys.inferenceBackendLists(),
      });
      toast.success(t('tgcAihub.modelCenter.service.inferenceBackends.saved'));
      setDialogOpen(false);
      setEditing(null);
      setFormError('');
    },
  });
  const toggleMutation = useMutation({
    mutationFn: (backend: InferenceBackendRecord) =>
      setInferenceBackendEnabled(backend, !backend.enabled),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: modelCenterKeys.inferenceBackendLists(),
      });
      toast.success(
        t('tgcAihub.modelCenter.service.inferenceBackends.updated'),
      );
    },
    onError: (error) => toast.error((error as Error).message),
  });
  const deleteMutation = useMutation({
    mutationFn: (backend: InferenceBackendRecord) =>
      deleteInferenceBackend(backend.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: modelCenterKeys.inferenceBackendLists(),
      });
      toast.success(
        t('tgcAihub.modelCenter.service.inferenceBackends.deleted'),
      );
      setDeleteTarget(null);
    },
    onError: (error) => toast.error((error as Error).message),
  });

  const saveBackend = async (value: BackendFormValue) => {
    if (!value.backendName.trim()) {
      throw new Error(
        t('tgcAihub.modelCenter.service.form.backendNameRequired'),
      );
    }
    let versionConfigs: Record<string, unknown> = {};
    try {
      versionConfigs = parseJsonObject(value.versionConfigsText);
    } catch {
      throw new Error(t('tgcAihub.modelCenter.service.form.invalidJson'));
    }
    await saveMutation.mutateAsync({
      backendName: value.backendName,
      backendSource: value.backendSource,
      description: value.description,
      enabled: value.enabled,
      defaultVersion: value.defaultVersion,
      versionConfigs,
      defaultRunCommand: value.defaultRunCommand,
      defaultEntrypoint: value.defaultEntrypoint,
      healthCheckPath: value.healthCheckPath,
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
      title={t('tgcAihub.modelCenter.service.inferenceBackends.title')}
      description={t(
        'tgcAihub.modelCenter.service.inferenceBackends.description',
      )}
    >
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
          onClick={() => {
            setEditing(null);
            setFormError('');
            setDialogOpen(true);
          }}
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
              <BackendCard
                key={backend.id}
                backend={backend}
                toggling={
                  toggleMutation.isPending &&
                  toggleMutation.variables?.id === backend.id
                }
                onView={() => setDetailTarget(backend)}
                onEdit={() => {
                  setEditing(backend);
                  setFormError('');
                  setDialogOpen(true);
                }}
                onToggle={() => toggleMutation.mutate(backend)}
                onDelete={() => setDeleteTarget(backend)}
              />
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

      <BackendDialog
        open={dialogOpen}
        backend={editing}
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
            await saveBackend(value);
          } catch (error) {
            setFormError((error as Error).message);
          }
        }}
      />
      <BackendDetailDialog
        backend={detailTarget}
        onOpenChange={(open) => {
          if (!open) setDetailTarget(null);
        }}
      />
      <ServiceConfirmDialog
        open={Boolean(deleteTarget)}
        title={t('tgcAihub.modelCenter.service.inferenceBackends.deleteTitle')}
        description={t(
          'tgcAihub.modelCenter.service.inferenceBackends.deleteDescription',
          { name: deleteTarget?.name ?? '' },
        )}
        confirmLabel={t('tgcAihub.modelCenter.common.delete')}
        busy={deleteMutation.isPending}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget);
        }}
      />
    </ModelCenterPageFrame>
  );
}

function BackendCard({
  backend,
  toggling,
  onView,
  onEdit,
  onToggle,
  onDelete,
}: {
  backend: InferenceBackendRecord;
  toggling: boolean;
  onView: () => void;
  onEdit: () => void;
  onToggle: () => void;
  onDelete: () => void;
}) {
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
        <Button variant="outline" size="sm" onClick={onView}>
          <LucideEye />
          {t('tgcAihub.modelCenter.service.inferenceBackends.viewConfig')}
        </Button>
        <Button variant="outline" size="sm" onClick={onEdit}>
          <LucidePencil />
          {t('tgcAihub.modelCenter.service.action.edit')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={onToggle}
          loading={toggling}
          disabled={toggling}
        >
          <LucidePower />
          {backend.enabled
            ? t('tgcAihub.modelCenter.service.action.disable')
            : t('tgcAihub.modelCenter.service.action.enable')}
        </Button>
        {!backend.builtIn ? (
          <Button variant="destructive" size="sm" onClick={onDelete}>
            <LucideTrash2 />
            {t('tgcAihub.modelCenter.common.delete')}
          </Button>
        ) : null}
      </div>
    </article>
  );
}

function BackendDialog({
  open,
  backend,
  busy,
  error,
  onOpenChange,
  onSave,
}: {
  open: boolean;
  backend: InferenceBackendRecord | null;
  busy: boolean;
  error: string;
  onOpenChange: (open: boolean) => void;
  onSave: (value: BackendFormValue) => void;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState<BackendFormValue>(EMPTY_BACKEND_FORM);

  useEffect(() => {
    if (!open) return;
    setValue(
      backend
        ? {
            backendName: backend.name,
            backendSource: backend.source ?? 'custom',
            description: backend.description ?? '',
            enabled: backend.enabled,
            defaultVersion: backend.defaultVersion ?? '',
            versionConfigsText: formatJsonObject(backend.versionConfigs),
            defaultRunCommand: backend.defaultRunCommand ?? '',
            defaultEntrypoint: backend.defaultEntrypoint ?? '',
            healthCheckPath: backend.healthCheckPath ?? '',
          }
        : EMPTY_BACKEND_FORM,
    );
  }, [open, backend]);

  const update = (key: keyof BackendFormValue, next: string | boolean) =>
    setValue((current) => ({ ...current, [key]: next }));

  return (
    <ServiceFormDialog
      open={open}
      title={t(
        backend
          ? 'tgcAihub.modelCenter.service.inferenceBackends.editTitle'
          : 'tgcAihub.modelCenter.service.inferenceBackends.createTitle',
      )}
      description={t(
        'tgcAihub.modelCenter.service.inferenceBackends.formDescription',
      )}
      busy={busy}
      error={error}
      submitLabel={t('tgcAihub.modelCenter.service.save')}
      onOpenChange={onOpenChange}
      onSubmit={() => onSave(value)}
    >
      <div className="grid gap-4 md:grid-cols-2">
        <FormField
          label={t('tgcAihub.modelCenter.service.inferenceBackends.name')}
          required
        >
          <Input
            value={value.backendName}
            onChange={(e) => update('backendName', e.target.value)}
          />
        </FormField>
        <FormField
          label={t('tgcAihub.modelCenter.service.inferenceBackends.source')}
        >
          <Input
            value={value.backendSource}
            onChange={(e) => update('backendSource', e.target.value)}
          />
        </FormField>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <FormField
          label={t(
            'tgcAihub.modelCenter.service.inferenceBackends.defaultVersion',
          )}
        >
          <Input
            value={value.defaultVersion}
            onChange={(e) => update('defaultVersion', e.target.value)}
          />
        </FormField>
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <Checkbox
            checked={value.enabled}
            onCheckedChange={(checked) => update('enabled', checked === true)}
          />
          {t('tgcAihub.modelCenter.service.action.enable')}
        </label>
      </div>
      <FormField
        label={t(
          'tgcAihub.modelCenter.service.inferenceBackends.versionConfigs',
        )}
      >
        <Textarea
          rows={6}
          value={value.versionConfigsText}
          onChange={(e) => update('versionConfigsText', e.target.value)}
          placeholder={'{"v1": {"image_name": "example:latest"}}'}
        />
      </FormField>
      <div className="grid gap-4 md:grid-cols-2">
        <FormField
          label={t('tgcAihub.modelCenter.service.inferenceBackends.runCommand')}
        >
          <Input
            value={value.defaultRunCommand}
            onChange={(e) => update('defaultRunCommand', e.target.value)}
          />
        </FormField>
        <FormField
          label={t('tgcAihub.modelCenter.service.inferenceBackends.entrypoint')}
        >
          <Input
            value={value.defaultEntrypoint}
            onChange={(e) => update('defaultEntrypoint', e.target.value)}
          />
        </FormField>
      </div>
      <FormField
        label={t('tgcAihub.modelCenter.service.inferenceBackends.healthCheck')}
      >
        <Input
          value={value.healthCheckPath}
          onChange={(e) => update('healthCheckPath', e.target.value)}
        />
      </FormField>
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

function BackendDetailDialog({
  backend,
  onOpenChange,
}: {
  backend: InferenceBackendRecord | null;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <ServiceFormDialog
      open={Boolean(backend)}
      title={t('tgcAihub.modelCenter.service.inferenceBackends.configTitle', {
        name: backend?.name ?? '',
      })}
      busy={false}
      submitLabel={t('tgcAihub.modelCenter.service.close')}
      onOpenChange={onOpenChange}
      onSubmit={() => onOpenChange(false)}
    >
      <pre className="max-h-[55vh] overflow-auto rounded-lg bg-bg-card p-4 text-xs text-text-primary">
        {JSON.stringify(
          {
            backend_name: backend?.name,
            backend_source: backend?.source,
            enabled: backend?.enabled,
            default_version: backend?.defaultVersion,
            frameworks: backend?.frameworks,
            version_configs: backend?.versionConfigs,
            default_run_command: backend?.defaultRunCommand,
            default_entrypoint: backend?.defaultEntrypoint,
            health_check_path: backend?.healthCheckPath,
          },
          null,
          2,
        )}
      </pre>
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
