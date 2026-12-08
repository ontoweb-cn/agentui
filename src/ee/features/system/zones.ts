import { LucideBoxes, LucideCpu, LucideLayoutGrid } from 'lucide-react';
import type { ComponentType } from 'react';

import { Routes } from '@/constants/routes';

/** 「系统」专区标识。 */
export type SystemZoneKey = 'models' | 'cluster' | 'apps';

export interface SystemZone {
  key: SystemZoneKey;
  labelKey: string;
  descriptionKey: string;
  /** 专区入口页 */
  to: string;
  /**
   * 参与侧栏选中态匹配的路径前缀。
   * 模型域由 models 模块的 center/layout 独立承载，不在本布局内渲染，故不匹配。
   */
  matches?: string[];
  Icon: ComponentType<{ className?: string }>;
  /** 侧栏专区入口 testId */
  menuTestId: string;
  /** 首页专区卡片 testId */
  cardTestId: string;
}

/**
 * 「系统」专区的单一事实源：landing 卡片与侧栏切换共用。
 */
export const SYSTEM_ZONES: SystemZone[] = [
  {
    key: 'models',
    labelKey: 'applications.zones.models',
    descriptionKey: 'applications.landing.modelsDescription',
    to: Routes.Models,
    Icon: LucideCpu,
    menuTestId: 'system-zone-models',
    cardTestId: 'system-zone-card-models',
  },
  {
    key: 'cluster',
    labelKey: 'applications.zones.cluster',
    descriptionKey: 'applications.landing.clusterDescription',
    to: Routes.SystemCluster,
    matches: [Routes.SystemCluster],
    Icon: LucideBoxes,
    menuTestId: 'system-zone-cluster',
    cardTestId: 'system-zone-card-cluster',
  },
  {
    key: 'apps',
    labelKey: 'applications.zones.apps',
    descriptionKey: 'applications.landing.appsDescription',
    to: Routes.SystemApps,
    // 应用与系统服务同属「应用系统」专区
    matches: [`${Routes.System}/apps`, `${Routes.System}/services`],
    Icon: LucideLayoutGrid,
    menuTestId: 'system-zone-apps',
    cardTestId: 'system-zone-card-apps',
  },
];

/** 模型专区按 `useModelsAvailability` 门控，其余专区常驻。 */
export function availableSystemZones(modelsAvailable: boolean): SystemZone[] {
  return SYSTEM_ZONES.filter(
    (zone) => zone.key !== 'models' || modelsAvailable,
  );
}
