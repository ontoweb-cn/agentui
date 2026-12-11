import type { TgcTask } from '@/ee/features/tasks/api';
import type { ModelTaskRecord, TaskLifecycleStatus } from './types';

const TASK_STATUSES = new Set<TaskLifecycleStatus>([
  'draft',
  'queued',
  'running',
  'succeeded',
  'failed',
  'cancelled',
  'paused',
  'unknown',
]);

export function normalizeTaskStatus(
  value?: string | null,
): TaskLifecycleStatus {
  const status = String(value ?? '').toLowerCase() as TaskLifecycleStatus;
  return TASK_STATUSES.has(status) ? status : 'unknown';
}

export function toModelTask(task: TgcTask): ModelTaskRecord {
  return {
    id: task.taskUid,
    title: task.title || task.taskUid,
    status: normalizeTaskStatus(task.status),
    progress: task.progress,
    source: task.source,
    bizType: task.bizType,
    description: task.progressMsg ?? task.error ?? null,
    createdBy: task.createdBy ?? task.ownerName ?? null,
    createdAt: task.createdAt ?? null,
  };
}
