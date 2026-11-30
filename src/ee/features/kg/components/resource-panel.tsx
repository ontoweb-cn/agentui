import { LucideLoader2, LucideRefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';

import { KgApiError } from '../api/client';

interface LoadState {
  loading: boolean;
  error: Error | null;
  data: unknown;
}

interface KgResourcePanelProps {
  /** 面板标题 i18n key */
  titleKey: string;
  /** 数据加载器（如 `getServiceStatus`），由页面注入以便复用同一 API 客户端 */
  load: (signal: AbortSignal) => Promise<unknown>;
  testId: string;
}

function isUnavailable(error: Error | null): boolean {
  return error instanceof KgApiError && error.code === 'KG_UNAVAILABLE';
}

/**
 * ONTOWEB 只读资源面板（P2 页面迁移）。
 *
 * 迁移自 web-plugin 的 ResourcePage：loading / 失败重试 / 原始 JSON 展示，
 * 额外区分「后端暂不可用（503 KG_UNAVAILABLE）」的降级提示（方案 §3.3）。
 * 不展示后端地址与凭据。
 */
export function KgResourcePanel({
  titleKey,
  load,
  testId,
}: KgResourcePanelProps) {
  const { t } = useTranslation();
  const [state, setState] = useState<LoadState>({
    loading: true,
    error: null,
    data: null,
  });
  const abortRef = useRef<AbortController | null>(null);

  const fetchData = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setState({ loading: true, error: null, data: null });
    try {
      const data = await load(controller.signal);
      if (!controller.signal.aborted) {
        setState({ loading: false, error: null, data });
      }
    } catch (error) {
      if (controller.signal.aborted) {
        return;
      }
      setState({ loading: false, error: error as Error, data: null });
    }
  }, [load]);

  useEffect(() => {
    void fetchData();
    return () => abortRef.current?.abort();
  }, [fetchData]);

  return (
    <section
      className="rounded-lg border border-border bg-card p-6"
      data-testid={testId}
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-medium text-foreground">{t(titleKey)}</h2>
        {!state.loading && !state.error ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void fetchData()}
            aria-label={t('kg.resource.retry')}
          >
            <LucideRefreshCw className="size-4" />
          </Button>
        ) : null}
      </div>

      {state.loading ? (
        <div
          className="mt-3 flex items-center gap-2 text-sm text-muted-foreground"
          data-testid={`${testId}-loading`}
        >
          <LucideLoader2 className="size-4 animate-spin" />
          {t('kg.resource.loading')}
        </div>
      ) : null}

      {state.error ? (
        <div className="mt-3 space-y-2" data-testid={`${testId}-error`}>
          <p className="text-sm text-muted-foreground">
            {isUnavailable(state.error)
              ? t('kg.degraded.description')
              : `${t('kg.resource.error')}: ${state.error.message}`}
          </p>
          <Button variant="outline" size="sm" onClick={() => void fetchData()}>
            {t('kg.resource.retry')}
          </Button>
        </div>
      ) : null}

      {!state.loading && !state.error ? (
        state.data === null || state.data === undefined ? (
          <p className="mt-3 text-sm text-muted-foreground">
            {t('kg.resource.empty')}
          </p>
        ) : (
          <pre
            className="mt-3 max-h-80 overflow-auto rounded-md bg-muted/40 p-3 text-xs text-foreground"
            data-testid={`${testId}-pre`}
          >
            {JSON.stringify(state.data, null, 2)}
          </pre>
        )
      ) : null}
    </section>
  );
}
