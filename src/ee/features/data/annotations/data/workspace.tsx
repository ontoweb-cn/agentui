import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
import { Textarea } from '@/components/ui/textarea';
import { Plus, Upload } from 'lucide-react';

import {
  createDatasetItem,
  getDataset,
  importDatasetItems,
  listDatasetItems,
  saveDatasetItem,
} from '../../datasets/aidevops-api';
import {
  annotationStatusLabel,
  datasetKindLabel,
  publicationStatusLabel,
} from '../../datasets/labels';
import type { DatasetItem } from '../../datasets/types';

interface ItemDraft {
  prompt: string;
  response: string;
}

const EMPTY_DRAFT: ItemDraft = { prompt: '', response: '' };
const EMPTY_ITEMS: DatasetItem[] = [];

export default function DataAnnotationWorkspace() {
  const { t } = useTranslation();
  const { datasetId = '' } = useParams();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState('all');
  const [editing, setEditing] = useState<DatasetItem | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [draft, setDraft] = useState<ItemDraft>(EMPTY_DRAFT);
  const [importText, setImportText] = useState('');
  const [actionError, setActionError] = useState('');

  const dataset = useQuery({
    queryKey: ['dataset', 'aidevops', datasetId],
    queryFn: () => getDataset(datasetId),
    enabled: Boolean(datasetId),
  });
  const items = useQuery({
    queryKey: [
      'dataset-items',
      datasetId,
      dataset.data?.version,
      dataset.data?.raw?.segment,
      status,
    ],
    queryFn: () =>
      listDatasetItems({
        datasetId,
        version: dataset.data?.version ?? '',
        segment: String(dataset.data?.raw?.segment ?? ''),
        page: 1,
        pageSize: 500,
        status,
      }),
    enabled: Boolean(dataset.data),
  });

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ['dataset-items', datasetId] });

  const save = useMutation({
    mutationFn: (input: { itemId: string; draft: ItemDraft }) =>
      saveDatasetItem({
        datasetId,
        version: dataset.data?.version ?? '',
        segment: String(dataset.data?.raw?.segment ?? ''),
        itemId: input.itemId,
        prompt: input.draft.prompt,
        response: input.draft.response,
      }),
    onSuccess: async () => {
      setEditing(null);
      setActionError('');
      await invalidate();
    },
    onError: (error) => setActionError((error as Error).message),
  });

  const create = useMutation({
    mutationFn: (value: ItemDraft) =>
      createDatasetItem({
        datasetId,
        version: dataset.data?.version ?? '',
        segment: String(dataset.data?.raw?.segment ?? ''),
        prompt: value.prompt,
        response: value.response,
      }),
    onSuccess: async () => {
      setCreateOpen(false);
      setDraft(EMPTY_DRAFT);
      setActionError('');
      await invalidate();
    },
    onError: (error) => setActionError((error as Error).message),
  });

  const importItems = useMutation({
    mutationFn: (values: ItemDraft[]) =>
      importDatasetItems({
        datasetId,
        version: dataset.data?.version ?? '',
        segment: String(dataset.data?.raw?.segment ?? ''),
        items: values,
      }),
    onSuccess: async () => {
      setImportOpen(false);
      setImportText('');
      setActionError('');
      await invalidate();
    },
    onError: (error) => setActionError((error as Error).message),
  });

  const rows = items.data?.items ?? EMPTY_ITEMS;
  const supported = items.data?.supported === true;
  const unavailable = !items.isLoading && items.data?.supported === false;
  const counts = useMemo(
    () => ({
      total: items.data?.total ?? rows.length,
      annotated: rows.filter((row) => row.annotationStatus === 'annotated')
        .length,
    }),
    [items.data?.total, rows],
  );

  if (dataset.isLoading) {
    return (
      <p className="p-6 text-sm text-text-secondary">
        {t('data.datasets.loading')}
      </p>
    );
  }
  if (dataset.error || !dataset.data) {
    return (
      <div className="p-6 text-sm text-state-error" role="alert">
        {(dataset.error as Error | null)?.message ?? t('data.datasets.notFound')}
      </div>
    );
  }

  return (
    <div
      className="flex flex-col gap-4 p-4 md:p-6"
      data-testid="data-annotation-workspace"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-medium">
              {dataset.data.label || dataset.data.name} ·{' '}
              {t('data.datasets.dataDetail')}
            </h2>
            <Badge variant="outline">{dataset.data.version}</Badge>
            <Badge variant="outline">
              {datasetKindLabel(dataset.data.kind)}
            </Badge>
            <Badge variant="outline">
              {publicationStatusLabel(dataset.data.publicationStatus)}
            </Badge>
          </div>
          <p className="text-sm text-text-secondary">
            {t('data.annotations.workspace.summary', {
              total: counts.total,
              loaded: rows.length,
              annotated: counts.annotated,
            })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={!supported}
            title={
              supported ? undefined : t('data.annotations.workspace.itemsApiMissing')
            }
            onClick={() => setCreateOpen(true)}
          >
            <Plus className="size-4" />
            {t('data.annotations.workspace.addData')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!supported}
            title={
              supported
                ? undefined
                : t('data.annotations.workspace.importApiMissing')
            }
            onClick={() => setImportOpen(true)}
          >
            <Upload className="size-4" />
            {t('data.annotations.workspace.import')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled
            title={t('data.datasets.publishUnavailable')}
          >
            {t('data.datasets.publish')}
          </Button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">
              {t('data.annotations.workspace.allItems')}
            </SelectItem>
            <SelectItem value="unannotated">
              {t('data.annotations.workspace.unannotated')}
            </SelectItem>
            <SelectItem value="annotated">
              {t('data.annotations.workspace.annotated')}
            </SelectItem>
            <SelectItem value="reviewed">
              {t('data.annotations.workspace.reviewed')}
            </SelectItem>
          </SelectContent>
        </Select>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void items.refetch()}
        >
          {t('data.annotations.refresh')}
        </Button>
      </div>

      {unavailable && (
        <div
          className="rounded-md border border-state-warning/40 bg-state-warning/5 px-3 py-2 text-sm text-state-warning"
          data-testid="data-annotation-blocked"
        >
          {items.data?.reason || t('data.annotations.workspace.itemsNotReady')}
        </div>
      )}
      {(items.error || actionError) && (
        <div className="rounded-md border border-state-error/40 bg-state-error/5 px-3 py-2 text-sm text-state-error">
          {actionError || (items.error as Error).message}
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-border-button">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-16">
                {t('data.annotations.workspace.colIndex')}
              </TableHead>
              <TableHead>Prompt</TableHead>
              <TableHead>Response</TableHead>
              <TableHead className="w-24">
                {t('data.annotations.col.status')}
              </TableHead>
              <TableHead className="w-28">
                {t('data.ml.eval.detail.updatedAt')}
              </TableHead>
              <TableHead className="w-24">
                {t('data.annotations.col.actions')}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.itemId}>
                <TableCell>{row.rowIndex}</TableCell>
                <TableCell className="max-w-80 truncate" title={row.prompt}>
                  {row.prompt || '—'}
                </TableCell>
                <TableCell className="max-w-96 truncate" title={row.response}>
                  {row.response || '—'}
                </TableCell>
                <TableCell>
                  {annotationStatusLabel(row.annotationStatus)}
                </TableCell>
                <TableCell>{row.updatedAt || '—'}</TableCell>
                <TableCell>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={!supported}
                    title={
                      supported
                        ? undefined
                        : t('data.annotations.workspace.itemsApiMissing')
                    }
                    onClick={() => {
                      setEditing(row);
                      setDraft({ prompt: row.prompt, response: row.response });
                    }}
                  >
                    {t('data.annotations.workspace.annotate')}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {items.isLoading && (
        <p className="text-sm text-text-secondary">
          {t('data.annotations.workspace.loadingItems')}
        </p>
      )}
      {!items.isLoading && supported && rows.length === 0 && (
        <p className="text-sm text-text-secondary">
          {t('data.annotations.workspace.emptyItems')}
        </p>
      )}

      <Dialog
        open={Boolean(editing)}
        onOpenChange={(open) => !open && setEditing(null)}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {t('data.annotations.workspace.annotateTitle', {
                index: editing?.rowIndex,
              })}
            </DialogTitle>
          </DialogHeader>
          <ItemEditor value={draft} onChange={setDraft} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>
              {t('data.annotations.cancel')}
            </Button>
            <Button
              disabled={
                save.isPending ||
                (!draft.prompt.trim() && !draft.response.trim())
              }
              onClick={() =>
                editing && save.mutate({ itemId: editing.itemId, draft })
              }
            >
              {t('common.save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t('data.annotations.workspace.addData')}</DialogTitle>
          </DialogHeader>
          <ItemEditor value={draft} onChange={setDraft} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              {t('data.annotations.cancel')}
            </Button>
            <Button
              disabled={
                create.isPending ||
                (!draft.prompt.trim() && !draft.response.trim())
              }
              onClick={() => create.mutate(draft)}
            >
              {t('data.annotations.workspace.createItem')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {t('data.annotations.workspace.importTitle')}
            </DialogTitle>
          </DialogHeader>
          <label className="flex flex-col gap-1 text-sm">
            <span>{t('data.annotations.workspace.pasteHint')}</span>
            <Textarea
              rows={10}
              value={importText}
              onChange={(event) => setImportText(event.target.value)}
              placeholder={t('data.annotations.workspace.importPlaceholder')}
            />
          </label>
          <DialogFooter>
            <Button variant="outline" onClick={() => setImportOpen(false)}>
              {t('data.annotations.cancel')}
            </Button>
            <Button
              disabled={
                importItems.isPending || parseImport(importText).length === 0
              }
              onClick={() => importItems.mutate(parseImport(importText))}
            >
              {t('data.annotations.workspace.importCount', {
                count: parseImport(importText).length,
              })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ItemEditor({
  value,
  onChange,
}: {
  value: ItemDraft;
  onChange: (value: ItemDraft) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm">
        <span>Prompt</span>
        <Textarea
          rows={5}
          value={value.prompt}
          onChange={(event) =>
            onChange({ ...value, prompt: event.target.value })
          }
          data-testid="dataset-item-prompt"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span>Response</span>
        <Textarea
          rows={7}
          value={value.response}
          onChange={(event) =>
            onChange({ ...value, response: event.target.value })
          }
          data-testid="dataset-item-response"
        />
      </label>
    </div>
  );
}

function parseImport(value: string): ItemDraft[] {
  const text = value.trim();
  if (!text) return [];
  if (text.startsWith('{')) {
    return text.split(/\r?\n/).flatMap((line) => {
      try {
        const raw = JSON.parse(line) as {
          prompt?: unknown;
          response?: unknown;
        };
        const prompt = String(raw.prompt ?? '').trim();
        const response = String(raw.response ?? '').trim();
        return prompt || response ? [{ prompt, response }] : [];
      } catch {
        return [];
      }
    });
  }

  const lines = text.split(/\r?\n/).filter(Boolean);
  const start = /prompt|question/i.test(lines[0] ?? '') ? 1 : 0;
  return lines.slice(start).flatMap((line) => {
    const separator = line.indexOf(',');
    if (separator < 0) return [];
    const prompt = line.slice(0, separator).trim().replace(/^"|"$/g, '');
    const response = line
      .slice(separator + 1)
      .trim()
      .replace(/^"|"$/g, '');
    return prompt || response ? [{ prompt, response }] : [];
  });
}
