/**
 * QA 标注任务列表（/aihub/dev/annotations/qa）。
 *
 * - 管理员看全部；普通用户只看与自己相关（后端强制）
 * - 筛选：状态 + 关键字；keyset 加载更多
 * - 行操作：查看（详情）；管理员显示「新建任务」
 */
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';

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
import { cn } from '@/lib/utils';

import {
  AnnotationApiError,
  listAnnotationTasks,
  type AnnotationTask,
  type AnnotationTaskStatus,
} from './api';
// 任务列表复用任务中心（src/ee/features/tasks，中立层）的任务快照。
import { listTgcTasks, type TgcTask } from '@/ee/features/tasks/api';

const PAGE_SIZE = 20;

const STATUS_OPTIONS: { value: '' | AnnotationTaskStatus; labelKey: string }[] =
  [
    { value: '', labelKey: 'data.annotations.filter.allStatus' },
    { value: 'draft', labelKey: 'data.annotations.status.draft' },
    { value: 'assigned', labelKey: 'data.annotations.status.assigned' },
    { value: 'annotating', labelKey: 'data.annotations.status.annotating' },
    { value: 'reviewing', labelKey: 'data.annotations.status.reviewing' },
    { value: 'completed', labelKey: 'data.annotations.status.completed' },
    { value: 'stopped', labelKey: 'data.annotations.status.stopped' },
  ];

const STATUS_BADGE: Record<string, string> = {
  draft: 'bg-bg-secondary text-text-secondary',
  assigned: 'bg-accent-primary/10 text-accent-primary',
  annotating: 'bg-accent-primary/10 text-accent-primary',
  reviewing: 'bg-state-warning/10 text-state-warning',
  completed: 'bg-state-success/10 text-state-success',
  stopped: 'bg-bg-secondary text-text-secondary',
};

function formatTime(v?: string | null): string {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : d.toLocaleString();
}

interface Props {
  /** 测试注入口。 */
  lister?: typeof listAnnotationTasks;
}

