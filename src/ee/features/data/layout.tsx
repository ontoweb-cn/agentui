import { Routes } from '@/constants/routes';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { HubLayout, type HubMenuItem } from '@/layouts/components/hub-layout';
import {
  aidevopsPortalUrl,
  PORTAL_FINETUNE_PATH,
} from './ml/portal-url';
import {
  LucideBot,
  LucideBookTemplate,
  LucideCpu,
  LucideDatabase,
  LucideGauge,
  LucideHammer,
  LucideLayers,
  LucideNetwork,
  LucideTable2,
  LucideTags,
  LucideUsers,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Outlet, useLocation } from 'react-router';

/**
 * 「开发」一级菜单的两栏壳，按专区分组。
 *
 * - `/dev`：侧栏列出全部可用专区（智能体 / 机器学习 / 知识图谱 / 数据）；
 * - `/dev/<zone>/*`：侧栏只显示当前专区的菜单，顶部保留「切换专区」入口。
 *
 * 专区可用性与 landing 同源（features.aistack / kg / aidevops），智能体常驻；
 * 微调为 aidevops 外链，知识图谱在内容区内用页签切换。
 */
const DataLayout = () => {
  const { t } = useTranslation();
  const { features, isLoading } = useFeatureFlags();
  const { pathname } = useLocation();

  const zones = [
    {
      key: 'agents',
      label: t('data.landing.agents'),
      to: Routes.DevAgents,
      match: Routes.DevAgents,
      icon: <LucideBot className="size-[1em]" />,
      testId: 'dev-zone-agents',
    },
    ...(features?.aistack === true
      ? [
          {
            key: 'ml',
            label: t('data.landing.ml'),
            to: Routes.DevMlEvaluation,
            match: `${Routes.Dev}/ml`,
            icon: <LucideCpu className="size-[1em]" />,
            testId: 'dev-zone-ml',
          },
        ]
      : []),
    ...(features?.kg === true
      ? [
          {
            key: 'kg',
            label: t('data.landing.kg'),
            to: Routes.DevKg,
            match: Routes.DevKg,
            icon: <LucideNetwork className="size-[1em]" />,
            testId: 'dev-zone-kg',
          },
        ]
      : []),
    ...(features?.aidevops === true
      ? [
          {
            key: 'data',
            label: t('data.landing.data'),
            to: Routes.DevDataMediaDatasets,
            match: `${Routes.Dev}/data`,
            icon: <LucideDatabase className="size-[1em]" />,
            testId: 'dev-zone-data',
          },
        ]
      : []),
  ];

  const activeZone = zones.find(
    (zone) => pathname === zone.match || pathname.startsWith(`${zone.match}/`),
  );

  const zoneSwitchItems: HubMenuItem[] = zones
    // 当前专区已由下方子菜单表达，切换列表只保留其他专区，避免重复。
    .filter((zone) => zone.key !== activeZone?.key)
    .map((zone) => ({
      key: zone.to,
      label: zone.label,
      icon: zone.icon,
      testId: zone.testId,
      group: { key: 'zones', label: t('data.zones.switch') },
    }));

  const agentItems: HubMenuItem[] = [
    {
      key: Routes.DevAgents,
      label: t('header.flow'),
      group: { key: 'agents', label: t('data.landing.agents') },
      icon: <LucideBot className="size-[1em]" />,
      testId: 'dev-submenu-agents',
    },
    {
      key: Routes.DevAgentTemplates,
      label: t('header.agentTemplates'),
      group: { key: 'agents', label: t('data.landing.agents') },
      icon: <LucideBookTemplate className="size-[1em]" />,
      testId: 'dev-submenu-agent-templates',
    },
  ];

  const mlItems: HubMenuItem[] = [
    {
      // 微调：aidevops 门户嵌入体验不佳，改为新窗口直达其微调作业页。
      key: 'aidevops-finetune',
      label: t('header.finetuneTask'),
      group: { key: 'ml', label: t('data.landing.ml') },
      href: aidevopsPortalUrl(PORTAL_FINETUNE_PATH),
      icon: <LucideCpu className="size-[1em]" />,
      testId: 'dev-submenu-fine-tuning',
    },
    {
      // 评估：在 AgentUI 内以原生页承载（数据经 BFF 转 aidevops）。
      key: Routes.DevMlEvaluation,
      label: t('header.evaluationTask'),
      group: { key: 'ml', label: t('data.landing.ml') },
      icon: <LucideGauge className="size-[1em]" />,
      testId: 'dev-submenu-evaluation',
    },
  ];

  const kgItems: HubMenuItem[] = [
    {
      key: Routes.DevKg,
      label: t('header.kg'),
      group: { key: 'kg', label: t('data.landing.kg') },
      icon: <LucideNetwork className="size-[1em]" />,
      testId: 'dev-submenu-kg',
    },
  ];

  const dataItems: HubMenuItem[] = [
    {
      key: Routes.DevDataMediaDatasets,
      label: t('header.datasets'),
      group: { key: 'data', label: t('data.landing.data') },
      icon: <LucideDatabase className="size-[1em]" />,
      testId: 'data-submenu-datasets',
    },
    {
      key: Routes.DevDataMetadataTables,
      label: t('header.tables'),
      group: { key: 'data', label: t('data.landing.data') },
      icon: <LucideTable2 className="size-[1em]" />,
      testId: 'data-submenu-tables',
    },
    {
      key: Routes.DevDataMetadataMetrics,
      label: t('header.metrics'),
      group: { key: 'data', label: t('data.landing.data') },
      icon: <LucideLayers className="size-[1em]" />,
      testId: 'data-submenu-metrics',
    },
    {
      key: Routes.DevDataMetadataDimensions,
      label: t('header.dimensions'),
      group: { key: 'data', label: t('data.landing.data') },
      icon: <LucideLayers className="size-[1em]" />,
      testId: 'data-submenu-dimensions',
    },
    {
      key: Routes.DevDataAnnotations,
      label: t('header.dataAnnotations'),
      group: { key: 'data', label: t('data.landing.data') },
      icon: <LucideTags className="size-[1em]" />,
      testId: 'data-submenu-data-annotations',
    },
    {
      key: Routes.DevDataMultiAnnotations,
      label: t('header.multiAnnotations'),
      group: { key: 'data', label: t('data.landing.data') },
      icon: <LucideUsers className="size-[1em]" />,
      testId: 'data-submenu-multi-annotations',
    },
  ];

  const zoneItems: Record<string, HubMenuItem[]> = {
    agents: agentItems,
    ml: mlItems,
    kg: kgItems,
    data: dataItems,
  };

  const items: HubMenuItem[] = activeZone
    ? [...zoneSwitchItems, ...(zoneItems[activeZone.key] ?? [])]
    : zones.map((zone) => ({
        key: zone.to,
        label: zone.label,
        icon: zone.icon,
        testId: zone.testId,
        group: { key: 'zones', label: t('data.zones.title') },
      }));

  if (isLoading) {
    return <p className="p-6 text-sm text-text-secondary">{t('data.checking')}</p>;
  }

  return (
    <HubLayout
      testIdPrefix="data"
      title={activeZone?.label ?? t('header.dev')}
      icon={<LucideHammer className="size-5 shrink-0 stroke-[1.5]" />}
      items={items}
    >
      <Outlet />
    </HubLayout>
  );
};

export default DataLayout;
