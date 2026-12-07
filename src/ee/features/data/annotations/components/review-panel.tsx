import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

import {
  listAnnotationRecords,
  reviewAnnotationBatch,
  reviewAnnotationRecord,
  type AnnotationRecordView,
} from '../api';

export function AnnotationReviewPanel({ taskId }: { taskId: number }) {
  const { t } = useTranslation();
  const [records, setRecords] = useState<AnnotationRecordView[]>([]);
  const [annotatorId, setAnnotatorId] = useState('');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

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

  const review = async (
    recordIds: number[],
    decision: 'approved' | 'rejected',
  ) => {
    setBusy(true);
    setError('');
    try {
      const comment =
        decision === 'rejected'
          ? window.prompt(t('tgcAihub.annotations.review.rejectReason'), '') ?? ''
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
          placeholder={t('tgcAihub.annotations.review.pickAnnotator')}
        />
        <Button variant="outline" size="sm" onClick={() => void load()} disabled={busy}>
          {t('tgcAihub.annotations.review.load')}
        </Button>
        <Button
          size="sm"
          disabled={busy || selected.size === 0}
          onClick={() => void review([...selected], 'approved')}
        >
          {t('tgcAihub.annotations.review.batchApprove')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={busy || selected.size === 0}
          onClick={() => void review([...selected], 'rejected')}
        >
          {t('tgcAihub.annotations.review.reject')}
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
                      checked ? new Set(pending.map((record) => record.id)) : new Set(),
                    )
                  }
                />
              </TableHead>
              <TableHead className="w-40">标注员</TableHead>
              <TableHead>题目</TableHead>
              <TableHead>标注内容</TableHead>
              <TableHead className="w-20">轮次</TableHead>
              <TableHead className="w-24">状态</TableHead>
              <TableHead className="w-40">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {records.map((record) => (
              <TableRow key={record.id}>
                <TableCell>
                  <Checkbox
                    checked={selected.has(record.id)}
                    disabled={
                      record.status === 'approved' || record.status === 'rejected'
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
                <TableCell className="max-w-80 truncate" title={record.contentPrompt ?? ''}>
                  {record.contentPrompt || '—'}
                </TableCell>
                <TableCell className="max-w-96 truncate" title={record.payload ?? ''}>
                  {record.payload || '—'}
                </TableCell>
                <TableCell>{record.round}</TableCell>
                <TableCell>{record.status}</TableCell>
                <TableCell>
                  <div className="flex gap-1">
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
                      {t('tgcAihub.annotations.review.approve')}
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
                      {t('tgcAihub.annotations.review.reject')}
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {busy && <p className="text-sm text-text-secondary">正在加载审核记录…</p>}
      {!busy && records.length === 0 && (
        <p className="text-sm text-text-secondary">
          {t('tgcAihub.annotations.review.empty')}
        </p>
      )}
    </div>
  );
}
