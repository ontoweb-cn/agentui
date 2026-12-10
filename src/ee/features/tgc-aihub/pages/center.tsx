// tgc-aihub 门户中心页:/aihub/<center> 的两栏壳(HubLayout)。
// 左侧二级菜单 = 需求表二级功能(nav.ts entries),内容区为
// launcher 入口卡片(index)或内嵌存量页面(children,仿 tasks hub)。

import type { HubMenuItem } from '@/layouts/components/hub-layout';
import { HubLayout } from '@/layouts/components/hub-layout';
import { Routes } from '@/constants/routes';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { LucideLoader2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Navigate, Outlet, useLocation } from 'react-router';

import {
  getAihubCenter,
  AIHUB_DEFAULT_CENTER,
  visibleCenterEntries,
  type AihubCenter,
} from '../nav';

/**
 * 从 pathname 解析中心键:路由表用静态路径(/aihub/dev,便于给各中心挂不同的
 * 内嵌子路由),无法用 :centerKey 动态段,故按 /aihub/<key> 约定解析。
 */
export const resolveCenterFromPathname = (pathname: string): AihubCenter | undefined => {
  const key = pathname.split('/').filter(Boolean)[1];
  return getAihubCenter(key);
};

const CenterPage = () => {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const { features, isLoading } = useFeatureFlags();

  // 实例分流（2026-12-04）：tgc 门户路由只属于 /tgc 子路径实例。
  // 根门户（agentui 本体）未开 TGC_AIHUB_ENABLED 时直访 /aihub/* 应回首页，
  // 而不是渲染出与 /tgc 相同的五中心门户。加载中先占位，避免闪一下门户。
  if (isLoading && features === undefined) {
    return (
      <div
        className="flex min-h-[50vh] items-center justify-center"
        data-testid="aihub-loading"
      >
        <LucideLoader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (features?.tgcAihub !== true) {
    return <Navigate to={Routes.Root} replace />;
  }

  // 未知中心:回退开发中心(防御手工输入 URL)
  const center = resolveCenterFromPathname(pathname);
  if (!center) {
    return <Navigate to={AIHUB_DEFAULT_CENTER} replace />;
  }

  const items: HubMenuItem[] = visibleCenterEntries(center.entries, features).map(
    (entry) => ({
      key: entry.route
        ? `${center.path}/${entry.route}`
        : (entry.path ?? center.path),
      label: t(entry.labelKey),
      icon: <entry.icon className="size-[1em]" />,
      testId: `aihub-${center.key}-submenu-${entry.key}`,
    }),
  );

  const Icon = center.icon;

  return (
    <HubLayout
      testIdPrefix={`aihub-${center.key}`}
      title={t(center.labelKey)}
      icon={<Icon className="size-5 shrink-0 stroke-[1.5]" />}
      items={items}
      // sanzhi 家族皮肤(theme.css .hub-san):侧栏选中=深绿底奶油字、标题宋体
      variant="san"
    >
      <Outlet />
    </HubLayout>
  );
};

export default CenterPage;
