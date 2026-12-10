// tgc-aihub 门户中心首页(/aihub/<center> index):二级功能入口卡片栅格。
// 卡片点击与左侧菜单一致:route 型进入门户内嵌页,path 型跳转存量页面
// (顶栏经 pathMap 保持中心高亮,见 nav.ts 注释)。
//
// sanzhi 家族皮肤(决策 D1=方案 B,样式钩子在 src/aihub/theme.css):
// 仅 tgc 品牌构建(isBranded)走 san 页头+卡片;缺省品牌保留原 Button outline
// 标记,保证主 SPA 的 /aihub 页渲染与改动前完全一致(品牌/部署形态强绑定纪律)。
// san 卡片左 3px 色条:route 型 teal / path 型 绿;chip 标注入口形态
// (内嵌/跳转),与色条语义一致。两支 testid 保持一致。
// 无权限语义(决策 D5=锁定卡,2026-12-10):品牌构建的盘点面渲染全量入口,
// feature-off 入口为锁定卡(可见不可入,点击 toast 说明);缺省品牌与二级
// 菜单维持 fail-closed 隐藏不变。

import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { cn } from '@/lib/utils';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { isBranded } from '@/utils/brand';

import {
  AIHUB_DEFAULT_CENTER,
  centerEntriesWithLockState,
  visibleCenterEntries,
} from '../nav';
import { resolveCenterFromPathname } from './center';

const Launcher = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { features, isLoading } = useFeatureFlags();

  const center = resolveCenterFromPathname(pathname);
  if (!center) {
    return <Navigate to={AIHUB_DEFAULT_CENTER} replace />;
  }

  // 品牌构建:盘点面(全量+锁定态);缺省品牌:fail-closed 过滤(原行为)
  const entries = isBranded
    ? centerEntriesWithLockState(center.entries, features, !isLoading)
    : visibleCenterEntries(center.entries, features).map((entry) => ({
        entry,
        locked: false,
      }));

  return (
    <div className="flex flex-col gap-4 p-4 md:p-6">
      {isBranded ? (
        // san 页头:mono kicker + 宋体 h1 + 金→绿渐变下划线(.tgc-page-head)
        <header className="tgc-page-head">
          <span className="tgc-kicker">
            {center.enName} / {t(center.labelKey)}
          </span>
          <h2 className="tgc-serif mt-1 text-[22px] leading-snug text-text-primary">
            {t(center.labelKey)}
          </h2>
          <p className="mt-1 max-w-[940px] text-[12.5px] leading-relaxed text-text-secondary">
            {t(center.subtitleKey)}
          </p>
        </header>
      ) : (
        <header className="flex flex-col gap-1">
          <h2 className="text-lg font-medium">{t(center.labelKey)}</h2>
          <p className="text-sm text-text-secondary">{t(center.subtitleKey)}</p>
        </header>
      )}

      <div
        className={cn(
          'grid md:grid-cols-2 xl:grid-cols-3',
          isBranded ? 'gap-3.5' : 'gap-4',
        )}
      >
        {entries.map(({ entry, locked }) => {
          const Icon = entry.icon;
          const target = entry.route
            ? `${center.path}/${entry.route}`
            : (entry.path ?? center.path);
          const testId = `aihub-${center.key}-card-${entry.key}`;

          if (!isBranded) {
            // 缺省品牌:原 outline 卡片(渲染零变化)
            return (
              <Button
                key={entry.key}
                variant="outline"
                data-testid={testId}
                className={cn(
                  'group h-auto flex-col items-start gap-2 p-4 text-left',
                  'hover:border-accent-primary hover:bg-bg-card',
                )}
                onClick={() => navigate(target)}
              >
                <span className="flex w-full items-center gap-2.5">
                  <Icon className="size-5 shrink-0 stroke-[1.5] text-text-secondary group-hover:text-text-primary" />
                  <span className="text-base font-medium">{t(entry.labelKey)}</span>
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
          }

          if (locked) {
            // D5 锁定卡:能力未开通——可见不可入,点击 toast 说明(san 锁定卡 DNA)
            return (
              <button
                key={entry.key}
                type="button"
                data-kind="locked"
                data-locked="1"
                aria-disabled="true"
                data-testid={testId}
                title={t('tgcAihub.portal.lockedHint')}
                className="tgc-app-card locked cursor-not-allowed"
                onClick={() => toast(t('tgcAihub.portal.lockedHint'))}
              >
                <span className="flex w-full items-center gap-2.5">
                  <Icon className="size-5 shrink-0 stroke-[1.5]" />
                  <span className="tgc-serif text-[14.5px]">{t(entry.labelKey)}</span>
                  <span className="tgc-chip locked ml-auto">
                    {t('tgcAihub.portal.locked')}
                  </span>
                </span>
                <span className="text-[12px] leading-relaxed">
                  {t(entry.descriptionKey)}
                </span>
              </button>
            );
          }

          // san 卡片:tgc-app-card(左色条 route=teal/path=绿 + hover 上浮)
          const kind = entry.route ? 'route' : 'jump';

          return (
            <button
              key={entry.key}
              type="button"
              data-kind={entry.route ? 'route' : 'path'}
              data-testid={testId}
              className="tgc-app-card cursor-pointer"
              onClick={() => navigate(target)}
            >
              <span className="flex w-full items-center gap-2.5">
                <Icon className="size-5 shrink-0 stroke-[1.5] text-[var(--tgc-teal)]" />
                <span className="tgc-serif text-[14.5px] text-text-primary">
                  {t(entry.labelKey)}
                </span>
                <span className={cn('tgc-chip ml-auto', kind)}>
                  {t(
                    entry.route
                      ? 'tgcAihub.portal.embedded'
                      : 'tgcAihub.portal.jump',
                  )}
                </span>
              </span>
              <span className="text-[12px] leading-relaxed text-text-secondary">
                {t(entry.descriptionKey)}
              </span>
            </button>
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
