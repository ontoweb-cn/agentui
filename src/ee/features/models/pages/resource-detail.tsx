import { Button } from '@/components/ui/button';
import { useQuery } from '@tanstack/react-query';
import { LucideArrowLeft, LucideRefreshCw } from 'lucide-react';
import { useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';

import { getResource } from '../api/client';
import { ModelsPageFrame } from '../components/page-frame';
import { ModelsSectionState } from '../components/section-state';
import type { ModelResourceKey } from '../resource-config';

export function ModelsResourceDetailPage({
  resource,
  endpoint,
  titleKey,
}: {
  resource: ModelResourceKey;
  endpoint: string;
  titleKey: string;
}) {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const query = useQuery({
    queryKey: ['models-resource-detail', resource, id],
    queryFn: () => getResource(endpoint, id!),
    enabled: Boolean(id),
    retry: false,
  });

  return (
    <ModelsPageFrame
      title={t(titleKey)}
      description={id}
      actions={
        <>
          <Button variant="ghost" size="sm" onClick={() => navigate(-1)}>
            <LucideArrowLeft className="size-4" />
            {t('models.actions.back')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void query.refetch()}
          >
            <LucideRefreshCw className="size-4" />
            {t('models.actions.refresh')}
          </Button>
        </>
      }
    >
      {query.isLoading ? (
        <ModelsSectionState kind="loading" title={t('models.common.loading')} />
      ) : query.isError ? (
        <ModelsSectionState
          kind="error"
          title={t('models.common.loadFailed')}
          description={(query.error as Error).message}
        />
      ) : (
        <pre className="max-h-[calc(100vh-14rem)] overflow-auto whitespace-pre-wrap break-all rounded-lg border border-border-button bg-bg-card p-4 font-mono text-xs text-text-primary">
          {JSON.stringify(query.data, null, 2)}
        </pre>
      )}
    </ModelsPageFrame>
  );
}
