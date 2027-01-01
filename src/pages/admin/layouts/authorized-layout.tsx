import { useContext, useEffect, useState } from 'react';
import { Navigate, Outlet } from 'react-router';

import { Routes } from '@/constants/routes';
import { kbAppAdminAccess } from '@/pages/portal/kb-app-access';
import authorizationUtil from '@/utils/authorization-util';
import { bffPath } from '@/utils/bff-base';
import { CurrentUserInfoContext } from './root-layout';

/**
 * Admin 控制台登录门（U18-b / QA-P4-01）：
 * - legacy 超管会话（localStorage admin JWT + userInfo）→ 放行（break-glass）；
 * - 否则探测 UID 门户会话（BFF `/uid/api/me`）：持 `app/kb-app:platform-admin` /
 *   `app/kb-app:ops-read` 的应用权限点 → 放行。控制台管理 API 请求经 BFF 管理代理
 *   自动附带 `X-UID-Assertion`，由 kb-app 双通道按权限点裁决；ops-read 的只读
 *   限定在 kb-app 服务端。
 * - 两者都不满足 → 跳转 /admin 登录页（原有行为）。
 */
export default function AdminAuthorizedLayout() {
  const [{ userInfo }] = useContext(CurrentUserInfoContext);
  const legacyLoggedIn = !!authorizationUtil.getAuthorization() && userInfo;
  const [uidAllowed, setUidAllowed] = useState<boolean | null>(
    legacyLoggedIn ? true : null,
  );

  useEffect(() => {
    if (legacyLoggedIn) {
      setUidAllowed(true);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(bffPath('/uid/api/me'), {
          credentials: 'include',
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) {
          if (!cancelled) setUidAllowed(false);
          return;
        }
        const body = (await res.json()) as { permissions?: string[] };
        const access = kbAppAdminAccess(body?.permissions);
        if (!cancelled) setUidAllowed(access.read);
      } catch {
        if (!cancelled) setUidAllowed(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [legacyLoggedIn]);

  if (legacyLoggedIn) return <Outlet />;
  if (uidAllowed === null) return null;
  return uidAllowed ? <Outlet /> : <Navigate to={Routes.Admin} />;
}
