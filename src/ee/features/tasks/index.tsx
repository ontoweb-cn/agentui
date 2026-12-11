/**
 * B6c 任务中心页：消费 tgc-aihub-backend `/api/v1/tasks`（镜像读模型 + 操作网关）。
 *
 * 入口位于「开发」专区侧栏（各专区常驻），路由 `/dev/tasks`；
 * 原 ONTOWEB 直连的 `/tasks/center` 已下线，`/models/tasks` 与
 * `/aihub/dev/tasks` 均 302 到本页。
 *
 * - 本页是**门户侧聚合视图**：ontoweb-kg（含 sy-kg-mcp）+ aidevops + G4 标注任务；
 * - 操作仅 cancel/pause/resume/retry，按 `capabilities` 决定按钮可用性；
 * - D11：v1 租户内全可见（只读），操作仅管理员（后端强制，前端只做提示）。
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { confirmDialog } from '@/components/ui/confirm-dialog';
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
  getTgcTask,
  getTgcTaskEvents,
  listTgcTasks,
  operateTgcTask,
  parseRowCapabilities,
  TgcTaskApiError,
  type TaskCapabilityKey,
  type TgcTask,
  type TgcTaskDetail,
  type TgcTaskEvent,
  type TgcTaskSource,
} from './api';
import { TaskStatsPanel } from './stats-panel';

const ALL = 'all';
const PAGE_SIZE = 20;

const STATUS_OPTIONS = [
  { value: '', labelKey: 'models.tasks.filter.allStatus' },
  { value: 'queued', labelKey: 'models.tasks.status.queued' },
  { value: 'running', labelKey: 'models.tasks.status.running' },
  { value: 'succeeded', labelKey: 'models.tasks.status.succeeded' },
  { value: 'failed', labelKey: 'models.tasks.status.failed' },
  { value: 'cancelled', labelKey: 'models.tasks.status.cancelled' },
  { value: 'paused', labelKey: 'models.tasks.status.paused' },
];

const SOURCE_OPTIONS = [
  { value: '', labelKey: 'models.tasks.filter.allSource' },
  { value: 'ontoweb', labelKey: 'models.tasks.source.ontoweb' },
  { value: 'aidevops', labelKey: 'models.tasks.source.aidevops' },
  { value: 'aihub', labelKey: 'models.tasks.source.aihub' },
];

const DOMAIN_OPTIONS = [
  { value: '', labelKey: 'models.tasks.filter.allDomain' },
  { value: 'kg', labelKey: 'models.tasks.domain.kg' },
  { value: 'training', labelKey: 'models.tasks.domain.training' },
  { value: 'annotation', labelKey: 'models.tasks.domain.annotation' },
];

const STATUS_BADGE: Record<string, string> = {
  queued: 'bg-bg-secondary text-text-secondary',
  running: 'bg-accent-primary/10 text-accent-primary',
  succeeded: 'bg-state-success/10 text-state-success',
  failed: 'bg-state-error/10 text-state-error',
  cancelled: 'bg-bg-secondary text-text-secondary',
  paused: 'bg-state-warning/10 text-state-warning',
  unknown: 'bg-bg-secondary text-text-secondary',
};

/** 操作按钮的可用键序（与后端 capability 同名）。 */
const OPS: { key: TaskCapabilityKey; labelKey: string }[] = [
  { key: 'cancel', labelKey: 'models.tasks.op.cancel' },
  { key: 'pause', labelKey: 'models.tasks.op.pause' },
  { key: 'resume', labelKey: 'models.tasks.op.resume' },
  { key: 'retry', labelKey: 'models.tasks.op.retry' },
];

function statusClass(status: string): string {
  return STATUS_BADGE[status] ?? STATUS_BADGE.unknown;
}

function formatTime(v?: string | null): string {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : d.toLocaleString();
}

