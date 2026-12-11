import { useContext, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, Outlet, useNavigate } from 'react-router';

import { useMutation, useQuery } from '@tanstack/react-query';

import {
  LucideBraces,
  LucideFolderKanban,
  LucideKeyRound,
  LucideLayers,
  LucideLink,
  LucideMonitor,
  LucideServerCrash,
  LucideShare2,
  LucideSquareUserRound,
  LucideTicketPlus,
  LucideUserCog,
  LucideUserStar,
  LucideUsers,
  LucideZap,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Routes } from '@/routes';
import { getSystemVersion, logout } from '@/services/admin-service';

import authorizationUtil from '@/utils/authorization-util';

import SkinMenu from '@/layouts/components/skin-menu';
import { brandLogo } from '@/utils/brand';
import { IS_ENTERPRISE } from '../utils';
import { CurrentUserInfoContext } from './root-layout';

const AdminNavigationLayout = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [, setCurrentUserInfo] = useContext(CurrentUserInfoContext);

  const { data: version } = useQuery({
    queryKey: ['admin/version'],
    queryFn: async () => (await getSystemVersion())?.data?.data?.version,
  });

  const navItems = useMemo(
    () => [
      {
        path: Routes.AdminServices,
        name: t('admin.serviceStatus'),
        icon: <LucideServerCrash className="size-[1em]" />,
      },
      {
        path: Routes.AdminUserManagement,
        name: t('admin.userManagement'),
        icon: <LucideUserCog className="size-[1em]" />,
      },
      {
        path: Routes.AdminSandboxSettings,
        name: t('admin.sandboxSettings'),
        icon: <LucideZap className="size-[1em]" />,
      },
      {
        path: Routes.AdminRuntimeConfig,
        name: '运行时配置',
        icon: <LucideBraces className="size-[1em]" />,
      },
      {
        path: Routes.AdminPlatformCatalog,
        name: t('admin.platformCatalog.nav', {
          defaultValue: 'Platform catalog',
        }),
        icon: <LucideLayers className="size-[1em]" />,
      },
      // Multi-Harness P5 (US1/US2/US3):Team/Project/Tenant-binding Admin 页面。
      {
        path: Routes.AdminTeams,
        name: t('admin.teams.title'),
        icon: <LucideUsers className="size-[1em]" />,
      },
      // 知识「文件」共享范围切片 4：管理端共享审计。
      {
        path: Routes.AdminFileShares,
        name: t('admin.fileShares.title'),
        icon: <LucideShare2 className="size-[1em]" />,
      },
      {
        path: Routes.AdminProjects,
        name: t('admin.projects.title'),
        icon: <LucideFolderKanban className="size-[1em]" />,
      },
      {
        path: Routes.AdminTenantBindings,
        name: t('admin.tenantBinding.title'),
        icon: <LucideLink className="size-[1em]" />,
      },
      // wizard-sso-followup(A7):统一认证设置
      {
        path: Routes.AdminSsoSettings,
        name: t('admin.ssoSettings.title'),
        icon: <LucideKeyRound className="size-[1em]" />,
      },
      ...(IS_ENTERPRISE
        ? [
            {
              path: Routes.AdminWhitelist,
              name: t('admin.registrationWhitelist'),
              icon: <LucideUserStar className="size-[1em]" />,
            },
            {
              path: Routes.AdminInvites,
              name: t('admin.inviteCodes'),
              icon: <LucideTicketPlus className="size-[1em]" />,
            },
            {
              path: Routes.AdminRoles,
              name: t('admin.roles'),
              icon: <LucideSquareUserRound className="size-[1em]" />,
            },
            {
              path: Routes.AdminMonitoring,
              name: t('admin.monitoring'),
              icon: <LucideMonitor className="size-[1em]" />,
            },
          ]
        : []),
    ],
    [t],
  );

  const logoutMutation = useMutation({
    mutationKey: ['adminLogout'],
    mutationFn: async () => {
      await logout();
      authorizationUtil.removeAll();
      navigate(Routes.Admin);
      setCurrentUserInfo({
        userInfo: null,
        source: null,
      });
    },
    retry: false,
  });

  return (
    <main className="w-screen h-screen flex flex-row max-md:flex-col max-md:px-3 max-md:pt-4 max-md:pb-3 px-6 pt-12 pb-6 dark:*:focus-visible:ring-white">
      <aside className="w-72 mr-6 max-md:w-full max-md:mr-0 max-md:mb-4 max-md:overflow-x-auto max-md:whitespace-nowrap flex flex-col gap-6">
        <div className="flex items-center mb-6">
          <img className="size-8 mr-5" src={brandLogo()} alt="logo" />
          <span className="text-xl font-bold">{t('admin.title')}</span>
        </div>

        <nav>
          {/* 手机上:导航条横排可滑(w-full 的链接收窄),桌面纵排不变 */}
          <ul className="space-y-4 max-md:flex max-md:flex-row max-md:items-center max-md:gap-1 max-md:overflow-x-auto max-md:space-y-0">
            {navItems.map((it) => (
              <li key={it.path}>
                <NavLink
                  to={it.path}
                  className={({ isActive }) =>
                    cn(
                      'px-4 py-3 rounded-lg',
                      'text-base w-full max-md:w-auto max-md:shrink-0 flex items-center justify-start text-text-secondary',
                      'hover:bg-bg-card focus:bg-bg-card focus-visible:bg-bg-card',
                      'hover:text-text-primary focus:text-text-primary focus-visible:text-text-primary',
                      'active:text-text-primary',
                      'transition-colors',
                      {
                        'bg-bg-card text-text-primary': isActive,
                      },
                    )
                  }
                >
                  {it.icon}
                  <span className="ml-3">{it.name}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <div className="mt-auto space-y-4">
          <div className="flex justify-between items-center">
            <span className="leading-none text-xs text-accent-primary-text">
              {version}
            </span>

            <SkinMenu />
          </div>

          <Button
            size="lg"
            variant="transparent"
            block
            onClick={() => logoutMutation.mutate()}
          >
            {t('header.logout')}
          </Button>
        </div>
      </aside>

      <section className="flex-1 h-full">
        <Outlet />
      </section>
    </main>
  );
};

export default AdminNavigationLayout;
