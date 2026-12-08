import { Routes } from '@/constants/routes';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Pencil } from 'lucide-react';

import { getDataset, getDatasetCapabilities } from '../aidevops-api';
import { datasetKindLabel, publicationStatusLabel } from '../labels';

function field(label: string, value: string | number | undefined) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-text-secondary">{label}</dt>
      <dd className="truncate text-sm text-text-primary">{value || '—'}</dd>
    </div>
  );
}

function formatTime(value: string): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default function DatasetDetailPage({
  readOnly = false,
}: {
  readOnly?: boolean;
}) {
  const { datasetId = '' } = useParams();
  const dataset = useQuery({
    queryKey: ['dataset', 'aidevops', datasetId],
    queryFn: () => getDataset(datasetId),
    enabled: Boolean(datasetId),
  });
  const capabilities = useQuery({
    queryKey: ['dataset-capabilities', 'aidevops'],
    queryFn: getDatasetCapabilities,
  });
  if (dataset.isLoading) {
    return <p className="p-6 text-sm text-text-secondary">正在加载数据集…</p>;
  }
  if (dataset.error || !dataset.data) {
    return (
      <div
        className="p-6"
        role="alert"
        data-testid="aidevops-dataset-detail-error"
      >
        {(dataset.error as Error | null)?.message ?? '数据集不存在'}
      </div>
    );
  }

  const row = dataset.data;
  const canEdit = capabilities.data?.canEdit !== false;
  return (
    <div
      className="flex flex-col gap-5 p-4 md:p-6"
      data-testid="aidevops-dataset-detail"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-lg font-medium">数据集详情</h2>
            <Badge variant="outline">
              {readOnly
                ? '只读'
                : publicationStatusLabel(row.publicationStatus)}
            </Badge>
          </div>
          <p className="text-sm text-text-secondary">
            {row.label || row.name} · {row.name} · {row.version}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to="versions">历史版本</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to="members">成员权限</Link>
          </Button>
          {!readOnly && canEdit && (
            <>
              <Button asChild variant="outline" size="sm">
                <Link to="edit">
                  <Pencil className="size-4" />
                  编辑
                </Link>
              </Button>
            </>
          )}
        </div>
      </header>

      <dl className="grid gap-4 rounded-lg border border-border-button p-4 sm:grid-cols-2 lg:grid-cols-4">
        {field('标签', row.label)}
        {field('版本', row.version)}
        {field('类型', datasetKindLabel(row.kind))}
        {field('数据量', row.itemCount ?? '—')}
        {field('责任人', row.owner)}
        {field('创建时间', formatTime(row.createdAt))}
        {field('存储地址', row.storageUri || row.path || row.downloadUrl)}
        {field('后端状态', row.status)}
      </dl>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">数据集描述</h3>
        <p className="whitespace-pre-wrap text-sm text-text-secondary">
          {row.description || '暂无描述'}
        </p>
      </section>

      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to={`${Routes.DevDataAnnotations}/${row.id}`}>数据详情</Link>
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled
            title="Aidevops 尚未提供数据集上传接口"
          >
            上传
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled
            title="Aidevops 尚未提供正式发布接口"
          >
            发布
          </Button>
        </div>
      )}
    </div>
  );
}
