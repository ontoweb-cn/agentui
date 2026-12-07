import {
  LucideCpu,
  LucideLayoutGrid,
  LucideServer,
  LucideSettings2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router';

import { Routes } from '@/constants/routes';
import { useModelsAvailability } from '@/ee/features/models/availability';
import { HubLayout, type HubMenuItem } from '@/layouts/components/hub-layout';

/**
 * 系统：一级菜单「系统」的两栏壳，承载应用域（系统服务 / 应用），
 * 并保留一个「模型」入口直达 `/models`。
 *
 * 模型域的完整菜单由 `models/center/layout` 在 `/models` 下渲染（单侧栏）；
 * 本入口只是跨布局直达，门控与 `/models` 同源（`useModelsAvailability`），
 * 模型能力或服务健康不可用时不显示，避免「菜单可见但页面不可用」。
 */
export function SystemLayout() {
  const { t } = useTranslation();
  const { available: modelsAvailable } = useModelsAvailability();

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
    ...(modelsAvailable
      ? [
          {
            key: Routes.Models,
            label: t('header.models'),
            icon: <LucideCpu className="size-[1em]" />,
            testId: 'applications-tab-models',
          },
        ]
      : []),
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
