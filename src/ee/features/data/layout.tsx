import { Routes } from '@/constants/routes';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { HubLayout, type HubMenuItem } from '@/layouts/components/hub-layout';
import {
  LucideDatabase,
  LucideLayers,
  LucideTable2,
  LucideTags,
  LucideUsers,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router';

const DataLayout = () => {
  const { t } = useTranslation();
  const { features, isLoading } = useFeatureFlags();
  const items: HubMenuItem[] = [
    {
      key: Routes.DataMediaDatasets,
      label: '数据集',
      group: { key: 'assets', label: '数据资产' },
      icon: <LucideDatabase className="size-[1em]" />,
      testId: 'data-submenu-datasets',
    },
    {
      key: Routes.DataMetadataTables,
      label: '库表',
      group: { key: 'metadata', label: '元数据' },
      icon: <LucideTable2 className="size-[1em]" />,
      testId: 'data-submenu-tables',
    },
    {
      key: Routes.DataMetadataMetrics,
      label: '指标',
      group: { key: 'metadata', label: '元数据' },
      icon: <LucideLayers className="size-[1em]" />,
      testId: 'data-submenu-metrics',
    },
    {
      key: Routes.DataMetadataDimensions,
      label: '维表',
      group: { key: 'metadata', label: '元数据' },
      icon: <LucideLayers className="size-[1em]" />,
      testId: 'data-submenu-dimensions',
    },
    {
      key: Routes.DataAnnotations,
      label: '数据标注',
      group: { key: 'annotation', label: '标注' },
      icon: <LucideTags className="size-[1em]" />,
      testId: 'data-submenu-data-annotations',
    },
    {
      key: Routes.DataMultiAnnotations,
      label: '多人标注',
      group: { key: 'annotation', label: '标注' },
      icon: <LucideUsers className="size-[1em]" />,
      testId: 'data-submenu-multi-annotations',
    },
  ];

  if (isLoading) {
    return <p className="p-6 text-sm text-text-secondary">正在检查数据能力…</p>;
  }
  if (features?.aidevops !== true) {
    return (
      <div className="p-6" role="alert">
        <h2 className="text-lg font-medium">数据能力未启用</h2>
        <p className="mt-1 text-sm text-text-secondary">
          当前部署未配置可用的 Aidevops 数据集服务。
        </p>
      </div>
    );
  }

  return (
    <HubLayout
      testIdPrefix="data"
      title={t('header.data')}
      icon={<LucideDatabase className="size-5 shrink-0 stroke-[1.5]" />}
      items={items}
    >
      <Outlet />
    </HubLayout>
  );
};

export default DataLayout;
