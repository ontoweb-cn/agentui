import { LucideNetwork } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/**
 * 知识图谱概览页（P1 骨架）。
 *
 * 后续阶段（P2）接入 ONTOWEB 概览数据；当前只验证路由/门控/页签闭环。
 */
const KgOverview = () => {
  const { t } = useTranslation();

  return (
    <section className="space-y-3" data-testid="kg-overview">
      <div className="rounded-lg border border-border bg-card p-6">
        <div className="flex items-center gap-2">
          <LucideNetwork className="size-5 shrink-0 text-muted-foreground" />
          <h2 className="text-sm font-medium text-foreground">
            {t('kg.title')}
          </h2>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          {t('kg.overview.description')}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {t('kg.placeholder.coming')}
        </p>
      </div>
    </section>
  );
};

export default KgOverview;
