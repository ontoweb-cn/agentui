import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { getCatalogModel, type CatalogModelRecord } from '../catalog-api';
import { modelCenterKeys } from '../query-keys';
import { ModelCenterSectionState } from './section-state';
import { ModelCenterStatusBadge } from './status-badge';

function formatValue(value: unknown): string {
  if (value == null || value === '') return '-';
  if (typeof value === 'string' || typeof value === 'number') {
    return String(value);
  }
  return JSON.stringify(value);
}

export function CatalogModelDetailSheet({
  model,
  open,
  onOpenChange,
}: {
  model: CatalogModelRecord | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const detailQuery = useQuery({
    queryKey: modelCenterKeys.detail(model?.catalogId),
    queryFn: () => getCatalogModel(model!.catalogId),
    enabled: open && Boolean(model?.catalogId),
    retry: false,
  });
  const detail = detailQuery.data ?? model;
  const specEntries = useMemo(
    () => Object.entries(detail?.spec ?? {}).sort(([a], [b]) => a.localeCompare(b)),
    [detail?.spec],
  );
  const endpoint = `${window.location.origin}/api/bff/aistack/v1/chat/completions`;
  const example = `curl ${endpoint} \\
  -H "Content-Type: application/json" \\
  -d '${JSON.stringify(
    {
      model: detail?.name,
      messages: [{ role: 'user', content: 'Hello' }],
      stream: false,
    },
    null,
    2,
  )}'`;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-[min(860px,96vw)] max-w-none overflow-hidden p-0"
        data-testid="catalog-model-detail-sheet"
      >
        <SheetHeader className="border-b border-border-button px-6 py-5 pr-14">
          <div className="flex flex-wrap items-center gap-2">
            <SheetTitle className="min-w-0 truncate">
              {detail?.label ?? detail?.name}
            </SheetTitle>
            {detail ? <ModelCenterStatusBadge status={detail.status} /> : null}
          </div>
          <SheetDescription className="line-clamp-2">
            {detail?.description ||
              t('tgcAihub.modelCenter.common.noDescription')}
          </SheetDescription>
        </SheetHeader>

        <div className="h-[calc(100vh-8.5rem)] overflow-y-auto px-6 py-4">
          {detailQuery.isLoading && !detail ? (
            <ModelCenterSectionState
              kind="loading"
              title={t('tgcAihub.modelCenter.common.loading')}
            />
          ) : detailQuery.isError && !detail ? (
            <ModelCenterSectionState
              kind="error"
              title={t('tgcAihub.modelCenter.management.catalogDetailFailed')}
              description={(detailQuery.error as Error).message}
            />
          ) : detail ? (
            <Tabs defaultValue="overview">
              <TabsList className="mb-4 flex h-auto w-full flex-wrap justify-start">
                <TabsTrigger value="overview">
                  {t('tgcAihub.modelCenter.detail.overview')}
                </TabsTrigger>
                <TabsTrigger value="parameters">
                  {t('tgcAihub.modelCenter.detail.parameters')}
                </TabsTrigger>
                <TabsTrigger value="docs">
                  {t('tgcAihub.modelCenter.detail.api')}
                </TabsTrigger>
                <TabsTrigger value="example">
                  {t('tgcAihub.modelCenter.detail.example')}
                </TabsTrigger>
              </TabsList>

              <TabsContent value="overview" className="space-y-4">
                {detail.imageUrl ? (
                  <img
                    src={detail.imageUrl}
                    alt={detail.label}
                    className="h-48 w-full rounded-md object-cover"
                    loading="lazy"
                    referrerPolicy="no-referrer"
                  />
                ) : null}
                <dl className="grid gap-3 text-sm sm:grid-cols-2">
                  <Detail label={t('tgcAihub.modelCenter.common.name')}>
                    {detail.name}
                  </Detail>
                  <Detail label={t('tgcAihub.modelCenter.common.type')}>
                    {detail.field}
                  </Detail>
                  <Detail label={t('tgcAihub.modelCenter.common.source')}>
                    {detail.source}
                  </Detail>
                  <Detail label={t('tgcAihub.modelCenter.common.version')}>
                    {detail.version}
                  </Detail>
                  <Detail label={t('tgcAihub.modelCenter.common.context')}>
                    {detail.contextLength
                      ? `${detail.contextLength} tokens`
                      : '-'}
                  </Detail>
                  <Detail label={t('tgcAihub.modelCenter.common.owner')}>
                    {detail.ownerName}
                  </Detail>
                </dl>
                <div className="flex flex-wrap gap-1.5">
                  {(detail.tags ?? []).map((tag) => (
                    <span
                      key={tag}
                      className="rounded-sm bg-bg-card px-2 py-1 text-xs text-text-secondary"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
                <div className="rounded-lg border border-border-button p-4 text-sm">
                  <h3 className="font-medium">
                    {t('tgcAihub.modelCenter.detail.hardware')}
                  </h3>
                  <p className="mt-2 text-text-secondary">
                    {[detail.hardware?.arch, detail.hardware?.accelerator]
                      .filter(Boolean)
                      .join(' / ') || '-'}
                  </p>
                </div>
              </TabsContent>

              <TabsContent value="parameters">
                {specEntries.length === 0 ? (
                  <ModelCenterSectionState
                    kind="empty"
                    title={t('tgcAihub.modelCenter.detail.noParameters')}
                  />
                ) : (
                  <dl className="rounded-lg border border-border-button px-4">
                    {specEntries.map(([key, value]) => (
                      <div
                        key={key}
                        className="grid gap-2 border-b border-border-button py-3 text-sm last:border-0 sm:grid-cols-[12rem_minmax(0,1fr)]"
                      >
                        <dt className="break-all text-text-secondary">{key}</dt>
                        <dd className="min-w-0 break-words text-text-primary">
                          {formatValue(value)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </TabsContent>

              <TabsContent value="docs" className="space-y-3 text-sm">
                <p className="text-text-secondary">
                  {t('tgcAihub.modelCenter.detail.catalogDeployHint')}
                </p>
                <div>
                  <p className="text-text-secondary">Endpoint</p>
                  <code className="mt-1 block break-all rounded-md bg-bg-card p-2 text-xs">
                    POST /v1/chat/completions
                  </code>
                </div>
                {detail.rawDocumentation ? (
                  <div>
                    <p className="text-text-secondary">
                      {t('tgcAihub.modelCenter.detail.documentation')}
                    </p>
                    <p className="mt-1 break-all rounded-md bg-bg-card p-3 text-xs">
                      {detail.rawDocumentation}
                    </p>
                  </div>
                ) : null}
              </TabsContent>

              <TabsContent value="example" className="space-y-3">
                <p className="text-sm text-text-secondary">
                  {t('tgcAihub.modelCenter.detail.catalogDeployHint')}
                </p>
                <pre className="overflow-x-auto rounded-md bg-bg-card p-3 text-xs">
                  {example}
                </pre>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void navigator.clipboard?.writeText(example)}
                >
                  {t('tgcAihub.modelCenter.detail.copyExample')}
                </Button>
              </TabsContent>
            </Tabs>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function Detail({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0 rounded-md bg-bg-card px-3 py-2">
      <dt className="text-xs text-text-secondary">{label}</dt>
      <dd className="mt-1 break-words text-text-primary">{children || '-'}</dd>
    </div>
  );
}
