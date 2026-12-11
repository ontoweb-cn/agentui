/**
 * 应用 Owner 自动登记 设置卡片（D37）。
 *
 * 放在「用户设置 → 知识库服务」页，与该页原有的 kb 连接设置并列：
 * 同属「本实例如何连 kb-app」。
 *
 * 关键交互约束：
 * - 开启开关前必须完成**两次**探测，且后端会现场重跑校验
 *   （可达 + 同源 + 两个 ownerUserId 不同）
 * - 服务凭证只写进程内存，保存成功后输入框清空，状态只显示「已配置/来源」
 */

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  getAppOwnerState,
  probeAppOwner,
  readAppOwnerErrorMessage,
  readAppOwnerStatus,
  saveAppOwner,
  setAppOwnerToken,
  type AppOwnerState,
  type ProbePair,
  type ProbeResult,
} from '@/ee/features/app-owner/api';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

interface ProbeSlot {
  pair: ProbePair;
  result: ProbeResult | null;
}

const emptySlot = (): ProbeSlot => ({
  pair: { agentId: '', memberId: '' },
  result: null,
});

export default function AppOwnerCard() {
  const { t } = useTranslation();
  const [state, setState] = useState<AppOwnerState | null>(null);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [baseUrl, setBaseUrl] = useState('');
  const [token, setToken] = useState('');
  const [enabled, setEnabled] = useState(false);

  const [slotA, setSlotA] = useState<ProbeSlot>(emptySlot);
  const [slotB, setSlotB] = useState<ProbeSlot>(emptySlot);

  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setForbidden(false);
    try {
      const data = await getAppOwnerState();
      setState(data);
      setBaseUrl(data.baseUrl);
      setEnabled(data.enabled);
      setToken('');
    } catch (error) {
      setState(null);
      if (readAppOwnerStatus(error) === 403) setForbidden(true);
      else
        setLoadError(
          readAppOwnerErrorMessage(error, t('setting.appOwner.loadFailed')),
        );
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  // 双探测是否满足「可开启」：两次都可达、都同源、且 ownerUserId 不同。
  const probesOk = useMemo(() => {
    const a = slotA.result;
    const b = slotB.result;
    if (!a || !b) return false;
    return (
      a.reachable &&
      b.reachable &&
      a.matchesCaller &&
      b.matchesCaller &&
      a.ownerUserId !== b.ownerUserId
    );
  }, [slotA.result, slotB.result]);

  const handleSaveBaseUrl = async () => {
    if (busy) return;
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      // 只保存地址：不传 enabled，服务端就不动开关（否则 enabled=true 会触发双探测强校验）。
      await saveAppOwner({ baseUrl: baseUrl.trim() });
      await load();
      setNotice(t('setting.appOwner.baseUrlSaved'));
    } catch (error) {
      setActionError(
        readAppOwnerErrorMessage(error, t('setting.appOwner.saveFailed')),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSaveToken = async (clear = false) => {
    if (busy) return;
    if (!clear && !token.trim()) return;
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      const data = await setAppOwnerToken(token.trim(), clear);
      setState((prev) =>
        prev
          ? {
              ...prev,
              tokenConfigured: data.tokenConfigured,
              tokenSource: data.tokenSource,
            }
          : prev,
      );
      setToken('');
      setNotice(data.warning ?? t('setting.appOwner.tokenSaved'));
    } catch (error) {
      setActionError(
        readAppOwnerErrorMessage(error, t('setting.appOwner.saveFailed')),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleProbe = async (slot: 'a' | 'b') => {
    if (busy) return;
    const current = slot === 'a' ? slotA : slotB;
    const setSlot = slot === 'a' ? setSlotA : setSlotB;
    if (!current.pair.agentId.trim() || !current.pair.memberId.trim()) {
      setActionError(t('setting.appOwner.probeRequired'));
      return;
    }
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      const result = await probeAppOwner({
        agentId: current.pair.agentId.trim(),
        memberId: current.pair.memberId.trim(),
      });
      setSlot({ ...current, result });
    } catch (error) {
      // 探测失败也保留空结果，避免用上一次的成功结果误开开关
      setSlot({ ...current, result: null });
      setActionError(
        readAppOwnerErrorMessage(error, t('setting.appOwner.probeFailed')),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEnabled = async () => {
    if (busy || !state) return;
    if (enabled && !probesOk) {
      setActionError(t('setting.appOwner.probesRequired'));
      return;
    }
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      const data = await saveAppOwner({
        baseUrl: baseUrl.trim(),
        enabled,
        ...(enabled ? { confirm: { a: slotA.pair, b: slotB.pair } } : {}),
      });
      setState((prev) => (prev ? { ...prev, enabled: data.enabled } : prev));
      setNotice(
        data.enabled
          ? t('setting.appOwner.enabledSaved')
          : t('setting.appOwner.disabledSaved'),
      );
    } catch (error) {
      setActionError(
        readAppOwnerErrorMessage(error, t('setting.appOwner.saveFailed')),
      );
    } finally {
      setBusy(false);
    }
  };

  const sourceLabel = (src: 'ui' | 'env' | 'none' | undefined) => {
    if (src === 'ui') return t('setting.appOwner.sourceUi');
    if (src === 'env') return t('setting.appOwner.sourceEnv');
    return t('setting.appOwner.sourceNone');
  };

  if (loading) {
    return (
      <div className="max-w-3xl" role="status" data-testid="app-owner-loading">
        {t('setting.appOwner.loading')}
      </div>
    );
  }

  if (forbidden) {
    return (
      <div
        role="alert"
        className="max-w-3xl rounded-md border border-state-error/30 bg-state-error/5 p-4 text-sm text-state-error"
        data-testid="app-owner-forbidden"
      >
        {t('setting.appOwner.forbidden')}
      </div>
    );
  }

  if (loadError) {
    return (
      <div
        role="alert"
        className="max-w-3xl space-y-3"
        data-testid="app-owner-load-error"
      >
        <p className="text-sm text-state-error">{loadError}</p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void load()}
        >
          {t('setting.appOwner.retry')}
        </Button>
      </div>
    );
  }

  if (!state) return null;

  return (
    <section className="max-w-3xl space-y-6" data-testid="app-owner-card">
      <header>
        <h3 className="text-lg font-medium text-text-primary">
          {t('setting.appOwner.title')}
        </h3>
        <p className="mt-1 text-sm text-text-secondary">
          {t('setting.appOwner.description')}
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-md border border-border-button bg-bg-card p-4 text-sm">
        <span data-testid="app-owner-base-status">
          {t('setting.appOwner.baseLabel')}：
          <span className="font-medium">
            {state.baseUrl || t('setting.appOwner.notSet')}
          </span>
          <span className="ml-1 text-text-secondary">
            （{sourceLabel(state.baseSource)}）
          </span>
        </span>
        <span data-testid="app-owner-token-status">
          {t('setting.appOwner.tokenLabel')}：
          <span className="font-medium">
            {state.tokenConfigured
              ? t('setting.appOwner.configured')
              : t('setting.appOwner.notConfigured')}
          </span>
          <span className="ml-1 text-text-secondary">
            （{sourceLabel(state.tokenSource)}）
          </span>
        </span>
        <span data-testid="app-owner-enabled-status">
          {t('setting.appOwner.switchLabel')}：
          <span
            className={
              enabled ? 'font-medium text-state-success' : 'font-medium'
            }
          >
            {enabled ? t('setting.appOwner.on') : t('setting.appOwner.off')}
          </span>
        </span>
      </div>

      {(actionError || notice) && (
        <div
          role={actionError ? 'alert' : 'status'}
          className={
            actionError
              ? 'rounded-md border border-state-error/30 bg-state-error/5 p-4 text-sm text-state-error'
              : 'rounded-md border border-state-success/30 bg-state-success/5 p-4 text-sm text-state-success'
          }
          data-testid="app-owner-message"
        >
          {actionError || notice}
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="app-owner-base-url">
          {t('setting.appOwner.baseUrl')}
        </Label>
        <div className="flex gap-2">
          <Input
            id="app-owner-base-url"
            type="url"
            value={baseUrl}
            placeholder="http://kb-app:9380"
            disabled={busy}
            onChange={(e) => {
              setBaseUrl(e.target.value);
              // 地址变了，之前的探测结果对新地址无效，必须清空（否则可能
              // 用旧结果去开新配置；服务端虽会重跑，界面也不该误导）。
              setSlotA(emptySlot());
              setSlotB(emptySlot());
            }}
            data-testid="app-owner-base-url-input"
          />
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void handleSaveBaseUrl()}
          >
            {t('setting.appOwner.save')}
          </Button>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="app-owner-token">{t('setting.appOwner.token')}</Label>
        <div className="flex gap-2">
          <Input
            id="app-owner-token"
            type="password"
            value={token}
            placeholder={
              state.tokenConfigured
                ? t('setting.appOwner.tokenSavedPlaceholder')
                : t('setting.appOwner.tokenPlaceholder')
            }
            disabled={busy}
            onChange={(e) => setToken(e.target.value)}
            data-testid="app-owner-token-input"
          />
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void handleSaveToken()}
          >
            {t('setting.appOwner.save')}
          </Button>
          {state.tokenSource === 'ui' && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => void handleSaveToken(true)}
            >
              {t('setting.appOwner.clearToken')}
            </Button>
          )}
        </div>
        <p className="text-xs text-text-secondary">
          {t('setting.appOwner.tokenHint')}
        </p>
      </div>

      <div className="space-y-3 rounded-md border border-border-button p-4">
        <div>
          <p className="font-medium text-text-primary">
            {t('setting.appOwner.probeTitle')}
          </p>
          <p className="mt-1 text-sm text-text-secondary">
            {t('setting.appOwner.probeHint')}
          </p>
        </div>

        {(['a', 'b'] as const).map((key) => {
          const slot = key === 'a' ? slotA : slotB;
          const setSlot = key === 'a' ? setSlotA : setSlotB;
          return (
            <div
              key={key}
              className="space-y-2"
              data-testid={`app-owner-probe-${key}`}
            >
              <div className="flex flex-wrap items-end gap-2">
                <div className="flex-1 space-y-1">
                  <Label htmlFor={`app-owner-${key}-agent`}>
                    {t('setting.appOwner.probeAgent', {
                      index: key.toUpperCase(),
                    })}
                  </Label>
                  <Input
                    id={`app-owner-${key}-agent`}
                    value={slot.pair.agentId}
                    disabled={busy}
                    onChange={(e) =>
                      setSlot({
                        ...slot,
                        pair: { ...slot.pair, agentId: e.target.value },
                        result: null,
                      })
                    }
                  />
                </div>
                <div className="flex-1 space-y-1">
                  <Label htmlFor={`app-owner-${key}-member`}>
                    {t('setting.appOwner.probeMember', {
                      index: key.toUpperCase(),
                    })}
                  </Label>
                  <Input
                    id={`app-owner-${key}-member`}
                    value={slot.pair.memberId}
                    disabled={busy}
                    onChange={(e) =>
                      setSlot({
                        ...slot,
                        pair: { ...slot.pair, memberId: e.target.value },
                        result: null,
                      })
                    }
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void handleProbe(key)}
                >
                  {t('setting.appOwner.probe')}
                </Button>
              </div>
              {slot.result && (
                <p
                  className={
                    slot.result.reachable && slot.result.matchesCaller
                      ? 'text-xs text-state-success'
                      : 'text-xs text-state-warning'
                  }
                  data-testid={`app-owner-probe-${key}-result`}
                >
                  {t('setting.appOwner.probeOwner')}:{' '}
                  {slot.result.ownerUserId || '-'} ·{' '}
                  {slot.result.matchesCaller
                    ? t('setting.appOwner.probeMatched')
                    : t('setting.appOwner.probeNotMatched')}
                </p>
              )}
            </div>
          );
        })}

        {slotA.result && slotB.result && !probesOk && (
          <p
            className="text-sm text-state-warning"
            data-testid="app-owner-probe-summary"
          >
            {t('setting.appOwner.probeSameOwnerWarning')}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={enabled}
            disabled={busy || (!enabled && !probesOk)}
            onChange={(e) => setEnabled(e.target.checked)}
            data-testid="app-owner-enabled-checkbox"
          />
          {t('setting.appOwner.enableLabel')}
        </label>
        {!probesOk && !enabled && (
          <p className="text-xs text-text-secondary">
            {t('setting.appOwner.enableDisabledHint')}
          </p>
        )}
        <Button
          type="button"
          disabled={busy}
          onClick={() => void handleSaveEnabled()}
          data-testid="app-owner-save-button"
        >
          {t('setting.appOwner.saveSettings')}
        </Button>
      </div>
    </section>
  );
}
