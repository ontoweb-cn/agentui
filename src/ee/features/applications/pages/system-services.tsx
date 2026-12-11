// unified-app-access §2.6:AgentUI「系统服务」配置页。
//
// 7 个下游服务(team / kb-app / rag / dsl / mem / aistack / aidevops)的启用开关
// 与调用参数(baseUrl / authMode / audience / timeoutMs / secretEnv)。
//
// - 普通用户只读:canWrite 由 BFF 按 admin/owner 解析,页面不渲染可写控件;
// - 密钥只展示「已配置/未配置」,永不回显明文(secretEnv 只是环境变量名);
// - 启用时展开参数表单,保存前做本地校验,服务端仍会二次校验。
//
// 配置中心 P0+P1(方案 §8/§15.1,评审 R3/R5/R6 落地):
// - 每卡新增「运行时状态」段:依赖清单 + 缺失影响提示。后端 runtimeDeps 仅
//   管理员可见(canWrite);普通成员只显示粗粒度提示(部署姿态不暴露);
// - 来源徽章(valueSource):部署环境 / 本页配置 / 默认值,显式 env 置灰;
// - aistack 卡新增「服务密钥」输入:写入 token-vault,只写不回显,保存即时
//   生效无需重启;探测门失败(422)提供「仍要保存(force)」显式旁路;
// - 保存携带 revision 乐观锁,冲突(409)提示重新加载。

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LucideCircleAlert,
  LucideCircleCheck,
  LucideKeyRound,
  LucideRefreshCw,
  LucideSave,
  LucideServer,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { FeaturesQueryKey, useFeatureFlags } from '@/hooks/use-feature-flags';
import { useQueryClient as useRQClient } from '@tanstack/react-query';

import {
  SYSTEM_SERVICE_AUTH_MODES,
  checkSystemService,
  disableSystemService,
  enableSystemService,
  fetchSystemServices,
  getSystemServicesAdminToken,
  setSystemServicesAdminToken,
  updateSystemService,
  type SystemService,
  type SystemServiceAuthMode,
  type SystemServiceId,
  type SystemServiceRuntimeDep,
  type SystemServiceUpdatePayload,
} from '@/services/system-services';

const QUERY_KEY = ['applications/system-services'] as const;

interface ServiceDraft {
  baseUrl: string;
  authMode: SystemServiceAuthMode;
  audience: string;
  timeoutMs: string;
  secretEnv: string;
}

