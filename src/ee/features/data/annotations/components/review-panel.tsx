import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { promptDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

import {
  getAnnotationRecord,
  listAnnotationRecords,
  reviewAnnotationBatch,
  reviewAnnotationRecord,
  type AnnotationRecord,
  type AnnotationRecordView,
} from '../api';

function prettyPayload(payload?: string | null): string {
  if (!payload) return '—';
  try {
    return JSON.stringify(JSON.parse(payload), null, 2);
  } catch {
    return payload;
  }
}

export function AnnotationReviewPanel({ taskId }: { taskId: number }) {
  const { t } = useTranslation();
  const [records, setRecords] = useState<AnnotationRecordView[]>([]);
  const [annotatorId, setAnnotatorId] = useState('');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [detailOpen, setDetailOpen] = useState(false);
  const [detail, setDetail] = useState<AnnotationRecord | null>(null);
  const [detailError, setDetailError] = useState('');
  const [detailLoading, setDetailLoading] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const result = await listAnnotationRecords(taskId, {
        annotatorId: annotatorId.trim() || undefined,
        limit: 200,
      });
      setRecords(result.items ?? []);
      setSelected(new Set());
    } catch (e) {
      setError((e as Error).message || String(e));
    } finally {
      setBusy(false);
    }
  }, [annotatorId, taskId]);

  useEffect(() => {
    void load();
  }, [load]);

  const openDetail = useCallback(async (recordId: number) => {
    setDetailOpen(true);
    setDetail(null);
    setDetailError('');
    setDetailLoading(true);
    try {
      const record = await getAnnotationRecord(recordId);
      setDetail(record);
    } catch (e) {
      setDetailError((e as Error).message || String(e));
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const review = async (
    recordIds: number[],
    decision: 'approved' | 'rejected',
  ) => {
    setBusy(true);
    setError('');
    try {
      const comment =
        decision === 'rejected'
          ? ((await promptDialog({
              title: t('data.annotations.review.rejectReason'),
            })) ?? '')
          : '';
      if (decision === 'rejected' && !comment.trim()) {
        return;
      }
      if (recordIds.length === 1) {
        await reviewAnnotationRecord(recordIds[0], decision, comment);
      } else {
        await reviewAnnotationBatch(recordIds, decision, comment);
      }
      await load();
    } catch (e) {
      setError((e as Error).message || String(e));
    } finally {
      setBusy(false);
    }
  };

  const pending = records.filter(
    (record) => record.status !== 'approved' && record.status !== 'rejected',
  );
  const allPendingSelected =
    pending.length > 0 && pending.every((record) => selected.has(record.id));

  return (
    <div className="flex flex-col gap-3 pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="w-56"
          value={annotatorId}
          onChange={(event) => setAnnotatorId(event.target.value)}
          placeholder={t('data.annotations.review.pickAnnotator')}
        />
        <Button
          variant="outline"
          size="sm"
          onClick={() => void load()}
          disabled={busy}
        >
          {t('data.annotations.review.load')}
        </Button>
        <Button
          size="sm"
          disabled={busy || selected.size === 0}
          onClick={() => void review([...selected], 'approved')}
        >
          {t('data.annotations.review.batchApprove')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={busy || selected.size === 0}
          onClick={() => void review([...selected], 'rejected')}
        >
          {t('data.annotations.review.reject')}
        </Button>
      </div>

      {error && (
        <div className="rounded-md border border-state-error/40 bg-state-error/5 px-3 py-2 text-sm text-state-error">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-border-button">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-12">
                <Checkbox
                  checked={allPendingSelected}
                  onCheckedChange={(checked) =>
                    setSelected(
                      checked
                        ? new Set(pending.map((record) => record.id))
                        : new Set(),
                    )
                  }
                />
              </TableHead>
              <TableHead className="w-40">
                {t('data.annotations.progress.user')}
              </TableHead>
              <TableHead>{t('data.annotations.review.prompt')}</TableHead>
              <TableHead>{t('data.annotations.review.answer')}</TableHead>
              <TableHead className="w-20">
                {t('data.annotations.review.round')}
              </TableHead>
              <TableHead className="w-24">
                {t('data.annotations.col.status')}
              </TableHead>
              <TableHead className="w-40">
                {t('data.annotations.col.actions')}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {records.map((record) => (
              <TableRow key={record.id}>
                <TableCell>
                  <Checkbox
                    checked={selected.has(record.id)}
                    disabled={
                      record.status === 'approved' ||
                      record.status === 'rejected'
                    }
                    onCheckedChange={(checked) =>
                      setSelected((current) => {
                        const next = new Set(current);
                        if (checked) next.add(record.id);
                        else next.delete(record.id);
                        return next;
                      })
                    }
                  />
                </TableCell>
                <TableCell>{record.annotatorId}</TableCell>
                <TableCell
                  className="max-w-80 truncate"
                  title={record.contentPrompt ?? ''}
                >
                  {record.contentPrompt || '—'}
                </TableCell>
                <TableCell
                  className="max-w-96 truncate"
                  title={record.payload ?? ''}
                >
                  {record.payload || '—'}
                </TableCell>
                <TableCell>{record.round}</TableCell>
                <TableCell>{record.status}</TableCell>
                <TableCell>
                  <div className="flex gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void openDetail(record.id)}
                      data-testid={`annotation-record-detail-${record.id}`}
                    >
                      {t('data.annotations.review.detail', {
                        defaultValue: '详情',
                      })}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={
                        busy ||
                        record.status === 'approved' ||
                        record.status === 'rejected'
                      }
                      onClick={() => void review([record.id], 'approved')}
                    >
                      {t('data.annotations.review.approve')}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={
                        busy ||
                        record.status === 'approved' ||
                        record.status === 'rejected'
                      }
                      onClick={() => void review([record.id], 'rejected')}
                    >
                      {t('data.annotations.review.reject')}
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {busy && (
        <p className="text-sm text-text-secondary">
          {t('data.annotations.review.loadingRecords')}
        </p>
      )}
      {!busy && records.length === 0 && (
        <p className="text-sm text-text-secondary">
          {t('data.annotations.review.empty')}
        </p>
      )}

      <Sheet open={detailOpen} onOpenChange={setDetailOpen}>
        <SheetContent className="w-[min(640px,96vw)] max-w-none overflow-y-auto">
          <SheetHeader>
            <SheetTitle>
              {t('data.annotations.review.detailTitle', {
                defaultValue: '标注记录详情',
              })}
            </SheetTitle>
            <SheetDescription>
              {t('data.annotations.review.detailDescription', {
                defaultValue: '查看该条记录的完整题目与标注内容。',
              })}
            </SheetDescription>
          </SheetHeader>
          <div
            className="mt-4 flex flex-col gap-3"
            data-testid="annotation-record-detail"
          >
            {detailLoading && (
              <p className="text-sm text-text-secondary">
                {t('data.annotations.loading')}
              </p>
            )}
            {detailError && (
              <p role="alert" className="text-sm text-state-error">
                {detailError}
              </p>
            )}
            {detail && (
              <>
                <dl className="grid grid-cols-2 gap-2 text-sm">
                  <dt className="text-text-secondary">
                    {t('data.annotations.review.recordId')}
                  </dt>
                  <dd>{detail.id}</dd>
                  <dt className="text-text-secondary">
                    {t('data.annotations.progress.user')}
                  </dt>
                  <dd>{detail.annotatorId || '—'}</dd>
                  <dt className="text-text-secondary">
                    {t('data.annotations.review.round')}
                  </dt>
                  <dd>{detail.round}</dd>
                  <dt className="text-text-secondary">
                    {t('data.annotations.col.status')}
                  </dt>
                  <dd>{detail.status}</dd>
                  <dt className="text-text-secondary">
                    {t('data.annotations.review.submittedAt')}
                  </dt>
                  <dd>{detail.submittedAt || '—'}</dd>
                  <dt className="text-text-secondary">
                    {t('data.annotations.review.taskId')}
                  </dt>
                  <dd>{detail.taskId}</dd>
                  <dt className="text-text-secondary">
                    {t('data.annotations.review.itemId')}
                  </dt>
                  <dd>{detail.itemId}</dd>
                </dl>
                <section>
                  <h3 className="text-sm font-medium">
                    {t('data.annotations.review.answer')}
                  </h3>
                  <pre className="mt-1 max-h-80 overflow-auto whitespace-pre-wrap rounded-md bg-bg-card p-2 text-xs">
                    {prettyPayload(detail.payload)}
                  </pre>
                </section>
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
