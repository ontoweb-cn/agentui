import {
  LucideBoxes,
  LucideLayoutGrid,
  LucideServer,
  LucideSettings2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Outlet, useLocation } from 'react-router';

import { Routes } from '@/constants/routes';
import { useModelsAvailability } from '@/ee/features/models/availability';
import { HubLayout, type HubMenuItem } from '@/layouts/components/hub-layout';
import {
  availableSystemZones,
  type SystemZoneKey,
} from './zones';

/**
 * 系统：一级菜单「系统」的两栏壳，按专区分组。
 *
 * - `/system`：侧栏列出三个专区（模型 / 集群 / 应用系统）；
 * - `/system/<zone>`：侧栏只显示当前专区的菜单，顶部保留「切换专区」入口。
 *
 * 模型专区的完整菜单由 `models/center/layout` 在 `/models` 下渲染（单侧栏），
 * 本布局只提供入口；专区清单与门控来自 `./zones`（与 landing 同源）。
 */
export function SystemLayout() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const { available: modelsAvailable } = useModelsAvailability();

  const zones = availableSystemZones(modelsAvailable);

  const activeZone = zones.find((zone) =>
    zone.matches?.some(
      (match) => pathname === match || pathname.startsWith(`${match}/`),
    ),
  );

  const zoneSwitchItems: HubMenuItem[] = zones
    // 当前专区已由下方子菜单表达，切换列表只保留其他专区，避免重复。
    .filter((zone) => zone.key !== activeZone?.key)
    .map((zone) => ({
      key: zone.to,
      label: t(zone.labelKey),
      icon: <zone.Icon className="size-[1em]" />,
      testId: zone.menuTestId,
      group: { key: 'zones', label: t('applications.zones.switch') },
    }));

  const appsItems: HubMenuItem[] = [
    {
      key: Routes.SystemServices,
      label: t('applications.tabs.services'),
      group: { key: 'apps', label: t('applications.zones.apps') },
      icon: <LucideServer className="size-[1em]" />,
      testId: 'applications-tab-services',
    },
    {
      key: Routes.SystemApps,
      label: t('applications.tabs.apps'),
      group: { key: 'apps', label: t('applications.zones.apps') },
      icon: <LucideLayoutGrid className="size-[1em]" />,
      testId: 'applications-tab-apps',
    },
  ];

  const clusterItems: HubMenuItem[] = [
    {
      key: Routes.SystemCluster,
      label: t('applications.cluster.overview'),
      group: { key: 'cluster', label: t('applications.zones.cluster') },
      icon: <LucideBoxes className="size-[1em]" />,
      testId: 'system-submenu-cluster',
    },
  ];

  const zoneItems: Partial<Record<SystemZoneKey, HubMenuItem[]>> = {
    apps: appsItems,
    cluster: clusterItems,
  };

  const items: HubMenuItem[] = activeZone
    ? [...zoneSwitchItems, ...(zoneItems[activeZone.key] ?? [])]
    : zones.map((zone) => ({
        key: zone.to,
        label: t(zone.labelKey),
        icon: <zone.Icon className="size-[1em]" />,
        testId: zone.menuTestId,
        group: { key: 'zones', label: t('applications.zones.title') },
      }));

  return (
    <div className="size-full min-w-0" data-testid="system-layout">
      <HubLayout
        testIdPrefix="system"
        title={activeZone ? t(activeZone.labelKey) : t('header.system')}
        icon={<LucideSettings2 className="size-5 shrink-0 stroke-[1.5]" />}
        items={items}
      >
        <Outlet />
      </HubLayout>
    </div>
  );
}

export default SystemLayout;
