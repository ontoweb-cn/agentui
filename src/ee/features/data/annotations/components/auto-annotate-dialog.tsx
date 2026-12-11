/**
 * 自动标注弹窗（#60 / G4-v2）。
 *
 * 只做「选模型 + 冲突策略 + 生成」的交互；生成是对数据集的写操作，仅管理员，
 * 后端在未配置 kb-app 时不注册路由（入口由调用方按 404 隐藏）。
 */

import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';

import {
  generateAutoAnnotation,
  type AutoAnnotateModel,
  type AutoAnnotateResult,
} from '../auto-annotate-api';

const MAX_ITEMS = 20;

export interface AutoAnnotateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  datasetId: string;
  documentId: string;
  chunkIds: string[];
  models: AutoAnnotateModel[];
  onGenerated?: (result: AutoAnnotateResult) => void;
}

export function AutoAnnotateDialog({
  open,
  onOpenChange,
  datasetId,
  documentId,
  chunkIds,
  models,
  onGenerated,
}: AutoAnnotateDialogProps) {
  const { t } = useTranslation();
  const [modelId, setModelId] = useState('');
  const [onConflict, setOnConflict] = useState<'skip' | 'overwrite'>('skip');
  const [force, setForce] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<AutoAnnotateResult | null>(null);

  const reset = () => {
    setModelId('');
    setOnConflict('skip');
    setForce(false);
    setError('');
    setResult(null);
  };

  const submit = async () => {
    setError('');
    if (chunkIds.length === 0) {
      setError(t('data.annotations.autoAnnotate.selectChunks'));
      return;
    }
    if (chunkIds.length > MAX_ITEMS) {
      setError(t('data.annotations.autoAnnotate.tooMany', { max: MAX_ITEMS }));
      return;
    }
    if (!modelId) {
      setError(t('data.annotations.autoAnnotate.selectModel'));
      return;
    }
    if (onConflict === 'overwrite' && !force) {
      setError(t('data.annotations.autoAnnotate.forceRequired'));
      return;
    }
    setBusy(true);
    try {
      const data = await generateAutoAnnotation({
        datasetId,
        documentId,
        chunkIds,
        modelId,
        onConflict,
        force,
      });
      setResult(data);
      onGenerated?.(data);
    } catch (e) {
      setError((e as Error).message || String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-h-[85vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('data.annotations.autoAnnotate.title')}</DialogTitle>
          <DialogDescription>
            {t('data.annotations.autoAnnotate.description', {
              count: chunkIds.length,
            })}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 py-2">
          <label className="flex flex-col gap-1 text-sm">
            <Label>{t('data.annotations.autoAnnotate.model')}</Label>
            <select
              className="h-9 w-full rounded-md border-0.5 border-border-button bg-bg-input px-2 text-sm text-text-primary"
              value={modelId}
              onChange={(event) => setModelId(event.target.value)}
              data-testid="auto-annotate-model"
            >
              <option value="">
                {t('data.annotations.autoAnnotate.modelPlaceholder')}
              </option>
              {models.map((model) => (
                <option key={model.id} value={model.id}>
                  {model.provider
                    ? `${model.id} · ${model.provider}`
                    : model.id}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-sm">
            <Label>{t('data.annotations.autoAnnotate.onConflict')}</Label>
            <select
              className="h-9 w-full rounded-md border-0.5 border-border-button bg-bg-input px-2 text-sm text-text-primary"
              value={onConflict}
              onChange={(event) =>
                setOnConflict(event.target.value as 'skip' | 'overwrite')
              }
              data-testid="auto-annotate-conflict"
            >
              <option value="skip">
                {t('data.annotations.autoAnnotate.skip')}
              </option>
              <option value="overwrite">
                {t('data.annotations.autoAnnotate.overwrite')}
              </option>
            </select>
          </label>

          {onConflict === 'overwrite' && (
            <label className="flex items-center gap-2 text-sm text-text-secondary">
              <Checkbox
                checked={force}
                onCheckedChange={(checked) => setForce(checked === true)}
                data-testid="auto-annotate-force"
              />
              {t('data.annotations.autoAnnotate.forceConfirm')}
            </label>
          )}

          {error && (
            <p
              role="alert"
              className="text-sm text-state-error"
              data-testid="auto-annotate-error"
            >
              {error}
            </p>
          )}

          {result && (
            <div
              className="flex flex-col gap-2 rounded-md border border-border-button p-3 text-sm"
              data-testid="auto-annotate-result"
            >
              <p>
                {t('data.annotations.autoAnnotate.summary', {
                  generated: result.generated.length,
                  skipped: result.skipped.length,
                  failed: result.failed.length,
                })}
              </p>
              {result.skipped.length > 0 && (
                <div>
                  <p className="text-text-secondary">
                    {t('data.annotations.autoAnnotate.skippedTitle')}
                  </p>
                  <ul className="list-disc pl-5 text-xs text-text-secondary">
                    {result.skipped.map((item) => (
                      <li key={item.chunkId}>
                        {item.chunkId}: {item.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {result.failed.length > 0 && (
                <div>
                  <p className="text-text-secondary">
                    {t('data.annotations.autoAnnotate.failedTitle')}
                  </p>
                  <ul className="list-disc pl-5 text-xs text-state-error">
                    {result.failed.map((item) => (
                      <li key={item.chunkId}>
                        {item.chunkId}: {item.error}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('data.annotations.autoAnnotate.close')}
          </Button>
          <Button
            loading={busy}
            onClick={() => void submit()}
            data-testid="auto-annotate-submit"
          >
            {t('data.annotations.autoAnnotate.generate')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
