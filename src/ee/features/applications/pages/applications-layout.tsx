import { LucideLayoutGrid, LucideServer } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router';

import { HubLayout, type HubMenuItem } from '@/layouts/components/hub-layout';

import { ApplicationsRoutes } from '../routes';

/**
 * 应用模块布局：左侧二级菜单「系统服务 / 应用」+ 右侧内容，
 * 两栏壳与「知识 / 资源」hub 一致（HubLayout）。
 *
 * 菜单用路由驱动，便于深链与刷新保持选中态；系统服务排在首位。
 */
export default function ApplicationsLayout() {
  const { t } = useTranslation();

  const items: HubMenuItem[] = [
    {
      key: ApplicationsRoutes.Services,
      label: t('applications.tabs.services'),
      icon: <LucideServer className="size-[1em]" />,
      testId: 'applications-tab-services',
    },
    {
      key: ApplicationsRoutes.Applications,
      label: t('applications.tabs.apps'),
      icon: <LucideLayoutGrid className="size-[1em]" />,
      testId: 'applications-tab-apps',
    },
  ];

  return (
    <div className="size-full min-w-0" data-testid="applications-layout">
      <HubLayout
        testIdPrefix="applications"
        title={t('applications.title')}
        icon={<LucideLayoutGrid className="size-5 shrink-0 stroke-[1.5]" />}
        items={items}
      >
        <Outlet />
      </HubLayout>
    </div>
  );
}
