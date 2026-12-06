// unified-app-access §2.6:AgentUI「系统服务」配置页。
//
// 7 个下游服务(team / kb-app / rag / dsl / mem / aistack / aidevops)的启用开关
// 与调用参数(baseUrl / authMode / audience / timeoutMs / secretEnv)。
//
// - 普通用户只读:canWrite 由 BFF 按 admin/owner 解析,页面不渲染可写控件;
// - 密钥只展示「已配置/未配置」,永不回显明文(secretEnv 只是环境变量名);
// - 启用时展开参数表单,保存前做本地校验,服务端仍会二次校验。

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { LucideRefreshCw, LucideSave, LucideServer } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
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
  if (!draft.audience.trim()) return 'applications.services.error.audienceRequired';
  const timeout = Number(draft.timeoutMs);
  if (
    !Number.isInteger(timeout) ||
    timeout < 1000 ||
    timeout > 120000
  ) {
    return 'applications.services.error.timeoutInvalid';
  }
  const secretEnv = draft.secretEnv.trim();
  if (secretEnv && !/^[A-Z][A-Z0-9_]*$/.test(secretEnv)) {
    return 'applications.services.error.secretEnvInvalid';
  }
  return null;
}

function toPayload(draft: ServiceDraft): SystemServiceUpdatePayload {
  return {
    baseUrl: draft.baseUrl.trim(),
    authMode: draft.authMode,
    audience: draft.audience.trim(),
    timeoutMs: Number(draft.timeoutMs),
    secretEnv: draft.secretEnv.trim(),
  };
}

function healthBadgeVariant(
  status: SystemService['health']['status'],
): 'success' | 'destructive' | 'secondary' {
  if (status === 'healthy') return 'success';
  if (status === 'unhealthy') return 'destructive';
  return 'secondary';
}

export default function SystemServicesPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: fetchSystemServices,
    retry: false,
  });

  const readOnly = data ? !data.canWrite : true;

  const [drafts, setDrafts] = useState<Record<string, ServiceDraft>>({});
  const [editingId, setEditingId] = useState<SystemServiceId | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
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
      await updateSystemService(service.id, toPayload(draft));
      return enableSystemService(service.id);
    },
    onSuccess: (_service, { service, nextEnabled }) => {
      setError(service.id, null);
      if (!nextEnabled) setEditingId(null);
      queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
    onError: (err, { service }) => {
      setError(service.id, (err as Error).message);
    },
    retry: false,
  });

  const saveMutation = useMutation({
    mutationFn: async ({
      service,
      draft,
    }: {
      service: SystemService;
      draft: ServiceDraft;
    }) => {
      const invalid = validateDraft(draft);
      if (invalid) throw new Error(t(invalid));
      return updateSystemService(service.id, toPayload(draft));
    },
    onSuccess: (service) => {
      setError(service.id, null);
      setDrafts((prev) => ({ ...prev, [service.id]: toDraft(service) }));
      queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
    onError: (err, { service }) => {
      setError(service.id, (err as Error).message);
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
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 p-6">
        <p className="text-sm text-text-secondary" data-testid="system-services-loading">
          {t('applications.services.loading')}
        </p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 p-6">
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
      className="mx-auto flex w-full max-w-6xl flex-col gap-4 p-6"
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
                      <span>{t(`applications.services.items.${service.id}`)}</span>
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
                      {t(`applications.services.itemDescriptions.${service.id}`)}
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
                      testId={`system-service-summary-secret-${service.id}`}
                    />
                    <SummaryRow
                      label={t('applications.services.updatedAt')}
                      value={service.updatedAt || '—'}
                      testId={`system-service-summary-updated-at-${service.id}`}
                    />
                  </dl>

                  {cardError && (
                    <p
                      className="text-xs text-destructive"
                      role="alert"
                      data-testid={`system-service-error-${service.id}`}
                    >
                      {cardError}
                    </p>
                  )}

                  {showForm && (
                    <div
                      className="space-y-3 rounded-md border border-border-button p-3"
                      data-testid={`system-service-form-${service.id}`}
                    >
                      <div className="space-y-1.5">
                        <Label htmlFor={`system-service-base-url-${service.id}`}>
                          {t('applications.services.baseUrl')}
                        </Label>
                        <Input
                          id={`system-service-base-url-${service.id}`}
                          data-testid={`system-service-base-url-${service.id}`}
                          value={draft.baseUrl}
                          disabled={readOnly}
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
                          <Label htmlFor={`system-service-auth-mode-${service.id}`}>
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
                                  {t(
                                    `applications.services.authModes.${mode}`,
                                  )}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="space-y-1.5">
                          <Label htmlFor={`system-service-audience-${service.id}`}>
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
                          <Label htmlFor={`system-service-timeout-${service.id}`}>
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
                          <Label htmlFor={`system-service-secret-env-${service.id}`}>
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

function SummaryRow({
  label,
  value,
  testId,
}: {
  label: string;
  value: string;
  testId: string;
}) {
  return (
    <div className="flex min-w-0 items-baseline gap-2" data-testid={testId}>
      <dt className="shrink-0 text-text-secondary">{label}</dt>
      <dd className="min-w-0 truncate">{value}</dd>
    </div>
  );
}
