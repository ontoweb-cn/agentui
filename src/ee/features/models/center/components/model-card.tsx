import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { LucideEye, LucidePlay, LucideTrash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { ModelRecord } from '../types';
import { ModelCenterStatusBadge } from './status-badge';

function formatDate(value?: string | null) {
  if (!value) return '-';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export function ModelCard({
  model,
  onOpen,
  onTry,
  onDelete,
  className,
}: {
  model: ModelRecord;
  onOpen: (model: ModelRecord) => void;
  onTry?: (model: ModelRecord) => void;
  onDelete?: (model: ModelRecord) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const [imageFailed, setImageFailed] = useState(false);

  return (
    <article
      className={cn(
        'flex min-w-0 flex-col gap-3 overflow-hidden rounded-lg border border-border-button bg-bg-base p-4 transition-colors hover:border-text-secondary/40',
        className,
      )}
      data-testid={`model-card-${model.id}`}
    >
      {model.imageUrl && !imageFailed ? (
        <img
          src={model.imageUrl}
          alt={model.name}
          className="-mx-4 -mt-4 h-32 w-[calc(100%+2rem)] object-cover"
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImageFailed(true)}
        />
      ) : null}
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <h3
            className="truncate text-base font-medium text-text-primary"
            title={model.displayName ?? model.name}
          >
            {model.displayName ?? model.name}
          </h3>
          <p className="mt-1 line-clamp-2 min-h-10 text-sm text-text-secondary">
            {model.description || t('models.center.common.noDescription')}
          </p>
        </div>
        <ModelCenterStatusBadge status={model.status} />
      </div>

      <div className="flex min-h-6 flex-wrap gap-1.5">
        {model.version ? (
          <span className="rounded-sm bg-bg-card px-1.5 py-0.5 text-xs text-text-secondary">
            v{model.version}
          </span>
        ) : null}
        {(model.tags ?? []).slice(0, 4).map((tag) => (
          <span
            key={tag}
            className="rounded-sm bg-bg-card px-1.5 py-0.5 text-xs text-text-secondary"
          >
            {tag}
          </span>
        ))}
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
        <div className="min-w-0">
          <dt className="text-text-secondary">
            {t('models.center.common.type')}
          </dt>
          <dd className="truncate text-text-primary">
            {model.modelType || '-'}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-text-secondary">
            {t('models.center.common.context')}
          </dt>
          <dd className="truncate text-text-primary">
            {model.contextLength ? `${model.contextLength} tokens` : '-'}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-text-secondary">
            {t('models.center.common.source')}
          </dt>
          <dd className="truncate text-text-primary">{model.source || '-'}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-text-secondary">
            {t('models.center.common.updatedAt')}
          </dt>
          <dd className="truncate text-text-primary">
            {formatDate(model.updatedAt ?? model.createdAt)}
          </dd>
        </div>
      </dl>

      <div className="mt-auto flex flex-wrap items-center justify-end gap-2 border-t border-border-button pt-3">
        <Button variant="outline" size="sm" onClick={() => onOpen(model)}>
          <LucideEye className="size-4" />
          {t('models.center.common.details')}
        </Button>
        {onTry ? (
          <Button variant="outline" size="sm" onClick={() => onTry(model)}>
            <LucidePlay className="size-4" />
            {t('models.center.common.try')}
          </Button>
        ) : null}
        {onDelete ? (
          <Button
            variant="ghost"
            size="sm"
            className="text-state-error hover:text-state-error"
            onClick={() => onDelete(model)}
          >
            <LucideTrash2 className="size-4" />
            {t('models.center.common.delete')}
          </Button>
        ) : null}
      </div>
    </article>
  );
}
