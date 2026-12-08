/**
 * 开发 → 机器学习 → 评估任务（AgentUI 原生页）。
 *
 * 数据经 BFF 转 aidevops 训练门户 `/api/v1/portal/*`：列表、创建、启停、详情。
 * UI 从 aidevops PortalJobs 迁入并按 AgentUI 设计系统重写；能力未启用或服务
 * 不可达时，提供「在 aidevops 中打开」的兜底入口。
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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

import { aidevopsPortalUrl, PORTAL_EVALUATION_PATH } from '../portal-url';
import type { PortalContext, PortalTask, PortalTemplate } from './api';
import {
  getContext,
  isPortalUnavailable,
  listTasks,
  listTemplates,
  portalErrorMessage,
  startTask,
  stopTask,
} from './api';
import { CreateEvaluationDialog } from './create-dialog';
import { statusClass, statusText } from './schema';
import { EvaluationDetailSheet } from './task-detail';

const EVAL_TEMPLATE = 'model-evaluation';
const STATUS_VALUES = [
  '',
  'pending',
  'running',
  'succeeded',
  'failed',
  'stopped',
] as const;

export default function MlEvaluationPage() {
  const { t } = useTranslation();
  const [context, setContext] = useState<PortalContext | null>(null);
  const [templates, setTemplates] = useState<PortalTemplate[]>([]);
  const [project, setProject] = useState('');
  const [status, setStatus] = useState('');
  const [keyword, setKeyword] = useState('');
  const [tasks, setTasks] = useState<PortalTask[]>([]);
  const [total, setTotal] = useState(0);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [listLoading, setListLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const portalHref = aidevopsPortalUrl(PORTAL_EVALUATION_PATH);
  const unavailable = isPortalUnavailable(error);

  const projectOptions = useMemo(() => {
    const list = context?.projects ?? [];
    if (context?.is_admin) return list;
    return list.filter((item) => item.name === context?.default_project);
  }, [context]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [nextContext, nextTemplates] = await Promise.all([
          getContext(),
          listTemplates(),
        ]);
        if (cancelled) return;
        setContext(nextContext);
        setTemplates(nextTemplates);
        setProject(nextContext.default_project);
      } catch (loadError) {
        if (!cancelled) setError(loadError);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const loadTasks = useCallback(async () => {
    if (!context || !project) return;
    if (
      !context.is_admin &&
      !projectOptions.some((item) => item.name === project)
    ) {
      setTasks([]);
      setTotal(0);
      setTruncated(false);
      setError(null);
      return;
    }
    setListLoading(true);
    setError(null);
    try {
      const result = await listTasks({
        project,
        template: EVAL_TEMPLATE,
        status: status || undefined,
        limit: 100,
        offset: 0,
      });
      setTasks(result.items ?? []);
      setTotal(result.total ?? 0);
      setTruncated(Boolean(result.truncated));
    } catch (loadError) {
      setError(loadError);
      setTasks([]);
      setTotal(0);
      setTruncated(false);
    } finally {
      setListLoading(false);
    }
  }, [context, project, projectOptions, status]);

  useEffect(() => {
    if (context && project) void loadTasks();
  }, [context, project, loadTasks]);

  // 存在等待/运行中任务时每 15s 刷新列表。
  useEffect(() => {
    if (!context || !project) return undefined;
    const hasActive = tasks.some((task) =>
      ['pending', 'running'].includes(task.status),
    );
    if (!hasActive) return undefined;
    const timer = setInterval(() => void loadTasks(), 15_000);
    return () => clearInterval(timer);
  }, [context, project, tasks, loadTasks]);

  const filteredTasks = useMemo(() => {
    const text = keyword.trim().toLowerCase();
    if (!text) return tasks;
    return tasks.filter(
      (task) =>
        task.name.toLowerCase().includes(text) ||
        String(task.task_id).includes(text) ||
        (task.creator ?? '').toLowerCase().includes(text),
    );
  }, [keyword, tasks]);

  const operate = async (task: PortalTask, operation: 'start' | 'stop') => {
    setBusyId(task.task_id);
    try {
      if (operation === 'start') {
        await startTask(task.task_id);
      } else {
        await stopTask(task.task_id);
      }
      await loadTasks();
    } catch (operateError) {
      setError(operateError);
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-text-secondary">
        {t('data.ml.eval.loading')}
      </div>
    );
  }

  if (unavailable) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="max-w-lg rounded-lg border border-border-default p-6">
          <h2 className="text-base font-medium text-text-primary">
            {t('data.ml.eval.unavailableTitle')}
          </h2>
          <p className="mt-2 text-sm text-text-secondary">
            {t('data.ml.eval.unavailableDescription')}
          </p>
          <a
            className="mt-4 inline-flex"
            href={portalHref}
            target="_blank"
            rel="noreferrer noopener"
          >
            <Button>{t('data.ml.eval.openPortal')}</Button>
          </a>
        </div>
      </div>
    );
  }

  return (
    <div
      className="flex h-full min-h-0 flex-col gap-3"
      data-testid="ml-eval-page"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-medium text-text-primary">
            {t('data.ml.eval.title')}
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            {t('data.ml.eval.description')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={() => void loadTasks()}>
            {t('data.ml.eval.refresh')}
          </Button>
          <Button
            disabled={!context?.enabled || projectOptions.length === 0}
            onClick={() => setCreateOpen(true)}
          >
            {t('data.ml.eval.createTask')}
          </Button>
        </div>
      </div>

      {error instanceof Error && (
        <p className="rounded-lg border border-state-error/20 bg-state-error/10 px-3 py-2 text-sm text-state-error">
          {portalErrorMessage(error)}
        </p>
      )}
      {context && !context.enabled && (
        <p className="rounded-lg border border-state-warning/20 bg-state-warning/10 px-3 py-2 text-sm text-state-warning">
          {t('data.ml.eval.disabledHint')}
        </p>
      )}
      {context && projectOptions.length === 0 && (
        <p className="rounded-lg border border-state-warning/20 bg-state-warning/10 px-3 py-2 text-sm text-state-warning">
          {t('data.ml.eval.notMember', { project: context.default_project })}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Select value={project} onValueChange={setProject}>
          <SelectTrigger className="w-52">
            <SelectValue placeholder={t('data.ml.eval.project')} />
          </SelectTrigger>
          <SelectContent>
            {(context?.is_admin ? context.projects : projectOptions).map(
              (item) => (
                <SelectItem key={item.name} value={item.name}>
                  {item.name}
                </SelectItem>
              ),
            )}
          </SelectContent>
        </Select>

        <Select
          value={status || 'all'}
          onValueChange={(value) => setStatus(value === 'all' ? '' : value)}
        >
          <SelectTrigger className="w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATUS_VALUES.map((value) => (
              <SelectItem key={value || 'all'} value={value || 'all'}>
                {value ? statusText(value) : t('data.ml.eval.statusAll')}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Input
          className="w-64"
          value={keyword}
          placeholder={t('data.ml.eval.keywordPlaceholder')}
          onChange={(event) => setKeyword(event.target.value)}
        />

        <span className="text-xs text-text-secondary">
          {t('data.ml.eval.total', { total })}
          {truncated ? t('data.ml.eval.truncated') : ''}
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-border-button">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('data.ml.eval.columns.name')}</TableHead>
              <TableHead className="w-40">
                {t('data.ml.eval.columns.status')}
              </TableHead>
              <TableHead className="w-32">
                {t('data.ml.eval.columns.creator')}
              </TableHead>
              <TableHead className="w-48">
                {t('data.ml.eval.columns.createdAt')}
              </TableHead>
              <TableHead className="w-48">
                {t('data.ml.eval.columns.actions')}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {listLoading && filteredTasks.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="py-10 text-center text-sm text-text-secondary"
                >
                  {t('data.ml.eval.loading')}
                </TableCell>
              </TableRow>
            ) : filteredTasks.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="py-10 text-center text-sm text-text-secondary"
                >
                  {t('data.ml.eval.empty')}
                </TableCell>
              </TableRow>
            ) : (
              filteredTasks.map((task) => (
                <TableRow key={task.task_id}>
                  <TableCell className="max-w-lg">
                    <div className="truncate" title={task.name}>
                      #{task.task_id} {task.name}
                    </div>
                    {task.description && (
                      <div className="mt-1 line-clamp-1 text-xs text-text-secondary">
                        {task.description}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-sm px-2 py-0.5 text-xs ${statusClass(task.status)}`}
                      >
                        {statusText(task.status)}
                      </span>
                      {task.raw_status && (
                        <span className="text-[11px] text-text-secondary">
                          {task.raw_status}
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="truncate">
                    {task.creator || '-'}
                  </TableCell>
                  <TableCell>{task.created_on || '-'}</TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDetailId(task.task_id)}
                      >
                        {t('data.ml.eval.actions.details')}
                      </Button>
                      {['pending', 'failed', 'stopped'].includes(
                        task.status,
                      ) && (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={busyId === task.task_id}
                          onClick={() => void operate(task, 'start')}
                        >
                          {t('data.ml.eval.actions.start')}
                        </Button>
                      )}
                      {['pending', 'running'].includes(task.status) && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-state-error"
                          disabled={busyId === task.task_id}
                          onClick={() => void operate(task, 'stop')}
                        >
                          {t('data.ml.eval.actions.stop')}
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {context && (
        <CreateEvaluationDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          context={context}
          templates={templates}
          onCreated={(created) => {
            setCreateOpen(false);
            void loadTasks();
            setDetailId(created.task_id);
          }}
        />
      )}

      <EvaluationDetailSheet
        taskId={detailId}
        open={Boolean(detailId)}
        onOpenChange={(open) => {
          if (!open) setDetailId(null);
        }}
        onChanged={() => void loadTasks()}
      />
    </div>
  );
}
