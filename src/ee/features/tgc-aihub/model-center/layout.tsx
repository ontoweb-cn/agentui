import type { HubMenuItem } from '@/layouts/components/hub-layout';
import { HubLayout } from '@/layouts/components/hub-layout';
import { Routes } from '@/constants/routes';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import {
  LucideBot,
  LucideGauge,
  LucideLayers3,
  LucideLoader2,
  LucideSlidersHorizontal,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Navigate, Outlet } from 'react-router';

import { MODEL_CENTER_NAV, type ModelCenterNavKey } from './nav';

const NAV_ICONS: Record<ModelCenterNavKey, typeof LucideBot> = {
  myModels: LucideBot,
  fineTuning: LucideSlidersHorizontal,
  management: LucideLayers3,
  evaluation: LucideGauge,
};

export default function ModelCenterLayout() {
  const { t } = useTranslation();
  const { features, isLoading } = useFeatureFlags();

  if (isLoading && features === undefined) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <LucideLoader2 className="size-5 animate-spin text-text-secondary" />
      </div>
    );
  }

  if (features?.tgcAihub !== true) {
    return <Navigate to={Routes.Root} replace />;
  }

  const items: HubMenuItem[] = MODEL_CENTER_NAV.map((item) => {
    const Icon = NAV_ICONS[item.key];
    return {
      key: item.path,
      label: t(item.labelKey),
      icon: <Icon className="size-[1em]" />,
      testId: item.testId,
    };
  });

  return (
    <HubLayout
      testIdPrefix="model-center"
      title={t('tgcAihub.modelCenter.title')}
      icon={<LucideLayers3 className="size-5 shrink-0 stroke-[1.5]" />}
      items={items}
    >
      <Outlet />
    </HubLayout>
  );
}
