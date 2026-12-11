import { Routes } from '@/constants/routes';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SearchInput } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Plus } from 'lucide-react';

import {
  AidevopsApiError,
  deleteDataset,
  getDatasetCapabilities,
  listDatasets,
} from '../aidevops-api';
import { datasetKindLabel, publicationStatusLabel } from '../labels';
import type { DatasetRow } from '../types';

const PAGE_SIZE = 20;

function formatTime(value: string): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function statusLabel(dataset: DatasetRow): string {
  return publicationStatusLabel(dataset.publicationStatus);
}

export default function DatasetListPage({
  readOnly = false,
}: {
  readOnly?: boolean;
}) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [keyword, setKeyword] = useState('');
  const [label, setLabel] = useState('');
  const deferredKeyword = useDeferredValue(keyword);
  const deferredLabel = useDeferredValue(label);

  const datasets = useQuery({
    queryKey: ['datasets', 'aidevops', page, deferredKeyword, deferredLabel],
    queryFn: () =>
      listDatasets({
        page,
        pageSize: PAGE_SIZE,
        name: deferredKeyword.trim(),
        label: deferredLabel.trim(),
      }),
  });
  const capabilities = useQuery({
    queryKey: ['dataset-capabilities', 'aidevops'],
    queryFn: getDatasetCapabilities,
  });
  const remove = useMutation({
    mutationFn: deleteDataset,
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['datasets', 'aidevops'],
      });
      toast.success(t('data.datasets.deletedToast'));
    },
  });

  const items = datasets.data?.items ?? [];
  const total = datasets.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const error = datasets.error as AidevopsApiError | null;
  const canAdd = capabilities.data?.canAdd !== false;
  const canDelete = capabilities.data?.canDelete === true;

  return (
    <div
      className="flex min-w-0 flex-col gap-4 p-4 md:p-6"
      data-testid="aidevops-dataset-list"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-medium">{t('data.datasets.title')}</h2>
          <p className="text-sm text-text-secondary">
            {readOnly
              ? t('data.datasets.readonlyDescription')
              : t('data.datasets.description')}
          </p>
        </div>
        {!readOnly && (
          <Button
            size="sm"
            onClick={() => navigate('new')}
            disabled={Boolean(error) || !canAdd}
            title={canAdd ? undefined : t('data.datasets.createNotAllowed')}
          >
            <Plus className="size-4" />
            {t('data.datasets.create')}
          </Button>
        )}
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          className="w-56"
          value={keyword}
          onChange={(event) => {
            setPage(1);
            setKeyword(event.target.value);
          }}
          placeholder={t('data.datasets.searchNamePlaceholder')}
          data-testid="aidevops-dataset-search"
        />
        <SearchInput
          className="w-48"
          value={label}
          onChange={(event) => {
            setPage(1);
            setLabel(event.target.value);
          }}
          placeholder={t('data.datasets.searchLabelPlaceholder')}
          data-testid="aidevops-dataset-label-search"
        />
        <Button
          variant="outline"
          size="sm"
          onClick={() => void datasets.refetch()}
          disabled={datasets.isFetching}
        >
          {t('data.annotations.refresh')}
        </Button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-state-error/40 bg-state-error/5 px-3 py-2 text-sm text-state-error"
          data-testid="aidevops-dataset-error"
        >
          {error.status === 404
            ? t('data.datasets.errorUnavailable')
            : error.status === 403
              ? t('data.datasets.errorForbidden')
              : error.message}
        </div>
      )}
      {remove.error && (
        <div
          role="alert"
          className="rounded-md border border-state-error/40 bg-state-error/5 px-3 py-2 text-sm text-state-error"
        >
          {(remove.error as Error).message}
        </div>
      )}

      {!error && (
        <div className="overflow-x-auto rounded-lg border border-border-button">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('common.name')}</TableHead>
                <TableHead className="w-28">{t('data.datasets.label')}</TableHead>
                <TableHead className="w-24">
                  {t('data.datasets.version')}
                </TableHead>
                <TableHead className="w-28">
                  {t('data.datasets.publicationStatus')}
                </TableHead>
                <TableHead className="w-24">{t('data.datasets.type')}</TableHead>
                <TableHead className="min-w-48">
                  {t('data.ml.eval.detail.description')}
                </TableHead>
                <TableHead className="w-24">{t('data.datasets.items')}</TableHead>
                <TableHead className="w-40">
                  {t('data.annotations.col.createdAt')}
                </TableHead>
                <TableHead className="min-w-72">
                  {t('data.annotations.col.actions')}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((dataset) => (
                <TableRow
                  key={dataset.id}
                  data-testid={`aidevops-dataset-${dataset.id}`}
                >
                  <TableCell className="max-w-56 truncate">
                    <Link
                      to={dataset.id}
                      className="font-medium hover:underline"
                    >
                      {dataset.name || dataset.id}
                    </Link>
                  </TableCell>
                  <TableCell className="truncate">
                    {dataset.label || '—'}
                  </TableCell>
                  <TableCell>{dataset.version || '—'}</TableCell>
                  <TableCell>
                    <Badge variant="outline">{statusLabel(dataset)}</Badge>
                  </TableCell>
                  <TableCell>{datasetKindLabel(dataset.kind)}</TableCell>
                  <TableCell
                    className="max-w-72 truncate"
                    title={dataset.description}
                  >
                    {dataset.description || '—'}
                  </TableCell>
                  <TableCell>{dataset.itemCount ?? '—'}</TableCell>
                  <TableCell>{formatTime(dataset.createdAt)}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => navigate(`${dataset.id}/versions`)}
                      >
                        {t('data.datasets.versions')}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => navigate(`${dataset.id}/members`)}
                      >
                        {t('data.datasets.members')}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          navigate(`${Routes.DevDataAnnotations}/${dataset.id}`)
                        }
                      >
                        {t('data.datasets.dataDetail')}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={!canDelete || remove.isPending}
                        title={
                          canDelete
                            ? t('data.datasets.deleteTitle')
                            : t('data.datasets.deleteNotAllowed')
                        }
                        onClick={() => remove.mutate(dataset.id)}
                      >
                        {t('common.delete')}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {!error && !datasets.isLoading && items.length === 0 && (
        <p
          className="py-10 text-center text-sm text-text-secondary"
          data-testid="aidevops-dataset-empty"
        >
          {t('data.datasets.empty')}
        </p>
      )}
      {datasets.isLoading && (
        <p className="py-10 text-center text-sm text-text-secondary">
          {t('data.datasets.loading')}
        </p>
      )}

      {!error && total > PAGE_SIZE && (
        <footer className="flex items-center justify-end gap-2 text-sm text-text-secondary">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1 || datasets.isFetching}
            onClick={() => setPage((value) => Math.max(1, value - 1))}
          >
            {t('common.previousPage')}
          </Button>
          <span>
            {page} / {totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= totalPages || datasets.isFetching}
            onClick={() => setPage((value) => value + 1)}
          >
            {t('common.nextPage')}
          </Button>
        </footer>
      )}
    </div>
  );
}
