import {
  LucideBookTemplate,
  LucideChartNoAxesCombined,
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

import { Routes } from '@/constants/routes';
import { enabledModules } from '@/features/_registry';
import type { HubMenuItem } from '@/layouts/components/hub-layout';

import { useModelsAvailability } from './availability';

/**
 * 模型域二级菜单：定义归属 models 模块，与 `/models/*` 路由同源维护。
 *
 * 门控与 `ModelsGate` 完全一致（`useModelsAvailability`），任一条件不满足即
 * 返回空数组，保证侧栏入口与页面可用性始终一致；models 模块被 `enabled()`
 * 关闭时路由未注册，同样不返回入口，避免死链。
 */
export function useModelsMenuItems(): HubMenuItem[] {
  const { t } = useTranslation();
  const { available } = useModelsAvailability();
  const moduleEnabled = enabledModules.some((m) => m.name === 'models');

  if (!moduleEnabled || !available) return [];

  const groups = {
    service: { key: 'service', label: t('models.groups.service') },
    gpu: { key: 'gpu', label: t('models.groups.gpu') },
  };

  return [
    {
      // 「概览」不设分组标题，避免与分组名重复出现两行「概览」。
      key: Routes.ModelsOverview,
      label: t('models.nav.overview'),
      icon: <LucideChartNoAxesCombined className="size-[1em]" />,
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
}
