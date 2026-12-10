// tgc-aihub(AI 中台门户)五中心菜单单一真源。
//
// 需求来源:《3.9软件开发（AI中台）-自评.xlsx》五大中心
// (开发中心/应用中心/组件中心/知识中心/模型中心),对照矩阵见
// 对照矩阵：tgc-aihub-web 仓 docs/requirement-mapping.md。
//
// 职责:
// - global-navbar 顶栏五中心项(替代原 collectNav 聚合的存量导航,
//   存量 feature manifest 的 nav[] 保留但不再被顶栏消费);
// - /aihub/<center> 门户页的二级菜单与入口卡片(组件化读取 entries)。
//
// 约束:
// - 数组顺序 = 顶栏顺序 = pathMap 匹配优先级(navbar 按键序 find,
//   组件中心须排在知识中心之前,'/files/skills' 才不会被 '/files' 抢走高亮);
// - pathMap 覆盖「门户自身 + 既有存量路由」,保证从门户跳到存量页面后
//   顶栏中心高亮不丢。

import {
  LucideBot,
  LucideBookOpen,
  LucideCpu,
  LucideDatabase,
  LucideHammer,
  LucideLayoutGrid,
  LucideLibrary,
  LucideListChecks,
  LucideMessageCircle,
  LucidePuzzle,
  LucideShieldCheck,
  LucideSlidersHorizontal,
  LucideTags,
  LucideUsers,
  LucideWebhook,
  type LucideIcon,
} from 'lucide-react';

import { Routes } from '@/constants/routes';
import type { Features } from '@/services/features-service';

/** 二级功能入口:route(门户内嵌子路由)与 path(跳转存量页面)二选一。 */
export interface AihubCenterEntry {
  key: string;
  /** 门户内子路由(相对 /aihub/<center>,如 'chats');提供时点击进入内嵌页 */
  route?: string;
  /** 存量页面目标路由(离开门户页,顶栏经 pathMap 保持中心高亮) */
  path?: string;
  labelKey: string;
  descriptionKey: string;
  icon: LucideIcon;
  /**
   * 能力开关门控(可选):仅当 features[feature] === true 时展示。
   * 缺省不展示(fail-closed),与 useFeatureFlags 的语义一致。
   */
  feature?: keyof Features;
}

export interface AihubCenter {
  key: 'dev' | 'apps' | 'components' | 'knowledge' | 'models';
  /** 顶栏落地路由(知识中心直接复用既有 /knowledge hub,无门户页) */
  path: string;
  labelKey: string;
  subtitleKey: string;
  /** 页头 kicker 装饰轨的英文标识(san mono 小标签),不参与 i18n */
  enName: string;
  icon: LucideIcon;
  /** 顶栏高亮匹配的路径前缀;须按「长前缀在前」防误配 */
  pathMap: string[];
  /** 二级功能入口(需求表二级功能);知识中心为空(既有 hub 自带侧栏) */
  entries: AihubCenterEntry[];
}

