import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { useTranslation } from 'react-i18next';

import type { ModelLifecycleStatus, TaskLifecycleStatus } from '../types';

function statusClass(status: string): string {
  if (['online', 'published', 'succeeded'].includes(status)) {
    return 'border-state-success/30 bg-state-success/10 text-state-success';
  }
  if (['building', 'queued', 'running'].includes(status)) {
    return 'border-state-warning/30 bg-state-warning/10 text-state-warning';
  }
  if (['failed', 'cancelled'].includes(status)) {
    return 'border-state-error/30 bg-state-error/10 text-state-error';
  }
  return 'border-border-button bg-bg-card text-text-secondary';
}

export function ModelCenterStatusBadge({
  status,
}: {
  status: ModelLifecycleStatus | TaskLifecycleStatus;
}) {
  const { t } = useTranslation();

  return (
    <Badge
      variant="outline"
      className={cn('whitespace-nowrap px-2 py-0.5', statusClass(status))}
    >
      {t(`tgcAihub.modelCenter.status.${status}`, {
        defaultValue: status,
      })}
    </Badge>
  );
}
