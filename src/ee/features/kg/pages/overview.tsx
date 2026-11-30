import { LucideNetwork } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { getServiceStatus } from '../api/client';
import { KgResourcePanel } from '../components/resource-panel';

/**
 * 知识图谱概览页（P2）。
 *
 * 标题卡 + sy-kg-mcp 运行状态（经 `/api/bff/kg/api/kgmcp/status` 代理）。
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
      </div>
      <KgResourcePanel
        titleKey="kg.overview.service"
        load={getServiceStatus}
        testId="kg-service-status"
      />
    </section>
  );
};

export default KgOverview;
