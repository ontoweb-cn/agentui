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
  LucideRoute,
  LucideTrash2,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { ModelCenterPageFrame } from '../components/page-frame';
import { ModelCenterSectionState } from '../components/section-state';
import { modelCenterKeys } from '../query-keys';
import {
  addModelRouteTargets,
  createModelRoute,
  deleteModelRoute,
  deleteModelRouteTarget,
  listModelRouteTargets,
  listModelRoutes,
  updateModelRoute,
  updateModelRouteTarget,
} from '../service-api/routes';
import type {
  ModelRouteRecord,
  ModelRouteTargetRecord,
  RouteMutationPayload,
  RouteTargetMutationPayload,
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
} from './service-ui';

interface RouteFormValue {
  name: string;
  description: string;
  categoriesText: string;
  genericProxy: boolean;
  accessPolicy: RouteMutationPayload['accessPolicy'];
}

interface TargetFormValue {
  modelId: string;
  weight: string;
  maxRunningRequests: string;
}

const EMPTY_ROUTE_FORM: RouteFormValue = {
  name: '',
  description: '',
  categoriesText: 'llm',
  genericProxy: false,
  accessPolicy: 'authed',
};

const EMPTY_TARGET_FORM: TargetFormValue = {
  modelId: '',
  weight: '100',
  maxRunningRequests: '',
};

