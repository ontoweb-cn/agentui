/**
 * 门户 · 个人资料：当前账号、数据范围与权限点。
 *
 * 移植自 intellect-uid/web/src/pages/Profile.tsx；登出改用宿主 useLogout，
 * 避免在 agentui 内打开 uid 独立门户的登出地址造成双登录态。
 */

import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { useLogout } from '@/hooks/use-login-request';
import { personTypeLabel } from '@/services/uid/format';
import { EmptyState } from './components/state';
import { PageHeader, Panel } from './components/page';
import { useMe } from './hooks';

function DetailItem({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-text-tertiary">{label}</dt>
      <dd className="text-sm text-text-primary">{value}</dd>
    </div>
  );
}

export default function ProfilePage() {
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
      <PageHeader
        title={t('portal.profile.title')}
        description={t('portal.profile.description')}
        actions={
          <Button
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={() => void logout()}
          >
            {t('portal.profile.logout')}
          </Button>
        }
      />

      <Panel
        title="账号信息"
        extra={
          me.bound ? (
            <span className="rounded-md bg-state-success/10 px-2 py-0.5 text-xs text-state-success">
              已绑定统一身份
            </span>
          ) : (
            <span className="rounded-md bg-state-warning/10 px-2 py-0.5 text-xs text-state-warning">
              未绑定统一身份
            </span>
          )
        }
      >
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <DetailItem label="姓名" value={me.person.name || '—'} />
          <DetailItem
            label="人员类型"
            value={personTypeLabel(me.person.person_type)}
          />
          <DetailItem label="人员编号" value={personNo} />
          <DetailItem label="组织编码" value={me.org_code || '—'} />
          <DetailItem label="工号" value={me.person.staff_no || '—'} />
          <DetailItem label="学号" value={me.person.student_no || '—'} />
          <DetailItem
            label="PII 权限"
            value={`${me.pii.read ? '可查看' : '不可查看'} / ${
              me.pii.write ? '可修改' : '不可修改'
            }`}
          />
          {idpConsoleUrl ? (
            <DetailItem
              label="IdP 控制台"
              value={
                <a
                  href={idpConsoleUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-accent-primary hover:underline"
                >
                  打开控制台
                </a>
              }
            />
          ) : null}
        </dl>
      </Panel>

      <Panel title="数据范围">
        {me.scopes.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {me.scopes.map((scope, index) => (
              <li
                key={`${scope.unit_id ?? 'all'}-${scope.path ?? index}`}
                className="flex flex-wrap items-center gap-2 rounded-md border border-border-button px-3 py-2"
              >
                <span className="text-sm font-medium text-text-primary">
                  {scope.all ? '全校' : scope.name}
                </span>
                {scope.path ? (
                  <code className="rounded-md bg-bg-secondary px-1 text-xs text-text-secondary">
                    {scope.path}
                  </code>
                ) : null}
                {scope.all ? null : (
                  <span className="text-xs text-text-tertiary">
                    {scope.include_descendants ? '含下级部门' : '仅本部门'}
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            title="无数据范围"
            description="当前账号未分配任何部门范围。"
          />
        )}
      </Panel>

      <Panel
        title="权限点"
        extra={<span className="text-xs text-text-tertiary">{permissions.length} 项</span>}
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
            title="无权限点"
            description="当前账号尚未分配任何业务权限。"
          />
        )}
      </Panel>
    </div>
  );
}
