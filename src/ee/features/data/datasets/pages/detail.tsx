import { Routes } from '@/constants/routes';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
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
  const { t } = useTranslation();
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
    return (
      <p className="p-6 text-sm text-text-secondary">
        {t('data.datasets.loading')}
      </p>
    );
  }
  if (dataset.error || !dataset.data) {
    return (
      <div
        className="p-6"
        role="alert"
        data-testid="aidevops-dataset-detail-error"
      >
        {(dataset.error as Error | null)?.message ?? t('data.datasets.notFound')}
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
            <h2 className="truncate text-lg font-medium">
              {t('data.datasets.detailTitle')}
            </h2>
            <Badge variant="outline">
              {readOnly
                ? t('data.datasets.readonlyBadge')
                : publicationStatusLabel(row.publicationStatus)}
            </Badge>
          </div>
          <p className="text-sm text-text-secondary">
            {row.label || row.name} · {row.name} · {row.version}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to="versions">{t('data.datasets.historyVersions')}</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to="members">{t('data.datasets.memberPermissions')}</Link>
          </Button>
          {!readOnly && canEdit && (
            <>
              <Button asChild variant="outline" size="sm">
                <Link to="edit">
                  <Pencil className="size-4" />
                  {t('common.edit')}
                </Link>
              </Button>
            </>
          )}
        </div>
      </header>

      <dl className="grid gap-4 rounded-lg border border-border-button p-4 sm:grid-cols-2 lg:grid-cols-4">
        {field(t('data.datasets.label'), row.label)}
        {field(t('data.datasets.version'), row.version)}
        {field(t('data.datasets.type'), datasetKindLabel(row.kind))}
        {field(t('data.datasets.items'), row.itemCount ?? '—')}
        {field(t('data.datasets.owner'), row.owner)}
        {field(t('data.annotations.col.createdAt'), formatTime(row.createdAt))}
        {field(
          t('data.datasets.storageUri'),
          row.storageUri || row.path || row.downloadUrl,
        )}
        {field(t('data.datasets.backendStatus'), row.status)}
      </dl>

      <section className="flex flex-col gap-2">
        <h3 className="text-sm font-medium">
          {t('data.datasets.descriptionTitle')}
        </h3>
        <p className="whitespace-pre-wrap text-sm text-text-secondary">
          {row.description || t('data.datasets.noDescription')}
        </p>
      </section>

      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link to={`${Routes.DevDataAnnotations}/${row.id}`}>
              {t('data.datasets.dataDetail')}
            </Link>
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled
            title={t('data.datasets.uploadUnavailable')}
          >
            {t('common.upload')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled
            title={t('data.datasets.publishUnavailable')}
          >
            {t('data.datasets.publish')}
          </Button>
        </div>
      )}
    </div>
  );
}
