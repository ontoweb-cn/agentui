import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import { CatalogModelPage } from '../components/catalog-model-page';
import { ModelOverviewPage } from '../components/model-overview-page';
import { ModelCenterPageFrame } from '../components/page-frame';
import { ServiceModelPage } from '../components/service-model-page';

type ManagementTab = 'overview' | 'catalog' | 'service';

function resolveManagementTab(value: string | null): ManagementTab {
  return value === 'catalog' || value === 'service' ? value : 'overview';
}

export default function ModelManagementPage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = resolveManagementTab(searchParams.get('tab'));

  return (
    <ModelCenterPageFrame
      title={t('tgcAihub.modelCenter.management.title')}
      description={t('tgcAihub.modelCenter.management.description')}
    >
      <Tabs
        value={activeTab}
        onValueChange={(value) => {
          const next = new URLSearchParams(searchParams);
          next.set('tab', resolveManagementTab(value));
          setSearchParams(next, { replace: true });
        }}
        className="min-w-0"
      >
        <TabsList className="mb-4">
          <TabsTrigger value="overview">
            {t('tgcAihub.modelCenter.management.overviewTab')}
          </TabsTrigger>
          <TabsTrigger value="catalog">
            {t('tgcAihub.modelCenter.management.catalogTab')}
          </TabsTrigger>
          <TabsTrigger value="service">
            {t('tgcAihub.modelCenter.management.serviceTab')}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="overview">
          <ModelOverviewPage />
        </TabsContent>
        <TabsContent value="catalog">
          <CatalogModelPage />
        </TabsContent>
        <TabsContent value="service">
          <ServiceModelPage />
        </TabsContent>
      </Tabs>
    </ModelCenterPageFrame>
  );
}