export const AIHUB_CENTERS: AihubCenter[] = [
  {
    key: 'dev',
    path: Routes.AihubDevCenter,
    labelKey: 'header.devCenter',
    subtitleKey: 'tgcAihub.centers.dev.subtitle',
    enName: 'DEV CENTER',
    icon: LucideHammer,
    pathMap: [
      Routes.AihubDevCenter,
      Routes.Tasks,
      Routes.TasksChat,
      Routes.TasksAgent,
      Routes.Chat,
      Routes.Agent,
      Routes.Agents,
      Routes.AgentList,
      Routes.AgentTemplates,
      Routes.DataflowResult,
    ],
    entries: [
      {
        key: 'myApps',
        route: 'apps',
        labelKey: 'tgcAihub.entries.myApps.label',
        descriptionKey: 'tgcAihub.entries.myApps.description',
        icon: LucideBot,
      },
      {
        key: 'chatApps',
        route: 'chats',
        labelKey: 'tgcAihub.entries.chatApps.label',
        descriptionKey: 'tgcAihub.entries.chatApps.description',
        icon: LucideMessageCircle,
      },
      {
        // D12：任务中心入口 = 开发中心二级入口 /aihub/dev/tasks（B6c）
        // gap-audit P1-6：按 TGC_AIHUB_ENABLED 门控——能力未开时后端代理 404，
        // 入口留着只会把用户带到空页。
        key: 'tasks',
        route: 'tasks',
        labelKey: 'tgcAihub.entries.tasks.label',
        descriptionKey: 'tgcAihub.entries.tasks.description',
        icon: LucideListChecks,
        feature: 'tgcAihub',
      },
      {
        // D39-A：标注中心（QA 轨 F0）。与任务中心同门控：后端能力未开时入口隐藏。
        key: 'annotations',
        route: 'annotations',
        labelKey: 'tgcAihub.entries.annotations.label',
        descriptionKey: 'tgcAihub.entries.annotations.description',
        icon: LucideTags,
        feature: 'tgcAihub',
      },
      {
        key: 'datasets',
        path: Routes.KnowledgeDataset,
        labelKey: 'tgcAihub.entries.datasets.label',
        descriptionKey: 'tgcAihub.entries.datasets.description',
        icon: LucideDatabase,
      },
      {
        key: 'team',
        path: `${Routes.UserSetting}/team`,
        labelKey: 'tgcAihub.entries.team.label',
        descriptionKey: 'tgcAihub.entries.team.description',
        icon: LucideUsers,
      },
    ],
  },
  {
    key: 'apps',
    path: Routes.AihubAppsCenter,
    labelKey: 'header.appCenter',
    subtitleKey: 'tgcAihub.centers.apps.subtitle',
    enName: 'APP CENTER',
    icon: LucideLayoutGrid,
    pathMap: [
      Routes.AihubAppsCenter,
      Routes.Applications,
      Routes.Hub,
      // 应用纳管（IdP）深链落点：进入 hiedu 应用管理后顶栏仍高亮应用中心。
      // 详情页 /user-setting/intellect-auth/apps/:code 由前缀匹配覆盖。
      `${Routes.UserSetting}${Routes.IntellectAuthApps}`,
    ],
    entries: [
      {
        key: 'appManagement',
        route: 'management',
        labelKey: 'tgcAihub.entries.appManagement.label',
        descriptionKey: 'tgcAihub.entries.appManagement.description',
        icon: LucideLayoutGrid,
      },
      {
        // D30-A：HIEDU 应用纳管（注册/注销/purge、权限目录、项目/团队映射）
        // 不属于 229 需求「应用管理」（我的应用），故与 appManagement 分列，
        // 命名显式带「纳管」；角色与校级范围门在目标页内（role:admin+校级）。
        key: 'idpApps',
        path: `${Routes.UserSetting}${Routes.IntellectAuthApps}`,
        labelKey: 'tgcAihub.entries.idpApps.label',
        descriptionKey: 'tgcAihub.entries.idpApps.description',
        icon: LucideShieldCheck,
        feature: 'intellect-auth',
      },
      {
        // gap-audit P1-6：/hub 由 AIHUB_ENABLED 门控，未开时是禁用态空页。
        key: 'market',
        path: Routes.Hub,
        labelKey: 'tgcAihub.entries.market.label',
        descriptionKey: 'tgcAihub.entries.market.description',
        icon: LucideLibrary,
        feature: 'aihub',
      },
    ],
  },
  {
    key: 'components',
    path: Routes.AihubComponentsCenter,
    labelKey: 'header.componentCenter',
    subtitleKey: 'tgcAihub.centers.components.subtitle',
    enName: 'COMPONENT CENTER',
    icon: LucidePuzzle,
    // 注意顺序:'/files/skills' 必须先于知识中心的 '/files' 参与匹配
    pathMap: [Routes.AihubComponentsCenter, Routes.Skills],
    entries: [
      {
        key: 'skills',
        path: Routes.Skills,
        labelKey: 'tgcAihub.entries.skills.label',
        descriptionKey: 'tgcAihub.entries.skills.description',
        icon: LucidePuzzle,
      },
      {
        key: 'mcp',
        path: `${Routes.UserSetting}${Routes.Mcp}`,
        labelKey: 'tgcAihub.entries.mcp.label',
        descriptionKey: 'tgcAihub.entries.mcp.description',
        icon: LucideWebhook,
      },
      {
        // gap-audit P1-6：/hub 由 AIHUB_ENABLED 门控，未开时是禁用态空页。
        key: 'market',
        path: Routes.Hub,
        labelKey: 'tgcAihub.entries.market.label',
        descriptionKey: 'tgcAihub.entries.market.description',
        icon: LucideLibrary,
        feature: 'aihub',
      },
    ],
  },
  {
    key: 'knowledge',
    path: Routes.Knowledge,
    labelKey: 'header.knowledge',
    subtitleKey: 'tgcAihub.centers.knowledge.subtitle',
    enName: 'KNOWLEDGE CENTER',
    icon: LucideBookOpen,
    pathMap: [
      Routes.Knowledge,
      Routes.KnowledgeGraph,
      Routes.Files,
      Routes.Searches,
      Routes.Search,
      Routes.Chunk,
      Routes.Parsed,
      Routes.Result,
      Routes.MemoryMessage,
      Routes.MemorySetting,
      Routes.DatasetTesting,
    ],
    entries: [],
  },
  {
    key: 'models',
    path: Routes.AihubModelsCenter,
    labelKey: 'header.modelCenter',
    subtitleKey: 'tgcAihub.centers.models.subtitle',
    enName: 'MODEL CENTER',
    icon: LucideCpu,
    pathMap: [
      Routes.AihubModelsCenter,
      Routes.Model,
      `${Routes.UserSetting}/model`,
    ],
    entries: [
      {
        // D29-A「模型中心补模型市场入口」：/hub 索引会重定向到 /hub/models。
        // 2026-12-03 修复：原 modelManagement 指向 Routes.Model('/model')，
        // 但该路由从未注册（只有 /user-setting/model），点开是 404。
        key: 'modelMarket',
        path: `${Routes.Hub}/models`,
        labelKey: 'tgcAihub.entries.modelMarket.label',
        descriptionKey: 'tgcAihub.entries.modelMarket.description',
        icon: LucideCpu,
        feature: 'aihub',
      },
      {
        key: 'modelPreference',
        path: `${Routes.UserSetting}/model`,
        labelKey: 'tgcAihub.entries.modelPreference.label',
        descriptionKey: 'tgcAihub.entries.modelPreference.description',
        icon: LucideSlidersHorizontal,
      },
    ],
  },
];

