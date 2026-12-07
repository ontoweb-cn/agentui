import { Routes } from '@/constants/routes';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { HubLayout, type HubMenuItem } from '@/layouts/components/hub-layout';
import {
  LucideBot,
  LucideBookTemplate,
  LucideCpu,
  LucideDatabase,
  LucideHammer,
  LucideLayers,
  LucideNetwork,
  LucideTable2,
  LucideTags,
  LucideUsers,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router';

/**
 * 开发：一级菜单「开发」的两栏壳，侧栏按专区分组。
 *
 * - 智能体：常驻（智能体列表 / 模板）；
 * - 机器学习：`features.aistack` 门控（模型微调）；
 * - 知识图谱：`features.kg` 门控；
 * - 数据：`features.aidevops` 门控（数据集 / 元数据 / 标注）。
 *
 * 各组均为直达现有路由（/tasks/agent、/aihub/dev/fine-tuning、
 * /knowledge/kg、/data/*），不额外迁移 URL；`/data` 自身的落点由
 * index-redirect 按同一套门控选择，避免落到未启用的数据页。
 */
const DataLayout = () => {
  const { t } = useTranslation();
  const { features, isLoading } = useFeatureFlags();

  const groups = {
    agents: { key: 'agents', label: t('header.flow') },
    ml: { key: 'ml', label: t('header.machineLearning') },
    kg: { key: 'kg', label: t('header.kg') },
    data: { key: 'data', label: t('header.data') },
  };

  const agentItems: HubMenuItem[] = [
    {
      // 智能体列表已并入任务 hub，/agents 仅剩兼容重定向，菜单直指终态路由。
      key: Routes.TasksAgent,
      label: t('header.flow'),
      group: groups.agents,
      icon: <LucideBot className="size-[1em]" />,
      testId: 'dev-submenu-agents',
    },
    {
      key: Routes.AgentTemplates,
      label: t('header.agentTemplates'),
      group: groups.agents,
      icon: <LucideBookTemplate className="size-[1em]" />,
      testId: 'dev-submenu-agent-templates',
    },
  ];

  const mlItems: HubMenuItem[] = [
    {
      key: Routes.AihubDevFineTuning,
      label: t('header.fineTuning'),
      group: groups.ml,
      icon: <LucideCpu className="size-[1em]" />,
      testId: 'dev-submenu-fine-tuning',
    },
  ];

  const kgItems: HubMenuItem[] = [
    {
      key: Routes.KnowledgeKg,
      label: t('header.kg'),
      group: groups.kg,
      icon: <LucideNetwork className="size-[1em]" />,
      testId: 'dev-submenu-kg',
    },
  ];

  const dataItems: HubMenuItem[] = [
    {
      key: Routes.DataMediaDatasets,
      label: t('header.datasets'),
      group: groups.data,
      icon: <LucideDatabase className="size-[1em]" />,
      testId: 'data-submenu-datasets',
    },
    {
      key: Routes.DataMetadataTables,
      label: t('header.tables'),
      group: groups.data,
      icon: <LucideTable2 className="size-[1em]" />,
      testId: 'data-submenu-tables',
    },
    {
      key: Routes.DataMetadataMetrics,
      label: t('header.metrics'),
      group: groups.data,
      icon: <LucideLayers className="size-[1em]" />,
      testId: 'data-submenu-metrics',
    },
    {
      key: Routes.DataMetadataDimensions,
      label: t('header.dimensions'),
      group: groups.data,
      icon: <LucideLayers className="size-[1em]" />,
      testId: 'data-submenu-dimensions',
    },
    {
      key: Routes.DataAnnotations,
      label: t('header.dataAnnotations'),
      group: groups.data,
      icon: <LucideTags className="size-[1em]" />,
      testId: 'data-submenu-data-annotations',
    },
    {
      key: Routes.DataMultiAnnotations,
      label: t('header.multiAnnotations'),
      group: groups.data,
      icon: <LucideUsers className="size-[1em]" />,
      testId: 'data-submenu-multi-annotations',
    },
  ];

  const items: HubMenuItem[] = [
    ...agentItems,
    ...(features?.aistack === true ? mlItems : []),
    ...(features?.kg === true ? kgItems : []),
    ...(features?.aidevops === true ? dataItems : []),
  ];

  if (isLoading) {
    return <p className="p-6 text-sm text-text-secondary">正在检查开发能力…</p>;
  }

  return (
    <HubLayout
      testIdPrefix="data"
      title={t('header.dev')}
      icon={<LucideHammer className="size-5 shrink-0 stroke-[1.5]" />}
      items={items}
    >
      <Outlet />
    </HubLayout>
  );
};

export default DataLayout;
