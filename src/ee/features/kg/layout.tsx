import { LucideNetwork } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { NavLink, Outlet } from 'react-router';

import { Routes } from '@/constants/routes';

import { KgGate } from './guard';
import { KG_TABS } from './routes';

/**
 * 知识图谱模块布局：页签 + 内容区。
 *
 * 入口在「知识」hub 子菜单（/knowledge/kg）；模块内用二级页签切换领域，
 * 不引入三级侧栏（方案 §3.3）。
 */
const KgLayout = () => {
  const { t } = useTranslation();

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
          {KG_TABS.map((tab) => (
            <NavLink
              key={tab.path}
              to={tab.path}
              end={tab.path === Routes.KnowledgeKg}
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
          ))}
        </nav>
        <div className="min-h-0 flex-1 overflow-auto pt-4">
          <Outlet />
        </div>
      </div>
    </KgGate>
  );
};

export default KgLayout;
