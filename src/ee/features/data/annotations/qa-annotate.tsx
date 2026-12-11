/**
 * 我的标注工作台（/aihub/dev/annotations/qa/:id/annotate）。
 *
 * 只列分给当前用户的条目（后端 mine=true 强制）；选中条目后编辑草稿/提交。
 * 题干来自任务条目快照（D43-B）；历史任务无快照时显示「内容不可用」。
 */
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

import {
  AnnotationApiError,
  getAnnotationTask,
  getMyAnnotationRecord,
  listAnnotationItems,
  saveMyAnnotationRecord,
  type AnnotationItem,
  type AnnotationTask,
} from './api';
import {
  loadAnnotationItemContent,
  writeAnnotationItemContent,
} from './source/dataset-source';

const ITEM_STATUS_BADGE: Record<string, string> = {
  pending: 'bg-bg-secondary text-text-secondary',
  annotating: 'bg-accent-primary/10 text-accent-primary',
  submitted: 'bg-state-warning/10 text-state-warning',
  approved: 'bg-state-success/10 text-state-success',
  rejected: 'bg-state-error/10 text-state-error',
};

export default function AnnotationAnnotate() {
  const { t } = useTranslation();
  const { id } = useParams();
  const taskId = Number(id);
  const navigate = useNavigate();

  const [task, setTask] = useState<AnnotationTask | null>(null);
  const [items, setItems] = useState<AnnotationItem[]>([]);
  const [activeId, setActiveId] = useState<number>(0);
  const [prompt, setPrompt] = useState('');
  const [response, setResponse] = useState('');
  const [recordStatus, setRecordStatus] = useState<string>('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  const active = items.find((it) => it.id === activeId) ?? null;
  const readOnly =
    recordStatus === 'submitted' ||
    recordStatus === 'approved' ||
    (task != null &&
      (task.status === 'stopped' || task.status === 'completed'));

  const loadItems = useCallback(async () => {
    if (!Number.isFinite(taskId) || taskId <= 0) return;
    try {
      const [d, list] = await Promise.all([
        getAnnotationTask(taskId),
        listAnnotationItems(taskId, { mine: true, limit: 500 }),
      ]);
      setTask(d.task);
      setItems(list.items ?? []);
      setActiveId((prev) => prev || list.items?.[0]?.id || 0);
    } catch (e) {
      setError((e as AnnotationApiError).message || String(e));
    }
  }, [taskId]);

  useEffect(() => {
    void loadItems();
  }, [loadItems]);

  useEffect(() => {
    if (!activeId || !task) return;
    const item = items.find((it) => it.id === activeId);
    if (!item) return;
    setPrompt('');
    setResponse('');
    void Promise.all([
      loadAnnotationItemContent({
        datasetId: task.datasetId,
        datasetItemId: item.datasetItemId,
        contentSnapshot: item.contentSnapshot,
      }),
      getMyAnnotationRecord(activeId),
    ])
      .then(([content, { record }]) => {
        setPrompt(content.prompt);
        setResponse(content.response);
        if (!content.supported) {
          setInfo(
            content.reason || t('data.annotations.annotate.contentRestricted'),
          );
        }
        if (!record) {
          setRecordStatus('');
          return;
        }
        setRecordStatus(record.status);
        try {
          const payload = JSON.parse(record.payload ?? '{}') as {
            prompt?: string;
            response?: string;
          };
          if (payload.prompt) setPrompt(payload.prompt);
          if (payload.response !== undefined) setResponse(payload.response);
        } catch {
          // 记录 payload 非法时保留数据集中的真实内容
        }
      })
      .catch((e) => setError((e as AnnotationApiError).message || String(e)));
  }, [activeId, items, task]);

  const save = useCallback(
    async (submit: boolean) => {
      if (!activeId) return;
      if (!prompt.trim() && !response.trim()) {
        setError(t('data.annotations.annotate.emptyContent'));
        return;
      }
      setBusy(true);
      setError('');
      setInfo('');
      try {
        const rec = await saveMyAnnotationRecord(
          activeId,
          { prompt, response },
          submit,
        );
        setRecordStatus(rec.status);
        if (submit && active && task) {
          try {
            const write = await writeAnnotationItemContent(
              {
                datasetId: task.datasetId,
                datasetItemId: active.datasetItemId,
              },
              prompt,
              response,
            );
            setInfo(
              write.supported
                ? t('data.annotations.annotate.submitted')
                : t('data.annotations.annotate.syncUnsupported'),
            );
          } catch (writeError) {
            setInfo(t('data.annotations.annotate.syncFailed'));
            setError((writeError as Error).message);
          }
        } else {
          setInfo(t('data.annotations.annotate.draftSaved'));
        }
        await loadItems();
      } catch (e) {
        setError((e as AnnotationApiError).message || String(e));
      } finally {
        setBusy(false);
      }
    },
    [active, activeId, task, prompt, response, loadItems, t],
  );

  return (
    <div
      className="flex flex-col gap-4 p-4 md:p-6"
      data-testid="annotation-annotate"
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h2 className="text-lg font-medium">
            {task ? task.title : t('data.annotations.annotate.title')}
          </h2>
          <p className="text-sm text-text-secondary">
            {t('data.annotations.annotate.subtitle')}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate('..', { relative: 'path' })}
          >
            {t('data.annotations.back')}
          </Button>
        </div>
      </header>

      {error && (
        <div className="rounded-md border border-state-error/40 bg-state-error/5 px-3 py-2 text-sm text-state-error">
          {error}
        </div>
      )}
      {info && (
        <div
          className="rounded-md border border-state-success/40 bg-state-success/5 px-3 py-2 text-sm text-state-success"
          data-testid="annotation-annotate-info"
        >
          {info}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-[18rem_1fr]">
        <aside className="flex max-h-[36rem] flex-col gap-1 overflow-auto rounded-lg border border-border-button p-2">
          {items.length === 0 && (
            <p
              className="p-2 text-sm text-text-secondary"
              data-testid="annotation-my-items-empty"
            >
              {t('data.annotations.annotate.noItems')}
            </p>
          )}
          {items.map((it) => (
            <button
              key={it.id}
              type="button"
              onClick={() => setActiveId(it.id)}
              data-testid={`annotation-item-${it.id}`}
              className={cn(
                'flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm',
                it.id === activeId
                  ? 'bg-bg-secondary'
                  : 'hover:bg-bg-secondary',
              )}
            >
              <span className="truncate">
                #{it.seq} {it.datasetItemId}
              </span>
              <span
                className={cn(
                  'shrink-0 rounded-md px-1 text-xs',
                  ITEM_STATUS_BADGE[it.status] ?? '',
                )}
              >
                {t(`data.annotations.itemStatus.${it.status}`, {
                  defaultValue: it.status,
                })}
              </span>
            </button>
          ))}
        </aside>

        <section className="flex flex-col gap-3 rounded-lg border border-border-button p-3">
          {!active && (
            <p className="text-sm text-text-secondary">
              {t('data.annotations.annotate.pick')}
            </p>
          )}
          {active && (
            <>
              <div className="flex items-center gap-2">
                <Badge variant="secondary">#{active.seq}</Badge>
                <span className="text-xs text-text-secondary">
                  {active.datasetItemId}
                </span>
                {recordStatus && (
                  <span className="text-xs text-text-secondary">
                    {t('data.annotations.annotate.recordStatus')}:{' '}
                    {recordStatus}
                  </span>
                )}
              </div>
              <label className="flex flex-col gap-1 text-sm">
                <span>{t('data.annotations.annotate.prompt')}</span>
                <Textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  rows={4}
                  readOnly={readOnly}
                  placeholder={
                    prompt
                      ? undefined
                      : t('data.annotations.annotate.noSnapshot')
                  }
                  data-testid="annotation-prompt"
                />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                <span>{t('data.annotations.annotate.response')}</span>
                <Textarea
                  value={response}
                  onChange={(e) => setResponse(e.target.value)}
                  rows={6}
                  readOnly={readOnly}
                  data-testid="annotation-response"
                />
              </label>
              {readOnly && (
                <p className="text-xs text-text-secondary">
                  {t('data.annotations.annotate.readOnly')}
                </p>
              )}
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy || readOnly}
                  onClick={() => void save(false)}
                  data-testid="annotation-save-draft"
                >
                  {t('data.annotations.annotate.saveDraft')}
                </Button>
                <Button
                  size="sm"
                  disabled={busy || readOnly}
                  onClick={async () => {
                    const ok = await confirmDialog({
                      title: t('data.annotations.annotate.submitConfirm'),
                    });
                    if (!ok) return;
                    void save(true);
                  }}
                  data-testid="annotation-submit"
                >
                  {t('data.annotations.annotate.submit')}
                </Button>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
