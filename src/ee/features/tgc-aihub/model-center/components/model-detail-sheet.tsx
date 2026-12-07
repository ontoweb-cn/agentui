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
              {detail?.name ?? t('tgcAihub.modelCenter.common.details')}
            </SheetTitle>
            {detail ? <ModelCenterStatusBadge status={detail.status} /> : null}
          </div>
          <SheetDescription className="line-clamp-2">
            {detail?.description ||
              t('tgcAihub.modelCenter.common.noDescription')}
          </SheetDescription>
        </SheetHeader>

        <div className="h-[calc(100vh-8.5rem)] overflow-y-auto px-6 py-4">
          <Tabs defaultValue="overview">
            <TabsList className="mb-4 flex h-auto w-full flex-wrap justify-start">
              <TabsTrigger value="overview">
                {t('tgcAihub.modelCenter.detail.overview')}
              </TabsTrigger>
              {canMutate ? (
                <>
                  <TabsTrigger value="files">
                    {t('tgcAihub.modelCenter.detail.files')}
                  </TabsTrigger>
                  <TabsTrigger value="releases">
                    {t('tgcAihub.modelCenter.detail.releases')}
                  </TabsTrigger>
                  <TabsTrigger value="logs">
                    {t('tgcAihub.modelCenter.detail.logs')}
                  </TabsTrigger>
                </>
              ) : null}
              <TabsTrigger value="api">
                {t('tgcAihub.modelCenter.detail.api')}
              </TabsTrigger>
              {canMutate ? (
                <TabsTrigger value="debug">
                  {t('tgcAihub.modelCenter.detail.debug')}
                </TabsTrigger>
              ) : null}
            </TabsList>

            <TabsContent value="overview">
              {detailQuery.isLoading && !detail ? (
                <ModelCenterSectionState
                  kind="loading"
                  title={t('tgcAihub.modelCenter.common.loading')}
                />
              ) : (
                <dl>
                  <DetailRow
                    label={t('tgcAihub.modelCenter.common.id')}
                    value={detail?.id}
                  />
                  <DetailRow
                    label={t('tgcAihub.modelCenter.common.version')}
                    value={detail?.version}
                  />
                  <DetailRow
                    label={t('tgcAihub.modelCenter.common.type')}
                    value={detail?.modelType}
                  />
                  <DetailRow
                    label={t('tgcAihub.modelCenter.common.source')}
                    value={detail?.source}
                  />
                  <DetailRow
                    label={t('tgcAihub.modelCenter.common.context')}
                    value={
                      detail?.contextLength
                        ? `${detail.contextLength} tokens`
                        : '-'
                    }
                  />
                  <DetailRow
                    label={t('tgcAihub.modelCenter.common.owner')}
                    value={detail?.ownerName}
                  />
                  <DetailRow
                    label={t('tgcAihub.modelCenter.filters.tags')}
                    value={(detail?.tags ?? []).join(', ')}
                  />
                  <DetailRow
                    label={t('tgcAihub.modelCenter.detail.httpEndpoint')}
                    value={`${window.location.origin}${bffPath('/aistack/v1/chat/completions')}`}
                  />
                  <DetailRow
                    label={t('tgcAihub.modelCenter.common.createdAt')}
                    value={formatDate(detail?.createdAt)}
                  />
                  <DetailRow
                    label={t('tgcAihub.modelCenter.common.updatedAt')}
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
                    {t('tgcAihub.modelCenter.common.refresh')}
                  </Button>
                ) : null}
                {mode === 'owned' && model && canMutate ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setEditDialogOpen(true)}
                  >
                    <LucidePencil className="size-4" />
                    {t('tgcAihub.modelCenter.edit.open')}
                  </Button>
                ) : null}
                {mode === 'catalog' && onTry && model ? (
                  <Button size="sm" onClick={() => onTry(model)}>
                    <LucidePlay className="size-4" />
                    {t('tgcAihub.modelCenter.common.try')}
                  </Button>
                ) : null}
              </div>
              {mode === 'owned' && model && canMutate ? (
                <div className="mt-5 rounded-lg border border-border-button p-4">
                  <h3 className="text-sm font-medium">
                    {t('tgcAihub.modelCenter.detail.publication')}
                  </h3>
                  {isPublished ? (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm text-text-secondary">
                        {t('tgcAihub.modelCenter.detail.publishedHint')}
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={publishMutation.isPending}
                        onClick={() => {
                          if (
                            window.confirm(
                              t('tgcAihub.modelCenter.detail.unpublishConfirm'),
                            )
                          ) {
                            publishMutation.mutate();
                          }
                        }}
                      >
                        {t('tgcAihub.modelCenter.detail.unpublish')}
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
                          'tgcAihub.modelCenter.detail.publishVersion',
                        )}
                      />
                      <Textarea
                        value={publishNote}
                        onChange={(event) => setPublishNote(event.target.value)}
                        rows={2}
                        placeholder={t(
                          'tgcAihub.modelCenter.detail.publishNote',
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
                                  'tgcAihub.modelCenter.detail.publishConfirm',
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
                          {t('tgcAihub.modelCenter.detail.publish')}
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
                    {t('tgcAihub.modelCenter.detail.uploadFile')}
                  </Button>
                </div>
              ) : null}
              {filesQuery.isLoading ? (
                <ModelCenterSectionState
                  kind="loading"
                  title={t('tgcAihub.modelCenter.common.loading')}
                />
              ) : filesQuery.isError ? (
                <ModelCenterSectionState
                  kind="error"
                  title={t('tgcAihub.modelCenter.detail.filesError')}
                  action={
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void filesQuery.refetch()}
                    >
                      {t('tgcAihub.modelCenter.common.retry')}
                    </Button>
                  }
                />
              ) : (filesQuery.data ?? []).length === 0 ? (
                <ModelCenterSectionState
                  kind="empty"
                  title={t('tgcAihub.modelCenter.detail.noFiles')}
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>
                        {t('tgcAihub.modelCenter.common.name')}
                      </TableHead>
                      <TableHead className="w-28">
                        {t('tgcAihub.modelCenter.common.size')}
                      </TableHead>
                      <TableHead className="w-32">
                        {t('tgcAihub.modelCenter.common.status')}
                      </TableHead>
                      <TableHead className="w-44">
                        {t('tgcAihub.modelCenter.common.updatedAt')}
                      </TableHead>
                      {mode === 'owned' ? (
                        <TableHead className="w-20">
                          {t('tgcAihub.modelCenter.common.delete')}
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
                                      'tgcAihub.modelCenter.detail.deleteFileConfirm',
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
                              {t('tgcAihub.modelCenter.common.delete')}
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
                  title={t('tgcAihub.modelCenter.common.loading')}
                />
              ) : (releasesQuery.data ?? []).length === 0 ? (
                <ModelCenterSectionState
                  kind="empty"
                  title={t('tgcAihub.modelCenter.detail.noReleases')}
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>
                        {t('tgcAihub.modelCenter.common.version')}
                      </TableHead>
                      <TableHead>
                        {t('tgcAihub.modelCenter.common.image')}
                      </TableHead>
                      <TableHead>
                        {t('tgcAihub.modelCenter.common.owner')}
                      </TableHead>
                      <TableHead>
                        {t('tgcAihub.modelCenter.detail.releaseNote')}
                      </TableHead>
                      <TableHead className="w-24">
                        {t('tgcAihub.modelCenter.common.status')}
                      </TableHead>
                      <TableHead className="w-44">
                        {t('tgcAihub.modelCenter.common.publishedAt')}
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
                    {t('tgcAihub.modelCenter.detail.instances')}
                  </h3>
                  {(instancesQuery.data ?? []).length === 0 ? (
                    <p className="text-sm text-text-secondary">
                      {t('tgcAihub.modelCenter.detail.noInstances')}
                    </p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>
                            {t('tgcAihub.modelCenter.common.name')}
                          </TableHead>
                          <TableHead>
                            {t('tgcAihub.modelCenter.common.status')}
                          </TableHead>
                          <TableHead>
                            {t('tgcAihub.modelCenter.detail.worker')}
                          </TableHead>
                          <TableHead>
                            {t('tgcAihub.modelCenter.common.createdAt')}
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
                    {t('tgcAihub.modelCenter.detail.usageStats')}
                  </h3>
                  <p className="mb-2 text-xs text-text-secondary">
                    {t('tgcAihub.modelCenter.detail.aggregateLogHint')}
                  </p>
                  {(usageQuery.data ?? []).length === 0 ? (
                    <p className="text-sm text-text-secondary">
                      {t('tgcAihub.modelCenter.detail.noLogs')}
                    </p>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>
                            {t('tgcAihub.modelCenter.common.startedAt')}
                          </TableHead>
                          <TableHead className="w-36">
                            {t('tgcAihub.modelCenter.detail.apiRequests')}
                          </TableHead>
                          <TableHead className="w-36">
                            {t('tgcAihub.modelCenter.detail.totalTokens')}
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
                      : t('tgcAihub.modelCenter.detail.debugProviderOnly')
                  }
                >
                  {debugMutation.isPending
                    ? t('tgcAihub.modelCenter.common.running')
                    : t('tgcAihub.modelCenter.detail.runRequest')}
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
