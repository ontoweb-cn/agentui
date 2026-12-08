import { LucideBoxes } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/**
 * 集群专区占位页：集群资源与运维能力尚未落地，先明确告知「建设中」。
 */
export default function ClusterPlaceholder() {
  const { t } = useTranslation();

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="system-cluster">
      <header className="flex items-center gap-2 pb-2">
        <LucideBoxes className="size-5 shrink-0 text-muted-foreground" />
        <h2 className="text-base font-medium text-foreground">
          {t('applications.cluster.title')}
        </h2>
        <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-text-secondary">
          {t('applications.cluster.badge')}
        </span>
      </header>
      <p className="max-w-xl text-sm text-text-secondary">
        {t('applications.cluster.description')}
      </p>
    </div>
  );
}
