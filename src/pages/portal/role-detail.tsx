/**
 * 门户 · 角色详情：/uid/roles/:code 深链。
 *
 * 复用角色列表页的 RoleEditor（权限网格、分配记录、停用启用、ETag），
 * 不重复移植 uid 独立前端的 RoleDetail，避免双实现漂移。
 */

import { useTranslation } from 'react-i18next';
import { Navigate, useNavigate, useParams } from 'react-router';

import { Routes } from '@/constants/routes';
import { hasPermission } from '@/services/uid/format';
import { ForbiddenState } from './components/state';
import { useMe } from './hooks';
import { RoleEditor } from './roles';

/** 回列表落点：角色列表已并入「机构与人员」TAB（门户 D5 后续）。 */
const ROLES_LIST = `${Routes.PortalOrgPeople}?tab=roles`;

export default function RoleDetailPage() {
  const { t } = useTranslation();
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const me = useMe();

  if (!code) {
    return <Navigate to={ROLES_LIST} replace />;
  }

  // 与角色列表页保持一致的门控，避免深链绕过 role:admin + 校级范围限制。
  const canRead = hasPermission(me.permissions, 'role:admin');
  const orgScope = me.scopes.some((scope) => scope.all);
  if (!canRead || !orgScope) {
    return (
      <ForbiddenState
        message={t('portal.roleDetail.forbiddenMessage')}
        detail={t('portal.roleDetail.forbiddenDetail')}
      />
    );
  }

  return (
    <RoleEditor
      code={code}
      onClose={() => navigate(ROLES_LIST)}
      onSaved={() => undefined}
      onCreated={(created) =>
        navigate(`${Routes.PortalRoles}/${created}`, { replace: true })
      }
    />
  );
}
