import { LayoutGrid } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { NavLink, Outlet } from 'react-router';

import { cn } from '@/lib/utils';

import { ApplicationsRoutes } from '../routes';

const TABS = [
  {
    path: ApplicationsRoutes.Applications,
    labelKey: 'applications.tabs.apps',
    testId: 'applications-tab-apps',
    end: true,
  },
  {
    path: ApplicationsRoutes.Services,
    labelKey: 'applications.tabs.services',
    testId: 'applications-tab-services',
    end: false,
  },
] as const;

/**
 * 应用模块布局:顶部页签「应用 / 系统服务」。
 *
 * 两个子页共用同一壳,页签用 NavLink(路由驱动,便于深链与刷新保持选中态)。
 */
export default function ApplicationsLayout() {
  const { t } = useTranslation();

  return (
    <div
      className="flex size-full min-w-0 flex-col overflow-hidden"
      data-testid="applications-layout"
    >
      <nav
        className="flex flex-wrap items-center gap-1 px-6 pb-2 pt-6"
        aria-label={t('applications.title')}
      >
        <LayoutGrid
          className="me-2 size-5 shrink-0 text-text-secondary"
          aria-hidden
        />
        {TABS.map((tab) => (
          <NavLink
            key={tab.path}
            to={tab.path}
            end={tab.end}
            data-testid={tab.testId}
            className={({ isActive }) =>
              cn(
                'rounded-md px-3 py-1.5 text-sm transition-colors',
                isActive
                  ? 'bg-bg-card font-medium text-text-primary'
                  : 'text-text-secondary hover:text-text-primary',
              )
            }
          >
            {t(tab.labelKey)}
          </NavLink>
        ))}
      </nav>
      <div className="min-h-0 flex-1 overflow-auto">
        <Outlet />
      </div>
    </div>
  );
}
