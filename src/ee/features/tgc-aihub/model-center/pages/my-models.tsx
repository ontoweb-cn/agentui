import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useTranslation } from 'react-i18next';

import { ExternalModelPage } from '../components/external-model-page';
import { ModelCenterPageFrame } from '../components/page-frame';
import { PlatformModelPage } from '../components/platform-model-page';
import { useModelCenterPermissions } from '../use-permissions';

export default function MyModelsPage() {
  const { t } = useTranslation();
  const { permissions } = useModelCenterPermissions();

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
          {permissions.canConfigureProviders ? (
            <TabsTrigger value="external">
              {t('tgcAihub.modelCenter.myModels.externalTab')}
            </TabsTrigger>
          ) : null}
        </TabsList>
        <TabsContent value="platform">
          <PlatformModelPage />
        </TabsContent>
        {permissions.canConfigureProviders ? (
          <TabsContent value="external">
            <ExternalModelPage />
          </TabsContent>
        ) : null}
      </Tabs>
    </ModelCenterPageFrame>
  );
}
