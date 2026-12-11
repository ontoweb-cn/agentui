import { useQuery } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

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

import { Routes } from '@/constants/routes';
import { AidevopsApiError, listDatasets } from '../../datasets/aidevops-api';
import {
  datasetKindLabel,
  publicationStatusLabel,
} from '../../datasets/labels';

export default function DataAnnotationList() {
  const { t } = useTranslation();
  const [keyword, setKeyword] = useState('');
  const deferredKeyword = useDeferredValue(keyword);
  const datasets = useQuery({
    queryKey: ['datasets', 'aidevops', 'annotation', deferredKeyword],
    queryFn: () =>
      listDatasets({
        page: 1,
        pageSize: 100,
        name: deferredKeyword.trim(),
      }),
  });
  const items = datasets.data?.items ?? [];
  const error = datasets.error as AidevopsApiError | null;

  return (
    <div
      className="flex flex-col gap-4 p-4 md:p-6"
      data-testid="data-annotation-list"
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-medium">
            {t('data.annotations.track.data')}
          </h2>
          <p className="text-sm text-text-secondary">
            {t('data.annotations.dataList.subtitle')}
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link to={Routes.DevDataMediaDatasets}>
            {t('data.annotations.dataList.manageDatasets')}
          </Link>
        </Button>
      </header>

      <SearchInput
        className="w-64"
        value={keyword}
        onChange={(event) => setKeyword(event.target.value)}
        placeholder={t('data.datasets.searchNamePlaceholder')}
        data-testid="data-annotation-search"
      />

      {error && (
        <div className="rounded-md border border-state-error/40 bg-state-error/5 px-3 py-2 text-sm text-state-error">
          {error.message}
        </div>
      )}

      {!error && (
        <div className="overflow-x-auto rounded-lg border border-border-button">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('data.annotations.col.dataset')}</TableHead>
                <TableHead>{t('data.datasets.label')}</TableHead>
                <TableHead>{t('data.datasets.version')}</TableHead>
                <TableHead>{t('data.datasets.type')}</TableHead>
                <TableHead>{t('data.datasets.items')}</TableHead>
                <TableHead>{t('data.datasets.publicationStatus')}</TableHead>
                <TableHead className="w-24">
                  {t('data.annotations.col.actions')}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((dataset) => (
                <TableRow key={dataset.id}>
                  <TableCell>{dataset.name}</TableCell>
                  <TableCell>{dataset.label || '—'}</TableCell>
                  <TableCell>{dataset.version}</TableCell>
                  <TableCell>
                    <Badge variant="outline">
                      {datasetKindLabel(dataset.kind)}
                    </Badge>
                  </TableCell>
                  <TableCell>{dataset.itemCount ?? '—'}</TableCell>
                  <TableCell>
                    {publicationStatusLabel(dataset.publicationStatus)}
                  </TableCell>
                  <TableCell>
                    <Button asChild variant="ghost" size="sm">
                      <Link to={dataset.id}>
                        {t('data.annotations.dataList.openWorkspace')}
                      </Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {datasets.isLoading && (
        <p className="text-sm text-text-secondary">
          {t('data.datasets.loading')}
        </p>
      )}
      {!datasets.isLoading && !error && items.length === 0 && (
        <p className="text-sm text-text-secondary">
          {t('data.annotations.dataList.empty')}
        </p>
      )}
    </div>
  );
}
