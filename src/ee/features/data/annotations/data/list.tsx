import { useQuery } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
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
          <h2 className="text-lg font-medium">数据标注</h2>
          <p className="text-sm text-text-secondary">
            选择训练数据集，维护单条 Prompt/Response
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link to={Routes.DevDataMediaDatasets}>数据集管理</Link>
        </Button>
      </header>

      <SearchInput
        className="w-64"
        value={keyword}
        onChange={(event) => setKeyword(event.target.value)}
        placeholder="搜索数据集名称"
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
                <TableHead>数据集</TableHead>
                <TableHead>标签</TableHead>
                <TableHead>版本</TableHead>
                <TableHead>类型</TableHead>
                <TableHead>数据量</TableHead>
                <TableHead>发布状态</TableHead>
                <TableHead className="w-24">操作</TableHead>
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
                      <Link to={dataset.id}>进入数据详情</Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {datasets.isLoading && (
        <p className="text-sm text-text-secondary">正在加载数据集…</p>
      )}
      {!datasets.isLoading && !error && items.length === 0 && (
        <p className="text-sm text-text-secondary">暂无可标注数据集</p>
      )}
    </div>
  );
}