function FilterSelect({
  value,
  options,
  onChange,
  testId,
}: {
  value: string;
  options: { value: string; labelKey: string }[];
  onChange: (v: string) => void;
  testId: string;
}) {
  const { t } = useTranslation();
  return (
    <Select
      value={value || ALL}
      onValueChange={(v) => onChange(v === ALL ? '' : v)}
    >
      <SelectTrigger className="h-8 w-[9.5rem]" data-testid={testId}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value || ALL} value={o.value || ALL}>
            {t(o.labelKey)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export default function TgcTaskCenterPage() {
  const { t } = useTranslation();
  const [items, setItems] = useState<TgcTask[]>([]);
  const [nextCursor, setNextCursor] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [status, setStatus] = useState('');
  const [source, setSource] = useState('');
  const [domain, setDomain] = useState('');
  const [keyword, setKeyword] = useState('');
  // 关键词防抖后的实际查询值：避免每敲一个字符发一次请求（评审 P1-F1，镜像 d896888 移植）。
  const [appliedKeyword, setAppliedKeyword] = useState('');
  // 请求取消与序号：只接受最新一次请求的结果，防止乱序响应覆盖新结果。
  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);
  // 详情面板的独立序号（openDetail 无 abort，靠 seq 防「慢响应覆盖新详情」）
  const detailSeqRef = useRef(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState<TgcTaskDetail | null>(null);
  const [events, setEvents] = useState<TgcTaskEvent[]>([]);
  const [opBusy, setOpBusy] = useState('');
  // 行内按钮的能力快照（列表接口把 capabilities 作为 JSON 字符串返回）
  const [rowCaps, setRowCaps] = useState<
    Record<string, Partial<Record<TaskCapabilityKey, boolean>>>
  >({});
  // 数据源状态：用于区分「未启用」与「启用但降级/无数据」
  const [sources, setSources] = useState<TgcTaskSource[]>([]);

  useEffect(() => {
    const timer = setTimeout(() => setAppliedKeyword(keyword.trim()), 300);
    return () => clearTimeout(timer);
  }, [keyword]);

  const load = useCallback(
    async (cursor = '') => {
      const seq = ++seqRef.current;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      setError('');
      try {
        const res = await listTgcTasks(
          {
            status,
            source,
            domain,
            keyword: appliedKeyword,
            cursor,
            limit: PAGE_SIZE,
          },
          controller.signal,
        );
        if (seq !== seqRef.current) return;
        setItems((prev) => (cursor ? [...prev, ...res.items] : res.items));
        setRowCaps(() => {
          const next: Record<
            string,
            Partial<Record<TaskCapabilityKey, boolean>>
          > = {};
          for (const item of res.items)
            next[item.taskUid] = parseRowCapabilities(item);
          return next;
        });
        setNextCursor(res.nextCursor ?? '');
        setHasMore(Boolean(res.hasMore));
        setWarnings(res.warnings ?? []);
        if (Array.isArray(res.sources)) setSources(res.sources);
      } catch (e) {
        // 请求被更新的搜索/翻页取消（ABORTED）时静默忽略，不渲染过期错误
        if ((e as TgcTaskApiError).code === 'ABORTED') return;
        const err = e as TgcTaskApiError;
        if (seq !== seqRef.current) return;
        setError(err.message || String(e));
        if (!cursor) setItems([]);
      } finally {
        if (seq === seqRef.current) setLoading(false);
      }
    },
    [status, source, domain, appliedKeyword],
  );

  useEffect(() => {
    void load();
    return () => abortRef.current?.abort();
  }, [load]);

  const openDetail = useCallback(
    async (uid: string): Promise<TgcTaskDetail | null> => {
      // 评审 P3 整改：详情请求加序号守卫——快速连点不同任务时只渲染最新一次结果，
      // 防止慢响应覆盖新详情（与 load 的 seq 模式一致）；操作后回填仍取本次返回值。
      const seq = ++detailSeqRef.current;
      setDetail(null);
      setEvents([]);
      try {
        const [d, ev] = await Promise.all([
          getTgcTask(uid),
          getTgcTaskEvents(uid),
        ]);
        if (seq === detailSeqRef.current) {
          setDetail(d);
          setEvents(ev.items ?? []);
        }
        return d;
      } catch (e) {
        if (seq === detailSeqRef.current) {
          setError((e as TgcTaskApiError).message || String(e));
        }
        return null;
      }
    },
    [],
  );

  const runOp = useCallback(
    async (uid: string, op: TaskCapabilityKey) => {
      // 破坏性操作先确认（评审 P2-F3，镜像 d896888 移植）。
      if (op === 'cancel') {
        const ok = await confirmDialog({
          title: t('models.tasks.confirm.cancel'),
          okClassName:
            'bg-state-error text-white hover:bg-state-error hover:text-white',
        });
        if (!ok) return;
      }
      setOpBusy(`${uid}:${op}`);
      setError('');
      try {
        const res = await operateTgcTask(uid, op);
        // 局部更新目标行，不重新拉第一页，避免丢掉已加载的分页（评审 P2-F2）。
        setItems((prev) =>
          prev.map((task) =>
            task.taskUid === uid
              ? {
                  ...task,
                  status: res.status,
                  displayStatus: res.displayStatus,
                  paused: res.paused,
                }
              : task,
          ),
        );
        if (detail?.task.taskUid === uid) {
          const d = await openDetail(uid);
          if (d) {
            // 详情是最新权威数据：回填该行能力快照，置灰态随操作结果更新
            setRowCaps((prev) => ({
              ...prev,
              [uid]: parseRowCapabilities(d.task),
            }));
          }
          // 评审 P3：详情刷新失败时**保留旧快照**——严格置灰语义（显式 true 才可点）
          // 下，宁「误灰」（不可点）勿「误点」（点了必 403）；下次列表加载自然修正。
        }
        // 未开详情时同样保留旧快照（同上取舍）；操作语义已由行内状态更新体现。
      } catch (e) {
        setError((e as TgcTaskApiError).message || String(e));
      } finally {
        setOpBusy('');
      }
    },
    [detail?.task.taskUid, openDetail, t],
  );

  const empty = !loading && items.length === 0 && !error;

  return (
    <div className="flex flex-col gap-4 p-4 md:p-6">
      <header className="flex flex-col gap-1">
        <h2 className="text-lg font-medium">{t('models.tasks.title')}</h2>
        <p className="text-sm text-text-secondary">
          {t('models.tasks.subtitle')}
        </p>
      </header>

      {/* 统计仅管理员可用：后端 403 时组件自行隐藏 */}
      <TaskStatsPanel />

      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          className="w-56"
          placeholder={t('models.tasks.filter.keyword')}
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          data-testid="tgc-task-keyword"
        />
        <FilterSelect
          value={status}
          options={STATUS_OPTIONS}
          onChange={setStatus}
          testId="tgc-task-status"
        />
        <FilterSelect
          value={source}
          options={SOURCE_OPTIONS}
          onChange={setSource}
          testId="tgc-task-source"
        />
        <FilterSelect
          value={domain}
          options={DOMAIN_OPTIONS}
          onChange={setDomain}
          testId="tgc-task-domain"
        />
        <Button
          variant="outline"
          size="sm"
          onClick={() => void load()}
          data-testid="tgc-task-refresh"
        >
          {t('models.tasks.refresh')}
        </Button>
      </div>

      {sources.length > 0 && (
        <div
          className="flex flex-wrap items-center gap-2 text-xs"
          data-testid="tgc-task-sources"
        >
          {sources.map((s) => {
            const disabled = s.enabled === false;
            const label = disabled
              ? t('models.tasks.sourceState.disabled', {
                  defaultValue: '未启用',
                })
              : s.degraded
                ? t('models.tasks.sourceState.degraded', {
                    defaultValue: '降级',
                  })
                : s.healthy
                  ? t('models.tasks.sourceState.healthy', {
                      defaultValue: '正常',
                    })
                  : t('models.tasks.sourceState.unknown', {
                      defaultValue: '未知',
                    });
            return (
              <span
                key={s.name}
                title={s.lastError || undefined}
                data-testid={`tgc-task-source-state-${s.name}`}
                className={cn(
                  'rounded-full border px-2 py-0.5',
                  disabled
                    ? 'border-border-button text-text-secondary'
                    : s.degraded
                      ? 'border-state-warning/40 bg-state-warning/5 text-state-warning'
                      : 'border-state-success/40 bg-state-success/5 text-state-success',
                )}
              >
                {s.name} · {label}
              </span>
            );
          })}
        </div>
      )}

      {warnings.length > 0 && (
        <div className="rounded-md border border-state-warning/40 bg-state-warning/5 px-3 py-2 text-sm text-state-warning">
          {warnings.map((w) => (
            <div key={w}>
              {t(`models.tasks.warning.${w}`, { defaultValue: w })}
            </div>
          ))}
        </div>
      )}

      {error && (
        <div className="rounded-md border border-state-error/40 bg-state-error/5 px-3 py-2 text-sm text-state-error">
          {error}
        </div>
      )}

      <div className="rounded-lg border border-border-button">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('models.tasks.col.title')}</TableHead>
              <TableHead className="hidden md:table-cell w-24">
                {t('models.tasks.col.source')}
              </TableHead>
              <TableHead className="hidden md:table-cell w-28">
                {t('models.tasks.col.type')}
              </TableHead>
              <TableHead className="w-24">
                {t('models.tasks.col.status')}
              </TableHead>
              <TableHead className="hidden md:table-cell w-24">
                {t('models.tasks.col.progress')}
              </TableHead>
              <TableHead className="hidden md:table-cell w-40">
                {t('models.tasks.col.createdAt')}
              </TableHead>
              <TableHead className="w-44">
                {t('models.tasks.col.actions')}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((task) => (
              <TableRow
                key={task.taskUid}
                data-testid={`tgc-task-row-${task.taskUid}`}
              >
                <TableCell
                  className="max-w-[28rem] truncate"
                  title={task.title}
                >
                  {task.title || task.taskUid}
                </TableCell>
                <TableCell className="hidden md:table-cell">
                  <Badge variant="secondary">{task.source}</Badge>
                </TableCell>
                <TableCell
                  className="hidden md:table-cell truncate text-text-secondary"
                  title={task.bizType}
                >
                  {task.bizType}
                </TableCell>
                <TableCell>
                  <span
                    className={cn(
                      'rounded-md px-1.5 py-0.5 text-xs',
                      statusClass(task.displayStatus || task.status),
                    )}
                  >
                    {t(`models.tasks.status.${task.status}`, {
                      defaultValue: task.status,
                    })}
                  </span>
                </TableCell>
                <TableCell className="hidden md:table-cell">
                  {task.progress ?? '—'}
                  {task.progress != null ? '%' : ''}
                </TableCell>
                <TableCell className="hidden md:table-cell text-text-secondary">
                  {formatTime(task.createdAt)}
                </TableCell>
                <TableCell>
                  <div className="flex gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void openDetail(task.taskUid)}
                      data-testid={`tgc-task-detail-${task.taskUid}`}
                    >
                      {t('models.tasks.action.detail')}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void runOp(task.taskUid, 'cancel')}
                      // gap-audit P2：行内停止也要看任务自身能力快照。
                      // 此前只判 opBusy，对 aidevops 已完成任务/无权限任务点下去必 403。
                      disabled={
                        opBusy === `${task.taskUid}:cancel` ||
                        rowCaps[task.taskUid]?.cancel !== true
                      }
                      title={
                        rowCaps[task.taskUid]?.cancel === true
                          ? undefined
                          : t('models.tasks.denied.cancel', {
                              defaultValue: '当前任务不支持停止',
                            })
                      }
                      data-testid={`tgc-task-cancel-${task.taskUid}`}
                    >
                      {t('models.tasks.op.cancel')}
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

        {empty && (
          <div className="px-4 py-10 text-center text-sm text-text-secondary">
            {t('models.tasks.empty')}
          </div>
        )}
        {loading && (
          <div className="px-4 py-6 text-center text-sm text-text-secondary">
            {t('models.tasks.loading')}
          </div>
        )}
        {hasMore && (
          <div className="border-t border-border-button px-4 py-3 text-center">
            <Button
              variant="outline"
              size="sm"
              disabled={loading}
              onClick={() => void load(nextCursor)}
              data-testid="tgc-task-more"
            >
              {t('models.tasks.loadMore')}
            </Button>
          </div>
        )}
      </div>

      {detail && (
        <section
          className="flex flex-col gap-3 rounded-lg border border-border-button bg-bg-card p-4"
          data-testid="tgc-task-detail-panel"
        >
          <header className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="truncate text-base font-medium">
                {detail.task.title}
              </h3>
              <p className="text-xs text-text-secondary">
                {detail.task.source} · {detail.task.bizType} ·{' '}
                {detail.task.taskUid}
              </p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setDetail(null)}>
              {t('models.tasks.action.close')}
            </Button>
          </header>

          {detail.degraded && (
            <p className="rounded-md border border-state-warning/40 bg-state-warning/5 px-2 py-1 text-xs text-state-warning">
              {t('models.tasks.degraded')}
              {detail.dataAsOf ? ` (${formatTime(detail.dataAsOf)})` : ''}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            {OPS.map((op) => {
              const enabled = detail.capabilities?.[op.key] === true;
              return (
                <Button
                  key={op.key}
                  variant="outline"
                  size="sm"
                  disabled={
                    !enabled || opBusy === `${detail.task.taskUid}:${op.key}`
                  }
                  title={!enabled ? detail.denyReasons?.[op.key] : undefined}
                  onClick={() => void runOp(detail.task.taskUid, op.key)}
                  data-testid={`tgc-task-op-${op.key}`}
                >
                  {t(op.labelKey)}
                </Button>
              );
            })}
          </div>

          <div>
            <p className="mb-1 text-xs font-medium text-text-secondary">
              {t('models.tasks.events')}
            </p>
            {events.length === 0 ? (
              <p className="text-xs text-text-secondary">
                {t('models.tasks.eventsEmpty')}
              </p>
            ) : (
              <ul className="flex flex-col gap-1 text-xs">
                {events.map((ev) => (
                  <li key={ev.id} className="flex gap-2">
                    <span className="shrink-0 text-text-secondary">
                      {formatTime(ev.ts)}
                    </span>
                    <span className="shrink-0 text-text-secondary">
                      [{ev.level}]
                    </span>
                    <span className="min-w-0 break-words">
                      {ev.message || ev.event}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}
    </div>
  );
}

export {
  formatTime as __formatTimeForTest,
  statusClass as __statusClassForTest,
};
