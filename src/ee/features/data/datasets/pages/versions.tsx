import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

import {
  createDatasetVersion,
  getDataset,
  listDatasetVersions,
} from '../aidevops-api';
import { datasetKindLabel, publicationStatusLabel } from '../labels';

export default function DatasetVersionsPage() {
  const { datasetId = '' } = useParams();
  const queryClient = useQueryClient();
  const [version, setVersion] = useState('');

  const dataset = useQuery({
    queryKey: ['dataset', 'aidevops', datasetId],
    queryFn: () => getDataset(datasetId),
    enabled: Boolean(datasetId),
  });
  const versions = useQuery({
    queryKey: ['dataset-versions', 'aidevops', datasetId],
    queryFn: () => listDatasetVersions(dataset.data!),
    enabled: Boolean(dataset.data),
  });
  const create = useMutation({
    mutationFn: () =>
      createDatasetVersion({
        dataset: dataset.data!,
        version: version.trim(),
      }),
    onSuccess: async () => {
      setVersion('');
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['dataset-versions', 'aidevops', datasetId],
        }),
        queryClient.invalidateQueries({ queryKey: ['datasets', 'aidevops'] }),
        queryClient.invalidateQueries({
          queryKey: ['dataset', 'aidevops', datasetId],
        }),
      ]);
      toast.success('新版本已创建');
    },
  });

  return (
    <div
      className="flex flex-col gap-4 p-4 md:p-6"
      data-testid="aidevops-dataset-versions"
    >
      <header className="flex flex-col gap-1">
        <h2 className="text-lg font-medium">历史版本</h2>
        <p className="text-sm text-text-secondary">
          {dataset.data?.label || dataset.data?.name || datasetId}
        </p>
      </header>

      <div className="flex flex-wrap items-end gap-2 rounded-lg border border-border-button p-3">
        <label className="flex flex-col gap-1 text-sm">
          <span>新版本号</span>
          <Input
            value={version}
            onChange={(event) => setVersion(event.target.value)}
          />
        </label>
        <Button
          size="sm"
          disabled={!version.trim() || create.isPending || !dataset.data}
          onClick={() => create.mutate()}
        >
          新增版本
        </Button>
      </div>

      {(dataset.error || versions.error || create.error) && (
        <div className="rounded-md border border-state-error/40 bg-state-error/5 px-3 py-2 text-sm text-state-error">
          {((dataset.error || versions.error || create.error) as Error).message}
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-border-button">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>版本</TableHead>
              <TableHead>标签</TableHead>
              <TableHead>类型</TableHead>
              <TableHead>发布状态</TableHead>
              <TableHead>数据量</TableHead>
              <TableHead>责任人</TableHead>
              <TableHead className="min-w-48">描述</TableHead>
              <TableHead>创建时间</TableHead>
              <TableHead className="w-24">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(versions.data ?? []).map((row) => (
              <TableRow key={row.id}>
                <TableCell>{row.version}</TableCell>
                <TableCell>{row.label || '—'}</TableCell>
                <TableCell>{datasetKindLabel(row.kind)}</TableCell>
                <TableCell>
                  {publicationStatusLabel(row.publicationStatus)}
                </TableCell>
                <TableCell>{row.itemCount ?? '—'}</TableCell>
                <TableCell>{row.owner || '—'}</TableCell>
                <TableCell
                  className="max-w-64 truncate"
                  title={row.description}
                >
                  {row.description || '—'}
                </TableCell>
                <TableCell>{row.createdAt || '—'}</TableCell>
                <TableCell>
                  <Button asChild variant="ghost" size="sm">
                    <Link to={`../${row.id}`}>查看</Link>
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {versions.isLoading && (
        <p className="text-sm text-text-secondary">正在加载版本…</p>
      )}
      {!versions.isLoading && (versions.data ?? []).length === 0 && (
        <p className="text-sm text-text-secondary">暂无版本记录</p>
      )}
    </div>
  );
}
