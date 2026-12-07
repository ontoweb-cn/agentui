import {
  LucideLayoutGrid,
  LucideServer,
  LucideSettings2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router';

import { Routes } from '@/constants/routes';
import { HubLayout, type HubMenuItem } from '@/layouts/components/hub-layout';

/**
 * 系统：一级菜单「系统」的两栏壳，承载应用域（系统服务 / 应用）。
 *
 * 模型域自 v0.9 起由 models 模块自己的布局（`models/center/layout`）承载
 * 整棵 /models 路由树，二者不再共用侧栏，避免双层菜单；顶栏「系统」的
 * 高亮范围仍由 applications manifest 的 pathMap 覆盖 /models。
 */
export function SystemLayout() {
  const { t } = useTranslation();

  const items: HubMenuItem[] = [
    {
      key: Routes.ApplicationsServices,
      label: t('applications.tabs.services'),
      icon: <LucideServer className="size-[1em]" />,
      testId: 'applications-tab-services',
    },
    {
      key: Routes.Applications,
      label: t('applications.tabs.apps'),
      icon: <LucideLayoutGrid className="size-[1em]" />,
      testId: 'applications-tab-apps',
    },
  ];

  return (
    <div className="size-full min-w-0" data-testid="system-layout">
      <HubLayout
        testIdPrefix="system"
        title={t('header.system')}
        icon={<LucideSettings2 className="size-5 shrink-0 stroke-[1.5]" />}
        items={items}
      >
        <Outlet />
      </HubLayout>
    </div>
  );
}

export default SystemLayout;
