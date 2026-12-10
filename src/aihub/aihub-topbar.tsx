// tgc-aihub 门户顶栏(sanzhi 家族风格,决策 D1=方案 B):
// 校徽卡 + 金分隔线 + 宋体题 + mono eyebrow(左),五中心 tab(中),
// 语言切换与用户头像(右,与主 Header 同源 hooks)。
//
// 与主 SPA global-navbar 的关系:仅 tgc 品牌构建的 aihub.html 入口挂载
// (AihubRootLayout 按 isBranded 分流,缺省品牌走原 Header,渲染零变化);
// tab 高亮沿用 nav.ts centers[].pathMap 的「前缀匹配、先长后短」语义,但不
// 用 CSS anchor 定位动画,san 风格选中态即深绿底奶油字,无滑动指示器。
// 通知铃/全局搜索/主题切换不进门户:家族为纯 light(D1),通知属租户域。

import { IntellectAvatar } from '@/components/intellect-avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Routes } from '@/constants/routes';
import { AIHUB_CENTERS } from '@/ee/features/tgc-aihub/nav';
import { useChangeLanguage } from '@/hooks/logic-hooks';
import { useFetchUserInfo } from '@/hooks/use-user-setting-request';
import type { IUserInfo } from '@/interfaces/database/user-setting';
import { cn } from '@/lib/utils';
import { supportedLanguages } from '@/locales/config';
import { LucideChevronDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import {
  brandAppName,
  brandEyebrow,
  brandLogo,
  brandUniversity,
} from '@/utils/brand';

// 与 global-navbar 一致:按路径段边界匹配,避免松散子串误配
const matchesPath = (pathname: string, candidate: string) =>
  pathname === candidate || pathname.startsWith(`${candidate}/`);

export default function AihubTopbar() {
  const { t, i18n } = useTranslation();
  // 校训/校名:品牌包 env 提供(brandEyebrow/brandUniversity),缺省空串→不渲染。
  // 标识不入本仓(开源边界),词条键已删。
  const eyebrow = brandEyebrow();
  const university = brandUniversity();
  const { pathname } = useLocation();
  const changeLanguage = useChangeLanguage();
  const { data: userInfo = {} as IUserInfo } = useFetchUserInfo();
  const { avatar, nickname } = userInfo;

  const currentLanguage =
    supportedLanguages.find((x) => x.code === i18n.language) ??
    supportedLanguages.find(
      (x) => x.code.split('-')[0] === i18n.language.split('-')[0],
    );

  const activePath = AIHUB_CENTERS.find((center) =>
    center.pathMap.some((candidate) => matchesPath(pathname, candidate)),
  )?.path;

  return (
    <header className="tgc-topbar relative z-10 w-full shrink-0 px-5 py-2 backdrop-blur-md">
      <div className="flex min-w-0 items-center gap-3">
        {/* 品牌:校徽卡 + 金分隔线 + 宋体题 + mono eyebrow(san 顶栏同构);
            logo/产品名取 brand.ts 单一事实源(与登录页/favicon 同源) */}
        <Link
          to={Routes.AihubDevCenter}
          className="flex shrink-0 items-center gap-3"
          aria-label={brandAppName()}
        >
          <img
            src={brandLogo()}
            alt={university || brandAppName()}
            className="tgc-logo-card hidden h-9 w-auto sm:block"
          />
          <span className="tgc-brand-sep hidden sm:block" aria-hidden />
          <span className="min-w-0">
            {eyebrow && (
              <span className="tgc-kicker hidden overflow-hidden text-ellipsis whitespace-nowrap md:block">
                {eyebrow}
              </span>
            )}
            <span className="tgc-serif block text-[17px] leading-tight text-text-primary">
              {brandAppName()}
            </span>
          </span>
        </Link>

        {/* 五中心 tab:nav.ts 单一真源;active=深绿底奶油字(san nav-btn 同款) */}
        <nav aria-label={brandAppName()} className="ml-2 min-w-0 flex-1">
          <ul className="flex items-center gap-1 overflow-x-auto p-1">
            {AIHUB_CENTERS.map((center) => {
              const isActive = center.path === activePath;
              const Icon = center.icon;

              return (
                <li key={center.key}>
                  <Link
                    to={center.path}
                    data-testid={`nav-aihub-${center.key}`}
                    aria-current={isActive ? 'page' : undefined}
                    className={cn(
                      'tgc-tab flex h-10 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-[13px] font-medium',
                      isActive && 'tgc-tab-active',
                    )}
                  >
                    <Icon className="size-4 shrink-0 stroke-[1.5]" />
                    <span className="hidden md:inline">{t(center.labelKey)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* 右端:语言切换 + 用户头像(与主 Header 同源;头像落用户设置) */}
        <div
          className="flex shrink-0 items-center gap-1 text-text-secondary"
          data-testid="aihub-auth-status"
        >
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                className="flex min-w-[3.25rem] items-center gap-1"
                variant="ghost"
                aria-label={`Language: ${currentLanguage?.displayName ?? ''}`}
              >
                {currentLanguage?.shortName ?? currentLanguage?.displayName}
                <LucideChevronDown className="size-[1em]" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              {supportedLanguages.map((x) => (
                <DropdownMenuItem key={x.code} onClick={() => changeLanguage(x.code)}>
                  <span className="inline-flex h-5 min-w-8 items-center justify-center rounded-sm bg-backgroundCoreWeak px-1 text-xs font-semibold">
                    {x.shortName}
                  </span>
                  <span>{x.displayName}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <Link to={Routes.UserSetting} className="relative" data-testid="aihub-settings-entrypoint">
            <IntellectAvatar name={nickname} avatar={avatar} isPerson className="size-8" />
          </Link>
        </div>
      </div>
    </header>
  );
}
