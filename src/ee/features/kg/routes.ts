import { Routes } from '@/constants/routes';

/**
 * 知识图谱（内置模块 kg）页签配置。
 *
 * 只做「知识」hub 下的二级页签，不注册顶级导航、不出应用卡片（方案 §3.3/§3.6）。
 */
export interface KgTab {
  path: string;
  labelKey: string;
  testId: string;
}

export const KG_TABS: KgTab[] = [
  {
    path: Routes.KnowledgeKg,
    labelKey: 'kg.tabs.overview',
    testId: 'kg-tab-overview',
  },
  {
    path: Routes.KnowledgeKgOntology,
    labelKey: 'kg.tabs.ontology',
    testId: 'kg-tab-ontology',
  },
  {
    path: Routes.KnowledgeKgBuild,
    labelKey: 'kg.tabs.build',
    testId: 'kg-tab-build',
  },
  {
    path: Routes.KnowledgeKgData,
    labelKey: 'kg.tabs.data',
    testId: 'kg-tab-data',
  },
  {
    path: Routes.KnowledgeKgQuery,
    labelKey: 'kg.tabs.query',
    testId: 'kg-tab-query',
  },
  {
    path: Routes.KnowledgeKgReasoning,
    labelKey: 'kg.tabs.reasoning',
    testId: 'kg-tab-reasoning',
  },
  {
    path: Routes.KnowledgeKgAlgorithm,
    labelKey: 'kg.tabs.algorithm',
    testId: 'kg-tab-algorithm',
  },
];
