import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { useQuery } from '@tanstack/react-query';
import { LucideRefreshCw, LucideSearch } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { listResource } from '../api/client';
import { ModelsDataTable } from '../components/data-table';
import { ModelsPageFrame } from '../components/page-frame';
import { ModelsSectionState } from '../components/section-state';
import {
  MODEL_RESOURCE_CONFIGS,
  type ModelResourceKey,
} from '../resource-config';
import type { ModelRecord } from '../types';

const PAGE_SIZE = 20;

export function ModelsResourceListPage({
  resource,
}: {
  resource: ModelResourceKey;
}) {
  const { t } = useTranslation();
  const config = MODEL_RESOURCE_CONFIGS[resource];
  const [search, setSearch] = useState('');
  const [submittedSearch, setSubmittedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ModelRecord | null>(null);
  const query = useQuery({
    queryKey: ['models-resource', resource, page, submittedSearch],
    queryFn: () =>
      listResource(config.endpoint, {
        page,
        pageSize: PAGE_SIZE,
        search: submittedSearch,
      }),
    retry: false,
  });

  return (
    <ModelsPageFrame
      title={t(config.titleKey)}
      description={t(config.descriptionKey)}
      actions={
        <Button
          variant="outline"
          size="sm"
          onClick={() => void query.refetch()}
          disabled={query.isFetching}
        >
          <LucideRefreshCw
            className={query.isFetching ? 'size-4 animate-spin' : 'size-4'}
          />
          {t('models.actions.refresh')}
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border-button bg-bg-card/30 p-3">
          <form
            className="flex min-w-0 flex-1 gap-2 sm:max-w-md"
            onSubmit={(event) => {
              event.preventDefault();
              setPage(1);
              setSubmittedSearch(search.trim());
            }}
          >
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('models.filters.search')}
            />
            <Button type="submit" variant="outline" size="sm">
              <LucideSearch className="size-4" />
              {t('models.actions.search')}
            </Button>
          </form>
          <span className="text-xs text-text-secondary">
            {t('models.common.readOnly')}
          </span>
        </div>

        {query.isLoading ? (
          <ModelsSectionState
            kind="loading"
            title={t('models.common.loading')}
          />
        ) : query.isError ? (
          <ModelsSectionState
            kind="error"
            title={t('models.common.loadFailed')}
            description={(query.error as Error).message}
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => void query.refetch()}
              >
                {t('models.actions.retry')}
              </Button>
            }
          />
        ) : (
          <ModelsDataTable
            items={query.data?.items ?? []}
            columns={config.columns}
            emptyText={t(config.emptyKey)}
            onRowClick={setSelected}
          />
        )}

        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-text-secondary">
            {t('models.common.total', { total: query.data?.total ?? 0 })}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
            >
              {t('models.actions.previous')}
            </Button>
            <span className="text-xs text-text-secondary">
              {t('models.common.page', { page })}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= (query.data?.totalPages ?? 1)}
              onClick={() => setPage((value) => value + 1)}
            >
              {t('models.actions.next')}
            </Button>
          </div>
        </div>
      </div>

      <Sheet
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <SheetContent className="w-[min(720px,96vw)] max-w-none overflow-y-auto">
          <SheetHeader>
            <SheetTitle>{t('models.detail.title')}</SheetTitle>
            <SheetDescription>
              {t('models.detail.description')}
            </SheetDescription>
          </SheetHeader>
          <pre className="mt-5 max-h-[calc(100vh-12rem)] overflow-auto whitespace-pre-wrap break-all rounded-lg border border-border-button bg-bg-card p-4 font-mono text-xs text-text-primary">
            {JSON.stringify(selected, null, 2)}
          </pre>
        </SheetContent>
      </Sheet>
    </ModelsPageFrame>
  );
}
