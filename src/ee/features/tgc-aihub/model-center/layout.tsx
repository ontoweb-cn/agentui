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
import { Navigate, Outlet, useLocation } from 'react-router';

import { MODEL_CENTER_NAV, type ModelCenterNavKey } from './nav';
import { canAccessModelCenterModule } from './permissions';
import { useModelCenterPermissions } from './use-permissions';

const NAV_ICONS: Record<ModelCenterNavKey, typeof LucideBot> = {
  myModels: LucideBot,
  fineTuning: LucideSlidersHorizontal,
  management: LucideLayers3,
  evaluation: LucideGauge,
};

export default function ModelCenterLayout() {
  const { t } = useTranslation();
  const { features, isLoading } = useFeatureFlags();
  const { permissions, isLoading: permissionsLoading } =
    useModelCenterPermissions();
  const { pathname } = useLocation();

  if (
    (isLoading && features === undefined) ||
    permissionsLoading
  ) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <LucideLoader2 className="size-5 animate-spin text-text-secondary" />
      </div>
    );
  }

  if (features?.tgcAihub !== true) {
    return <Navigate to={Routes.Root} replace />;
  }

  const accessibleNav = MODEL_CENTER_NAV.filter((item) =>
    canAccessModelCenterModule(item.key, permissions),
  );
  const currentNav = MODEL_CENTER_NAV.find(
    (item) =>
      pathname === item.path || pathname.startsWith(`${item.path}/`),
  );

  if (
    currentNav &&
    !canAccessModelCenterModule(currentNav.key, permissions)
  ) {
    return <Navigate to={accessibleNav[0]?.path ?? Routes.AihubModelsCenter} replace />;
  }

  const items: HubMenuItem[] = accessibleNav.map((item) => {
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
