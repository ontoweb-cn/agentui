import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useTranslation } from 'react-i18next';

import { CatalogModelPage } from '../components/catalog-model-page';
import { ModelCenterPageFrame } from '../components/page-frame';
import { ServiceModelPage } from '../components/service-model-page';

export default function ModelManagementPage() {
  const { t } = useTranslation();

  return (
    <ModelCenterPageFrame
      title={t('tgcAihub.modelCenter.management.title')}
      description={t('tgcAihub.modelCenter.management.description')}
    >
      <Tabs defaultValue="catalog" className="min-w-0">
        <TabsList className="mb-4">
          <TabsTrigger value="catalog">
            {t('tgcAihub.modelCenter.management.catalogTab')}
          </TabsTrigger>
          <TabsTrigger value="service">
            {t('tgcAihub.modelCenter.management.serviceTab')}
          </TabsTrigger>
        </TabsList>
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
