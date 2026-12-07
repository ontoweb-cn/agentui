import { useFetchUserInfo } from '@/hooks/use-user-setting-request';
import authorizationUtil from '@/utils/authorization-util';
import { useMemo } from 'react';

import {
  buildModelCenterPermissions,
  resolveModelCenterRole,
} from './permissions';

interface SessionUserInfo {
  role?: unknown;
  memberRole?: unknown;
  id?: unknown;
  member_id?: unknown;
  memberId?: unknown;
  principal_id?: unknown;
  principalId?: unknown;
  is_superuser?: unknown;
  isSuperuser?: unknown;
}

export function useModelCenterPermissions() {
  const { data: userInfo, loading } = useFetchUserInfo();
  const sessionInfo =
    authorizationUtil.getUserInfoObject() as SessionUserInfo | null;
  const serverInfo = userInfo as SessionUserInfo | undefined;
  const role = serverInfo?.role ?? sessionInfo?.role;
  const memberRole = serverInfo?.memberRole ?? sessionInfo?.memberRole;
  const isSuperuser =
    serverInfo?.is_superuser ??
    serverInfo?.isSuperuser ??
    sessionInfo?.is_superuser ??
    sessionInfo?.isSuperuser;
  const memberId =
    serverInfo?.id ??
    serverInfo?.member_id ??
    serverInfo?.memberId ??
    sessionInfo?.id ??
    sessionInfo?.member_id ??
    sessionInfo?.memberId;
  const principalId =
    serverInfo?.principal_id ??
    serverInfo?.principalId ??
    sessionInfo?.principal_id ??
    sessionInfo?.principalId;

  const permissions = useMemo(() => {
    const resolvedRole = resolveModelCenterRole({
      role,
      memberRole,
      isSuperuser,
    });
    return buildModelCenterPermissions(resolvedRole);
  }, [isSuperuser, memberRole, role]);

  return {
    permissions,
    memberId:
      typeof memberId === 'string' && memberId.trim() ? memberId : undefined,
    principalId:
      typeof principalId === 'number' || typeof principalId === 'string'
        ? String(principalId)
        : undefined,
    isLoading:
      loading &&
      serverInfo?.role == null &&
      serverInfo?.is_superuser == null &&
      sessionInfo?.role == null &&
      sessionInfo?.is_superuser == null,
  };
}
