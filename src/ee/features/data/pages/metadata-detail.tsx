import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';

import { Button } from '@/components/ui/button';
import { Routes } from '@/constants/routes';

import { getMetadata, type MetadataDomain } from '../api';

const DOMAIN_LABEL_KEY: Record<MetadataDomain, string> = {
  tables: 'data.metadata.domain.tables',
  metrics: 'data.metadata.domain.metrics',
  dimensions: 'data.metadata.domain.dimensions',
};

const DOMAIN_ROUTE: Record<MetadataDomain, string> = {
  tables: Routes.DevDataMetadataTables,
  metrics: Routes.DevDataMetadataMetrics,
  dimensions: Routes.DevDataMetadataDimensions,
};

function displayValue(value: unknown) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        return JSON.stringify(JSON.parse(trimmed), null, 2);
      } catch {
        return value;
      }
    }
  }
  return typeof value === 'object'
    ? JSON.stringify(value, null, 2)
    : String(value);
}

export default function MetadataDetailPage() {
  const { domain = '', id = '' } = useParams();
  const { t } = useTranslation();
  const validDomain =
    domain in DOMAIN_LABEL_KEY ? (domain as MetadataDomain) : null;
  const query = useQuery({
    queryKey: ['data', 'metadata', domain, id],
    queryFn: () => getMetadata(validDomain!, id),
    enabled: Boolean(validDomain && id),
  });

  if (!validDomain) {
    return (
      <div className="p-6 text-sm text-state-error">
        {t('data.metadata.unsupportedDomain')}
      </div>
    );
  }
  if (query.isLoading) {
    return (
      <p className="p-6 text-sm text-text-secondary">
        {t('data.ml.eval.detail.loading')}
      </p>
    );
  }
  if (query.error || !query.data) {
    return (
      <div className="p-6 text-sm text-state-error">
        {(query.error as Error | null)?.message ?? t('data.metadata.notFound')}
      </div>
    );
  }

  const entries = Object.entries(query.data).filter(
    ([key]) => !key.endsWith('_html'),
  );

  return (
    <div className="flex flex-col gap-4 p-4 md:p-6">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-medium">
            {t('data.metadata.detailTitle', {
              domain: t(DOMAIN_LABEL_KEY[validDomain]),
              id,
            })}
          </h2>
          <p className="text-sm text-text-secondary">
            {t('data.metadata.readonly')}
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link to={DOMAIN_ROUTE[validDomain]}>
            {t('data.metadata.backToList')}
          </Link>
        </Button>
      </header>

      <dl className="grid gap-4 rounded-lg border border-border-button p-4 md:grid-cols-2 xl:grid-cols-3">
        {entries.map(([key, value]) => {
          const text = displayValue(value);
          return (
            <div key={key} className="flex min-w-0 flex-col gap-1">
              <dt className="text-xs text-text-secondary">{key}</dt>
              <dd className="whitespace-pre-wrap break-words text-sm text-text-primary">
                {text}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}
