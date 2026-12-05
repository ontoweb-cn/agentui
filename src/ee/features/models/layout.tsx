import type { HubMenuItem } from '@/layouts/components/hub-layout';
import { HubLayout } from '@/layouts/components/hub-layout';
import { Routes } from '@/constants/routes';
import {
  LucideChartNoAxesCombined,
  LucideBookTemplate,
  LucideContainer,
  LucideCpu,
  LucideDatabase,
  LucideFileStack,
  LucideGauge,
  LucideHardDrive,
  LucideKeyRound,
  LucideLayers3,
  LucideNetwork,
  LucidePackageOpen,
  LucideRoute,
  LucideServerCog,
  LucideStore,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router';

export function ModelsLayout() {
  const { t } = useTranslation();
  const groups = {
    overview: { key: 'overview', label: t('models.groups.overview') },
    service: { key: 'service', label: t('models.groups.service') },
    gpu: { key: 'gpu', label: t('models.groups.gpu') },
  };
  const items: HubMenuItem[] = [
    {
      key: Routes.ModelsOverview,
      label: t('models.nav.overview'),
      icon: <LucideChartNoAxesCombined className="size-[1em]" />,
      group: groups.overview,
      testId: 'models-nav-overview',
    },
    {
      key: Routes.ModelsServiceDeployments,
      label: t('models.nav.deployments'),
      icon: <LucideLayers3 className="size-[1em]" />,
      group: groups.service,
      testId: 'models-nav-deployments',
    },
    {
      key: Routes.ModelsServiceMarket,
      label: t('models.nav.market'),
      icon: <LucideStore className="size-[1em]" />,
      group: groups.service,
      testId: 'models-nav-market',
    },
    {
      key: Routes.ModelsServiceRoutes,
      label: t('models.nav.routes'),
      icon: <LucideRoute className="size-[1em]" />,
      group: groups.service,
      testId: 'models-nav-routes',
    },
    {
      key: Routes.ModelsServiceProviders,
      label: t('models.nav.providers'),
      icon: <LucidePackageOpen className="size-[1em]" />,
      group: groups.service,
      testId: 'models-nav-providers',
    },
    {
      key: Routes.ModelsServiceBenchmark,
      label: t('models.nav.benchmark'),
      icon: <LucideGauge className="size-[1em]" />,
      group: groups.service,
      testId: 'models-nav-benchmark',
    },
    {
      key: Routes.ModelsServiceBackends,
      label: t('models.nav.backends'),
      icon: <LucideServerCog className="size-[1em]" />,
      group: groups.service,
      testId: 'models-nav-backends',
    },
    {
      key: Routes.ModelsServiceKvCache,
      label: t('models.nav.kvCache'),
      icon: <LucideDatabase className="size-[1em]" />,
      group: groups.service,
      testId: 'models-nav-kv-cache',
    },
    {
      key: Routes.ModelsServiceFiles,
      label: t('models.nav.files'),
      icon: <LucideFileStack className="size-[1em]" />,
      group: groups.service,
      testId: 'models-nav-files',
    },
    {
      key: Routes.ModelsGpuInstances,
      label: t('models.nav.gpuInstances'),
      icon: <LucideContainer className="size-[1em]" />,
      group: groups.gpu,
      testId: 'models-nav-gpu-instances',
    },
    {
      key: Routes.ModelsGpuInstanceTypes,
      label: t('models.nav.instanceTypes'),
      icon: <LucideCpu className="size-[1em]" />,
      group: groups.gpu,
      testId: 'models-nav-instance-types',
    },
    {
      key: Routes.ModelsGpuTemplates,
      label: t('models.nav.templates'),
      icon: <LucideBookTemplate className="size-[1em]" />,
      group: groups.gpu,
      testId: 'models-nav-templates',
    },
    {
      key: Routes.ModelsGpuStorage,
      label: t('models.nav.storage'),
      icon: <LucideHardDrive className="size-[1em]" />,
      group: groups.gpu,
      testId: 'models-nav-storage',
    },
    {
      key: Routes.ModelsGpuStorageTypes,
      label: t('models.nav.storageTypes'),
      icon: <LucideNetwork className="size-[1em]" />,
      group: groups.gpu,
      testId: 'models-nav-storage-types',
    },
    {
      key: Routes.ModelsGpuPublicKeys,
      label: t('models.nav.publicKeys'),
      icon: <LucideKeyRound className="size-[1em]" />,
      group: groups.gpu,
      testId: 'models-nav-public-keys',
    },
  ];

  return (
    <HubLayout
      title={t('models.layout.title')}
      icon={<LucideCpu className="size-5 shrink-0 stroke-[1.5]" />}
      items={items}
      testIdPrefix="models"
    >
      <Outlet />
    </HubLayout>
  );
}
