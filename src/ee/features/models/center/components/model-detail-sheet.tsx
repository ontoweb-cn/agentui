import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LucidePencil, LucidePlay, LucideRefreshCw } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { bffPath } from '@/utils/bff-base';
import {
  createModelFile,
  deleteModelFile,
  getModel,
  getModelPublication,
  listModelFiles,
  listModelInstances,
  listModelReleases,
  listModelUsage,
  publishModel,
  testExternalModel,
  unpublishModel,
  updateModel,
  type UpdateModelPayload,
} from '../api';
import { modelCenterKeys } from '../query-keys';
import type { ModelRecord } from '../types';
import { EditModelDialog } from './edit-model-dialog';
import {
  ModelApiDocumentationEditor,
  type ModelApiDocument,
} from './model-api-documentation';
import { ModelFileDialog } from './model-file-dialog';
import { ModelCenterSectionState } from './section-state';
import { ModelCenterStatusBadge } from './status-badge';

function formatDate(value?: string | null) {
  if (!value) return '-';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function formatBytes(value?: number | null) {
  if (value == null) return '-';
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 * 1024 * 1024) {
    return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(value / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

function normalizedSource(
  source?: string | null,
): UpdateModelPayload['source'] {
  if (source === 'model_scope' || source === 'local_path') return source;
  return 'huggingface';
}

function DetailRow({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[8rem_minmax(0,1fr)] gap-3 border-b border-border-button py-2 text-sm last:border-0">
      <dt className="text-text-secondary">{label}</dt>
      <dd className="min-w-0 break-words text-text-primary">{value || '-'}</dd>
    </div>
  );
}

export function ModelDetailSheet({
  model,
  open,
  mode,
  onOpenChange,
  onTry,
  onRefresh,
  canManage = false,
}: {
  model: ModelRecord | null;
  open: boolean;
  mode: 'owned' | 'catalog';
  onOpenChange: (open: boolean) => void;
  onTry?: (model: ModelRecord) => void;
  onRefresh?: () => void;
  canManage?: boolean;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [fileDialogOpen, setFileDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [requestBody, setRequestBody] = useState(
    '{\n  "messages": [{"role": "user", "content": "Hello"}]\n}',
  );
  const [publishVersion, setPublishVersion] = useState('v1');
  const [publishNote, setPublishNote] = useState('');
  const modelId = model?.id;
  const canMutate = canManage && model?.readOnly !== true;

  const detailQuery = useQuery({
    queryKey: modelCenterKeys.detail(modelId),
    queryFn: () => getModel(modelId!),
    enabled: open && Boolean(modelId) && canMutate,
    retry: false,
  });
  const publicationQuery = useQuery({
    queryKey: modelCenterKeys.publication(modelId),
    queryFn: () => getModelPublication(modelId!),
    enabled: open && Boolean(modelId) && mode === 'owned' && canMutate,
    retry: false,
  });
  const filesQuery = useQuery({
    queryKey: modelCenterKeys.files(modelId, model?.name),
    queryFn: () => listModelFiles(model?.name),
    enabled: open && Boolean(modelId) && canMutate,
    retry: false,
  });
  const releasesQuery = useQuery({
    queryKey: modelCenterKeys.releases(modelId),
    queryFn: () => listModelReleases(modelId!),
    enabled: open && Boolean(modelId) && canMutate,
    retry: false,
  });
  const instancesQuery = useQuery({
    queryKey: modelCenterKeys.instances(modelId),
    queryFn: () => listModelInstances(modelId!),
    enabled: open && Boolean(modelId) && canMutate,
    retry: false,
  });
  const usageQuery = useQuery({
    queryKey: modelCenterKeys.usage(modelId),
    queryFn: () => listModelUsage(modelId!),
    enabled: open && Boolean(modelId) && canMutate,
    retry: false,
  });
  const detail = detailQuery.data ?? model;
  const isPublished = publicationQuery.data?.published === true;
  const debugMutation = useMutation({
    mutationFn: async () => {
      if (!model) throw new Error('Missing model');
      const payload = JSON.parse(requestBody) as Record<string, unknown>;
      if (!model.providerId) throw new Error('Provider is not available');
      return testExternalModel(model.providerId, model.name, payload);
    },
  });

  const uploadMutation = useMutation({
    mutationFn: createModelFile,
    onSuccess: async () => {
      setFileDialogOpen(false);
      await queryClient.invalidateQueries({
        queryKey: modelCenterKeys.files(modelId, model?.name),
      });
    },
  });

  const deleteFileMutation = useMutation({
    mutationFn: (fileId: string) => deleteModelFile(fileId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: modelCenterKeys.files(modelId, model?.name),
      });
    },
  });

  const editMutation = useMutation({
    mutationFn: (payload: UpdateModelPayload) => {
      if (!modelId) throw new Error('Missing model');
      return updateModel(modelId, payload);
    },
    onSuccess: async () => {
      setEditDialogOpen(false);
      await detailQuery.refetch();
      onRefresh?.();
    },
  });
  const apiDocumentMutation = useMutation({
    mutationFn: (document: ModelApiDocument) => {
      if (!modelId || !detail) throw new Error('Missing model');
      return updateModel(modelId, {
        name: detail.name,
        version: detail.version ?? undefined,
        description: detail.description ?? undefined,
        categories: detail.tags ?? [],
        source: normalizedSource(detail.source),
        sourceRef: detail.sourceRef ?? undefined,
        contextLength: detail.contextLength ?? undefined,
        clusterId: detail.clusterId ?? '1',
        replicas: detail.replicas ?? 1,
        meta: {
          ...detail.meta,
          api_document: document,
        },
      });
    },
    onSuccess: async () => {
      await detailQuery.refetch();
      onRefresh?.();
    },
  });

  const publishMutation = useMutation({
    mutationFn: async () => {
      if (!model) throw new Error('Missing model');
      if (isPublished) {
        await unpublishModel(model);
        return;
      }
      await publishModel(model, {
        version: publishVersion || detail?.version || 'v1',
        note: publishNote,
      });
    },
    onSuccess: async () => {
      await detailQuery.refetch();
      await publicationQuery.refetch();
      onRefresh?.();
    },
  });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-[min(820px,96vw)] max-w-none overflow-hidden p-0"
        data-testid="model-detail-sheet"
      >
        <SheetHeader className="border-b border-border-button px-6 py-5 pr-14">
          <div className="flex flex-wrap items-center gap-2">
            <SheetTitle className="min-w-0 truncate">
              {detail?.name ?? t('models.center.common.details')}
            </SheetTitle>
            {detail ? <ModelCenterStatusBadge status={detail.status} /> : null}
          </div>
          <SheetDescription className="line-clamp-2">
            {detail?.description ||
              t('models.center.common.noDescription')}
          </SheetDescription>
        </SheetHeader>

        <div className="h-[calc(100vh-8.5rem)] overflow-y-auto px-6 py-4">
          <Tabs defaultValue="overview">
            <TabsList className="mb-4 flex h-auto w-full flex-wrap justify-start">
              <TabsTrigger value="overview">
                {t('models.center.detail.overview')}
              </TabsTrigger>
              {canMutate ? (
                <>
                  <TabsTrigger value="files">
                    {t('models.center.detail.files')}
                  </TabsTrigger>
                  <TabsTrigger value="releases">
                    {t('models.center.detail.releases')}
                  </TabsTrigger>
                  <TabsTrigger value="logs">
                    {t('models.center.detail.logs')}
                  </TabsTrigger>
                </>
              ) : null}
              <TabsTrigger value="api">
                {t('models.center.detail.api')}
              </TabsTrigger>
              {canMutate ? (
                <TabsTrigger value="debug">
                  {t('models.center.detail.debug')}
                </TabsTrigger>
              ) : null}
            </TabsList>

            <TabsContent value="overview">
              {detailQuery.isLoading && !detail ? (
                <ModelCenterSectionState
                  kind="loading"
                  title={t('models.center.common.loading')}
                />
              ) : (
                <dl>
                  <DetailRow
                    label={t('models.center.common.id')}
                    value={detail?.id}
                  />
                  <DetailRow
                    label={t('models.center.common.version')}
                    value={detail?.version}
                  />
                  <DetailRow
                    label={t('models.center.common.type')}
                    value={detail?.modelType}
                  />
                  <DetailRow
                    label={t('models.center.common.source')}
                    value={detail?.source}
                  />
                  <DetailRow
                    label={t('models.center.common.context')}
                    value={
                      detail?.contextLength
                        ? `${detail.contextLength} tokens`
                        : '-'
                    }
                  />
                  <DetailRow
                    label={t('models.center.common.owner')}
                    value={detail?.ownerName}
                  />
                  <DetailRow
                    label={t('models.center.filters.tags')}
                    value={(detail?.tags ?? []).join(', ')}
                  />
                  <DetailRow
                    label={t('models.center.detail.httpEndpoint')}
                    value={`${window.location.origin}${bffPath('/aistack/v1/chat/completions')}`}
                  />
                  <DetailRow
                    label={t('models.center.common.createdAt')}
                    value={formatDate(detail?.createdAt)}
                  />
                  <DetailRow
                    label={t('models.center.common.updatedAt')}
                    value={formatDate(detail?.updatedAt)}
                  />
                </dl>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                {canMutate ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      void detailQuery.refetch();
                      onRefresh?.();
                    }}
                  >
                    <LucideRefreshCw className="size-4" />
                    {t('models.center.common.refresh')}
                  </Button>
                ) : null}
                {mode === 'owned' && model && canMutate ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setEditDialogOpen(true)}
                  >
                    <LucidePencil className="size-4" />
                    {t('models.center.edit.open')}
                  </Button>
                ) : null}
                {mode === 'catalog' && onTry && model ? (
                  <Button size="sm" onClick={() => onTry(model)}>
                    <LucidePlay className="size-4" />
                    {t('models.center.common.try')}
                  </Button>
                ) : null}
              </div>
              {mode === 'owned' && model && canMutate ? (
                <div className="mt-5 rounded-lg border border-border-button p-4">
                  <h3 className="text-sm font-medium">
                    {t('models.center.detail.publication')}
                  </h3>
                  {isPublished ? (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm text-text-secondary">
                        {t('models.center.detail.publishedHint')}
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={publishMutation.isPending}
                        onClick={() => {
                          if (
                            window.confirm(
                              t('models.center.detail.unpublishConfirm'),
                            )
                          ) {
                            publishMutation.mutate();
                          }
                        }}
                      >
                        {t('models.center.detail.unpublish')}
                      </Button>
                    </div>
                  ) : (
                    <div className="mt-3 grid gap-3">
                      <Input
                        value={publishVersion}
                        onChange={(event) =>
                          setPublishVersion(event.target.value)
                        }
                        placeholder={t(
                          'models.center.detail.publishVersion',
                        )}
                      />
                      <Textarea
                        value={publishNote}
                        onChange={(event) => setPublishNote(event.target.value)}
                        rows={2}
                        placeholder={t(
                          'models.center.detail.publishNote',
                        )}
                      />
                      <div className="flex justify-end">
                        <Button
                          size="sm"
                          disabled={publishMutation.isPending}
                          onClick={() => {
                            if (
                              window.confirm(
                                t(
                                  'models.center.detail.publishConfirm',
                                  {
                                    version: publishVersion,
                                  },
                                ),
                              )
                            ) {
                              publishMutation.mutate();
                            }
                          }}
                        >
                          {t('models.center.detail.publish')}
                        </Button>
                      </div>
                    </div>
                  )}
                  {publishMutation.isError ? (
                    <p className="mt-2 text-sm text-state-error">
                      {(publishMutation.error as Error).message}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </TabsContent>

            <TabsContent value="files">
              {mode === 'owned' ? (
                <div className="mb-3 flex justify-end">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={uploadMutation.isPending}
                    onClick={() => setFileDialogOpen(true)}
                  >
                    {t('models.center.detail.uploadFile')}
                  </Button>
                </div>
              ) : null}
              {filesQuery.isLoading ? (
                <ModelCenterSectionState
                  kind="loading"
                  title={t('models.center.common.loading')}
                />
              ) : filesQuery.isError ? (
                <ModelCenterSectionState
                  kind="error"
                  title={t('models.center.detail.filesError')}
                  action={
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void filesQuery.refetch()}
                    >
                      {t('models.center.common.retry')}
                    </Button>
                  }
                />
              ) : (filesQuery.data ?? []).length === 0 ? (
                <ModelCenterSectionState
                  kind="empty"
                  title={t('models.center.detail.noFiles')}
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>
                        {t('models.center.common.name')}
                      </TableHead>
                      <TableHead className="w-28">
                        {t('models.center.common.size')}
                      </TableHead>
                      <TableHead className="w-32">
                        {t('models.center.common.status')}
                      </TableHead>
                      <TableHead className="w-44">
                        {t('models.center.common.updatedAt')}
                      </TableHead>
                      {mode === 'owned' ? (
                        <TableHead className="w-20">
                          {t('models.center.common.delete')}
                        </TableHead>
                      ) : null}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(filesQuery.data ?? []).map((file) => (
                      <TableRow key={file.id}>
                        <TableCell className="break-all">{file.name}</TableCell>
                        <TableCell>{formatBytes(file.size)}</TableCell>
                        <TableCell>{file.status || '-'}</TableCell>
                        <TableCell>{formatDate(file.updatedAt)}</TableCell>
                        {mode === 'owned' ? (
                          <TableCell>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-state-error"
                              disabled={deleteFileMutation.isPending}
                              onClick={() => {
                                if (
                                  window.confirm(
                                    t(
                                      'models.center.detail.deleteFileConfirm',
                                      {
                                        name: file.name,
                                      },
                                    ),
                                  )
                                ) {
                                  deleteFileMutation.mutate(file.id);
                                }
                              }}
                            >
                              {t('models.center.common.delete')}
                            </Button>
                          </TableCell>
                        ) : null}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </TabsContent>

            <TabsContent value="releases">
              {releasesQuery.isLoading ? (
                <ModelCenterSectionState
                  kind="loading"
                  title={t('models.center.common.loading')}
                />
              ) : (releasesQuery.data ?? []).length === 0 ? (
                <ModelCenterSectionState
                  kind="empty"
                  title={t('models.center.detail.noReleases')}
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>
                        {t('models.center.common.version')}
                      </TableHead>
                      <TableHead>
                        {t('models.center.common.image')}
                      </TableHead>
                      <TableHead>
                        {t('models.center.common.owner')}
                      </TableHead>
                      <TableHead>
                        {t('models.center.detail.releaseNote')}
                      </TableHead>
                      <TableHead className="w-24">
                        {t('models.center.common.status')}
                      </TableHead>
                      <TableHead className="w-44">
                        {t('models.center.common.publishedAt')}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(releasesQuery.data ?? []).map((release) => (
                      <TableRow key={release.id}>
                        <TableCell>{release.version || '-'}</TableCell>
                        <TableCell className="break-all">
                          {release.image || '-'}
                        </TableCell>
                        <TableCell>{release.publishedBy || '-'}</TableCell>
                        <TableCell
                          className="max-w-56 truncate"
                          title={release.note ?? undefined}
                        >
                          {release.note || '-'}
                        </TableCell>
                        <TableCell>{release.status || '-'}</TableCell>
                        <TableCell>{formatDate(release.publishedAt)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </TabsContent>

            <TabsContent value="logs">
              <div className="space-y-5">
                <section>
                  <h3 className="mb-2 text-sm font-medium">
                    {t('models.center.detail.instances')}
                  </h3>
                  {(instancesQuery.data ?? []).length === 0 ? (
                    <p className="text-sm text-text-secondary">
                      {t('models.center.detail.noInstances')}
                    </p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>
                            {t('models.center.common.name')}
                          </TableHead>
                          <TableHead>
                            {t('models.center.common.status')}
                          </TableHead>
                          <TableHead>
                            {t('models.center.detail.worker')}
                          </TableHead>
                          <TableHead>
                            {t('models.center.common.createdAt')}
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {(instancesQuery.data ?? []).map((instance) => (
                          <TableRow key={instance.id}>
                            <TableCell>
                              {instance.name || instance.id}
                            </TableCell>
                            <TableCell>{instance.state || '-'}</TableCell>
                            <TableCell>{instance.worker || '-'}</TableCell>
                            <TableCell>
                              {formatDate(instance.createdAt)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </section>
                <section>
                  <h3 className="mb-2 text-sm font-medium">
                    {t('models.center.detail.usageStats')}
                  </h3>
                  <p className="mb-2 text-xs text-text-secondary">
                    {t('models.center.detail.aggregateLogHint')}
                  </p>
                  {(usageQuery.data ?? []).length === 0 ? (
                    <p className="text-sm text-text-secondary">
                      {t('models.center.detail.noLogs')}
                    </p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>
                            {t('models.center.common.startedAt')}
                          </TableHead>
                          <TableHead className="w-36">
                            {t('models.center.detail.apiRequests')}
                          </TableHead>
                          <TableHead className="w-36">
                            {t('models.center.detail.totalTokens')}
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {(usageQuery.data ?? []).map((item) => (
                          <TableRow key={item.id}>
                            <TableCell>{formatDate(item.startedAt)}</TableCell>
                            <TableCell>{item.requestCount ?? '-'}</TableCell>
                            <TableCell>{item.totalTokens ?? '-'}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </section>
              </div>
            </TabsContent>

            <TabsContent value="api">
              {detail ? (
                <ModelApiDocumentationEditor
                  model={detail}
                  busy={apiDocumentMutation.isPending}
                  canEdit={canMutate}
                  onSave={(document) =>
                    apiDocumentMutation
                      .mutateAsync(document)
                      .then(() => undefined)
                  }
                />
              ) : null}
            </TabsContent>

            <TabsContent value="debug">
              <div className="space-y-3">
                <Textarea
                  value={requestBody}
                  onChange={(event) => setRequestBody(event.target.value)}
                  rows={10}
                  className="font-mono text-xs"
                />
                <Button
                  size="sm"
                  onClick={() => debugMutation.mutate()}
                  disabled={debugMutation.isPending || !model?.providerId}
                  title={
                    model?.providerId
                      ? undefined
                      : t('models.center.detail.debugProviderOnly')
                  }
                >
                  {debugMutation.isPending
                    ? t('models.center.common.running')
                    : t('models.center.detail.runRequest')}
                </Button>
                {debugMutation.isError ? (
                  <p className="text-sm text-state-error">
                    {(debugMutation.error as Error).message}
                  </p>
                ) : null}
                {debugMutation.data !== undefined ? (
                  <pre className="max-h-80 overflow-auto rounded-md bg-bg-card p-3 text-xs">
                    {JSON.stringify(debugMutation.data, null, 2)}
                  </pre>
                ) : null}
              </div>
            </TabsContent>
          </Tabs>
        </div>
      </SheetContent>
      <EditModelDialog
        model={model}
        open={editDialogOpen}
        busy={editMutation.isPending}
        onOpenChange={setEditDialogOpen}
        onSubmit={async (payload) => {
          await editMutation.mutateAsync(payload);
        }}
      />
      <ModelFileDialog
        open={fileDialogOpen}
        busy={uploadMutation.isPending}
        onOpenChange={setFileDialogOpen}
        onSubmit={async (payload) => {
          await uploadMutation.mutateAsync(payload);
        }}
      />
    </Sheet>
  );
}