export default function AnnotationTaskList({ lister }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [items, setItems] = useState<AnnotationTask[]>([]);
  const [cursor, setCursor] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [status, setStatus] = useState<string>('');
  const [keyword, setKeyword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [canCreate, setCanCreate] = useState(true);

  const load = useCallback(
    async (nextCursor = '') => {
      setLoading(true);
      setError('');
      try {
        const res = lister
          ? await lister({
              status: status || undefined,
              keyword: keyword.trim() || undefined,
              cursor: nextCursor,
              limit: PAGE_SIZE,
            })
          : status || keyword.trim()
            ? await searchAnnotationTasks(status, keyword.trim(), nextCursor)
            : await listAnnotationTasks({
                cursor: nextCursor,
                limit: PAGE_SIZE,
              });
        setItems((prev) => (nextCursor ? [...prev, ...res.items] : res.items));
        setCursor(res.nextCursor ?? '');
        setHasMore(Boolean(res.hasMore));
      } catch (e) {
        const err = e as AnnotationApiError;
        setError(err.message || String(e));
        // 403 说明当前用户不是管理员：隐藏「新建任务」，避免误导
        if (err.status === 403) setCanCreate(false);
        if (!nextCursor) setItems([]);
      } finally {
        setLoading(false);
      }
    },
    [lister, status, keyword],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const clearFilters = () => {
    setStatus('');
    setKeyword('');
  };

  const empty = !loading && items.length === 0 && !error;

  return (
    <div
      className="flex flex-col gap-4 p-4 md:p-6"
      data-testid="annotation-qa-list"
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-medium">
            {t('data.annotations.qa.title')}
          </h2>
          <p className="text-sm text-text-secondary">
            {t('data.annotations.qa.subtitle')}
          </p>
        </div>
        {canCreate && (
          <Button
            size="sm"
            onClick={() => navigate('new')}
            data-testid="annotation-new-task"
          >
            {t('data.annotations.qa.new')}
          </Button>
        )}
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          className="w-56"
          placeholder={t('data.annotations.filter.keyword')}
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          data-testid="annotation-keyword"
        />
        <Select
          value={status || 'all'}
          onValueChange={(v) => setStatus(v === 'all' ? '' : v)}
        >
          <SelectTrigger
            className="h-8 w-[9.5rem]"
            data-testid="annotation-status"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATUS_OPTIONS.map((o) => (
              <SelectItem key={o.value || 'all'} value={o.value || 'all'}>
                {t(o.labelKey)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void load()}
          data-testid="annotation-refresh"
        >
          {t('data.annotations.refresh')}
        </Button>
        {(status || keyword) && (
          <Button
            variant="ghost"
            size="sm"
            onClick={clearFilters}
            data-testid="annotation-clear-filters"
          >
            {t('data.annotations.filter.clear')}
          </Button>
        )}
      </div>

      {error && (
        <div
          className="flex items-center justify-between rounded-md border border-state-error/40 bg-state-error/5 px-3 py-2 text-sm text-state-error"
          data-testid="annotation-list-error"
        >
          <span>
            {t('data.annotations.loadFailed')}: {error}
          </span>
          <Button variant="outline" size="sm" onClick={() => void load()}>
            {t('data.annotations.retry')}
          </Button>
        </div>
      )}

      <div className="rounded-lg border border-border-button">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('data.annotations.col.title')}</TableHead>
              <TableHead className="w-40">
                {t('data.annotations.col.dataset')}
              </TableHead>
              <TableHead className="w-20">
                {t('data.annotations.col.mode')}
              </TableHead>
              <TableHead className="w-20">
                {t('data.annotations.col.items')}
              </TableHead>
              <TableHead className="w-24">
                {t('data.annotations.col.status')}
              </TableHead>
              <TableHead className="w-40">
                {t('data.annotations.col.createdBy')}
              </TableHead>
              <TableHead className="w-40">
                {t('data.annotations.col.createdAt')}
              </TableHead>
              <TableHead className="w-24">
                {t('data.annotations.col.actions')}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((task) => (
              <TableRow key={task.id} data-testid={`annotation-row-${task.id}`}>
                <TableCell
                  className="max-w-[24rem] truncate"
                  title={task.title}
                >
                  <Link to={`${task.id}`} className="hover:underline">
                    {task.title}
                  </Link>
                </TableCell>
                <TableCell
                  className="truncate text-text-secondary"
                  title={task.datasetId}
                >
                  {task.datasetId}
                </TableCell>
                <TableCell className="text-text-secondary">
                  {task.mode}
                </TableCell>
                <TableCell className="text-text-secondary">
                  {task.itemCount}
                </TableCell>
                <TableCell>
                  <span
                    className={cn(
                      'rounded-md px-1.5 py-0.5 text-xs',
                      STATUS_BADGE[task.status] ?? STATUS_BADGE.draft,
                    )}
                  >
                    {t(`data.annotations.status.${task.status}`, {
                      defaultValue: task.status,
                    })}
                  </span>
                </TableCell>
                <TableCell className="truncate text-text-secondary">
                  {task.createdBy}
                </TableCell>
                <TableCell className="text-text-secondary">
                  {formatTime(task.createdAt)}
                </TableCell>
                <TableCell>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => navigate(`${task.id}`)}
                  >
                    {t('data.annotations.action.view')}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {empty && (
        <div className="flex flex-col items-center gap-2 py-8 text-sm text-text-secondary">
          <p data-testid="annotation-list-empty">
            {status || keyword
              ? t('data.annotations.qa.emptyFiltered')
              : t('data.annotations.qa.empty')}
          </p>
          {(status || keyword) && (
            <Button variant="outline" size="sm" onClick={clearFilters}>
              {t('data.annotations.filter.clear')}
            </Button>
          )}
        </div>
      )}

      {loading && items.length === 0 && (
        <p className="py-6 text-center text-sm text-text-secondary">
          {t('data.annotations.loading')}
        </p>
      )}

      {hasMore && (
        <div className="flex justify-center">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void load(cursor)}
            disabled={loading}
            data-testid="annotation-load-more"
          >
            {t('data.annotations.loadMore')}
          </Button>
        </div>
      )}
      {!hasMore && items.length > 0 && (
        <Badge variant="outline" className="sr-only">
          {t('data.annotations.noMore')}
        </Badge>
      )}
    </div>
  );
}

function mapTaskCenterStatus(task: TgcTask): AnnotationTaskStatus {
  if (task.status === 'succeeded') return 'completed';
  if (task.status === 'cancelled') return 'stopped';
  if (task.status === 'running') return 'annotating';
  return 'draft';
}

async function searchAnnotationTasks(
  status: string,
  keyword: string,
  cursor: string,
): Promise<{ items: AnnotationTask[]; nextCursor: string; hasMore: boolean }> {
  const result = await listTgcTasks({
    source: 'aihub',
    bizType: 'qa_annotation',
    keyword: keyword || undefined,
    status: toTaskCenterStatus(status),
    cursor: cursor || undefined,
    limit: PAGE_SIZE,
  });
  const items = result.items.flatMap((task) => {
    const id = Number(task.externalId);
    if (!Number.isFinite(id) || id <= 0) return [];
    return [
      {
        id,
        title: task.title,
        datasetId: '—',
        instruction: '',
        mode: 'split' as const,
        reviewEnabled: false,
        status: mapTaskCenterStatus(task),
        itemCount: 0,
        createdBy: task.createdBy ?? '',
        createdAt: task.createdAt ?? '',
        updatedAt: task.createdAt ?? '',
      },
    ];
  });
  return {
    items,
    nextCursor: result.nextCursor ?? '',
    hasMore: Boolean(result.hasMore),
  };
}

function toTaskCenterStatus(status: string): string | undefined {
  if (status === 'draft' || status === 'assigned') return 'queued';
  if (status === 'annotating' || status === 'reviewing') return 'running';
  if (status === 'completed') return 'succeeded';
  if (status === 'stopped') return 'cancelled';
  return undefined;
}
