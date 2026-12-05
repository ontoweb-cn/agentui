import { Button } from '@/components/ui/button';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LucidePlay, LucidePlus, LucideRefreshCw } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  createExternalProvider,
  listExternalProviders,
  type CreateExternalProviderPayload,
  type ExternalProviderRecord,
} from '../api';
import { modelCenterKeys } from '../query-keys';
import type { ModelRecord } from '../types';
import { CreateExternalModelDialog } from './create-external-model-dialog';
import { ModelPlaygroundSheet } from './model-playground-sheet';
import { ModelCenterSectionState } from './section-state';
import { useModelCenterPermissions } from '../use-permissions';

export function ExternalModelPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { features, isLoading } = useFeatureFlags();
  const { permissions } = useModelCenterPermissions();
  const [createOpen, setCreateOpen] = useState(false);
  const [playgroundModel, setPlaygroundModel] = useState<ModelRecord | null>(
    null,
  );
  const query = useQuery({
    queryKey: modelCenterKeys.externalProviders(),
    queryFn: listExternalProviders,
    enabled: features?.aistack === true,
    retry: false,
  });
  const createMutation = useMutation({
    mutationFn: (payload: CreateExternalProviderPayload) =>
      createExternalProvider(payload),
    onSuccess: async () => {
      setCreateOpen(false);
      await queryClient.invalidateQueries({
        queryKey: modelCenterKeys.externalProviders(),
      });
    },
  });

  if (isLoading) {
    return (
      <ModelCenterSectionState
        kind="loading"
        title={t('tgcAihub.modelCenter.common.loading')}
      />
    );
  }

  if (features?.aistack !== true) {
    return (
      <ModelCenterSectionState
        kind="disabled"
        title={t('tgcAihub.modelCenter.featureDisabled.aistackTitle')}
        description={t(
          'tgcAihub.modelCenter.featureDisabled.aistackDescription',
        )}
      />
    );
  }

  if (!permissions.canConfigureProviders) {
    return (
      <ModelCenterSectionState
        kind="restricted"
        title={t('tgcAihub.modelCenter.permissions.adminOnlyTitle')}
        description={t('tgcAihub.modelCenter.permissions.adminOnlyDescription')}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <LucidePlus className="size-4" />
          {t('tgcAihub.modelCenter.create.externalTitle')}
        </Button>
      </div>
      {query.isLoading ? (
        <ModelCenterSectionState
          kind="loading"
          title={t('tgcAihub.modelCenter.common.loading')}
        />
      ) : query.isError ? (
        <ModelCenterSectionState
          kind="error"
          title={t('tgcAihub.modelCenter.external.loadFailed')}
          description={(query.error as Error).message}
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => void query.refetch()}
            >
              <LucideRefreshCw className="size-4" />
              {t('tgcAihub.modelCenter.common.retry')}
            </Button>
          }
        />
      ) : (query.data ?? []).length === 0 ? (
        <ModelCenterSectionState
          kind="empty"
          title={t('tgcAihub.modelCenter.external.empty')}
          description={t('tgcAihub.modelCenter.external.emptyDescription')}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {(query.data ?? []).map((provider) => (
            <ProviderCard
              key={provider.id}
              provider={provider}
              onTry={(modelName) =>
                setPlaygroundModel({
                  id: modelName,
                  name: modelName,
                  status: 'online',
                  source: provider.name,
                  providerId: provider.id,
                })
              }
            />
          ))}
        </div>
      )}

      <CreateExternalModelDialog
        open={createOpen}
        busy={createMutation.isPending}
        onOpenChange={setCreateOpen}
        onSubmit={async (payload) => {
          await createMutation.mutateAsync(payload);
        }}
      />
      <ModelPlaygroundSheet
        model={playgroundModel}
        open={Boolean(playgroundModel)}
        onOpenChange={(open) => {
          if (!open) setPlaygroundModel(null);
        }}
      />
    </div>
  );
}

function ProviderCard({
  provider,
  onTry,
}: {
  provider: ExternalProviderRecord;
  onTry: (modelName: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <article className="flex min-w-0 flex-col gap-3 rounded-lg border border-border-button bg-bg-base p-4">
      <div className="min-w-0">
        <h3 className="truncate text-base font-medium text-text-primary">
          {provider.name}
        </h3>
        <p className="mt-1 line-clamp-2 text-sm text-text-secondary">
          {provider.description || t('tgcAihub.modelCenter.common.noDescription')}
        </p>
      </div>
      <dl className="grid gap-2 text-xs">
        <div>
          <dt className="text-text-secondary">
            {t('tgcAihub.modelCenter.external.providerType')}
          </dt>
          <dd className="truncate text-text-primary">
            {provider.providerType || '-'}
          </dd>
        </div>
        <div>
          <dt className="text-text-secondary">
            {t('tgcAihub.modelCenter.external.baseUrl')}
          </dt>
          <dd className="truncate text-text-primary">{provider.baseUrl || '-'}</dd>
        </div>
      </dl>
      <div className="flex flex-wrap gap-1.5">
        {provider.models.map((model) => (
          <Button
            key={model.name}
            variant="outline"
            size="sm"
            onClick={() => onTry(model.name)}
          >
            <LucidePlay className="size-4" />
            {model.name}
          </Button>
        ))}
      </div>
    </article>
  );
}
