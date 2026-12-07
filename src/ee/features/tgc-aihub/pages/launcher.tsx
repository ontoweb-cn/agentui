// tgc-aihub 门户中心首页(/aihub/<center> index):二级功能入口卡片栅格。
// 卡片点击与左侧菜单一致:route 型进入门户内嵌页,path 型跳转存量页面
// (顶栏经 pathMap 保持中心高亮,见 nav.ts 注释)。

import { navigatePortalTarget } from '@/aihub/portal-navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { cn } from '@/lib/utils';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation, useNavigate } from 'react-router';

import { AIHUB_DEFAULT_CENTER, visibleCenterEntries } from '../nav';
import { resolveCenterFromPathname } from './center';

const Launcher = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { features } = useFeatureFlags();

  const center = resolveCenterFromPathname(pathname);
  if (!center) {
    return <Navigate to={AIHUB_DEFAULT_CENTER} replace />;
  }

  const entries = visibleCenterEntries(center.entries, features);

  return (
    <div className="flex flex-col gap-4 p-4 md:p-6">
      <header className="flex flex-col gap-1">
        <h2 className="text-lg font-medium">{t(center.labelKey)}</h2>
        <p className="text-sm text-text-secondary">{t(center.subtitleKey)}</p>
      </header>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {entries.map((entry) => {
          const Icon = entry.icon;
          const target = entry.route
            ? `${center.path}/${entry.route}`
            : (entry.path ?? center.path);

          return (
            <Button
              key={entry.key}
              variant="outline"
              data-testid={`aihub-${center.key}-card-${entry.key}`}
              className={cn(
                'group h-auto flex-col items-start gap-2 p-4 text-left',
                'hover:border-accent-primary hover:bg-bg-card',
              )}
              onClick={() => navigatePortalTarget(navigate, target)}
            >
              <span className="flex w-full items-center gap-2.5">
                <Icon className="size-5 shrink-0 stroke-[1.5] text-text-secondary group-hover:text-text-primary" />
                <span className="text-base font-medium">
                  {t(entry.labelKey)}
                </span>
                {entry.route && (
                  <Badge variant="secondary" className="ml-auto shrink-0">
                    {t('tgcAihub.portal.embedded')}
                  </Badge>
                )}
              </span>
              <span className="text-sm font-normal text-text-secondary">
                {t(entry.descriptionKey)}
              </span>
            </Button>
          );
        })}
      </div>

      {entries.length === 0 && (
        <p className="text-sm text-text-secondary">
          {t('tgcAihub.portal.empty')}
        </p>
      )}
    </div>
  );
};

export default Launcher;
