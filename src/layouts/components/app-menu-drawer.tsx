import { IntellectAvatar } from '@/components/intellect-avatar';
import { buttonVariants } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Routes } from '@/constants/routes';
import { useFetchUserInfo } from '@/hooks/use-user-setting-request';
import { cn } from '@/lib/utils';
import { brandLogo, brandWordmark } from '@/utils/brand';
import { useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { LanguageMenu } from './language-menu';
import { NavEntryButton } from './nav-entry';
import { ServiceStatusButton } from './service-status-button';
import SkinMenu from './skin-menu';
import { useNavMenu } from './use-nav-menu';

/**
 * 窄屏菜单抽屉:一级菜单 + 语言 / 外观 / 服务状态 + 用户设置入口。
 * 宽屏顶栏里的这些操作在这里各有一份入口;一级菜单与桌面内联导航同源(useNavMenu)。
 *
 * - 选中菜单、点遮罩、按 Esc 关闭;关闭后焦点回到顶栏的菜单按钮。
 * - 路由变化即关闭(浏览器前进后退也算)。
 */
export function AppMenuDrawer({
  open,
  onOpenChange,
  finalFocusRef,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 关闭后焦点落到的元素(顶栏菜单按钮) */
  finalFocusRef: React.RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const { menuItems, activePath } = useNavMenu();
  const { data: userInfo } = useFetchUserInfo();

  const close = useCallback(() => onOpenChange(false), [onOpenChange]);

  // 只响应路径变化;未打开时调用是空操作
  useEffect(() => {
    close();
  }, [pathname, close]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        data-testid="app-menu-drawer"
        className="flex w-[min(300px,85vw)] max-w-none flex-col gap-0 rounded-none p-0"
        style={{
          paddingTop: 'env(safe-area-inset-top)',
          paddingLeft: 'env(safe-area-inset-left)',
        }}
        onCloseAutoFocus={(event) => {
          // 抽屉由顶栏按钮打开(不是 SheetTrigger),关闭时手动回焦
          event.preventDefault();
          finalFocusRef.current?.focus();
        }}
      >
        <SheetHeader className="border-b-0.5 border-border-button px-5 py-3 text-left">
          <SheetTitle className="flex items-center gap-2">
            <img src={brandLogo()} alt="" className="size-8" />
            <span className="truncate">{brandWordmark()}</span>
          </SheetTitle>
        </SheetHeader>

        <nav
          className="flex-1 overflow-y-auto py-2"
          aria-label={t('header.menu')}
        >
          <ul className="flex flex-col gap-1 px-2">
            {menuItems.map(
              ({ path, name, icon: Icon, 'data-testid': testId }) => (
                <li key={path}>
                  <NavEntryButton
                    entry={{
                      key: path,
                      label: t(name),
                      icon: Icon ? (
                        <Icon className="size-4 shrink-0 stroke-[1.5]" />
                      ) : undefined,
                      testId,
                    }}
                    active={path === activePath}
                    onActivate={close}
                    className="h-11 w-full gap-3 px-3"
                  />
                </li>
              ),
            )}
          </ul>
        </nav>

        <div className="space-y-1 border-t-0.5 border-border-button p-2">
          <LanguageMenu variant="row" />
          <div className="flex h-11 items-center justify-between gap-3 px-3">
            <span className="text-text-secondary">{t('skin.title')}</span>
            <SkinMenu variant="compact" />
          </div>
          <ServiceStatusButton variant="row" />
          <Link
            to={Routes.UserSetting}
            onClick={close}
            data-testid="app-menu-user"
            className={cn(
              buttonVariants({ variant: 'ghost' }),
              'h-11 w-full justify-start gap-3 px-3 text-base',
            )}
          >
            <IntellectAvatar
              name={userInfo?.nickname}
              avatar={userInfo?.avatar}
              isPerson
              className="size-6"
            />
            <span className="truncate">
              {userInfo?.nickname || t('header.setting')}
            </span>
          </Link>
        </div>
      </SheetContent>
    </Sheet>
  );
}
