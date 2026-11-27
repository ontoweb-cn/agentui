import {
  Authorization,
  AuthMode,
  BackendId,
  Token,
  UserInfo,
} from '@/constants/authorization';
import { getSearchValue } from './common-util';
// P2 Cookie 模式:KeySet 含 authMode + tenantId 标记,removeAll 时一并清除,
// 避免 401 拦截或登出后企业版标记残留导致 isLogin 误判或状态不一致
const KeySet = [Authorization, Token, UserInfo, AuthMode, BackendId];

const storage = {
  getAuthorization: () => {
    return localStorage.getItem(Authorization);
  },
  getToken: () => {
    return localStorage.getItem(Token);
  },
  getUserInfo: () => {
    return localStorage.getItem(UserInfo);
  },
  getUserInfoObject: () => {
    const userInfoStr = localStorage.getItem(UserInfo);
    return userInfoStr ? JSON.parse(userInfoStr) : null;
  },
  setAuthorization: (value: string) => {
    localStorage.setItem(Authorization, value);
  },
  setToken: (value: string) => {
    localStorage.setItem(Token, value);
  },
  setUserInfo: (value: string | Record<string, unknown>) => {
    const valueStr = typeof value !== 'string' ? JSON.stringify(value) : value;
    localStorage.setItem(UserInfo, valueStr);
  },
  setItems: (pairs: Record<string, string>) => {
    Object.entries(pairs).forEach(([key, value]) => {
      localStorage.setItem(key, value);
    });
  },
  removeAuthorization: () => {
    localStorage.removeItem(Authorization);
  },
  removeAll: () => {
    KeySet.forEach((x) => {
      localStorage.removeItem(x);
    });
  },
  setLanguage: (lng: string) => {
    localStorage.setItem('lng', lng);
  },
  getLanguage: (): string => {
    return localStorage.getItem('lng') as string;
  },
};

export const getAuthorization = () => {
  const auth = getSearchValue('auth');
  const authorization = auth
    ? 'Bearer ' + auth
    : storage.getAuthorization() || '';

  return authorization;
};

/**
 * 解析 admin 登录响应里的凭证。
 *
 * 后端（Flask/Go admin）在响应头 `Authorization` 里给出的是裸 JWT（无 Bearer
 * 前缀），必须原样保留：`data.access_token` 只是 `user.access_token`（32 位
 * uuid），既不是 JWT 也过不了 `/api/v1/admin/auth` 校验，用它覆盖会让登录后
 * 每个 admin 请求被 401 打回登录页。只有在响应头缺失时才回退到 access_token。
 */
export function resolveAdminAuth(
  headerAuthorization: string | undefined,
  accessToken: string | undefined,
): { authorization: string; token: string } {
  const raw = (headerAuthorization ?? '').trim();
  if (raw) {
    const token = raw.startsWith('Bearer ') ? raw.slice(7).trim() : raw;
    return { authorization: `Bearer ${token}`, token };
  }
  const token = (accessToken ?? '').trim();
  return { authorization: token ? `Bearer ${token}` : '', token };
}

export default storage;

// Will not jump to the login page
// 子目录部署支持:使用 import.meta.env.BASE_URL 拼接路径,避免丢失子目录前缀
export function redirectToLogin() {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const currentPath = location.pathname;
  if (currentPath === `${base}/login` || currentPath === `${base}/login-next`) {
    return;
  }
  window.location.href = location.origin + base + '/login';
}
