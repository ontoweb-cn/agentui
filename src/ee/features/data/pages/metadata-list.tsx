import { useQuery } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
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
  label: string;
  className?: string;
}

const DOMAIN_CONFIG: Record<
  MetadataDomain,
  { title: string; description: string; columns: Column[] }
> = {
  tables: {
    title: '库表元数据',
    description: '数仓库表目录与责任人信息，只读',
    columns: [
      { key: 'app', label: '应用' },
      { key: 'db', label: '数据库' },
      { key: 'table', label: '表名' },
      { key: 'owner', label: '责任人' },
      { key: 'field', label: '数据域' },
      { key: 'warehouse_level', label: '数仓层级' },
      { key: 'describe', label: '描述', className: 'min-w-64' },
    ],
  },
  metrics: {
    title: '指标元数据',
    description: '指标定义、层级与责任人信息，只读',
    columns: [
      { key: 'app', label: '应用' },
      { key: 'name', label: '指标名' },
      { key: 'label', label: '中文名' },
      { key: 'metric_type', label: '类型' },
      { key: 'metric_level', label: '层级' },
      { key: 'metric_responsible', label: '责任人' },
      { key: 'describe', label: '描述', className: 'min-w-64' },
    ],
  },
  dimensions: {
    title: '维表元数据',
    description: '维表定义、列信息与责任人信息，只读',
    columns: [
      { key: 'app', label: '应用' },
      { key: 'table_name', label: '维表名' },
      { key: 'label', label: '中文名' },
      { key: 'owner', label: '责任人' },
      { key: 'status', label: '状态' },
      { key: 'describe', label: '描述', className: 'min-w-64' },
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
          <h2 className="text-lg font-medium">{config.title}</h2>
          <p className="text-sm text-text-secondary">{config.description}</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={query.isFetching}
          onClick={() => void query.refetch()}
        >
          刷新
        </Button>
      </header>

      <div className="flex items-center gap-3">
        <SearchInput
          className="w-64"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
          placeholder="搜索元数据"
        />
        <span className="text-xs text-text-secondary">
          共 {query.data?.total ?? rows.length} 条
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
                    {column.label}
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
          正在加载元数据…
        </p>
      )}
      {!query.isLoading && !query.error && rows.length === 0 && (
        <p className="py-10 text-center text-sm text-text-secondary">
          暂无元数据
        </p>
      )}
    </div>
  );
}
