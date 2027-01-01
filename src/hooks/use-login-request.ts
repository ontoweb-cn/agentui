import message from '@/components/ui/message';
import {
  AuthMode,
  Authorization,
  BackendId,
  UserInfo,
} from '@/constants/authorization';
import userService, {
  getLoginChannels,
  loginWithChannel,
  logoutWithHeaders,
} from '@/services/user-service';
import {
  default as authorizationUtil,
  redirectToLogin,
  default as storage,
} from '@/utils/authorization-util';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useUpdateProfile } from './use-user-setting-request';

import api from '@/utils/api';
import request from '@/utils/request';

export interface ILoginRequestBody {
  email?: string;
  login_name?: string;
  password: string;
}

export interface IRegisterRequestBody extends ILoginRequestBody {
  nickname?: string;
  display_name?: string;
}

export interface ILoginChannel {
  channel: string;
  display_name: string;
  icon: string;
  /** 网关是否已注入凭据；旧后端可能不返回（视为就绪）。 */
  ready?: boolean;
}

export interface ISsoLoginConfig {
  enabled: boolean;
  autoRedirect: boolean;
  defaultProvider: string;
}

/** 登录页租户解析：URL `?tenant=` 优先，其次 localStorage；无法确定时返回 undefined，
 *  由 BFF 在多租户下拒绝，而不是静默落到 "0"。 */
const resolveLoginTenant = (): string | undefined => {
  if (typeof window !== 'undefined') {
    const urlTenant = new URLSearchParams(window.location.search).get('tenant');
    if (urlTenant) return urlTenant;
  }
  return localStorage.getItem(BackendId) || undefined;
};

export const useLoginChannels = () => {
  const tenantId = resolveLoginTenant() || '0';
  const { data, isLoading } = useQuery({
    queryKey: ['loginChannels', tenantId],
    queryFn: async () => {
      const { data: res = {} } = await getLoginChannels({
        'X-Backend-Id': tenantId,
      });
      return res.data || [];
    },
  });

  return { channels: data as ILoginChannel[], loading: isLoading };
};

export const useLoginWithChannel = () => {
  const { isPending: loading, mutateAsync } = useMutation({
    mutationKey: ['loginWithChannel'],
    mutationFn: async (channel: string) => {
      loginWithChannel(channel);
      return Promise.resolve();
    },
  });

  return { loading, login: mutateAsync };
};

export const useLogin = () => {
  // kbapp-profile Phase 1（U5，2027-01-01）：登录后的一次性语言同步也走
  // BFF PATCH /auth/me（企业按 BFF_PROFILE_WRITE 开关落 kb-app/rag，社区透传
  // rag），不再直写 rag /users/me；静默（不弹成功提示）。
  const { updateProfile } = useUpdateProfile(true);
  const { authMode } = useAuthMode(); // T002:顶层调用,闭包传递给 mutationFn
  const {
    data,
    isPending: loading,
    mutateAsync,
  } = useMutation({
    mutationKey: ['login'],
    mutationFn: async (params: {
      email?: string;
      login_name?: string;
      password: string;
    }) => {
      // D-04: 登录必须显式携带租户；无明确租户时不发送 header，由 BFF 决定是否拒绝。
      const tenantId = resolveLoginTenant();
      const { data: res = {}, response } = await request.post(api.login, {
        data: params,
        headers: tenantId ? { 'X-Backend-Id': tenantId } : {},
      });
      if (res?.code === 0) {
        const { data } = res;

        if (authMode === 'intellect-enterprise') {
          // T002 企业版 cookie 模式:token 在 HttpOnly cookie 中,前端 JS 不可读。
          // localStorage 只存非敏感标记(authMode + tenantId + userInfo),用于前端状态判断。
          // 真实有效性由后续 /auth/me 请求验证。
          // intellect-team /login 已返回 email(P1 改进),若存在则直接写入 userInfo;
          // 企业 OAuth(飞书/钉钉)路径 email 可能为 null,后续 probe /auth/me 补全。
          const userInfo = {
            name: data.display_name,
            memberId: data.member_id,
            role: data.role,
            ...(data.email ? { email: data.email } : {}),
          };
          authorizationUtil.setItems({
            [AuthMode]: 'intellect-enterprise',
            // 使用 BFF 回显的租户，避免多租户部署落错后端。
            [BackendId]: data.tenant_id || tenantId || '0',
            [UserInfo]: JSON.stringify(userInfo),
          });
        } else {
          // 社区版模式:从 body/header 取 token 存 localStorage(现有逻辑)
          let authorization = response.headers.get(Authorization);
          let token = data.access_token;
          if (authorization && authorization.startsWith('Bearer ')) {
            token = authorization.substring(7);
          } else if (token && !token.startsWith('Bearer ')) {
            authorization = `Bearer ${token}`;
          }
          const userInfo = {
            avatar: data.avatar,
            name: data.nickname,
            email: data.email,
          };
          authorizationUtil.setItems({
            Authorization: authorization || '',
            userInfo: JSON.stringify(userInfo),
            Token: token || '',
          });
        }
        // 登录态已落（企业 cookie / 社区 localStorage），再同步当前界面语言。
        void updateProfile({ language: storage.getLanguage() }).catch(
          () => undefined,
        );
      }
      return res.code;
    },
  });

  return { data, loading, login: mutateAsync };
};

