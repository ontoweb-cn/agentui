import { useTranslation } from 'react-i18next';

import { ModelCenterPageFrame } from '../components/page-frame';
import { ServiceModelPage } from '../components/service-model-page';

export default function ManagementServicePage() {
  const { t } = useTranslation();

  return (
    <ModelCenterPageFrame
      title={t('models.center.nav.service')}
      description={t('models.center.management.serviceDescription')}
    >
      <ServiceModelPage />
    </ModelCenterPageFrame>
  );
}
