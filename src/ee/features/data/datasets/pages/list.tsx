import { Routes } from '@/constants/routes';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useDeferredValue, useState } from 'react';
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
      toast.success('数据集已删除');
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
          <h2 className="text-lg font-medium">数据集</h2>
          <p className="text-sm text-text-secondary">
            {readOnly
              ? 'Aidevops 数据集元数据只读视图'
              : '训练数据集的元数据、版本、成员和发布状态'}
          </p>
        </div>
        {!readOnly && (
          <Button
            size="sm"
            onClick={() => navigate('new')}
            disabled={Boolean(error) || !canAdd}
            title={canAdd ? undefined : '后端未授予新建数据集权限'}
          >
            <Plus className="size-4" />
            新建数据集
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
          placeholder="搜索数据集名称"
          data-testid="aidevops-dataset-search"
        />
        <SearchInput
          className="w-48"
          value={label}
          onChange={(event) => {
            setPage(1);
            setLabel(event.target.value);
          }}
          placeholder="搜索标签"
          data-testid="aidevops-dataset-label-search"
        />
        <Button
          variant="outline"
          size="sm"
          onClick={() => void datasets.refetch()}
          disabled={datasets.isFetching}
        >
          刷新
        </Button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-state-error/40 bg-state-error/5 px-3 py-2 text-sm text-state-error"
          data-testid="aidevops-dataset-error"
        >
          {error.status === 404
            ? 'Aidevops 插件未安装或数据集接口不可用。'
            : error.status === 403
              ? '当前用户无权访问 Aidevops 数据集。'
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
                <TableHead>名称</TableHead>
                <TableHead className="w-28">标签</TableHead>
                <TableHead className="w-24">版本</TableHead>
                <TableHead className="w-28">发布状态</TableHead>
                <TableHead className="w-24">类型</TableHead>
                <TableHead className="min-w-48">描述</TableHead>
                <TableHead className="w-24">数据量</TableHead>
                <TableHead className="w-40">创建时间</TableHead>
                <TableHead className="min-w-72">操作</TableHead>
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
                        版本
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => navigate(`${dataset.id}/members`)}
                      >
                        成员
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          navigate(`${Routes.DevDataAnnotations}/${dataset.id}`)
                        }
                      >
                        数据详情
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={!canDelete || remove.isPending}
                        title={
                          canDelete
                            ? '删除数据集'
                            : 'Aidevops 后端尚未开放 can_delete 权限'
                        }
                        onClick={() => remove.mutate(dataset.id)}
                      >
                        删除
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
          暂无数据集
        </p>
      )}
      {datasets.isLoading && (
        <p className="py-10 text-center text-sm text-text-secondary">
          正在加载数据集…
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
            上一页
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
            下一页
          </Button>
        </footer>
      )}
    </div>
  );
}