export const AIHUB_DEFAULT_CENTER = Routes.AihubDevCenter;

export const getAihubCenter = (key?: string | null): AihubCenter | undefined =>
  AIHUB_CENTERS.find((center) => center.key === key);

/**
 * 按能力开关过滤二级入口(纯函数,便于单测)。
 * feature 未声明 → 展示;声明了但 features 缺失/非 true → 隐藏(fail-closed)。
 *
 * 消费方:中心页二级菜单(center.tsx)——导航面只呈现可用功能。
 */
export const visibleCenterEntries = (
  entries: AihubCenterEntry[],
  features?: Partial<Features>,
): AihubCenterEntry[] =>
  entries.filter((entry) => !entry.feature || features?.[entry.feature] === true);

/** 全量入口 + 锁定态(launcher 盘点面用,决策 D5=san 式锁定卡)。 */
export interface CenterEntryState {
  entry: AihubCenterEntry;
  /** true=能力未开通(feature 声明但开关未放行)→ 锁定卡可见不可入 */
  locked: boolean;
}

/**
 * 全量入口 + 锁定态(纯函数,便于单测;决策 D5=锁定卡,2026-12-10)。
 *
 * 锁定语义 =「能力未开通/未配置」(feature-off),不含角色级权限
 * (角色仍由目标页强制,门户不做假的角色锁定)。盘点面(launcher)渲染
 * 锁定卡使功能点"在场";导航面(二级菜单)继续走 visibleCenterEntries
 * 的 fail-closed 隐藏——与 sanzhi 启动台/业务导航的分工一致。
 *
 * resolved=false(能力开关加载中)时 feature 声明项暂不渲染:
 * 避免「锁定→解锁」闪烁,与旧行为的加载期形态一致。
 */
export const centerEntriesWithLockState = (
  entries: AihubCenterEntry[],
  features?: Partial<Features>,
  resolved = true,
): CenterEntryState[] =>
  entries.flatMap((entry) => {
    if (!entry.feature) return [{ entry, locked: false }];
    if (!resolved) return [];
    return [{ entry, locked: features?.[entry.feature] !== true }];
  });
