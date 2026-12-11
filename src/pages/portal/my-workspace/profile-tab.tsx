/**
 * 我的工作台 · 个人资料 TAB：当前账号、数据范围与权限点（原个人资料页内容）。
 *
 * 逻辑与原 profile.tsx 一致；登出走宿主 useLogout（避免双登录态）。
 */

import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { useLogout } from '@/hooks/use-login-request';
import { personTypeLabel } from '@/services/uid/format';
import { Panel } from '../components/page';
import { EmptyState } from '../components/state';
import { useMe } from '../hooks';

function DetailItem({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-text-tertiary">{label}</dt>
      <dd className="text-sm text-text-primary">{value}</dd>
    </div>
  );
}

export function ProfileTab() {
  const { t } = useTranslation();
  const me = useMe();
  const { logout, loading } = useLogout();

  const permissions = [...me.permissions].sort();
  const personNo = me.person.person_no || '—';
  const idpConsoleUrl =
    me.idp_console_url && me.idp_console_url.startsWith('https://')
      ? me.idp_console_url
      : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Button
          variant="outline"
          size="sm"
          disabled={loading}
          onClick={() => void logout()}
        >
          {t('portal.profile.logout')}
        </Button>
      </div>

      <Panel
        title={t('portal.myWorkspace.accountInfo')}
        extra={
          me.bound ? (
            <span className="rounded-md bg-state-success/10 px-2 py-0.5 text-xs text-state-success">
              {t('portal.myWorkspace.boundIdp')}
            </span>
          ) : (
            <span className="rounded-md bg-state-warning/10 px-2 py-0.5 text-xs text-state-warning">
              {t('portal.myWorkspace.unboundIdp')}
            </span>
          )
        }
      >
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <DetailItem
            label={t('portal.myWorkspace.labelName')}
            value={me.person.name || '—'}
          />
          <DetailItem
            label={t('portal.myWorkspace.labelPersonType')}
            value={personTypeLabel(me.person.person_type)}
          />
          <DetailItem
            label={t('portal.myWorkspace.labelPersonNo')}
            value={personNo}
          />
          <DetailItem
            label={t('portal.myWorkspace.labelOrgCode')}
            value={me.org_code || '—'}
          />
          <DetailItem
            label={t('portal.myWorkspace.labelStaffNo')}
            value={me.person.staff_no || '—'}
          />
          <DetailItem
            label={t('portal.myWorkspace.labelStudentNo')}
            value={me.person.student_no || '—'}
          />
          <DetailItem
            label={t('portal.myWorkspace.labelPii')}
            value={[
              me.pii.read
                ? t('portal.myWorkspace.piiReadable')
                : t('portal.myWorkspace.piiNotReadable'),
              me.pii.write
                ? t('portal.myWorkspace.piiWritable')
                : t('portal.myWorkspace.piiNotWritable'),
            ].join(' / ')}
          />
          {idpConsoleUrl ? (
            <DetailItem
              label={t('portal.myWorkspace.labelIdpConsole')}
              value={
                <a
                  href={idpConsoleUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-accent-primary hover:underline"
                >
                  {t('portal.myWorkspace.openConsole')}
                </a>
              }
            />
          ) : null}
        </dl>
      </Panel>

      <Panel title={t('portal.myWorkspace.scopesTitle')}>
        {me.scopes.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {me.scopes.map((scope, index) => (
              <li
                key={`${scope.unit_id ?? 'all'}-${scope.path ?? index}`}
                className="flex flex-wrap items-center gap-2 rounded-md border border-border-button px-3 py-2"
              >
                <span className="text-sm font-medium text-text-primary">
                  {scope.all ? t('portal.myWorkspace.scopeAll') : scope.name}
                </span>
                {scope.path ? (
                  <code className="rounded-md bg-bg-secondary px-1 text-xs text-text-secondary">
                    {scope.path}
                  </code>
                ) : null}
                {scope.all ? null : (
                  <span className="text-xs text-text-tertiary">
                    {scope.include_descendants
                      ? t('portal.myWorkspace.scopeIncludeDescendants')
                      : t('portal.myWorkspace.scopeOnlySelf')}
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            title={t('portal.myWorkspace.noScopesTitle')}
            description={t('portal.myWorkspace.noScopesDescription')}
          />
        )}
      </Panel>

      <Panel
        title={t('portal.myWorkspace.permissionsTitle')}
        extra={
          <span className="text-xs text-text-tertiary">
            {t('portal.myWorkspace.permissionCount', {
              count: permissions.length,
            })}
          </span>
        }
      >
        {permissions.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {permissions.map((permission) => (
              <li
                key={permission}
                className="rounded-md bg-bg-secondary px-2 py-1 text-xs text-text-secondary"
              >
                {permission}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            title={t('portal.myWorkspace.noPermissionsTitle')}
            description={t('portal.myWorkspace.noPermissionsDescription')}
          />
        )}
      </Panel>
    </div>
  );
}
