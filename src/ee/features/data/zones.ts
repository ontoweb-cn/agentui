import {
  LucideBot,
  LucideCpu,
  LucideDatabase,
  LucideNetwork,
  LucideSlidersHorizontal,
} from 'lucide-react';
import type { ComponentType } from 'react';

import { Routes } from '@/constants/routes';

/** 「开发」专区标识。 */
export type DevZoneKey = 'agents' | 'ml' | 'kg' | 'data' | 'manage';

/** 专区可用性所依赖的系统能力开关（智能体 / 开发管理常驻，无 feature）。 */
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
  /**
   * 常驻分组：菜单固定显示在每个专区侧栏底部，因此不列入「切换专区」
   * （当前专区即该分组时只显示一次）。
   */
  pinned?: boolean;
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
  {
    // 开发管理常驻：团队 / 项目 / 任务三个页面各自挂在 /dev 一级路径下（未收敛到
    // 统一前缀），故用多个前缀参与匹配；专区入口落到首个可用页「项目管理」。
    key: 'manage',
    labelKey: 'data.landing.manage',
    descriptionKey: 'data.landing.manageDescription',
    to: Routes.DevProjects,
    matches: [Routes.DevTeam, Routes.DevProjects, Routes.DevTasks],
    Icon: LucideSlidersHorizontal,
    menuTestId: 'dev-zone-manage',
    cardTestId: 'data-zone-manage',
    pinned: true,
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
