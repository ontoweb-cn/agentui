/**
 * uid 能力与会话门控（门户布局与开发专区「项目管理」共用）。
 *
 * - 能力门控：features['intellect-uid'] !== true 时不发起任何 uid 业务请求；
 * - 会话门控：/api/me 成功后才渲染子内容，me 交给调用方（经 Outlet context 下发，
 *   页面用 useMe() 读取）；后端仍是最终裁决；
 * - 任一业务请求 401（UNAUTHORIZED_EVENT）：重新校验会话；BFF 自身会话拒绝
 *   （UID_AUTH_REJECTED）显示「会话失效」并引导登录，上游 uid 401（断言验签失败等）
 *   显示「门户校验异常」并提供重试（会话可能仍有效，不引导重登）。
 */

import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Routes } from '@/constants/routes';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import {
  api,
  errorMessage,
  isApiError,
  isSessionRejectedError,
  UNAUTHORIZED_EVENT,
  type Me,
} from '@/services/uid/api';
import { ErrorState, ForbiddenState, LoadingState } from './state';

/** uid 域查询键工厂（useQuery 与 invalidateQueries 同源引用）。 */
export const UidKeys = {
  me: () => ['uid', 'me'] as const,
};

export function FeatureDisabledState() {
  const { t } = useTranslation();
  return (
    <div className="flex size-full flex-col items-center justify-center gap-2 p-8 text-center">
      <p className="text-base font-medium text-text-primary">
        {t('portal.scope.featureDisabledTitle')}
      </p>
      <p className="max-w-md text-sm text-text-secondary">
        {t('portal.scope.featureDisabledPrefix')}{' '}
        <code className="rounded-md bg-bg-secondary px-1">intellect-uid</code>
        {t('portal.scope.featureDisabledMiddle')}
        <code className="mx-1 rounded-md bg-bg-secondary px-1">
          INTELLECT_UID_ENABLED
        </code>
        {t('portal.scope.featureDisabledSuffix')}
      </p>
    </div>
  );
}

export function UidScope({ children }: { children: (me: Me) => ReactNode }) {
  const { t } = useTranslation();
  const { features, isLoading: featuresLoading } = useFeatureFlags();
  const enabled = features?.['intellect-uid'] === true;

  // /api/me 是否在途：用于识别「/api/me 自身 401」派发的未授权事件。
  const meInFlight = useRef(false);

  const meQuery = useQuery({
    queryKey: UidKeys.me(),
    queryFn: async () => {
      meInFlight.current = true;
      try {
        return (await api.me()).data;
      } finally {
        meInFlight.current = false;
      }
    },
    enabled,
    retry: false,
  });

  // 任一业务请求返回 401：重新校验会话，布局会切到“未登录/会话失效”状态。
  // /api/me 自身的 401 同样会派发该事件，此时不能重查：refetch 默认 cancelRefetch，
  // 缓存里有数据时会立刻取消在途请求并重发，形成「401 → 事件 → 重查 → 401」的无限循环。
  const refetchMe = meQuery.refetch;
  useEffect(() => {
    if (!enabled) return;
    const onUnauthorized = () => {
      if (!meInFlight.current) void refetchMe();
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, [enabled, refetchMe]);

  if (featuresLoading) {
    return <LoadingState label={t("portal.scope.loadingFeatures")} />;
  }

  if (!enabled) {
    return <FeatureDisabledState />;
  }

  if (meQuery.isLoading) {
    return <LoadingState label={t("portal.scope.loadingSession")} />;
  }

  if (meQuery.error) {
    const err = meQuery.error;
    if (isApiError(err) && err.status === 401) {
      // 401 分两种来源，文案必须区分，避免把门户校验异常误报成会话失效、诱导反复重登：
      // - BFF 自身会话拒绝（UID_AUTH_REJECTED：imt_token 缺失/失效）→ 确实需要重新登录；
      // - 其它 401（典型为上游 uid 验签失败：断言 kid 未同步/密钥轮换等）→ 门户校验异常，
      //   登录会话仍可能有效，重新登录无济于事，应重试或联系管理员。
      if (isSessionRejectedError(err)) {
        return (
          <div className="flex size-full flex-col items-center justify-center gap-3 p-8 text-center">
            <p className="text-base font-medium text-text-primary">
              {t('portal.scope.unauthorizedTitle')}
            </p>
            <p className="text-sm text-text-secondary">
              {t('portal.scope.unauthorizedDetail')}
            </p>
            <Button asLink to={Routes.Login}>
              {t('portal.scope.goLogin')}
            </Button>
          </div>
        );
      }
      return (
        <div className="flex size-full flex-col items-center justify-center gap-3 p-8 text-center">
          <p className="text-base font-medium text-text-primary">
            {t('portal.scope.portalCheckFailedTitle')}
          </p>
          <p className="text-sm text-text-secondary">
            {t('portal.scope.portalCheckFailedDetail')}
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void meQuery.refetch()}
          >
            {t('portal.scope.retry')}
          </Button>
        </div>
      );
    }
    if (isApiError(err) && err.status === 403) {
      // 门户工作台重构 R1：403 = uid 中无本账号的人员绑定（非管理权限问题）——
      // 门户对全部正式用户开放，403 只会是「未开通门户身份」。
      return (
        <ForbiddenState
          message={t('portal.notProvisioned.title')}
          detail={t('portal.notProvisioned.detail')}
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
    return <ErrorState message={t('portal.scope.sessionError')} />;
  }

  return <>{children(me)}</>;
}
