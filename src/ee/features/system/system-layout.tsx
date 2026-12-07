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
  LucideLayoutGrid,
  LucideNetwork,
  LucidePackageOpen,
  LucideRoute,
  LucideServer,
  LucideServerCog,
  LucideSettings2,
  LucideStore,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router';

import { Routes } from '@/constants/routes';
import { useIsFeatureEnabled } from '@/hooks/use-feature-flags';
import { HubLayout, type HubMenuItem } from '@/layouts/components/hub-layout';

/**
 * 系统：一级菜单「系统」的两栏壳，合并原「应用」与「模型」两个一级入口。
 *
 * - 应用域（系统服务 / 应用）常驻；
 * - 模型域（概览 / 模型服务 / GPU 算力）整体按 `features.aistack` 门控，
 *   关闭时不渲染任何模型子菜单，也不影响 /applications 下的页面；
 * - `/models/*` 仍由 ModelsGate 兜底（能力 + 服务健康）。
 *
 * 路由地址保持不变（沿用 /applications 与 /models），本组件同时挂在这两棵
 * 路由树上，使顶栏「系统」在两类页面下都保持高亮。
 */
export function SystemLayout() {
  const { t } = useTranslation();
  const aistack = useIsFeatureEnabled('aistack');

  const groups = {
    overview: { key: 'overview', label: t('models.groups.overview') },
    service: { key: 'service', label: t('models.groups.service') },
    gpu: { key: 'gpu', label: t('models.groups.gpu') },
  };

  const items: HubMenuItem[] = [
    {
      key: Routes.ApplicationsServices,
      label: t('applications.tabs.services'),
      icon: <LucideServer className="size-[1em]" />,
      testId: 'applications-tab-services',
    },
    {
      key: Routes.Applications,
      label: t('applications.tabs.apps'),
      icon: <LucideLayoutGrid className="size-[1em]" />,
      testId: 'applications-tab-apps',
    },
  ];

  if (aistack) {
    items.push(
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
    );
  }

  return (
    <div className="size-full min-w-0" data-testid="system-layout">
      <HubLayout
        testIdPrefix="system"
        title={t('header.system')}
        icon={<LucideSettings2 className="size-5 shrink-0 stroke-[1.5]" />}
        items={items}
      >
        <Outlet />
      </HubLayout>
    </div>
  );
}

export default SystemLayout;
