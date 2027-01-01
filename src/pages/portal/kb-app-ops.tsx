/**
 * 门户 · 运行维护 · kb-app 运维（U18-b，D7）。
 *
 * kb-app 运维管理面（服务状态 / 运行时配置 / 沙箱 / 文件共享 / 平台目录 /
 * 统一认证 / Harness 后端 / 租户绑定 / 监控）的门户入口：按 uid 应用权限点
 * `app/kb-app:platform-admin`（全量）或 `app/kb-app:ops-read`（只读）门控
 * （判定见 kb-app-access.ts）。权限点缺失时整页 ForbiddenState（菜单 TAB 也
 * 不可见）；只读权限仅提示，写操作的最终裁决在 kb-app 服务端。
 */

import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { Routes } from '@/constants/routes';
import { IS_ENTERPRISE } from '@/pages/admin/utils';

import { PageHeader, Panel } from './components/page';
import { ForbiddenState } from './components/state';
import { useMe } from './hooks';
import { kbAppAdminAccess } from './kb-app-access';

const OPS_ENTRIES: Array<{ key: string; to: string }> = [
  { key: 'services', to: Routes.AdminServices },
  { key: 'runtimeConfig', to: Routes.AdminRuntimeConfig },
  { key: 'sandbox', to: Routes.AdminSandboxSettings },
  { key: 'platformCatalog', to: Routes.AdminPlatformCatalog },
  { key: 'fileShares', to: Routes.AdminFileShares },
  { key: 'harnessBackends', to: Routes.AdminHarnessBackends },
  { key: 'ssoSettings', to: Routes.AdminSsoSettings },
  { key: 'tenantBindings', to: Routes.AdminTenantBindings },
  { key: 'monitoring', to: Routes.AdminMonitoring },
];

// 监控页只在企业版构建注册（IS_ENTERPRISE）；非企业版不展示死链接（QA-P4-01）。
const visibleEntries = IS_ENTERPRISE
  ? OPS_ENTRIES
  : OPS_ENTRIES.filter((entry) => entry.key !== 'monitoring');

export default function KbAppOpsPage() {
  const { t } = useTranslation();
  const me = useMe();
  const access = kbAppAdminAccess(me.permissions);

  if (!access.read) {
    return <ForbiddenState detail={t('portal.kbAppOps.forbiddenDetail')} />;
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('portal.kbAppOps.title')}
        description={t('portal.kbAppOps.description')}
      />
      {access.admin ? null : (
        <Panel>
          <p
            className="text-sm text-text-secondary"
            data-testid="kb-app-ops-readonly"
          >
            {t('portal.kbAppOps.readOnlyHint')}
          </p>
        </Panel>
      )}
      <Panel title={t('portal.kbAppOps.consoleTitle')}>
        <p className="mb-3 text-sm text-text-secondary">
          {t('portal.kbAppOps.consoleHint')}
        </p>
        <ul
          className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3"
          data-testid="kb-app-ops-entries"
        >
          {visibleEntries.map((entry) => (
            <li key={entry.key}>
              <Link
                to={entry.to}
                className="flex items-center justify-between rounded-md border border-border-button px-3 py-2 text-sm text-text-primary transition-colors hover:bg-bg-hover"
                data-testid={`kb-app-ops-entry-${entry.key}`}
              >
                <span>{t(`portal.kbAppOps.entries.${entry.key}`)}</span>
                <span className="text-xs text-text-tertiary">
                  {t('portal.kbAppOps.open')}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