export default function RoutesPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { features, isLoading: featuresLoading } = useFeatureFlags();
  const enabled = features?.aistack === true;
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [routeDialogOpen, setRouteDialogOpen] = useState(false);
  const [editingRoute, setEditingRoute] = useState<ModelRouteRecord | null>(
    null,
  );
  const [routeError, setRouteError] = useState('');
  const [routeDeleteTargets, setRouteDeleteTargets] = useState<
    ModelRouteRecord[]
  >([]);
  const [targetRoute, setTargetRoute] = useState<ModelRouteRecord | null>(null);
  const [editingTarget, setEditingTarget] =
    useState<ModelRouteTargetRecord | null>(null);
  const [targetError, setTargetError] = useState('');
  const [targetDelete, setTargetDelete] = useState<{
    routeId: string;
    target: ModelRouteTargetRecord;
  } | null>(null);
  const query = { keyword, page, pageSize: 20 };
  const routesQuery = useQuery({
    queryKey: modelCenterKeys.routes(query),
    queryFn: () => listModelRoutes(query),
    enabled,
    retry: false,
  });
  const items = useMemo(
    () => routesQuery.data?.items ?? [],
    [routesQuery.data?.items],
  );
  const saveRouteMutation = useMutation({
    mutationFn: async (payload: RouteMutationPayload) => {
      if (editingRoute) await updateModelRoute(editingRoute.id, payload);
      else await createModelRoute(payload);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: modelCenterKeys.routeLists(),
      });
      toast.success(t('tgcAihub.modelCenter.service.routes.saved'));
      setRouteDialogOpen(false);
      setEditingRoute(null);
      setRouteError('');
    },
  });
  const deleteRoutesMutation = useMutation({
    mutationFn: async (routes: ModelRouteRecord[]) => {
      for (const route of routes) await deleteModelRoute(route.id);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: modelCenterKeys.routeLists(),
      });
      toast.success(t('tgcAihub.modelCenter.service.routes.deleted'));
      setRouteDeleteTargets([]);
      setSelectedIds(new Set());
      setExpandedId(null);
    },
    onError: (error) => toast.error((error as Error).message),
  });
  const saveTargetMutation = useMutation({
    mutationFn: async ({
      routeId,
      targetId,
      payload,
    }: {
      routeId: string;
      targetId?: string;
      payload: RouteTargetMutationPayload;
    }) => {
      if (targetId) await updateModelRouteTarget(targetId, payload);
      else await addModelRouteTargets(routeId, [payload]);
    },
    onSuccess: async (_, variables) => {
      await queryClient.invalidateQueries({
        queryKey: modelCenterKeys.routeTargets(variables.routeId),
      });
      await queryClient.invalidateQueries({
        queryKey: modelCenterKeys.routeLists(),
      });
      toast.success(t('tgcAihub.modelCenter.service.routes.targetSaved'));
      setTargetRoute(null);
      setEditingTarget(null);
      setTargetError('');
    },
  });
  const deleteTargetMutation = useMutation({
    mutationFn: async ({
      routeId,
      target,
    }: {
      routeId: string;
      target: ModelRouteTargetRecord;
    }) => {
      await deleteModelRouteTarget(target.id);
      return routeId;
    },
    onSuccess: async (routeId) => {
      await queryClient.invalidateQueries({
        queryKey: modelCenterKeys.routeTargets(routeId),
      });
      await queryClient.invalidateQueries({
        queryKey: modelCenterKeys.routeLists(),
      });
      toast.success(t('tgcAihub.modelCenter.service.routes.targetDeleted'));
      setTargetDelete(null);
    },
    onError: (error) => toast.error((error as Error).message),
  });

  const saveRoute = async (value: RouteFormValue) => {
    if (!value.name.trim()) {
      throw new Error(t('tgcAihub.modelCenter.service.form.nameRequired'));
    }
    await saveRouteMutation.mutateAsync({
      name: value.name,
      description: value.description,
      categories: splitCommaList(value.categoriesText),
      genericProxy: value.genericProxy,
      accessPolicy: value.accessPolicy,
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
      title={t('tgcAihub.modelCenter.service.routes.title')}
      description={t('tgcAihub.modelCenter.service.routes.description')}
    >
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
          onClick={() => {
            setEditingRoute(null);
            setRouteError('');
            setRouteDialogOpen(true);
          }}
        >
          <LucidePlus />
          {t('tgcAihub.modelCenter.service.routes.add')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={selectedIds.size === 0}
          onClick={() =>
            setRouteDeleteTargets(
              items.filter((route) => selectedIds.has(route.id)),
            )
          }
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
                          ? new Set(items.map((route) => route.id))
                          : new Set(),
                      )
                    }
                    aria-label={t('tgcAihub.modelCenter.service.selectAll')}
                  />
                </TableHead>
                <TableHead className="w-10" />
                <TableHead>{t('tgcAihub.modelCenter.service.name')}</TableHead>
                <TableHead>{t('tgcAihub.modelCenter.service.type')}</TableHead>
                <TableHead>
                  {t('tgcAihub.modelCenter.service.routes.targets')}
                </TableHead>
                <TableHead>
                  {t('tgcAihub.modelCenter.service.routes.accessPolicy')}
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
                  selected={selectedIds.has(route.id)}
                  expanded={expandedId === route.id}
                  onSelect={(checked) =>
                    setSelectedIds((current) => {
                      const next = new Set(current);
                      if (checked) next.add(route.id);
                      else next.delete(route.id);
                      return next;
                    })
                  }
                  onToggle={() =>
                    setExpandedId((current) =>
                      current === route.id ? null : route.id,
                    )
                  }
                  onEdit={() => {
                    setEditingRoute(route);
                    setRouteError('');
                    setRouteDialogOpen(true);
                  }}
                  onDelete={() => setRouteDeleteTargets([route])}
                  onAddTarget={() => {
                    setTargetRoute(route);
                    setEditingTarget(null);
                    setTargetError('');
                  }}
                  onEditTarget={(target) => {
                    setTargetRoute(route);
                    setEditingTarget(target);
                    setTargetError('');
                  }}
                  onDeleteTarget={(target) =>
                    setTargetDelete({ routeId: route.id, target })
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

      <RouteDialog
        open={routeDialogOpen}
        route={editingRoute}
        busy={saveRouteMutation.isPending}
        error={routeError}
        onOpenChange={(next) => {
          setRouteDialogOpen(next);
          if (!next) {
            setEditingRoute(null);
            setRouteError('');
          }
        }}
        onSave={async (value) => {
          setRouteError('');
          try {
            await saveRoute(value);
          } catch (error) {
            setRouteError((error as Error).message);
          }
        }}
      />
      <TargetDialog
        open={Boolean(targetRoute)}
        target={editingTarget}
        busy={saveTargetMutation.isPending}
        error={targetError}
        onOpenChange={(next) => {
          if (!next) {
            setTargetRoute(null);
            setEditingTarget(null);
            setTargetError('');
          }
        }}
        onSave={async (value) => {
          if (!targetRoute) return;
          if (!value.modelId.trim()) {
            setTargetError(
              t('tgcAihub.modelCenter.service.form.modelIdRequired'),
            );
            return;
          }
          setTargetError('');
          try {
            await saveTargetMutation.mutateAsync({
              routeId: targetRoute.id,
              targetId: editingTarget?.id,
              payload: {
                modelId: value.modelId,
                weight: Number(value.weight) || 100,
                maxRunningRequests: value.maxRunningRequests
                  ? Number(value.maxRunningRequests)
                  : undefined,
              },
            });
          } catch (error) {
            setTargetError((error as Error).message);
          }
        }}
      />
      <ServiceConfirmDialog
        open={routeDeleteTargets.length > 0}
        title={t('tgcAihub.modelCenter.service.routes.deleteTitle')}
        description={t(
          'tgcAihub.modelCenter.service.routes.deleteDescription',
          {
            count: routeDeleteTargets.length,
          },
        )}
        confirmLabel={t('tgcAihub.modelCenter.common.delete')}
        busy={deleteRoutesMutation.isPending}
        onOpenChange={(next) => {
          if (!next) setRouteDeleteTargets([]);
        }}
        onConfirm={() => deleteRoutesMutation.mutate(routeDeleteTargets)}
      />
      <ServiceConfirmDialog
        open={Boolean(targetDelete)}
        title={t('tgcAihub.modelCenter.service.routes.targetDeleteTitle')}
        description={t(
          'tgcAihub.modelCenter.service.routes.targetDeleteDescription',
        )}
        confirmLabel={t('tgcAihub.modelCenter.common.delete')}
        busy={deleteTargetMutation.isPending}
        onOpenChange={(next) => {
          if (!next) setTargetDelete(null);
        }}
        onConfirm={() => {
          if (targetDelete) deleteTargetMutation.mutate(targetDelete);
        }}
      />
    </ModelCenterPageFrame>
  );
}

function RouteRows({
  route,
  selected,
  expanded,
  onSelect,
  onToggle,
  onEdit,
  onDelete,
  onAddTarget,
  onEditTarget,
  onDeleteTarget,
}: {
  route: ModelRouteRecord;
  selected: boolean;
  expanded: boolean;
  onSelect: (checked: boolean) => void;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onAddTarget: () => void;
  onEditTarget: (target: ModelRouteTargetRecord) => void;
  onDeleteTarget: (target: ModelRouteTargetRecord) => void;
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
        <TableCell>{route.accessPolicy || '-'}</TableCell>
        <TableCell className="whitespace-nowrap text-text-secondary">
          {formatServiceDate(route.updatedAt)}
        </TableCell>
        <TableCell className="text-end">
          <Button variant="ghost" size="sm" onClick={onAddTarget}>
            <LucidePlus />
            {t('tgcAihub.modelCenter.service.routes.addTarget')}
          </Button>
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
            size="icon-sm"
            onClick={onDelete}
            title={t('tgcAihub.modelCenter.common.delete')}
            aria-label={t('tgcAihub.modelCenter.common.delete')}
          >
            <LucideTrash2 />
          </Button>
        </TableCell>
      </TableRow>
      {expanded ? (
        <TableRow className="bg-bg-card/30 hover:bg-bg-card/30">
          <TableCell colSpan={8} className="py-4">
            <RouteTargetsPanel
              routeId={route.id}
              onEdit={onEditTarget}
              onDelete={onDeleteTarget}
            />
          </TableCell>
        </TableRow>
      ) : null}
    </>
  );
}

function RouteTargetsPanel({
  routeId,
  onEdit,
  onDelete,
}: {
  routeId: string;
  onEdit: (target: ModelRouteTargetRecord) => void;
  onDelete: (target: ModelRouteTargetRecord) => void;
}) {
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
          <RouteTargetCard
            key={target.id}
            target={target}
            onEdit={() => onEdit(target)}
            onDelete={() => onDelete(target)}
          />
        ))}
      </div>
    </div>
  );
}

