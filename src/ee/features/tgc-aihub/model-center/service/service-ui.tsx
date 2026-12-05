import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SearchInput } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import {
  LucideChevronLeft,
  LucideChevronRight,
  LucideLockKeyhole,
  LucideRefreshCw,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { ModelCenterSectionState } from '../components/section-state';
import { ServiceApiError } from '../service-api/client';

export function ServiceToolbar({
  search,
  onSearchChange,
  searchPlaceholder,
  isFetching,
  onRefresh,
  children,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder: string;
  isFetching: boolean;
  onRefresh: () => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-3 border-b border-border-button pb-4">
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder={searchPlaceholder}
          className="w-full sm:w-64"
        />
        {children}
        <div className="ms-auto flex items-center gap-2">
          <Badge
            variant="outline"
            className="gap-1 border-state-warning/30 bg-state-warning/5 text-state-warning"
          >
            <LucideLockKeyhole className="size-3" />
            {t('tgcAihub.modelCenter.service.readOnly')}
          </Badge>
          <Button
            variant="outline"
            size="sm"
            onClick={onRefresh}
            disabled={isFetching}
          >
            <LucideRefreshCw
              className={cn('size-4', isFetching && 'animate-spin')}
            />
            {t('tgcAihub.modelCenter.common.refresh')}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function ServiceReadOnlyNotice() {
  const { t } = useTranslation();
  return (
    <div className="rounded-lg border border-state-warning/30 bg-state-warning/5 px-3 py-2 text-sm text-state-warning">
      {t('tgcAihub.modelCenter.service.readOnlyDescription')}
    </div>
  );
}

export function ServiceStateBadge({
  state,
  healthy,
}: {
  state: string;
  healthy?: boolean | null;
}) {
  const { t } = useTranslation();
  const normalized = state.trim().toLowerCase();
  const resolved =
    healthy === false
      ? 'unhealthy'
      : healthy === true && ['running', 'ready', 'active'].includes(normalized)
        ? 'healthy'
        : normalized;
  const tone = [
    'ready',
    'running',
    'active',
    'healthy',
    'enabled',
    'succeeded',
  ].includes(resolved)
    ? 'border-state-success/30 bg-state-success/10 text-state-success'
    : ['failed', 'error', 'unhealthy', 'unavailable', 'disabled'].includes(
          resolved,
        )
      ? 'border-state-error/30 bg-state-error/10 text-state-error'
      : [
            'pending',
            'provisioning',
            'starting',
            'building',
            'not_ready',
          ].includes(resolved)
        ? 'border-state-warning/30 bg-state-warning/10 text-state-warning'
        : 'border-border-button bg-bg-card text-text-secondary';

  return (
    <Badge
      variant="outline"
      className={cn('whitespace-nowrap px-2 py-0.5', tone)}
    >
      {t(`tgcAihub.modelCenter.service.states.${resolved}`, {
        defaultValue: state || 'unknown',
      })}
    </Badge>
  );
}

export function ServicePageState({
  isLoading,
  isError,
  error,
  isEmpty,
  emptyTitle,
  emptyDescription,
  onRetry,
  children,
}: {
  isLoading: boolean;
  isError: boolean;
  error?: unknown;
  isEmpty: boolean;
  emptyTitle: string;
  emptyDescription: string;
  onRetry: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();

  if (isLoading) {
    return (
      <ModelCenterSectionState
        kind="loading"
        title={t('tgcAihub.modelCenter.common.loading')}
      />
    );
  }

  if (isError) {
    const status = error instanceof ServiceApiError ? error.status : undefined;
    return (
      <ModelCenterSectionState
        kind={status === 403 ? 'restricted' : 'error'}
        title={t(
          status === 403
            ? 'tgcAihub.modelCenter.service.errors.forbidden'
            : status === 404
              ? 'tgcAihub.modelCenter.service.errors.notFound'
              : status === 503
                ? 'tgcAihub.modelCenter.service.errors.unavailable'
                : 'tgcAihub.modelCenter.service.errors.loadFailed',
        )}
        description={
          error instanceof Error
            ? error.message
            : t('tgcAihub.modelCenter.service.errors.unknown')
        }
        action={
          <Button variant="outline" size="sm" onClick={onRetry}>
            {t('tgcAihub.modelCenter.common.retry')}
          </Button>
        }
      />
    );
  }

  if (isEmpty) {
    return (
      <ModelCenterSectionState
        kind="empty"
        title={emptyTitle}
        description={emptyDescription}
      />
    );
  }

  return children;
}

export function ServicePagination({
  page,
  total,
  totalPages,
  onPageChange,
}: {
  page: number;
  total: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}) {
  const { t } = useTranslation();
  if (totalPages <= 1 && total <= 0) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-button pt-4">
      <span className="text-xs text-text-secondary">
        {t('tgcAihub.modelCenter.common.total', { total })}
      </span>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="icon-sm"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
          aria-label={t('tgcAihub.modelCenter.common.previous')}
          title={t('tgcAihub.modelCenter.common.previous')}
        >
          <LucideChevronLeft />
        </Button>
        <span className="min-w-16 text-center text-xs text-text-secondary">
          {page} / {Math.max(1, totalPages)}
        </span>
        <Button
          variant="outline"
          size="icon-sm"
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
          aria-label={t('tgcAihub.modelCenter.common.next')}
          title={t('tgcAihub.modelCenter.common.next')}
        >
          <LucideChevronRight />
        </Button>
      </div>
    </div>
  );
}

export function formatServiceDate(value?: string | null): string {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function truncateMiddle(value: string, max = 48): string {
  if (value.length <= max) return value;
  const side = Math.floor((max - 3) / 2);
  return `${value.slice(0, side)}...${value.slice(-side)}`;
}

export function sourceLabel(source?: string | null): string {
  const normalized = source?.trim().toLowerCase();
  if (normalized === 'huggingface') return 'Hugging Face';
  if (normalized === 'model_scope' || normalized === 'modelscope') {
    return 'ModelScope';
  }
  if (normalized === 'local_path' || normalized === 'local') {
    return 'Local path';
  }
  return source || '-';
}

export function ServiceDetailGrid({ children }: { children: ReactNode }) {
  return (
    <div className="grid gap-x-8 gap-y-3 rounded-lg bg-bg-card/40 p-4 text-sm md:grid-cols-2 xl:grid-cols-3">
      {children}
    </div>
  );
}

export function ServiceDetailItem({
  label,
  children,
}: {
  label: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-text-secondary">{label}</dt>
      <dd className="mt-1 break-words text-text-primary">{children || '-'}</dd>
    </div>
  );
}
