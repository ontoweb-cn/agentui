import {
  LucideLayoutGrid,
  LucideServer,
  LucideSettings2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router';

import { Routes } from '@/constants/routes';
import { useModelsMenuItems } from '@/ee/features/models/menu';
import { HubLayout, type HubMenuItem } from '@/layouts/components/hub-layout';

/**
 * 系统：一级菜单「系统」的两栏壳，合并原「应用」与「模型」两个一级入口。
 *
 * - 应用域（系统服务 / 应用）常驻；
 * - 模型域子菜单由 models 模块提供（`useModelsMenuItems`），门控与 `/models`
 *   页面完全同源：能力/feature/服务健康任一不满足即不渲染，避免死链与
 *   「菜单可见但页面不可用」。
 *
 * 路由地址保持不变（沿用 /applications 与 /models），本组件同时挂在这两棵
 * 路由树上，使顶栏「系统」在两类页面下都保持高亮。
 */
export function SystemLayout() {
  const { t } = useTranslation();
  const modelsItems = useModelsMenuItems();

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
    ...modelsItems,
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
