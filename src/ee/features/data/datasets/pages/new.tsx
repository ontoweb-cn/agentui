import { Routes } from '@/constants/routes';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';

import { createDataset, getDatasetCapabilities } from '../aidevops-api';
import { DatasetForm } from '../components/dataset-form';

export default function DatasetNewPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const capabilities = useQuery({
    queryKey: ['dataset-capabilities', 'aidevops'],
    queryFn: getDatasetCapabilities,
  });
  const create = useMutation({
    mutationFn: createDataset,
    onSuccess: async (dataset) => {
      await queryClient.invalidateQueries({
        queryKey: ['datasets', 'aidevops'],
      });
      toast.success('数据集已创建');
      navigate(`${Routes.DevDataMediaDatasets}/${dataset.id}`);
    },
  });

  if (capabilities.data?.canAdd === false) {
    return (
      <div className="p-6 text-sm text-state-error" role="alert">
        当前账号没有新建数据集的权限。
      </div>
    );
  }

  return (
    <div
      className="flex flex-col gap-4 p-4 md:p-6"
      data-testid="aidevops-dataset-new"
    >
      <header className="flex flex-col gap-1">
        <h2 className="text-lg font-medium">新建数据集</h2>
        <p className="text-sm text-text-secondary">
          数据集主数据写入 Aidevops；当前接口未开放写权限时会直接显示 403。
        </p>
      </header>
      {create.error && (
        <div className="rounded-md border border-state-error/40 bg-state-error/5 px-3 py-2 text-sm text-state-error">
          {(create.error as Error).message}
        </div>
      )}
      <DatasetForm
        submitting={create.isPending}
        onCancel={() => navigate(Routes.DevDataMediaDatasets)}
        onSubmit={(draft) => create.mutate(draft)}
      />
    </div>
  );
}
