import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { CreateModelFilePayload } from '../api';

const DEFAULT_VALUE: CreateModelFilePayload = {
  source: 'huggingface',
  sourceRef: '',
};

export function ModelFileDialog({
  open,
  busy,
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  busy?: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (payload: CreateModelFilePayload) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [form, setForm] = useState<CreateModelFilePayload>(DEFAULT_VALUE);
  const [error, setError] = useState('');

  const submit = async () => {
    if (!form.sourceRef.trim()) {
      setError(t('tgcAihub.modelCenter.files.sourceRequired'));
      return;
    }
    setError('');
    try {
      await onSubmit({ ...form, sourceRef: form.sourceRef.trim() });
      setForm(DEFAULT_VALUE);
    } catch (submitError) {
      setError((submitError as Error).message);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{t('tgcAihub.modelCenter.files.addTitle')}</DialogTitle>
          <DialogDescription>
            {t('tgcAihub.modelCenter.files.addDescription')}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-2">
          <label className="grid gap-1.5 text-sm">
            <span className="text-text-secondary">
              {t('tgcAihub.modelCenter.create.source')}
            </span>
            <Select
              value={form.source}
              onValueChange={(value) =>
                setForm((current) => ({
                  ...current,
                  source: value as CreateModelFilePayload['source'],
                }))
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="huggingface">Hugging Face</SelectItem>
                <SelectItem value="model_scope">ModelScope</SelectItem>
                <SelectItem value="local_path">
                  {t('tgcAihub.modelCenter.create.localPath')}
                </SelectItem>
              </SelectContent>
            </Select>
          </label>
          <label className="grid gap-1.5 text-sm">
            <span className="text-text-secondary">
              {t('tgcAihub.modelCenter.create.sourceRef')} *
            </span>
            <Input
              value={form.sourceRef}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  sourceRef: event.target.value,
                }))
              }
              placeholder={t('tgcAihub.modelCenter.create.sourceRefPlaceholder')}
            />
          </label>
          <label className="grid gap-1.5 text-sm">
            <span className="text-text-secondary">
              {t('tgcAihub.modelCenter.files.localDir')}
            </span>
            <Input
              value={form.localDir ?? ''}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  localDir: event.target.value,
                }))
              }
              placeholder="/models"
            />
          </label>
          {error ? <p className="text-sm text-state-error">{error}</p> : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('tgcAihub.modelCenter.common.cancel')}
          </Button>
          <Button disabled={busy} onClick={() => void submit()}>
            {busy
              ? t('tgcAihub.modelCenter.common.submitting')
              : t('tgcAihub.modelCenter.files.add')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
