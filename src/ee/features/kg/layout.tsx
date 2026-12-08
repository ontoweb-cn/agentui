import { LucideNetwork } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { NavLink, Outlet } from 'react-router';

import { Routes } from '@/constants/routes';

import { KgGate } from './guard';
import { KG_TABS } from './routes';

/**
 * 知识图谱模块布局：页签 + 内容区。
 *
 * 入口在「知识」hub 子菜单（/knowledge/kg）；「开发」专区（/dev/kg）复用本布局，
 * 由 basePath 决定页签指向的路径前缀。
 */
const KgLayout = ({ basePath = Routes.KnowledgeKg }: { basePath?: string }) => {
  const { t } = useTranslation();

  // KG_TABS 以 /knowledge/kg 为基准声明，按 basePath 平移同级路径。
  const resolvePath = (path: string) =>
    `${basePath}${path.slice(Routes.KnowledgeKg.length)}`;

  return (
    <KgGate>
      <div className="flex min-h-0 flex-1 flex-col" data-testid="kg-layout">
        <header className="flex items-center gap-2 px-1 pb-3">
          <LucideNetwork className="size-5 shrink-0 text-muted-foreground" />
          <h2 className="text-base font-medium text-foreground">
            {t('kg.title')}
          </h2>
          <span className="text-sm text-muted-foreground">
            {t('kg.subtitle')}
          </span>
        </header>
        <nav
          className="flex flex-wrap items-center gap-1 border-b border-border pb-2"
          aria-label={t('kg.title')}
        >
          {KG_TABS.map((tab) => {
            const to = resolvePath(tab.path);
            return (
              <NavLink
                key={tab.path}
                to={to}
                end={to === basePath}
                data-testid={tab.testId}
                className={({ isActive }) =>
                  [
                    'rounded-md px-3 py-1.5 text-sm transition-colors',
                    isActive
                      ? 'bg-muted font-medium text-foreground'
                      : 'text-muted-foreground hover:text-foreground',
                  ].join(' ')
                }
              >
                {t(tab.labelKey)}
              </NavLink>
            );
          })}
        </nav>
        <div className="min-h-0 flex-1 overflow-auto pt-4">
          <Outlet />
        </div>
      </div>
    </KgGate>
  );
};

export default KgLayout;