function toDraft(service: SystemService): ServiceDraft {
  return {
    baseUrl: service.baseUrl,
    authMode: service.authMode,
    audience: service.audience,
    timeoutMs: String(service.timeoutMs),
    secretEnv: service.secretEnv,
  };
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/** 返回错误词条 key(无错误时 null);服务端仍会二次校验。 */
function validateDraft(draft: ServiceDraft): string | null {
  const baseUrl = draft.baseUrl.trim();
  if (!baseUrl) return 'applications.services.error.baseUrlRequired';
  if (!isHttpUrl(baseUrl)) return 'applications.services.error.invalidUrl';
  if (!draft.audience.trim())
    return 'applications.services.error.audienceRequired';
  const timeout = Number(draft.timeoutMs);
  if (!Number.isInteger(timeout) || timeout < 1000 || timeout > 120000) {
    return 'applications.services.error.timeoutInvalid';
  }
  const secretEnv = draft.secretEnv.trim();
  if (secretEnv && !/^[A-Z][A-Z0-9_]*$/.test(secretEnv)) {
    return 'applications.services.error.secretEnvInvalid';
  }
  return null;
}

function toPayload(
  draft: ServiceDraft,
  service: SystemService,
  options: {
    secretValue?: string;
    runtimeParams?: Record<string, string>;
    force?: boolean;
  },
): SystemServiceUpdatePayload {
  return {
    baseUrl: draft.baseUrl.trim(),
    authMode: draft.authMode,
    audience: draft.audience.trim(),
    timeoutMs: Number(draft.timeoutMs),
    secretEnv: draft.secretEnv.trim(),
    revision: service.revision,
    ...(options.secretValue !== undefined
      ? { secretValue: options.secretValue }
      : {}),
    ...(options.runtimeParams ? { runtimeParams: options.runtimeParams } : {}),
    ...(options.force ? { force: true } : {}),
  };
}

function healthBadgeVariant(
  status: SystemService['health']['status'],
): 'success' | 'destructive' | 'secondary' {
  if (status === 'healthy') return 'success';
  if (status === 'unhealthy') return 'destructive';
  return 'secondary';
}

/**
 * P0 静态依赖映射(后端 runtimeDeps 未覆盖的服务兜底)。
 * 只展示前端可证事实(注册表字段 + features 旗标);部署侧专属项(如 exchange
 * 密钥)以 features 联动旗标近似,详情指引联系管理员。漂移跟踪见调研笔记 §7。
 */
function staticRuntimeDeps(
  service: SystemService,
  features?: Record<string, boolean>,
): SystemServiceRuntimeDep[] {
  const deps: SystemServiceRuntimeDep[] = [
    {
      key: service.baseUrl ? 'baseUrl' : '',
      configured: Boolean(service.baseUrl),
      impactKey: service.baseUrl ? undefined : 'baseUrlMissing',
    },
  ];
  if (service.id === 'kb-app') {
    deps.push({
      key: 'intellect-uid',
      configured: features?.['intellect-uid'] === true,
      impactKey: 'uidMissing',
    });
  }
  return deps.filter((dep) => dep.key !== '');
}

export default function SystemServicesPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { features } = useFeatureFlags();
  // 保存/启用成功后 features 已被 BFF 失效,这里联动重取(评审 R6 前端配套)。
  const featuresClient = useRQClient();

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: fetchSystemServices,
    retry: false,
  });

  const readOnly = data ? !data.canWrite : true;

  const [drafts, setDrafts] = useState<Record<string, ServiceDraft>>({});
  // 密钥值草稿(只写不回显):dirty 才随保存提交。
  const [secretDrafts, setSecretDrafts] = useState<Record<string, string>>({});
  const [editingId, setEditingId] = useState<SystemServiceId | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // 探测门失败(422):记录服务 id,展示「仍要保存(force)」入口。
  const [probeBlocked, setProbeBlocked] = useState<Record<string, boolean>>({});
  // 社区版管理员令牌:仅当前会话,显式输入/锁定清除。
  const [adminToken, setAdminToken] = useState(getSystemServicesAdminToken);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  const handleUnlock = async () => {
    setUnlocking(true);
    setUnlockError(null);
    setSystemServicesAdminToken(adminToken.trim());
    const result = await refetch();
    if (!result.data?.canWrite) {
      setSystemServicesAdminToken('');
      setUnlockError(t('applications.services.adminTokenInvalid'));
    }
    setUnlocking(false);
  };

  const handleLock = () => {
    setSystemServicesAdminToken('');
    setAdminToken('');
    setUnlockError(null);
    void refetch();
  };

  // 首次/刷新拿到配置后初始化草稿(不覆盖用户正在编辑的值)
  useEffect(() => {
    if (!data) return;
    setDrafts((prev) => {
      const next = { ...prev };
      for (const service of data.services) {
        if (!next[service.id]) next[service.id] = toDraft(service);
      }
      return next;
    });
  }, [data]);

  const setError = (id: string, message: string | null) =>
    setErrors((prev) => {
      const next = { ...prev };
      if (message) next[id] = message;
      else delete next[id];
      return next;
    });

  const updateDraft = (id: SystemServiceId, patch: Partial<ServiceDraft>) =>
    setDrafts((prev) => ({
      ...prev,
      [id]: { ...prev[id], ...patch },
    }));

  /** 构造保存载荷;配置中心 P1:携带 revision/secretValue/force。
   * 密钥草稿一旦被编辑过(含清空为空串)就必须提交——空串=清除,服务端语义。 */
  const buildPayload = (
    service: SystemService,
    draft: ServiceDraft,
    options: { force?: boolean } = {},
  ): SystemServiceUpdatePayload => {
    const secretDraft = secretDrafts[service.id];
    const isAistack = service.id === 'aistack';
    return toPayload(draft, service, {
      ...(isAistack && secretDraft !== undefined
        ? { secretValue: secretDraft }
        : {}),
      // 保存非空密钥时随流开启能力总闸(env 显式时解析层自动忽略 UI 值)。
      ...(isAistack && secretDraft
        ? { runtimeParams: { enabled: 'true' } }
        : {}),
      force: options.force,
    });
  };

  const handleMutationError = (
    err: Error,
    service: SystemService,
    draft: ServiceDraft,
  ) => {
    const status = (err as { status?: number }).status;
    if (status === 422) {
      // 探测门失败:不落盘;展示详情 + force 入口(评审 R1/D9)。
      setProbeBlocked((prev) => ({ ...prev, [service.id]: true }));
      setError(service.id, err.message);
      return;
    }
    setProbeBlocked((prev) => {
      const next = { ...prev };
      delete next[service.id];
      return next;
    });
    if (status === 409) {
      // 并发冲突:展示服务端文案并刷新拿最新 revision。
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    }
    setError(service.id, err.message);
    void draft;
  };

  const toggleMutation = useMutation({
    mutationFn: async ({
      service,
      nextEnabled,
    }: {
      service: SystemService;
      nextEnabled: boolean;
    }) => {
      if (!nextEnabled) return disableSystemService(service.id);
      const draft = drafts[service.id] ?? toDraft(service);
      const invalid = validateDraft(draft);
      if (invalid) throw new Error(t(invalid));
      // 启用前先把表单里的最新参数落盘,保证「启用即生效」
      await updateSystemService(
        service.id,
        buildPayload(service, draft, {
          force: probeBlocked[service.id] === true,
        }),
      );
      return enableSystemService(service.id, probeBlocked[service.id] === true);
    },
    onSuccess: (_service, { service, nextEnabled }) => {
      setError(service.id, null);
      setProbeBlocked((prev) => {
        const next = { ...prev };
        delete next[service.id];
        return next;
      });
      if (!nextEnabled) setEditingId(null);
      queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      void featuresClient.invalidateQueries({ queryKey: [FeaturesQueryKey] });
    },
    onError: (err, { service }) => {
      const draft = drafts[service.id] ?? toDraft(service);
      handleMutationError(err as Error, service, draft);
    },
    retry: false,
  });

  const saveMutation = useMutation({
    mutationFn: async ({
      service,
      draft,
      force,
    }: {
      service: SystemService;
      draft: ServiceDraft;
      force?: boolean;
    }) => {
      const invalid = validateDraft(draft);
      if (invalid) throw new Error(t(invalid));
      return updateSystemService(
        service.id,
        buildPayload(service, draft, { force }),
      );
    },
    onSuccess: (service) => {
      setError(service.id, null);
      setProbeBlocked((prev) => {
        const next = { ...prev };
        delete next[service.id];
        return next;
      });
      setDrafts((prev) => ({ ...prev, [service.id]: toDraft(service) }));
      setSecretDrafts((prev) => {
        const next = { ...prev };
        delete next[service.id];
        return next;
      });
      queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      void featuresClient.invalidateQueries({ queryKey: [FeaturesQueryKey] });
    },
    onError: (err, { service, draft }) => {
      handleMutationError(err as Error, service, draft);
    },
    retry: false,
  });

  const checkMutation = useMutation({
    mutationFn: (id: SystemServiceId) => checkSystemService(id),
    onSuccess: (_health, id) => {
      setError(id, null);
      queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
    onError: (err, id) => {
      setError(id, (err as Error).message);
    },
    retry: false,
  });

  const pendingIds = useMemo(() => {
    const ids = new Set<string>();
    if (toggleMutation.isPending) {
      const variables = toggleMutation.variables as
        | { service: SystemService }
        | undefined;
      if (variables?.service) ids.add(variables.service.id);
    }
    if (checkMutation.isPending && checkMutation.variables) {
      ids.add(checkMutation.variables);
    }
    return ids;
  }, [
    toggleMutation.isPending,
    toggleMutation.variables,
    checkMutation.isPending,
    checkMutation.variables,
  ]);

  if (isLoading) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
        <p
          className="text-sm text-text-secondary"
          data-testid="system-services-loading"
        >
          {t('applications.services.loading')}
        </p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-3">
        <p className="text-sm text-destructive" role="alert">
          {(error as Error)?.message || t('applications.services.loadFailed')}
        </p>
        <div>
          <Button variant="outline" onClick={() => refetch()}>
            {t('applications.services.retry')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="mx-auto flex w-full max-w-6xl flex-col gap-4"
      data-testid="system-services-page"
    >
      <div className="flex flex-col gap-1">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-medium">
            {t('applications.services.title')}
          </h1>
          <Button
            variant="transparent"
            size="icon-sm"
            className="border-0 text-text-secondary"
            aria-label={t('applications.services.refresh')}
            disabled={isFetching}
            onClick={() => refetch()}
          >
            <LucideRefreshCw className="size-4" />
          </Button>
        </div>
        <p className="text-sm text-text-secondary">
          {t('applications.services.subtitle')}
        </p>
        {readOnly && (
          <p
            className="text-xs text-state-warning"
            data-testid="system-services-readonly"
          >
            {data.role === null
              ? t('applications.services.communityReadOnly')
              : t('applications.services.readOnly')}
          </p>
        )}
        {readOnly && data.role === null && (
          <div
            className="flex flex-wrap items-end gap-2"
            data-testid="system-services-admin-token"
          >
            <div className="flex flex-col gap-1">
              <Label htmlFor="system-services-admin-token-input">
                {t('applications.services.adminTokenLabel')}
              </Label>
              <Input
                id="system-services-admin-token-input"
                type="password"
                autoComplete="off"
                className="w-64"
                value={adminToken}
                onChange={(event) => setAdminToken(event.target.value)}
              />
            </div>
            <Button
              variant="outline"
              disabled={unlocking || !adminToken.trim()}
              onClick={() => void handleUnlock()}
            >
              {t('applications.services.adminTokenUnlock')}
            </Button>
            {unlockError && (
              <p className="text-xs text-destructive" role="alert">
                {unlockError}
              </p>
            )}
          </div>
        )}
        {!readOnly && data.role === null && (
          <div>
            <Button
              variant="outline"
              size="sm"
              onClick={handleLock}
              data-testid="system-services-admin-lock"
            >
              {t('applications.services.adminTokenLock')}
            </Button>
          </div>
        )}
      </div>

      <ul className="flex flex-col gap-3">
        {data.services.map((service) => {
          const draft = drafts[service.id] ?? toDraft(service);
          const showForm = service.enabled || editingId === service.id;
          const busy = pendingIds.has(service.id);
          const cardError = errors[service.id];
          const canProbeRetry = probeBlocked[service.id] === true;
          // 运行时状态:后端明细优先(仅管理员有),否则静态映射兜底;普通成员粗粒度。
          const runtimeDeps =
            service.runtimeDeps ??
            staticRuntimeDeps(
              service,
              features as Record<string, boolean> | undefined,
            );
          const hasBlockingDep = runtimeDeps.some((dep) => !dep.configured);
          const valueSource = service.valueSource ?? {};

          return (
            <li key={service.id}>
              <Card
                className="!shadow-none"
                data-testid={`system-service-card-${service.id}`}
              >
                <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
                  <div className="min-w-0 space-y-1">
                    <CardTitle className="flex items-center gap-2 text-base">
                      <LucideServer
                        className="size-4 shrink-0 text-text-secondary"
                        aria-hidden
                      />
                      <span>
                        {t(`applications.services.items.${service.id}`)}
                      </span>
                    </CardTitle>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant={service.enabled ? 'success' : 'secondary'}
                        className="text-xs"
                        data-testid={`system-service-status-${service.id}`}
                      >
                        {service.enabled
                          ? t('applications.services.enabled')
                          : t('applications.services.disabled')}
                      </Badge>
                      {service.enabled && (
                        <Badge
                          variant={healthBadgeVariant(service.health.status)}
                          className="text-xs"
                          data-testid={`system-service-health-${service.id}`}
                        >
                          {t(
                            `applications.services.health.${service.health.status}`,
                          )}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-text-secondary">
                      {t(
                        `applications.services.itemDescriptions.${service.id}`,
                      )}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      variant="transparent"
                      size="icon-sm"
                      className="border-0 text-text-secondary"
                      aria-label={t('applications.services.check')}
                      data-testid={`system-service-check-${service.id}`}
                      disabled={busy || readOnly || !service.enabled}
                      onClick={() => checkMutation.mutate(service.id)}
                    >
                      <LucideRefreshCw className="size-3.5" />
                    </Button>
                    <Switch
                      aria-label={t('applications.services.toggle')}
                      data-testid={`system-service-switch-${service.id}`}
                      checked={service.enabled}
                      disabled={readOnly || busy}
                      onCheckedChange={(checked) => {
                        if (readOnly) return;
                        setError(service.id, null);
                        setEditingId(checked ? service.id : null);
                        if (checked) {
                          const invalid = validateDraft(draft);
                          if (invalid) {
                            setError(service.id, t(invalid));
                            return;
                          }
                        }
                        toggleMutation.mutate({
                          service,
                          nextEnabled: checked,
                        });
                      }}
                    />
                  </div>
                </CardHeader>

                <CardContent className="space-y-3">
                  <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
                    <SummaryRow
                      label={t('applications.services.baseUrl')}
                      value={service.baseUrl || '—'}
                      badge={sourceBadgeLabel(valueSource.AISTACK_BASE_URL, t)}
                      testId={`system-service-summary-base-url-${service.id}`}
                    />
                    <SummaryRow
                      label={t('applications.services.authMode')}
                      value={t(
                        `applications.services.authModes.${service.authMode}`,
                      )}
                      testId={`system-service-summary-auth-mode-${service.id}`}
                    />
                    <SummaryRow
                      label={t('applications.services.audience')}
                      value={service.audience || '—'}
                      testId={`system-service-summary-audience-${service.id}`}
                    />
                    <SummaryRow
                      label={t('applications.services.secret')}
                      value={
                        service.secretConfigured
                          ? t('applications.services.secretConfigured')
                          : t('applications.services.secretNotConfigured')
                      }
                      badge={sourceBadgeLabel(valueSource.AISTACK_API_KEY, t)}
                      testId={`system-service-summary-secret-${service.id}`}
                    />
                    <SummaryRow
                      label={t('applications.services.updatedAt')}
                      value={service.updatedAt || '—'}
                      testId={`system-service-summary-updated-at-${service.id}`}
                    />
                  </dl>

                  {/* 运行时状态段(配置中心 P0):管理员看明细,普通成员粗粒度。 */}
                  <div
                    className="rounded-md border border-border-button p-3"
                    data-testid={`system-service-runtime-status-${service.id}`}
                  >
                    <p className="text-xs font-medium text-text-secondary">
                      {t('applications.services.runtimeStatus.title')}
                    </p>
                    {!readOnly ? (
                      runtimeDeps.length > 0 ? (
                        <ul className="mt-1.5 flex flex-col gap-1">
                          {runtimeDeps.map((dep) => (
                            <li
                              key={dep.key}
                              className="flex items-start gap-1.5 text-xs"
                              data-testid={`system-service-dep-${service.id}-${dep.key}`}
                            >
                              {dep.configured ? (
                                <LucideCircleCheck
                                  className="mt-0.5 size-3.5 shrink-0 text-state-success"
                                  aria-hidden
                                />
                              ) : (
                                <LucideCircleAlert
                                  className="mt-0.5 size-3.5 shrink-0 text-state-warning"
                                  aria-hidden
                                />
                              )}
                              <span className="min-w-0">
                                <span className="font-mono">{dep.key}</span>
                                {dep.source && (
                                  <Badge
                                    variant="secondary"
                                    className="ms-1.5 text-xs"
                                  >
                                    {t(
                                      `applications.services.sourceBadge.${dep.source}`,
                                    )}
                                  </Badge>
                                )}
                                {!dep.configured && dep.impactKey && (
                                  <span className="ms-1 text-text-secondary">
                                    {t(
                                      `applications.services.impact.${dep.impactKey}`,
                                    )}
                                  </span>
                                )}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : null
                    ) : (
                      <p className="mt-1 text-xs text-text-secondary">
                        {hasBlockingDep
                          ? t(
                              'applications.services.runtimeStatus.coarseMember',
                            )
                          : t('applications.services.runtimeStatus.memberOk')}
                      </p>
                    )}
                  </div>

                  {cardError && (
                    <p
                      className="text-xs text-destructive"
                      role="alert"
                      data-testid={`system-service-error-${service.id}`}
                    >
                      {cardError}
                    </p>
                  )}

                  {canProbeRetry && (
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        data-testid={`system-service-force-save-${service.id}`}
                        onClick={() =>
                          saveMutation.mutate({ service, draft, force: true })
                        }
                      >
                        {t('applications.services.forceSave')}
                      </Button>
                    </div>
                  )}

                  {showForm && (
                    <div
                      className="space-y-3 rounded-md border border-border-button p-3"
                      data-testid={`system-service-form-${service.id}`}
                    >
                      <div className="space-y-1.5">
                        <Label
                          htmlFor={`system-service-base-url-${service.id}`}
                        >
                          {t('applications.services.baseUrl')}
                        </Label>
                        <Input
                          id={`system-service-base-url-${service.id}`}
                          data-testid={`system-service-base-url-${service.id}`}
                          value={draft.baseUrl}
                          disabled={
                            readOnly || valueSource.AISTACK_BASE_URL === 'env'
                          }
                          placeholder="https://service.example.com"
                          onChange={(e) =>
                            updateDraft(service.id, {
                              baseUrl: e.target.value,
                            })
                          }
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label
                            htmlFor={`system-service-auth-mode-${service.id}`}
                          >
                            {t('applications.services.authMode')}
                          </Label>
                          <Select
                            value={draft.authMode}
                            disabled={readOnly}
                            onValueChange={(value) =>
                              updateDraft(service.id, {
                                authMode: value as SystemServiceAuthMode,
                              })
                            }
                          >
                            <SelectTrigger
                              id={`system-service-auth-mode-${service.id}`}
                              data-testid={`system-service-auth-mode-${service.id}`}
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {SYSTEM_SERVICE_AUTH_MODES.map((mode) => (
                                <SelectItem key={mode} value={mode}>
                                  {t(`applications.services.authModes.${mode}`)}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1.5">
                          <Label
                            htmlFor={`system-service-audience-${service.id}`}
                          >
                            {t('applications.services.audience')}
                          </Label>
                          <Input
                            id={`system-service-audience-${service.id}`}
                            data-testid={`system-service-audience-${service.id}`}
                            value={draft.audience}
                            disabled={readOnly}
                            placeholder="team"
                            onChange={(e) =>
                              updateDraft(service.id, {
                                audience: e.target.value,
                              })
                            }
                          />
                        </div>

                        <div className="space-y-1.5">
                          <Label
                            htmlFor={`system-service-timeout-${service.id}`}
                          >
                            {t('applications.services.timeout')}
                          </Label>
                          <Input
                            id={`system-service-timeout-${service.id}`}
                            data-testid={`system-service-timeout-${service.id}`}
                            type="number"
                            min={1000}
                            max={120000}
                            value={draft.timeoutMs}
                            disabled={readOnly}
                            onChange={(e) =>
                              updateDraft(service.id, {
                                timeoutMs: e.target.value,
                              })
                            }
                          />
                        </div>

                        <div className="space-y-1.5">
                          <Label
                            htmlFor={`system-service-secret-env-${service.id}`}
                          >
                            {t('applications.services.secretEnv')}
                          </Label>
                          <Input
                            id={`system-service-secret-env-${service.id}`}
                            data-testid={`system-service-secret-env-${service.id}`}
                            value={draft.secretEnv}
                            disabled={readOnly}
                            placeholder="TEAM_SERVICE_TOKEN"
                            onChange={(e) =>
                              updateDraft(service.id, {
                                secretEnv: e.target.value,
                              })
                            }
                          />
                          <p className="text-xs text-text-secondary">
                            {t('applications.services.secretEnvHint')}
                          </p>
                        </div>
                      </div>

                      {/* 服务密钥(配置中心 P1):仅 aistack;只写不回显,写入 vault。 */}
                      {service.id === 'aistack' && (
                        <div className="space-y-1.5">
                          <Label
                            htmlFor={`system-service-secret-value-${service.id}`}
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <LucideKeyRound
                                className="size-3.5"
                                aria-hidden
                              />
                              {t('applications.services.secretValue')}
                            </span>
                          </Label>
                          <div className="flex items-center gap-2">
                            <Input
                              id={`system-service-secret-value-${service.id}`}
                              data-testid={`system-service-secret-value-${service.id}`}
                              type="password"
                              autoComplete="off"
                              disabled={
                                readOnly ||
                                valueSource.AISTACK_API_KEY === 'env'
                              }
                              placeholder="sk-…"
                              value={secretDrafts[service.id] ?? ''}
                              onChange={(e) =>
                                setSecretDrafts((prev) => ({
                                  ...prev,
                                  [service.id]: e.target.value,
                                }))
                              }
                            />
                            {service.secretConfigured && !readOnly && (
                              <Button
                                variant="outline"
                                data-testid={`system-service-secret-clear-${service.id}`}
                                onClick={() => {
                                  // 清除=显式提交空串(服务端语义:secretValue:'')
                                  // → 免探测门(能力递减方向),保存即失效。
                                  setSecretDrafts((prev) => ({
                                    ...prev,
                                    [service.id]: '',
                                  }));
                                  saveMutation.mutate({ service, draft });
                                }}
                              >
                                {t('applications.services.secretClear')}
                              </Button>
                            )}
                          </div>
                          <p className="text-xs text-text-secondary">
                            {t('applications.services.secretValueHint')}
                          </p>
                        </div>
                      )}

                      {!readOnly && (
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            variant="outline"
                            data-testid={`system-service-cancel-${service.id}`}
                            onClick={() => {
                              setDrafts((prev) => ({
                                ...prev,
                                [service.id]: toDraft(service),
                              }));
                              setSecretDrafts((prev) => {
                                const next = { ...prev };
                                delete next[service.id];
                                return next;
                              });
                              setError(service.id, null);
                              setEditingId(null);
                            }}
                          >
                            {t('applications.services.cancel')}
                          </Button>
                          <Button
                            data-testid={`system-service-save-${service.id}`}
                            disabled={saveMutation.isPending}
                            onClick={() =>
                              saveMutation.mutate({ service, draft })
                            }
                          >
                            <LucideSave className="me-1 size-4" />
                            {t('applications.services.save')}
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function sourceBadgeLabel(
  source: 'env' | 'ui' | 'default' | undefined,
  t: (key: string) => string,
): string | undefined {
  if (!source) return undefined;
  return t(`applications.services.sourceBadge.${source}`);
}

function SummaryRow({
  label,
  value,
  badge,
  testId,
}: {
  label: string;
  value: string;
  badge?: string;
  testId: string;
}) {
  return (
    <div className="flex min-w-0 items-baseline gap-2" data-testid={testId}>
      <dt className="shrink-0 text-text-secondary">{label}</dt>
      <dd className="flex min-w-0 items-center gap-1.5">
        <span className="truncate">{value}</span>
        {badge && (
          <Badge variant="secondary" className="shrink-0 text-xs">
            {badge}
          </Badge>
        )}
      </dd>
    </div>
  );
}
