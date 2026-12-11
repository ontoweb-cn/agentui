import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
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
  const { t } = useTranslation();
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
      toast.success(t('data.datasets.versionCreatedToast'));
    },
  });

  return (
    <div
      className="flex flex-col gap-4 p-4 md:p-6"
      data-testid="aidevops-dataset-versions"
    >
      <header className="flex flex-col gap-1">
        <h2 className="text-lg font-medium">
          {t('data.datasets.historyVersions')}
        </h2>
        <p className="text-sm text-text-secondary">
          {dataset.data?.label || dataset.data?.name || datasetId}
        </p>
      </header>

      <div className="flex flex-wrap items-end gap-2 rounded-lg border border-border-button p-3">
        <label className="flex flex-col gap-1 text-sm">
          <span>{t('data.datasets.newVersionLabel')}</span>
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
          {t('data.datasets.addVersion')}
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
              <TableHead>{t('data.datasets.version')}</TableHead>
              <TableHead>{t('data.datasets.label')}</TableHead>
              <TableHead>{t('data.datasets.type')}</TableHead>
              <TableHead>{t('data.datasets.publicationStatus')}</TableHead>
              <TableHead>{t('data.datasets.items')}</TableHead>
              <TableHead>{t('data.datasets.owner')}</TableHead>
              <TableHead className="min-w-48">
                {t('data.ml.eval.detail.description')}
              </TableHead>
              <TableHead>{t('data.annotations.col.createdAt')}</TableHead>
              <TableHead className="w-24">
                {t('data.annotations.col.actions')}
              </TableHead>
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
                    <Link to={`../${row.id}`}>
                      {t('data.annotations.action.view')}
                    </Link>
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {versions.isLoading && (
        <p className="text-sm text-text-secondary">
          {t('data.datasets.loadingVersions')}
        </p>
      )}
      {!versions.isLoading && (versions.data ?? []).length === 0 && (
        <p className="text-sm text-text-secondary">
          {t('data.datasets.emptyVersions')}
        </p>
      )}
    </div>
  );
}
