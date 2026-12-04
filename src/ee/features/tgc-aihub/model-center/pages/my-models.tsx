import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useTranslation } from 'react-i18next';

import { ExternalModelPage } from '../components/external-model-page';
import { ModelCenterPageFrame } from '../components/page-frame';
import { PlatformModelPage } from '../components/platform-model-page';

export default function MyModelsPage() {
  const { t } = useTranslation();

  return (
    <ModelCenterPageFrame
      title={t('tgcAihub.modelCenter.myModels.title')}
      description={t('tgcAihub.modelCenter.myModels.description')}
    >
      <Tabs defaultValue="platform">
        <TabsList className="mb-4">
          <TabsTrigger value="platform">
            {t('tgcAihub.modelCenter.myModels.platformTab')}
          </TabsTrigger>
          <TabsTrigger value="external">
            {t('tgcAihub.modelCenter.myModels.externalTab')}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="platform">
          <PlatformModelPage />
        </TabsContent>
        <TabsContent value="external">
          <ExternalModelPage />
        </TabsContent>
      </Tabs>
    </ModelCenterPageFrame>
  );
}
