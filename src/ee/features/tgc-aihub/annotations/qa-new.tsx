/**
 * 新建标注任务（/aihub/dev/annotations/qa/new）。
 *
 * 数据来源：知识库数据集 → 文档 → chunk（复用既有 knowledge-service 的 REST 客户端）。
 * 提交时带 prompt 快照（D43-B）：服务端写入 annotation_item.content_snapshot。
 * 仅管理员可用（后端 403；前端隐藏入口 + 提交失败提示）。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

import kbService, { listDataset, listDocument } from '@/services/knowledge-service';

import { AnnotationApiError, createAnnotationTask, type CreateTaskItem } from './api';

interface DocOption {
  id: string;
  name: string;
}

interface ChunkOption {
  id: string;
  content: string;
}

interface Props {
  /** 测试注入口：默认走真实 knowledge-service。 */
  loaders?: {
    datasets: () => Promise<{ id: string; name: string }[]>;
    documents: (datasetId: string) => Promise<DocOption[]>;
    chunks: (datasetId: string, documentId: string) => Promise<ChunkOption[]>;
  };
}

export default function AnnotationTaskNew({ loaders }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [datasetId, setDatasetId] = useState('');
  const [documentId, setDocumentId] = useState('');
  const [instruction, setInstruction] = useState('');
  const [mode, setMode] = useState<'single' | 'split'>('split');
  const [reviewEnabled, setReviewEnabled] = useState(true);
  const [deadline, setDeadline] = useState('');
  const [selected, setSelected] = useState<Record<string, ChunkOption>>({});
  const [datasets, setDatasets] = useState<{ id: string; name: string }[]>([]);
  const [documents, setDocuments] = useState<DocOption[]>([]);
  const [chunks, setChunks] = useState<ChunkOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const selectedCount = useMemo(() => Object.keys(selected).length, [selected]);

  useEffect(() => {
    const loader =
      loaders?.datasets ??
      (async () => {
        const res = await listDataset();
        const list = (res?.data?.data ?? []) as { id: string; name: string }[];
        return list.map((d) => ({ id: String(d.id), name: d.name }));
      });
    void loader()
      .then(setDatasets)
      .catch((e) => setError((e as Error).message || String(e)));
  }, [loaders]);

  useEffect(() => {
    if (!datasetId) {
      setDocuments([]);
      setDocumentId('');
      setChunks([]);
      return;
    }
    const loader =
      loaders?.documents ??
      (async (ds: string) => {
        const res = await listDocument({ id: ds });
        const docs = (res?.data?.data?.docs ?? []) as { id: string; name: string }[];
        return docs.map((d) => ({ id: String(d.id), name: d.name }));
      });
    void loader(datasetId)
      .then((docs) => {
        setDocuments(docs);
        setDocumentId(docs[0]?.id ?? '');
      })
      .catch((e) => setError((e as Error).message || String(e)));
  }, [datasetId, loaders]);

  useEffect(() => {
    if (!datasetId || !documentId) {
      setChunks([]);
      return;
    }
    const loader =
      loaders?.chunks ??
      (async (ds: string, doc: string) => {
        // knowledge-service 的 chunkList 从 dataset_id/document_id 取路径参数
        const res = await kbService.chunkList({
          dataset_id: ds,
          document_id: doc,
          page_size: 100,
        });
        const list = (res?.data?.data?.chunks ?? []) as { id: string; content: string }[];
        return list.map((c) => ({ id: String(c.id), content: c.content ?? '' }));
      });
    void loader(datasetId, documentId)
      .then(setChunks)
      .catch((e) => setError((e as Error).message || String(e)));
  }, [datasetId, documentId, loaders]);

  const toggleChunk = useCallback((chunk: ChunkOption, checked: boolean) => {
    setSelected((prev) => {
      const next = { ...prev };
      if (checked) next[chunk.id] = chunk;
      else delete next[chunk.id];
      return next;
    });
  }, []);

  const submit = useCallback(async () => {
    setError('');
    if (!title.trim()) {
      setError(t('tgcAihub.annotations.new.titleRequired'));
      return;
    }
    if (!datasetId) {
      setError(t('tgcAihub.annotations.new.datasetRequired'));
      return;
    }
    if (selectedCount === 0) {
      setError(t('tgcAihub.annotations.new.itemsRequired'));
      return;
    }
    const items: CreateTaskItem[] = Object.values(selected).map((c) => ({
      itemId: c.id,
      prompt: c.content,
    }));
    setLoading(true);
    try {
      const task = await createAnnotationTask({
        title: title.trim(),
        datasetId,
        instruction: instruction.trim() || undefined,
        mode,
        reviewEnabled,
        items,
        deadlineAt: deadline || undefined,
      });
      navigate(`../${task.id}`, { relative: 'path' });
    } catch (e) {
      const err = e as AnnotationApiError;
      setError(err.message || String(e));
    } finally {
      setLoading(false);
    }
  }, [title, datasetId, instruction, mode, reviewEnabled, selected, selectedCount, deadline, navigate, t]);

  return (
    <div className="flex max-w-3xl flex-col gap-4 p-4 md:p-6" data-testid="annotation-new-task-page">
      <header className="flex flex-col gap-1">
        <h2 className="text-lg font-medium">{t('tgcAihub.annotations.new.title')}</h2>
        <p className="text-sm text-text-secondary">{t('tgcAihub.annotations.new.subtitle')}</p>
      </header>

      {error && (
        <div className="rounded-md border border-state-error/40 bg-state-error/5 px-3 py-2 text-sm text-state-error">
          {error}
        </div>
      )}

      <label className="flex flex-col gap-1 text-sm">
        <span>
          {t('tgcAihub.annotations.new.name')}
          <span className="text-state-error"> *</span>
        </span>
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t('tgcAihub.annotations.new.namePlaceholder')}
          data-testid="annotation-new-title"
        />
      </label>

      <div className="grid gap-3 md:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm">
          <span>
            {t('tgcAihub.annotations.new.dataset')}
            <span className="text-state-error"> *</span>
          </span>
          <Select value={datasetId || 'none'} onValueChange={(v) => setDatasetId(v === 'none' ? '' : v)}>
            <SelectTrigger data-testid="annotation-new-dataset">
              <SelectValue placeholder={t('tgcAihub.annotations.new.datasetPlaceholder')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{t('tgcAihub.annotations.new.datasetPlaceholder')}</SelectItem>
              {datasets.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>

        <label className="flex flex-col gap-1 text-sm">
          <span>{t('tgcAihub.annotations.new.document')}</span>
          <Select
            value={documentId || 'none'}
            onValueChange={(v) => setDocumentId(v === 'none' ? '' : v)}
            disabled={!datasetId}
          >
            <SelectTrigger data-testid="annotation-new-document">
              <SelectValue placeholder={t('tgcAihub.annotations.new.documentPlaceholder')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{t('tgcAihub.annotations.new.documentPlaceholder')}</SelectItem>
              {documents.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <label className="flex flex-col gap-1 text-sm">
          <span>{t('tgcAihub.annotations.new.mode')}</span>
          <Select value={mode} onValueChange={(v) => setMode(v as 'single' | 'split')}>
            <SelectTrigger data-testid="annotation-new-mode">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="split">{t('tgcAihub.annotations.mode.split')}</SelectItem>
              <SelectItem value="single">{t('tgcAihub.annotations.mode.single')}</SelectItem>
            </SelectContent>
          </Select>
        </label>

        <label className="flex flex-col gap-1 text-sm">
          <span>{t('tgcAihub.annotations.new.deadline')}</span>
          <Input
            type="date"
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
            data-testid="annotation-new-deadline"
          />
        </label>

        <label className="flex items-center gap-2 pt-6 text-sm">
          <Checkbox
            checked={reviewEnabled}
            onCheckedChange={(v) => setReviewEnabled(Boolean(v))}
            data-testid="annotation-new-review"
          />
          <span>{t('tgcAihub.annotations.new.reviewEnabled')}</span>
        </label>
      </div>

      <label className="flex flex-col gap-1 text-sm">
        <span>{t('tgcAihub.annotations.new.instruction')}</span>
        <Textarea
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          rows={3}
          placeholder={t('tgcAihub.annotations.new.instructionPlaceholder')}
          data-testid="annotation-new-instruction"
        />
      </label>

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium">{t('tgcAihub.annotations.new.items')}</h3>
          <span className="text-xs text-text-secondary">
            {t('tgcAihub.annotations.new.selected', { count: selectedCount })}
          </span>
        </div>
        {!documentId && (
          <p className="text-sm text-text-secondary">{t('tgcAihub.annotations.new.pickDocFirst')}</p>
        )}
        {documentId && chunks.length === 0 && (
          <p className="text-sm text-text-secondary">{t('tgcAihub.annotations.new.noChunks')}</p>
        )}
        <ul className="flex max-h-80 flex-col gap-1 overflow-auto rounded-md border border-border-button p-2">
          {chunks.map((c) => (
            <li
              key={c.id}
              className="flex items-start gap-2 rounded px-1 py-1 text-sm hover:bg-bg-secondary"
            >
              <Checkbox
                checked={Boolean(selected[c.id])}
                onCheckedChange={(v) => toggleChunk(c, Boolean(v))}
                data-testid={`annotation-chunk-${c.id}`}
              />
              <div className="min-w-0">
                <div className="truncate" title={c.content}>
                  {c.content || c.id}
                </div>
                <div className="text-xs text-text-secondary">{c.id}</div>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => navigate('..')}>
          {t('tgcAihub.annotations.cancel')}
        </Button>
        <Button onClick={() => void submit()} disabled={loading} data-testid="annotation-new-submit">
          {t('tgcAihub.annotations.new.create')}
        </Button>
      </div>
    </div>
  );
}
