import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SearchInput } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

import { listTasks, type TaskItem } from './api';
import TaskDetailDialog from './task-detail-dialog';
import {
  BIZ_TYPE_OPTIONS,
  EMPTY_FILTERS,
  SOURCE_OPTIONS,
  STATUS_OPTIONS,
  bizTypeLabelKey,
  describeTaskCenterError,
  formatDateTime,
  formatProgress,
  mergeTaskItems,
  sourceLabelKey,
  statusBadgeVariant,
  statusLabelKey,
  toListQuery,
  type FilterOption,
  type TaskCenterFilters,
} from './task-center-utils';

const ALL_VALUE = 'all';

function FilterSelect({
  label,
  value,
  options,
  onChange,
  testId,
}: {
  label: string;
  value: string;
  options: FilterOption[];
  onChange: (value: string) => void;
  testId: string;
}) {
  const { t } = useTranslation();
  return (
    <Select
      value={value || ALL_VALUE}
      onValueChange={(next) => onChange(next === ALL_VALUE ? '' : next)}
    >
      <SelectTrigger className="w-[160px]" data-testid={testId} aria-label={label}>
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem
            key={option.value || ALL_VALUE}
            value={option.value || ALL_VALUE}
          >
            {t(option.labelKey)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * 知识图谱任务中心（宿主 A3）。
 *
 * 数据接 ONTOWEB `/api/taskcenter/**`；列表游标分页，详情弹窗按 capabilities 驱动操作。
 */
export default function TaskCenterPage() {
  const { t } = useTranslation();
  const [filters, setFilters] = useState<TaskCenterFilters>(EMPTY_FILTERS);
  const [keywordInput, setKeywordInput] = useState('');
  const [items, setItems] = useState<TaskItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);

  // 关键字防抖：避免每次按键都打后端
  useEffect(() => {
    const timer = setTimeout(() => {
      const keyword = keywordInput.trim();
      setFilters((prev) => (prev.keyword === keyword ? prev : { ...prev, keyword }));
    }, 300);
    return () => clearTimeout(timer);
  }, [keywordInput]);

  const loadFirstPage = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await listTasks(toListQuery(filters));
      setItems(result.items ?? []);
      setNextCursor(result.nextCursor ?? null);
      setHasMore(Boolean(result.hasMore));
      setWarnings(result.warnings ?? []);
      setTruncated(Boolean(result.truncated));
    } catch (err) {
      setItems([]);
      setNextCursor(null);
      setHasMore(false);
      setWarnings([]);
      setTruncated(false);
      setError(describeTaskCenterError(err, t));
    } finally {
      setLoading(false);
    }
  }, [filters, t]);

  useEffect(() => {
    void loadFirstPage();
  }, [loadFirstPage, reloadKey]);

  const handleLoadMore = async () => {
    if (!nextCursor || loadingMore) {
      return;
    }
    setLoadingMore(true);
    try {
      const result = await listTasks(toListQuery(filters), nextCursor);
      setItems((prev) => mergeTaskItems(prev, result.items ?? []));
      setNextCursor(result.nextCursor ?? null);
      setHasMore(Boolean(result.hasMore));
      setTruncated((prev) => prev || Boolean(result.truncated));
    } catch (err) {
      setError(describeTaskCenterError(err, t));
    } finally {
      setLoadingMore(false);
    }
  };

  const updateFilter = (key: 'status' | 'source' | 'bizType', value: string) => {
    setFilters((prev) => (prev[key] === value ? prev : { ...prev, [key]: value }));
  };

  return (
    <section className="flex flex-col min-h-0 h-full" data-testid="task-center">
      <header className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div>
          <h2 className="text-2xl font-semibold">{t('tasksCenter.title')}</h2>
          <p className="mt-1 text-xs text-text-secondary">
            {t('tasksCenter.subtitle')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="w-[260px] max-w-full">
            <SearchInput
              value={keywordInput}
              onChange={(event) => setKeywordInput(event.target.value)}
              placeholder={t('tasksCenter.searchPlaceholder')}
              data-testid="task-center-search"
            />
          </div>
          <Button
            variant="secondary"
            size="sm"
            disabled={loading}
            onClick={() => setReloadKey((key) => key + 1)}
          >
            {t('tasksCenter.refresh')}
          </Button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2 pb-3">
        <FilterSelect
          label={t('tasksCenter.filter.status')}
          value={filters.status}
          options={STATUS_OPTIONS}
          onChange={(value) => updateFilter('status', value)}
          testId="task-center-filter-status"
        />
        <FilterSelect
          label={t('tasksCenter.filter.source')}
          value={filters.source}
          options={SOURCE_OPTIONS}
          onChange={(value) => updateFilter('source', value)}
          testId="task-center-filter-source"
        />
        <FilterSelect
          label={t('tasksCenter.filter.bizType')}
          value={filters.bizType}
          options={BIZ_TYPE_OPTIONS}
          onChange={(value) => updateFilter('bizType', value)}
          testId="task-center-filter-biz-type"
        />
      </div>

      {warnings.length > 0 && (
        <div className="mb-2 rounded-md bg-state-warning/10 px-3 py-2 text-xs text-state-warning">
          {warnings.join('; ')}
        </div>
      )}

      {truncated && (
        <div
          className="mb-2 rounded-md bg-state-warning/10 px-3 py-2 text-xs text-state-warning"
          data-testid="task-center-truncated"
        >
          {t('tasksCenter.truncated')}
        </div>
      )}

      {error && (
        <div className="mb-2 flex items-center justify-between rounded-md bg-state-error/5 px-3 py-2 text-sm text-state-error">
          <span>{error}</span>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setReloadKey((key) => key + 1)}
          >
            {t('tasksCenter.retry')}
          </Button>
        </div>
      )}

      <div className="flex-1 overflow-auto min-h-0">
        {loading ? (
          <p className="py-16 text-center text-sm text-text-secondary">
            {t('tasksCenter.loading')}
          </p>
        ) : items.length === 0 ? (
          <p className="py-16 text-center text-sm text-text-secondary">
            {error ? t('tasksCenter.emptyAfterError') : t('tasksCenter.empty')}
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('tasksCenter.column.title')}</TableHead>
                <TableHead>{t('tasksCenter.column.bizType')}</TableHead>
                <TableHead>{t('tasksCenter.column.source')}</TableHead>
                <TableHead>{t('tasksCenter.column.status')}</TableHead>
                <TableHead>{t('tasksCenter.column.progress')}</TableHead>
                <TableHead>{t('tasksCenter.column.owner')}</TableHead>
                <TableHead>{t('tasksCenter.column.createdAt')}</TableHead>
                <TableHead>{t('tasksCenter.column.actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => (
                <TableRow key={item.taskUid} data-testid="task-center-row">
                  <TableCell>
                    <div className="font-medium">{item.title || '—'}</div>
                    <div className="text-xs text-text-secondary">{item.taskUid}</div>
                  </TableCell>
                  <TableCell>{t(bizTypeLabelKey(item.bizType))}</TableCell>
                  <TableCell>{t(sourceLabelKey(item.source))}</TableCell>
                  <TableCell>
                    <Badge variant={statusBadgeVariant(item.displayStatus)}>
                      {t(statusLabelKey(item.displayStatus))}
                    </Badge>
                  </TableCell>
                  <TableCell>{formatProgress(item)}</TableCell>
                  <TableCell>{item.ownerId || item.createdBy || '—'}</TableCell>
                  <TableCell>{formatDateTime(item.createdAt)}</TableCell>
                  <TableCell>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setSelectedUid(item.taskUid)}
                    >
                      {t('tasksCenter.action.detail')}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        {hasMore && !loading && (
          <div className="py-3 text-center">
            <Button
              variant="secondary"
              size="sm"
              loading={loadingMore}
              onClick={() => void handleLoadMore()}
            >
              {t('tasksCenter.loadMore')}
            </Button>
          </div>
        )}
      </div>

      <TaskDetailDialog
        taskUid={selectedUid}
        onClose={() => setSelectedUid(null)}
        onChanged={() => setReloadKey((key) => key + 1)}
      />
    </section>
  );
}
