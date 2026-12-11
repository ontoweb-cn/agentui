/**
 * 应用顶栏(three-column 布局已移除,此为唯一布局铬)。
 *
 * 1024px 及以上:logo + 内联一级导航 + 操作区(搜索、服务状态、语言、外观、头像)。
 * 更窄时顶栏只留「菜单」按钮、logo 与头像,一级菜单和其余操作收进左侧菜单抽屉——
 * 内联导航(约 624px)、操作区与 logo 要到 1024px 才放得下。
 */

// Temporarily hidden: Discord & GitHub logos
// import { IconFontFill } from '@/components/icon-font';
import { useMediaQuery } from '@/components/hooks/use-media-query';
import { TOPBAR_COMPACT_QUERY } from '@/components/hooks/use-mobile';
import { IntellectAvatar } from '@/components/intellect-avatar';
import { Button } from '@/components/ui/button';
import { Routes } from '@/constants/routes';
import {
  useFetchUserInfo,
  useListTenant,
} from '@/hooks/use-user-setting-request';
import type { IUserInfo } from '@/interfaces/database/user-setting';
import { cn } from '@/lib/utils';
import { TenantRole } from '@/pages/user-setting/constants';
import { LucideMenu } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { AppMenuDrawer } from './app-menu-drawer';
import { BellButton } from './bell-button';
import GlobalNavbar from './global-navbar';
import { GlobalSearch } from './global-search';
import { LanguageMenu } from './language-menu';
import { ServiceStatusButton } from './service-status-button';
import SkinMenu from './skin-menu';
import { usePublishTopbarBottom } from './use-publish-topbar-bottom';

import { brandLogo, brandWordmark } from '@/utils/brand';

export function Header({
  className,
  ...props
}: React.HTMLAttributes<HTMLElement>) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const isCompact = useMediaQuery(TOPBAR_COMPACT_QUERY);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  // 把顶栏实际的下沿发布出去,全局提示据此排到顶栏下方
  usePublishTopbarBottom(headerRef);

  // 视口变宽(横屏、改窗口)后顶栏不再有抽屉,状态一并复位,免得再变窄时自己弹出来
  useEffect(() => {
    if (!isCompact) setMenuOpen(false);
  }, [isCompact]);

  // 防御性解构:useFetchUserInfo 虽然 initialData:{} 保证 data 非空,
  // 但在极端时序(如 query 被 gcTime:0 回收后重置)下可能为 undefined,
  // 此处给 data 默认值避免解构报错 "Cannot read properties of undefined"
  const { data: userInfo = {} as IUserInfo } = useFetchUserInfo();
  const { avatar, nickname } = userInfo;

  const { data: tenantData } = useListTenant();
  const hasNotification = useMemo(
    () => tenantData?.some((x) => x.role === TenantRole.Invite),
    [tenantData],
  );

  // const langItems = LanguageList.map((x) => ({
  //   key: x,
  //   label: <span>{LanguageMap[x as keyof typeof LanguageMap]}</span>,
  // }));

  return (
    <header
      key="app-navbar"
      ref={headerRef}
      className={cn(
        'w-full items-center gap-2',
        isCompact
          ? 'flex justify-between'
          : 'grid grid-cols-[1fr_minmax(0,auto)_1fr] gap-8',
        className,
        // 安全区:刘海屏的顶部与横屏两侧。桌面浏览器里 env() 为 0,等于 px-5 py-3。
        // 四边在这里写全,不与调用方传入的内边距类叠着靠样式表顺序决胜
        'pt-[max(0.75rem,env(safe-area-inset-top))] pb-3 pr-[max(1.25rem,env(safe-area-inset-right))] pl-[max(1.25rem,env(safe-area-inset-left))]',
      )}
      {...props}
    >
      <div className="flex min-w-0 items-center gap-1">
        {isCompact && (
          <Button
            ref={menuButtonRef}
            variant="ghost"
            className="-ms-2 size-11"
            aria-label={t('header.menu')}
            aria-expanded={menuOpen}
            data-testid="app-menu-button"
            onClick={() => setMenuOpen(true)}
          >
            <LucideMenu />
          </Button>
        )}

        <Link
          to={Routes.Root}
          aria-current={pathname === Routes.Root ? 'page' : undefined}
          className="flex shrink-0 items-center gap-2"
        >
          <img src={brandLogo()} alt="Intellect logo" className="size-10" />
          {/* 字标与 logo 垂直居中；1280px 以下隐藏，把宽度让给导航 */}
          <span className="hidden whitespace-nowrap text-xl font-semibold leading-none text-text-primary xl:inline">
            {brandWordmark()}
          </span>
        </Link>
      </div>

      {!isCompact && <GlobalNavbar />}

      <div
        className="flex items-center justify-end gap-2 text-text-badge"
        data-testid="auth-status"
      >
        {/* 评审 P2:全局搜索入口从已删的 TopBar 迁移到 Header,置于菜单右侧 */}
        {!isCompact && (
          <>
            <GlobalSearch />
            <ServiceStatusButton />
            <LanguageMenu />
            <SkinMenu />
            {hasNotification && <BellButton />}
          </>
        )}

        {/* 帮助"?"入口已迁至用户设置页左侧菜单栏 */}

        {/* 邀请通知:有待处理的团队邀请才出现。窄屏顶栏同样保留入口 */}
        {isCompact && hasNotification && (
          <div className="grid size-11 place-items-center">
            <BellButton />
          </div>
        )}

        <Link
          to={Routes.UserSetting}
          className={cn(
            'relative',
            isCompact && 'grid size-11 place-items-center',
          )}
          data-testid="settings-entrypoint"
        >
          <IntellectAvatar
            name={nickname}
            avatar={avatar}
            isPerson
            className="size-8"
          />
          {/* Temporarily hidden */}
          {/* <Badge className="h-5 w-8 absolute font-normal p-0 justify-center -right-8 -top-2 text-bg-base bg-linear-to-l from-[#42D7E7] to-[#478AF5]">
            Pro
          </Badge> */}
        </Link>
      </div>

      {/* 抽屉内容渲染在 portal 里,挂在 header 下不占布局 */}
      {isCompact && (
        <AppMenuDrawer
          open={menuOpen}
          onOpenChange={setMenuOpen}
          finalFocusRef={menuButtonRef}
        />
      )}
    </header>
  );
}
