import { LucideBot, LucideCpu, LucideDatabase, LucideNetwork } from 'lucide-react';
import type { ComponentType } from 'react';

import { Routes } from '@/constants/routes';

/** 「开发」专区标识。 */
export type DevZoneKey = 'agents' | 'ml' | 'kg' | 'data';

/** 专区可用性所依赖的系统能力开关（智能体常驻，无 feature）。 */
export type DevZoneFeature = 'aistack' | 'kg' | 'aidevops';

export interface DevZone {
  key: DevZoneKey;
  labelKey: string;
  descriptionKey: string;
  /** 专区入口页 */
  to: string;
  /** 参与侧栏选中态匹配的路径前缀 */
  matches: string[];
  Icon: ComponentType<{ className?: string }>;
  /** 侧栏专区入口 testId */
  menuTestId: string;
  /** 首页专区卡片 testId */
  cardTestId: string;
  feature?: DevZoneFeature;
}

/**
 * 「开发」专区的单一事实源：landing 卡片与侧栏切换共用，
 * 避免两处各自维护 URL / 能力门控导致不一致。
 */
export const DEV_ZONES: DevZone[] = [
  {
    key: 'agents',
    labelKey: 'data.landing.agents',
    descriptionKey: 'data.landing.agentsDescription',
    to: Routes.DevAgents,
    matches: [Routes.DevAgents],
    Icon: LucideBot,
    menuTestId: 'dev-zone-agents',
    cardTestId: 'data-zone-agents',
  },
  {
    key: 'ml',
    labelKey: 'data.landing.ml',
    descriptionKey: 'data.landing.mlDescription',
    to: Routes.DevMlEvaluation,
    matches: [`${Routes.Dev}/ml`],
    Icon: LucideCpu,
    menuTestId: 'dev-zone-ml',
    cardTestId: 'data-zone-ml',
    feature: 'aistack',
  },
  {
    key: 'kg',
    labelKey: 'data.landing.kg',
    descriptionKey: 'data.landing.kgDescription',
    to: Routes.DevKg,
    matches: [Routes.DevKg],
    Icon: LucideNetwork,
    menuTestId: 'dev-zone-kg',
    cardTestId: 'data-zone-kg',
    feature: 'kg',
  },
  {
    key: 'data',
    labelKey: 'data.landing.data',
    descriptionKey: 'data.landing.dataDescription',
    to: Routes.DevDataMediaDatasets,
    matches: [`${Routes.Dev}/data`],
    Icon: LucideDatabase,
    menuTestId: 'dev-zone-data',
    cardTestId: 'data-zone-data',
    feature: 'aidevops',
  },
];

/** 按能力开关过滤可用专区；缺省 false（fail-closed）。 */
export function availableDevZones(
  features?: Partial<Record<DevZoneFeature, boolean>>,
): DevZone[] {
  return DEV_ZONES.filter(
    (zone) => !zone.feature || features?.[zone.feature] === true,
  );
}