function RouteTargetCard({
  target,
  onEdit,
  onDelete,
}: {
  target: ModelRouteTargetRecord;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="rounded-lg border border-border-button bg-bg-card/40 p-4">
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
          label={t('tgcAihub.modelCenter.service.routes.maxRunningRequests')}
        >
          {target.maxRunningRequests ?? '-'}
        </ServiceDetailItem>
      </ServiceDetailGrid>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="outline" size="sm" onClick={onEdit}>
          {t('tgcAihub.modelCenter.service.action.edit')}
        </Button>
        <Button variant="destructive" size="sm" onClick={onDelete}>
          {t('tgcAihub.modelCenter.common.delete')}
        </Button>
      </div>
    </div>
  );
}

function RouteDialog({
  open,
  route,
  busy,
  error,
  onOpenChange,
  onSave,
}: {
  open: boolean;
  route: ModelRouteRecord | null;
  busy: boolean;
  error: string;
  onOpenChange: (open: boolean) => void;
  onSave: (value: RouteFormValue) => void;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState<RouteFormValue>(EMPTY_ROUTE_FORM);

  useEffect(() => {
    if (!open) return;
    setValue(
      route
        ? {
            name: route.name,
            description: route.description ?? '',
            categoriesText: route.categories.join(', '),
            genericProxy: route.genericProxy ?? false,
            accessPolicy:
              (route.accessPolicy as RouteFormValue['accessPolicy']) ??
              'authed',
          }
        : EMPTY_ROUTE_FORM,
    );
  }, [open, route]);

  return (
    <ServiceFormDialog
      open={open}
      title={t(
        route
          ? 'tgcAihub.modelCenter.service.routes.editTitle'
          : 'tgcAihub.modelCenter.service.routes.createTitle',
      )}
      description={t('tgcAihub.modelCenter.service.routes.formDescription')}
      busy={busy}
      error={error}
      submitLabel={t('tgcAihub.modelCenter.service.save')}
      onOpenChange={onOpenChange}
      onSubmit={() => onSave(value)}
    >
      <FormField label={t('tgcAihub.modelCenter.service.name')} required>
        <Input
          value={value.name}
          onChange={(e) =>
            setValue((current) => ({ ...current, name: e.target.value }))
          }
        />
      </FormField>
      <div className="grid gap-4 md:grid-cols-2">
        <FormField label={t('tgcAihub.modelCenter.service.type')}>
          <Input
            value={value.categoriesText}
            onChange={(e) =>
              setValue((current) => ({
                ...current,
                categoriesText: e.target.value,
              }))
            }
            placeholder="llm, vision"
          />
        </FormField>
        <FormField
          label={t('tgcAihub.modelCenter.service.routes.accessPolicy')}
        >
          <Select
            value={value.accessPolicy}
            onValueChange={(accessPolicy) =>
              setValue((current) => ({
                ...current,
                accessPolicy: accessPolicy as RouteFormValue['accessPolicy'],
              }))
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
      <label className="flex items-center gap-2 text-sm text-text-primary">
        <Checkbox
          checked={value.genericProxy}
          onCheckedChange={(checked) =>
            setValue((current) => ({
              ...current,
              genericProxy: checked === true,
            }))
          }
        />
        {t('tgcAihub.modelCenter.service.routes.genericProxy')}
      </label>
      <FormField label={t('tgcAihub.modelCenter.service.description')}>
        <Textarea
          rows={3}
          value={value.description}
          onChange={(e) =>
            setValue((current) => ({
              ...current,
              description: e.target.value,
            }))
          }
        />
      </FormField>
    </ServiceFormDialog>
  );
}

function TargetDialog({
  open,
  target,
  busy,
  error,
  onOpenChange,
  onSave,
}: {
  open: boolean;
  target: ModelRouteTargetRecord | null;
  busy: boolean;
  error: string;
  onOpenChange: (open: boolean) => void;
  onSave: (value: TargetFormValue) => void;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState<TargetFormValue>(EMPTY_TARGET_FORM);

  useEffect(() => {
    if (!open) return;
    setValue(
      target
        ? {
            modelId: target.modelId ?? '',
            weight: String(target.weight ?? 100),
            maxRunningRequests: target.maxRunningRequests
              ? String(target.maxRunningRequests)
              : '',
          }
        : EMPTY_TARGET_FORM,
    );
  }, [open, target]);

  return (
    <ServiceFormDialog
      open={open}
      title={t(
        target
          ? 'tgcAihub.modelCenter.service.routes.editTargetTitle'
          : 'tgcAihub.modelCenter.service.routes.addTargetTitle',
      )}
      description={t(
        'tgcAihub.modelCenter.service.routes.targetFormDescription',
      )}
      busy={busy}
      error={error}
      submitLabel={t('tgcAihub.modelCenter.service.save')}
      onOpenChange={onOpenChange}
      onSubmit={() => onSave(value)}
    >
      <div className="grid gap-4 md:grid-cols-3">
        <FormField
          label={t('tgcAihub.modelCenter.service.routes.targetModelId')}
          required
        >
          <Input
            value={value.modelId}
            onChange={(e) =>
              setValue((current) => ({ ...current, modelId: e.target.value }))
            }
            placeholder="47"
          />
        </FormField>
        <FormField label={t('tgcAihub.modelCenter.service.routes.weight')}>
          <Input
            type="number"
            value={value.weight}
            onChange={(e) =>
              setValue((current) => ({ ...current, weight: e.target.value }))
            }
          />
        </FormField>
        <FormField
          label={t('tgcAihub.modelCenter.service.routes.maxRunningRequests')}
        >
          <Input
            type="number"
            value={value.maxRunningRequests}
            onChange={(e) =>
              setValue((current) => ({
                ...current,
                maxRunningRequests: e.target.value,
              }))
            }
          />
        </FormField>
      </div>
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
