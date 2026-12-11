import { Routes } from '@/constants/routes';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';

import {
  getDataset,
  getDatasetCapabilities,
  updateDataset,
} from '../aidevops-api';
import { DatasetForm } from '../components/dataset-form';

export default function DatasetEditPage() {
  const { datasetId = '' } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const dataset = useQuery({
    queryKey: ['dataset', 'aidevops', datasetId],
    queryFn: () => getDataset(datasetId),
    enabled: Boolean(datasetId),
  });
  const capabilities = useQuery({
    queryKey: ['dataset-capabilities', 'aidevops'],
    queryFn: getDatasetCapabilities,
  });
  const update = useMutation({
    mutationFn: (draft: Parameters<typeof updateDataset>[1]) =>
      updateDataset(datasetId, draft),
    onSuccess: async (updated) => {
      queryClient.setQueryData(['dataset', 'aidevops', datasetId], updated);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['dataset', 'aidevops', datasetId],
        }),
        queryClient.invalidateQueries({ queryKey: ['datasets', 'aidevops'] }),
        queryClient.invalidateQueries({
          queryKey: ['dataset-versions', 'aidevops', datasetId],
        }),
      ]);
      toast.success(t('data.datasets.updatedToast'));
      navigate(`${Routes.DevDataMediaDatasets}/${datasetId}`);
    },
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
      <div className="p-6 text-sm text-state-error" role="alert">
        {(dataset.error as Error | null)?.message ?? t('data.datasets.notFound')}
      </div>
    );
  }

  const row = dataset.data;
  if (capabilities.data?.canEdit === false) {
    return (
      <div className="p-6 text-sm text-state-error" role="alert">
        {t('data.datasets.editForbidden')}
      </div>
    );
  }
  return (
    <div
      className="flex flex-col gap-4 p-4 md:p-6"
      data-testid="aidevops-dataset-edit"
    >
      <header className="flex flex-col gap-1">
        <h2 className="text-lg font-medium">{t('data.datasets.editTitle')}</h2>
        <p className="text-sm text-text-secondary">
          {row.name} · {row.version}
        </p>
      </header>
      {update.error && (
        <div className="rounded-md border border-state-error/40 bg-state-error/5 px-3 py-2 text-sm text-state-error">
          {(update.error as Error).message}
        </div>
      )}
      <DatasetForm
        nameReadOnly
        submitting={update.isPending}
        initial={{
          name: row.name,
          label: row.label,
          description: row.description,
          version: row.version,
          kind: row.kind === 'unknown' ? 'text' : row.kind,
          publicationStatus:
            row.publicationStatus === 'unknown'
              ? 'draft'
              : row.publicationStatus,
          owner: row.owner,
          path: row.path,
          downloadUrl: row.downloadUrl,
          storageUri: row.storageUri,
          features: row.raw?.features as
            | Record<string, unknown>
            | string
            | undefined,
        }}
        onCancel={() => navigate(`${Routes.DevDataMediaDatasets}/${datasetId}`)}
        onSubmit={(draft) => update.mutate(draft)}
      />
    </div>
  );
}
