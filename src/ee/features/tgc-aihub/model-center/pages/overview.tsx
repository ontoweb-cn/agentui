import { useTranslation } from 'react-i18next';

import { ModelOverviewPage } from '../components/model-overview-page';
import { ModelCenterPageFrame } from '../components/page-frame';

export default function OverviewPage() {
  const { t } = useTranslation();

  return (
    <ModelCenterPageFrame
      title={t('tgcAihub.modelCenter.nav.overview')}
      description={t('tgcAihub.modelCenter.nav.overviewDesc')}
    >
      <ModelOverviewPage showHeading={false} />
    </ModelCenterPageFrame>
  );
}