export const useRegister = () => {
  const { t } = useTranslation();
  const { authMode } = useAuthMode(); // T005:企业版响应差异处理

  const {
    data,
    isPending: loading,
    mutateAsync,
  } = useMutation({
    mutationKey: ['register'],
    mutationFn: async (params: {
      email?: string;
      login_name?: string;
      password: string;
      nickname?: string;
      display_name?: string;
      /** 企业注册邀请码(可选,网关部署要求时必填,整包透传 BFF) */
      invite_code?: string;
    }) => {
      const { data = {} } = await userService.register(params);
      if (data?.code === 0) {
        // T005:企业版响应含 registration_pending,区分提示
        if (authMode === 'intellect-enterprise') {
          const regData = data.data as {
            member_id?: string;
            registration_pending?: number;
          };
          if (regData?.registration_pending === 1) {
            message.success(
              t('message.registerPending') ||
                'Registration successful, pending admin approval',
            );
          } else {
            message.success(t('message.registered'));
          }
        } else {
          message.success(t('message.registered'));
        }
      } else if (
        data.message &&
        data.message.includes('registration is disabled')
      ) {
        message.error(
          t('message.registerDisabled') || 'User registration is disabled',
        );
      }
      return data?.code;
    },
  });

  return { data, loading, register: mutateAsync };
};

export const useLogout = () => {
  const { t } = useTranslation();
  const {
    data,
    isPending: loading,
    mutateAsync,
  } = useMutation({
    mutationKey: ['logout'],
    mutationFn: async () => {
      // T004:从 localStorage 读取 tenantId,防御性用 '0' 兜底(避免 BFF 400 阻塞登出)。
      // 使用 logoutWithHeaders 直接调 request.post,因为 userService.logout 基于
      // registerServer,无法透传自定义 headers(BFF /auth/logout 严格校验 X-Backend-Id)。
      // P2-A 修复:用户主动登出意图明确,即使 BFF 失败也清除前端标记(防御性),
      // 避免登出失败后用户卡在已登录状态。
      const tenantId = localStorage.getItem(BackendId) || '0';
      let code: number | undefined;
      // agentui-sso-logout-loop(A2)：BFF 登出响应携带 idp_logout_url 时，
      // 本地清理后**顶层跳转**统一认证登出（清 IdP 会话）→ post_logout_redirect 回登录页。
      let idpLogoutUrl: string | undefined;
      try {
        const { data = {} } = await logoutWithHeaders({
          'X-Backend-Id': tenantId,
        });
        code = data?.code;
        idpLogoutUrl = data?.data?.idp_logout_url;
        if (code === 0) {
          message.success(t('message.logout'));
        }
      } finally {
        // 无论 BFF 响应如何,用户主动登出都应清除前端登录态
        authorizationUtil.removeAll();
        // 有 IdP 登出地址时只跳 IdP：此前先 redirectToLogin() 再跳 IdP 会产生
        // 两次顶层导航竞争，登录页可能抢在 IdP 登出之前加载。
        if (idpLogoutUrl) {
          window.location.replace(idpLogoutUrl);
        } else {
          redirectToLogin();
        }
      }
      return code;
    },
  });

  return { data, loading, logout: mutateAsync };
};

export type AuthMode =
  | 'intellect-community'
  | 'intellect-rag'
  | 'intellect-enterprise';

/**
 * 获取当前 tenant 的认证模式(公开端点,无需登录)。
 * 登录页根据 authMode 动态切换表单字段(email ↔ login_name)。
 *
 * 同时返回 `postLoginPath`：子路径部署（如 /tgc）的落点由 BFF 下发，
 * 前端不再写死 `/`（gap-audit P0-6）。
 */
export const useAuthMode = () => {
  const { data, isLoading } = useQuery({
    queryKey: ['authConfig'],
    queryFn: async () => {
      // AU4:支持从 URL query param ?tenant=xxx 指定 tenantId(P5+ 多租户场景)。
      // P4 缺省 '0'(无 query param 时,localStorage 也无标记)。
      const urlTenant = new URLSearchParams(window.location.search).get(
        'tenant',
      );
      if (urlTenant) {
        localStorage.setItem(BackendId, urlTenant);
      }
      const tenantId = localStorage.getItem(BackendId) || '0';
      const { data: res = {} } = await request.get(api.authConfig, {
        headers: { 'X-Backend-Id': tenantId },
      });
      return {
        authMode: (res?.data?.authMode as AuthMode) ?? 'intellect-community',
        postLoginPath: (res?.data?.postLoginPath as string | undefined) || '/',
        sso: (res?.data?.sso as ISsoLoginConfig | undefined) ?? {
          enabled: false,
          autoRedirect: false,
          defaultProvider: '',
        },
      };
    },
    staleTime: 5 * 60 * 1000, // 5 min
  });

  return {
    authMode: (data?.authMode ?? 'intellect-community') as AuthMode,
    postLoginPath: data?.postLoginPath || '/',
    sso: data?.sso ?? {
      enabled: false,
      autoRedirect: false,
      defaultProvider: '',
    },
    loading: isLoading,
  };
};
