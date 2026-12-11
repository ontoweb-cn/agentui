import { useQuery } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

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

import { listMetadata, type MetadataDomain } from '../api';

interface Column {
  key: string;
  labelKey: string;
  className?: string;
}

const DOMAIN_CONFIG: Record<
  MetadataDomain,
  { titleKey: string; descriptionKey: string; columns: Column[] }
> = {
  tables: {
    titleKey: 'data.metadata.tables.title',
    descriptionKey: 'data.metadata.tables.description',
    columns: [
      { key: 'app', labelKey: 'data.metadata.col.app' },
      { key: 'db', labelKey: 'data.metadata.col.db' },
      { key: 'table', labelKey: 'data.metadata.col.table' },
      { key: 'owner', labelKey: 'data.datasets.owner' },
      { key: 'field', labelKey: 'data.metadata.col.field' },
      { key: 'warehouse_level', labelKey: 'data.metadata.col.warehouseLevel' },
      {
        key: 'describe',
        labelKey: 'data.ml.eval.detail.description',
        className: 'min-w-64',
      },
    ],
  },
  metrics: {
    titleKey: 'data.metadata.metrics.title',
    descriptionKey: 'data.metadata.metrics.description',
    columns: [
      { key: 'app', labelKey: 'data.metadata.col.app' },
      { key: 'name', labelKey: 'data.metadata.col.name' },
      { key: 'label', labelKey: 'data.metadata.col.label' },
      { key: 'metric_type', labelKey: 'data.metadata.col.type' },
      { key: 'metric_level', labelKey: 'data.metadata.col.level' },
      { key: 'metric_responsible', labelKey: 'data.datasets.owner' },
      {
        key: 'describe',
        labelKey: 'data.ml.eval.detail.description',
        className: 'min-w-64',
      },
    ],
  },
  dimensions: {
    titleKey: 'data.metadata.dimensions.title',
    descriptionKey: 'data.metadata.dimensions.description',
    columns: [
      { key: 'app', labelKey: 'data.metadata.col.app' },
      { key: 'table_name', labelKey: 'data.metadata.col.tableName' },
      { key: 'label', labelKey: 'data.metadata.col.label' },
      { key: 'owner', labelKey: 'data.datasets.owner' },
      { key: 'status', labelKey: 'data.annotations.col.status' },
      {
        key: 'describe',
        labelKey: 'data.ml.eval.detail.description',
        className: 'min-w-64',
      },
    ],
  },
};

function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export default function MetadataListPage({
  domain,
}: {
  domain: MetadataDomain;
}) {
  const [keyword, setKeyword] = useState('');
  const { t } = useTranslation();
  const deferredKeyword = useDeferredValue(keyword.trim().toLowerCase());
  const config = DOMAIN_CONFIG[domain];
  const query = useQuery({
    queryKey: ['data', 'metadata', domain],
    queryFn: () => listMetadata(domain),
  });

  const rows = (query.data?.items ?? []).filter((row) =>
    deferredKeyword
      ? Object.values(row).some((value) =>
          formatValue(value).toLowerCase().includes(deferredKeyword),
        )
      : true,
  );

  return (
    <div className="flex min-w-0 flex-col gap-4 p-4 md:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-medium">{t(config.titleKey)}</h2>
          <p className="text-sm text-text-secondary">
            {t(config.descriptionKey)}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
        >
          {t('data.annotations.refresh')}
        </Button>
      </header>

      <div className="flex items-center gap-3">
        <SearchInput
          className="w-64"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
          placeholder={t('data.metadata.searchPlaceholder')}
        />
        <span className="text-xs text-text-secondary">
          {t('data.ml.eval.total', { total: query.data?.total ?? rows.length })}
        </span>
      </div>

      {query.error && (
        <div className="rounded-md border border-state-error/40 bg-state-error/5 px-3 py-2 text-sm text-state-error">
          {(query.error as Error).message}
        </div>
      )}

      {!query.error && (
        <div className="overflow-x-auto rounded-lg border border-border-button">
          <Table>
            <TableHeader>
              <TableRow>
                {config.columns.map((column) => (
                  <TableHead key={column.key} className={column.className}>
                    {t(column.labelKey)}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => {
                const id = String(row.id ?? '');
                return (
                  <TableRow key={id || JSON.stringify(row)}>
                    {config.columns.map((column) => (
                      <TableCell
                        key={column.key}
                        className={column.className}
                        title={formatValue(row[column.key])}
                      >
                        {column.key === 'table' ||
                        column.key === 'name' ||
                        column.key === 'table_name' ? (
                          <Link to={id} className="font-medium hover:underline">
                            {formatValue(row[column.key])}
                          </Link>
                        ) : (
                          <span className="line-clamp-2">
                            {formatValue(row[column.key])}
                          </span>
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {query.isLoading && (
        <p className="py-10 text-center text-sm text-text-secondary">
          {t('data.metadata.loading')}
        </p>
      )}
      {!query.isLoading && !query.error && rows.length === 0 && (
        <p className="py-10 text-center text-sm text-text-secondary">
          {t('data.metadata.empty')}
        </p>
      )}
    </div>
  );
}
