import { Routes } from '@/constants/routes';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { HubLayout, type HubMenuItem } from '@/layouts/components/hub-layout';
import {
  aidevopsPortalUrl,
  PORTAL_FINETUNE_PATH,
} from './ml/portal-url';
import {
  availableDevZones,
  type DevZoneKey,
} from './zones';
import {
  LucideBot,
  LucideBookTemplate,
  LucideCpu,
  LucideDatabase,
  LucideFolderKanban,
  LucideGauge,
  LucideHammer,
  LucideLayers,
  LucideListChecks,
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
 * - `/dev`：侧栏列出全部可用专区（智能体 / 深度学习 / 知识图谱 / 数据 / 开发管理）；
 * - `/dev/<zone>/*`：侧栏只显示当前专区的菜单，顶部保留「切换专区」入口，
 *   底部常驻「开发管理」分组（团队管理 / 项目管理 / 任务中心）。
 *
 * 专区清单与能力门控来自 `./zones`（与 landing 同源），智能体与开发管理常驻；
 * 微调为 aidevops 外链，知识图谱在内容区内用页签切换。
 */
const DataLayout = () => {
  const { t } = useTranslation();
  const { features, isLoading } = useFeatureFlags();
  const { pathname } = useLocation();

  const zones = availableDevZones(features);

  const activeZone = zones.find((zone) =>
    zone.matches.some(
      (match) => pathname === match || pathname.startsWith(`${match}/`),
    ),
  );

  const pinnedZone = zones.find((zone) => zone.pinned);

  const zoneSwitchItems: HubMenuItem[] = zones
    // 当前专区已由下方子菜单表达，常驻分组固定在侧栏底部：
    // 两者都不进切换列表，避免同一入口重复。
    .filter((zone) => zone.key !== activeZone?.key && !zone.pinned)
    .map((zone) => ({
      key: zone.to,
      label: t(zone.labelKey),
      icon: <zone.Icon className="size-[1em]" />,
      testId: zone.menuTestId,
      group: { key: 'zones', label: t('data.zones.switch') },
    }));

  // 分组标题使用「<专区>专区」措辞，避免与首个同名子项（如「智能体」）重复。
  const groupOf = (key: DevZoneKey) => ({
    key,
    label: t(`data.zones.${key}`),
  });

  const agentItems: HubMenuItem[] = [
    {
      key: Routes.DevAgents,
      label: t('header.flow'),
      group: groupOf('agents'),
      icon: <LucideBot className="size-[1em]" />,
      testId: 'dev-submenu-agents',
    },
    {
      key: Routes.DevAgentTemplates,
      label: t('header.agentTemplates'),
      group: groupOf('agents'),
      icon: <LucideBookTemplate className="size-[1em]" />,
      testId: 'dev-submenu-agent-templates',
    },
  ];

  // 深度学习专区：二级分组「模型微调」，其下挂「微调任务」与「评估任务」。
  const mlGroup = { key: 'ml-finetune', label: t('header.fineTuning') };

  const mlItems: HubMenuItem[] = [
    {
      // 微调：aidevops 门户嵌入体验不佳，改为新窗口直达其微调作业页。
      key: 'aidevops-finetune',
      label: t('header.finetuneTask'),
      group: mlGroup,
      href: aidevopsPortalUrl(PORTAL_FINETUNE_PATH),
      icon: <LucideCpu className="size-[1em]" />,
      testId: 'dev-submenu-fine-tuning',
    },
    {
      // 评估：在 AgentUI 内以原生页承载（数据经 BFF 转 aidevops）。
      key: Routes.DevMlEvaluation,
      label: t('header.evaluationTask'),
      group: mlGroup,
      icon: <LucideGauge className="size-[1em]" />,
      testId: 'dev-submenu-evaluation',
    },
  ];

  const kgItems: HubMenuItem[] = [
    {
      key: Routes.DevKg,
      label: t('header.kg'),
      group: groupOf('kg'),
      icon: <LucideNetwork className="size-[1em]" />,
      testId: 'dev-submenu-kg',
    },
  ];

  // 数据专区：两个二级分组——「元数据」（库表 / 指标 / 维表）与
  // 「媒体数据」（数据集 / 数据标注 / 标注管理）。
  const metadataGroup = { key: 'data-metadata', label: t('header.metadata') };
  const mediaGroup = { key: 'data-media', label: t('header.mediaData') };

  const dataItems: HubMenuItem[] = [
    {
      key: Routes.DevDataMetadataTables,
      label: t('header.tables'),
      group: metadataGroup,
      icon: <LucideTable2 className="size-[1em]" />,
      testId: 'data-submenu-tables',
    },
    {
      key: Routes.DevDataMetadataMetrics,
      label: t('header.metrics'),
      group: metadataGroup,
      icon: <LucideLayers className="size-[1em]" />,
      testId: 'data-submenu-metrics',
    },
    {
      key: Routes.DevDataMetadataDimensions,
      label: t('header.dimensions'),
      group: metadataGroup,
      icon: <LucideLayers className="size-[1em]" />,
      testId: 'data-submenu-dimensions',
    },
    {
      key: Routes.DevDataMediaDatasets,
      label: t('header.datasets'),
      group: mediaGroup,
      icon: <LucideDatabase className="size-[1em]" />,
      testId: 'data-submenu-datasets',
    },
    {
      key: Routes.DevDataAnnotations,
      label: t('header.dataAnnotations'),
      group: mediaGroup,
      icon: <LucideTags className="size-[1em]" />,
      testId: 'data-submenu-data-annotations',
    },
    {
      key: Routes.DevDataMultiAnnotations,
      label: t('header.multiAnnotations'),
      group: mediaGroup,
      icon: <LucideUsers className="size-[1em]" />,
      testId: 'data-submenu-multi-annotations',
    },
  ];

  // 开发管理专区：团队管理 / 项目管理 / 任务中心（原「专区通用」菜单，常驻不受能力门控）。
  const manageGroup = groupOf('manage');
  const pendingBadge = (
    <span className="rounded-md bg-bg-secondary px-1 py-0.5 text-[10px] text-text-secondary">
      {t('data.submenu.pending')}
    </span>
  );

  const manageItems: HubMenuItem[] = [
    {
      key: Routes.DevTeam,
      label: t('data.submenu.team'),
      group: manageGroup,
      icon: <LucideUsers className="size-[1em]" />,
      testId: 'data-submenu-team',
      suffix: pendingBadge,
    },
    {
      key: Routes.DevProjects,
      label: t('data.submenu.projects'),
      group: manageGroup,
      icon: <LucideFolderKanban className="size-[1em]" />,
      testId: 'data-submenu-projects',
    },
    {
      key: Routes.DevTasks,
      label: t('data.submenu.tasksCenter'),
      group: manageGroup,
      icon: <LucideListChecks className="size-[1em]" />,
      testId: 'data-submenu-tasks',
    },
  ];

  const zoneItems: Record<DevZoneKey, HubMenuItem[]> = {
    agents: agentItems,
    ml: mlItems,
    kg: kgItems,
    data: dataItems,
    manage: manageItems,
  };

  // 常驻分组（开发管理）：除其自身专区内（已作为当前专区菜单显示）外，
  // 固定显示在每个专区侧栏底部。
  const pinnedItems: HubMenuItem[] =
    pinnedZone && pinnedZone.key !== activeZone?.key
      ? zoneItems[pinnedZone.key]
      : [];

  // 进入任一专区：顶部「切换专区」列出其余专区，其下是当前专区的菜单与常驻分组。
  const items: HubMenuItem[] = activeZone
    ? [...zoneSwitchItems, ...zoneItems[activeZone.key], ...pinnedItems]
    : zones.map((zone) => ({
        key: zone.to,
        label: t(zone.labelKey),
        icon: <zone.Icon className="size-[1em]" />,
        testId: zone.menuTestId,
        group: { key: 'zones', label: t('data.zones.title') },
      }));

  if (isLoading) {
    return <p className="p-6 text-sm text-text-secondary">{t('data.checking')}</p>;
  }

  return (
    <HubLayout
      testIdPrefix="data"
      title={activeZone ? t(activeZone.labelKey) : t('header.dev')}
      icon={<LucideHammer className="size-5 shrink-0 stroke-[1.5]" />}
      items={items}
    >
      <Outlet />
    </HubLayout>
  );
};

export default DataLayout;
