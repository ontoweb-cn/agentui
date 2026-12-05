/**
 * 门户（intellect-uid）一级菜单布局。
 *
 * 能力门控：features['intellect-uid'] !== true 时不发起任何 uid 业务请求。
 * 权限门控：/api/me 成功后按 permissions 过滤二级导航；后端仍是最终裁决。
 */

import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { NavLink, Outlet } from 'react-router';

import { Button } from '@/components/ui/button';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { cn } from '@/lib/utils';
import { Routes } from '@/constants/routes';
import {
  api,
  isApiError,
  errorMessage,
  UNAUTHORIZED_EVENT,
  type Me,
} from '@/services/uid/api';
import { hasPermission } from '@/services/uid/format';
import {
  ErrorState,
  ForbiddenState,
  LoadingState,
} from './components/state';

interface NavItem {
  to: string;
  /** i18n key，取值见 locales 的 portal.nav.*。 */
  labelKey: string;
  permission?: string;
  anyOf?: string[];
  /** 需要校级数据范围（与 uid 独立门户的 requireOrgScope 一致）。 */
  orgScope?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: Routes.PortalDashboard, labelKey: 'portal.nav.dashboard' },
  { to: Routes.PortalUnits, labelKey: 'portal.nav.units', permission: 'unit:read' },
  {
    to: Routes.PortalRoles,
    labelKey: 'portal.nav.roles',
    permission: 'role:admin',
    orgScope: true,
  },
  {
    to: Routes.PortalApps,
    labelKey: 'portal.nav.apps',
    permission: 'role:admin',
    orgScope: true,
  },
  {
    to: Routes.PortalPersons,
    labelKey: 'portal.nav.persons',
    permission: 'person:read',
  },
  {
    to: Routes.PortalProjects,
    labelKey: 'portal.nav.projects',
    anyOf: ['project:read', 'project:read:own'],
  },
  {
    to: Routes.PortalClasses,
    labelKey: 'portal.nav.classes',
    permission: 'class:read',
  },
  {
    to: Routes.PortalDicts,
    labelKey: 'portal.nav.dicts',
    permission: 'dict:read',
  },
  {
    to: Routes.PortalJobs,
    labelKey: 'portal.nav.jobs',
    permission: 'sync:write',
  },
  {
    to: Routes.PortalReconcile,
    labelKey: 'portal.nav.reconcile',
    permission: 'reconcile:read',
  },
  {
    to: Routes.PortalAuditLogs,
    labelKey: 'portal.nav.auditLogs',
    permission: 'audit:read',
  },
  {
    to: Routes.PortalImports,
    labelKey: 'portal.nav.imports',
    permission: 'system:import',
  },
  {
    to: Routes.PortalSmtpSettings,
    labelKey: 'portal.nav.smtpSettings',
    permission: 'role:admin',
    orgScope: true,
  },
  { to: Routes.PortalProfile, labelKey: 'portal.nav.profile' },
];

export function FeatureDisabledState() {
  return (
    <div className="flex size-full flex-col items-center justify-center gap-2 p-8 text-center">
      <p className="text-base font-medium text-text-primary">
        门户能力未启用
      </p>
      <p className="max-w-md text-sm text-text-secondary">
        当前部署未开启 <code className="rounded bg-bg-secondary px-1">intellect-uid</code>
        能力，或断言代理配置不完整。请联系部署管理员开启
        <code className="mx-1 rounded bg-bg-secondary px-1">
          INTELLECT_UID_ENABLED
        </code>
        并完成密钥配置。
      </p>
    </div>
  );
}

function visibleNav(me: Me): NavItem[] {
  const orgScope = me.scopes.some((scope) => scope.all);
  return NAV_ITEMS.filter((item) => {
    if (item.orgScope && !orgScope) return false;
    if (item.anyOf) {
      return item.anyOf.some((permission) =>
        hasPermission(me.permissions, permission),
      );
    }
    return item.permission
      ? hasPermission(me.permissions, item.permission)
      : true;
  });
}

export default function PortalLayout() {
  const { t } = useTranslation();
  const { features, isLoading: featuresLoading } = useFeatureFlags();
  const enabled = features?.['intellect-uid'] === true;

  const meQuery = useQuery({
    queryKey: ['uid', 'me'],
    queryFn: async () => (await api.me()).data,
    enabled,
    retry: false,
  });

  // 任一业务请求返回 401：重新校验会话，布局会切到“未登录/会话失效”状态。
  const refetchMe = meQuery.refetch;
  useEffect(() => {
    if (!enabled) return;
    const onUnauthorized = () => void refetchMe();
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () =>
      window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, [enabled, refetchMe]);

  if (featuresLoading) {
    return <LoadingState label="正在查询门户能力…" />;
  }

  if (!enabled) {
    return <FeatureDisabledState />;
  }

  if (meQuery.isLoading) {
    return <LoadingState label="正在校验门户会话…" />;
  }

  if (meQuery.error) {
    const err = meQuery.error;
    if (isApiError(err) && err.status === 401) {
      return (
        <div className="flex size-full flex-col items-center justify-center gap-3 p-8 text-center">
          <p className="text-base font-medium text-text-primary">
            未登录或会话已失效
          </p>
          <p className="text-sm text-text-secondary">
            请重新登录 AgentUI 后再访问门户。
          </p>
          <Button asLink to={Routes.Login}>
            前往登录
          </Button>
        </div>
      );
    }
    if (isApiError(err) && err.status === 403) {
      return (
        <ForbiddenState
          message="无权限访问门户"
          detail="当前账号已登录，但没有访问管理门户的权限。"
        />
      );
    }
    return (
      <ErrorState
        message={errorMessage(err)}
        onRetry={() => void meQuery.refetch()}
      />
    );
  }

  const me = meQuery.data;
  if (!me) {
    return <ErrorState message="无法获取当前会话" />;
  }

  const nav = visibleNav(me);

  return (
    <div className="flex size-full min-w-0 flex-col gap-3 overflow-hidden">
      <header className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-button bg-bg-card px-4 py-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-text-primary">门户</p>
          <p className="text-xs text-text-secondary">
            {me.org_code} · {me.person.name}
            {me.pii.read ? ' · PII 可查看' : ''}
            {me.bound ? '' : ' · 未绑定'}
          </p>
        </div>
      </header>

      <nav
        className="flex w-full gap-1 overflow-x-auto rounded-lg border border-border-button bg-bg-card p-1"
        aria-label="门户二级导航"
      >
        {nav.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              cn(
                'shrink-0 rounded-md px-3 py-1.5 text-sm text-text-secondary transition-colors hover:bg-bg-secondary hover:text-text-primary',
                isActive && 'bg-bg-primary font-medium text-text-primary',
              )
            }
          >
            {t(item.labelKey)}
          </NavLink>
        ))}
      </nav>

      <div className="min-h-0 flex-1 overflow-auto pr-0.5">
        <Outlet context={me} />
      </div>
    </div>
  );
}
