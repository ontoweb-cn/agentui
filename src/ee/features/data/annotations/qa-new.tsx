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

import kbService, {
  listDataset,
  listDocument,
} from '@/services/knowledge-service';

import { AnnotationApiError, createAnnotationTask } from './api';
import { encodeKnowledgeItemRef } from './source/dataset-source';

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
  const [datasetLoading, setDatasetLoading] = useState(false);
  const [datasetError, setDatasetError] = useState('');
  const [datasetRetry, setDatasetRetry] = useState(0);
  const [documentLoading, setDocumentLoading] = useState(false);
  const [documentError, setDocumentError] = useState('');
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
    setDatasetLoading(true);
    setDatasetError('');
    void loader()
      .then(setDatasets)
      .catch((e) => {
        setDatasets([]);
        setDatasetError((e as Error).message || String(e));
      })
      .finally(() => setDatasetLoading(false));
  }, [datasetRetry, loaders]);

  useEffect(() => {
    if (!datasetId) {
      setDocuments([]);
      setDocumentId('');
      setChunks([]);
      setDocumentError('');
      setDocumentLoading(false);
      return;
    }
    const loader =
      loaders?.documents ??
      (async (ds: string) => {
        const res = await listDocument({ id: ds });
        const docs = (res?.data?.data?.docs ?? []) as {
          id: string;
          name: string;
        }[];
        return docs.map((d) => ({ id: String(d.id), name: d.name }));
      });
    setDocumentLoading(true);
    setDocumentError('');
    void loader(datasetId)
      .then((docs) => {
        setDocuments(docs);
        setDocumentId(docs[0]?.id ?? '');
      })
      .catch((e) => {
        setDocuments([]);
        setDocumentId('');
        setChunks([]);
        setDocumentError((e as Error).message || String(e));
      })
      .finally(() => setDocumentLoading(false));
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
        const list = (res?.data?.data?.chunks ?? []) as {
          id: string;
          content: string;
        }[];
        return list.map((c) => ({
          id: String(c.id),
          content: c.content ?? '',
        }));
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
      setError(t('data.annotations.new.titleRequired'));
      return;
    }
    if (!datasetId) {
      setError(t('data.annotations.new.datasetRequired'));
      return;
    }
    if (selectedCount === 0) {
      setError(t('data.annotations.new.itemsRequired'));
      return;
    }
    const itemIds = Object.values(selected).map((chunk) =>
      encodeKnowledgeItemRef({
        datasetId,
        documentId,
        chunkId: chunk.id,
      }),
    );
    setLoading(true);
    try {
      const task = await createAnnotationTask({
        title: title.trim(),
        datasetId,
        instruction: instruction.trim() || undefined,
        mode,
        reviewEnabled,
        itemIds,
        deadlineAt: deadline || undefined,
      });
      navigate(`../${task.id}`, { relative: 'path' });
    } catch (e) {
      const err = e as AnnotationApiError;
      setError(err.message || String(e));
    } finally {
      setLoading(false);
    }
  }, [
    title,
    datasetId,
    documentId,
    instruction,
    mode,
    reviewEnabled,
    selected,
    selectedCount,
    deadline,
    navigate,
    t,
  ]);

  return (
    <div
      className="flex max-w-3xl flex-col gap-4 p-4 md:p-6"
      data-testid="annotation-new-task-page"
    >
      <header className="flex flex-col gap-1">
        <h2 className="text-lg font-medium">
          {t('data.annotations.new.title')}
        </h2>
        <p className="text-sm text-text-secondary">
          {t('data.annotations.new.subtitle')}
        </p>
      </header>

      {error && (
        <div className="rounded-md border border-state-error/40 bg-state-error/5 px-3 py-2 text-sm text-state-error">
          {error}
        </div>
      )}

      <label className="flex flex-col gap-1 text-sm">
        <span>
          {t('data.annotations.new.name')}
          <span className="text-state-error"> *</span>
        </span>
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t('data.annotations.new.namePlaceholder')}
          data-testid="annotation-new-title"
        />
      </label>

      <div className="grid gap-3 md:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm">
          <span>
            {t('data.annotations.new.dataset')}
            <span className="text-state-error"> *</span>
          </span>
          <Select
            value={datasetId || 'none'}
            onValueChange={(v) => setDatasetId(v === 'none' ? '' : v)}
            disabled={datasetLoading}
          >
            <SelectTrigger data-testid="annotation-new-dataset">
              <SelectValue
                placeholder={t('data.annotations.new.datasetPlaceholder')}
              />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">
                {t('data.annotations.new.datasetPlaceholder')}
              </SelectItem>
              {datasets.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {datasetLoading && (
            <span className="text-xs text-text-secondary">
              {t('data.annotations.new.loadingDatasets')}
            </span>
          )}
          {datasetError && (
            <div className="flex items-center justify-between gap-2 text-xs text-state-error">
              <span>
                {t('data.annotations.new.datasetLoadFailed', {
                  message: datasetError,
                })}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setDatasetRetry((value) => value + 1)}
              >
                {t('data.annotations.retry')}
              </Button>
            </div>
          )}
        </label>

        <label className="flex flex-col gap-1 text-sm">
          <span>{t('data.annotations.new.document')}</span>
          <Select
            value={documentId || 'none'}
            onValueChange={(v) => setDocumentId(v === 'none' ? '' : v)}
            disabled={
              !datasetId ||
              documentLoading ||
              Boolean(documentError) ||
              documents.length === 0
            }
          >
            <SelectTrigger data-testid="annotation-new-document">
              <SelectValue
                placeholder={t('data.annotations.new.documentPlaceholder')}
              />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">
                {t('data.annotations.new.documentPlaceholder')}
              </SelectItem>
              {documents.map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {d.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {documentLoading && (
            <span className="text-xs text-text-secondary">
              {t('data.annotations.new.loadingDocuments')}
            </span>
          )}
          {!documentLoading &&
            !documentError &&
            datasetId &&
            documents.length === 0 && (
              <span className="text-xs text-text-secondary">
                {t('data.annotations.new.noDocuments')}
              </span>
            )}
          {documentError && (
            <span className="text-xs text-state-error">
              {t('data.annotations.new.documentLoadFailed', {
                message: documentError,
              })}
            </span>
          )}
        </label>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <label className="flex flex-col gap-1 text-sm">
          <span>{t('data.annotations.new.mode')}</span>
          <Select
            value={mode}
            onValueChange={(v) => setMode(v as 'single' | 'split')}
          >
            <SelectTrigger data-testid="annotation-new-mode">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="split">
                {t('data.annotations.mode.split')}
              </SelectItem>
              <SelectItem value="single">
                {t('data.annotations.mode.single')}
              </SelectItem>
            </SelectContent>
          </Select>
        </label>

        <label className="flex flex-col gap-1 text-sm">
          <span>{t('data.annotations.new.deadline')}</span>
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
          <span>{t('data.annotations.new.reviewEnabled')}</span>
        </label>
      </div>

      <label className="flex flex-col gap-1 text-sm">
        <span>{t('data.annotations.new.instruction')}</span>
        <Textarea
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          rows={3}
          placeholder={t('data.annotations.new.instructionPlaceholder')}
          data-testid="annotation-new-instruction"
        />
      </label>

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium">
            {t('data.annotations.new.items')}
          </h3>
          <span className="text-xs text-text-secondary">
            {t('data.annotations.new.selected', { count: selectedCount })}
          </span>
        </div>
        {!documentId && (
          <p className="text-sm text-text-secondary">
            {t('data.annotations.new.pickDocFirst')}
          </p>
        )}
        {documentId && chunks.length === 0 && (
          <p className="text-sm text-text-secondary">
            {t('data.annotations.new.noChunks')}
          </p>
        )}
        <ul className="flex max-h-80 flex-col gap-1 overflow-auto rounded-md border border-border-button p-2">
          {chunks.map((c) => (
            <li
              key={c.id}
              className="flex items-start gap-2 rounded-md px-1 py-1 text-sm hover:bg-bg-secondary"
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
          {t('data.annotations.cancel')}
        </Button>
        <Button
          onClick={() => void submit()}
          disabled={loading}
          data-testid="annotation-new-submit"
        >
          {t('data.annotations.new.create')}
        </Button>
      </div>
    </div>
  );
}
