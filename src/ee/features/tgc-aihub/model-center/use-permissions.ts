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
  is_superuser?: unknown;
  isSuperuser?: unknown;
}

export function useModelCenterPermissions() {
  const { data: userInfo, loading } = useFetchUserInfo();
  const sessionInfo = authorizationUtil.getUserInfoObject() as
    | SessionUserInfo
    | null;
  const serverInfo = userInfo as SessionUserInfo | undefined;
  const role = serverInfo?.role ?? sessionInfo?.role;
  const memberRole = serverInfo?.memberRole ?? sessionInfo?.memberRole;
  const isSuperuser =
    serverInfo?.is_superuser ??
    serverInfo?.isSuperuser ??
    sessionInfo?.is_superuser ??
    sessionInfo?.isSuperuser;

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
    isLoading:
      loading &&
      serverInfo?.role == null &&
      serverInfo?.is_superuser == null &&
      sessionInfo?.role == null &&
      sessionInfo?.is_superuser == null,
  };
}
