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
import { Textarea } from '@/components/ui/textarea';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { CreateExternalProviderPayload } from '../api';

const DEFAULT_VALUE: CreateExternalProviderPayload = {
  providerName: '',
  modelName: '',
  category: 'llm',
};

export function CreateExternalModelDialog({
  open,
  busy,
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  busy?: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (payload: CreateExternalProviderPayload) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [form, setForm] = useState(DEFAULT_VALUE);
  const [error, setError] = useState('');

  const submit = async () => {
    if (!form.providerName.trim() || !form.modelName.trim()) {
      setError(t('tgcAihub.modelCenter.create.externalRequired'));
      return;
    }
    setError('');
    try {
      await onSubmit({
        ...form,
        providerName: form.providerName.trim(),
        modelName: form.modelName.trim(),
        baseUrl: form.baseUrl?.trim(),
        apiKey: form.apiKey?.trim(),
      });
      setForm(DEFAULT_VALUE);
    } catch (submitError) {
      setError((submitError as Error).message);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {t('tgcAihub.modelCenter.create.externalTitle')}
          </DialogTitle>
          <DialogDescription>
            {t('tgcAihub.modelCenter.create.externalDescription')}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-2">
          <label className="grid gap-1.5 text-sm">
            <span className="text-text-secondary">
              {t('tgcAihub.modelCenter.create.providerName')} *
            </span>
            <Input
              value={form.providerName}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  providerName: event.target.value,
                }))
              }
            />
          </label>
          <label className="grid gap-1.5 text-sm">
            <span className="text-text-secondary">
              {t('tgcAihub.modelCenter.create.modelName')} *
            </span>
            <Input
              value={form.modelName}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  modelName: event.target.value,
                }))
              }
              placeholder="gpt-4o-mini"
            />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm">
              <span className="text-text-secondary">
                {t('tgcAihub.modelCenter.create.category')}
              </span>
              <Input
                value={form.category}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    category: event.target.value,
                  }))
                }
              />
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="text-text-secondary">
                {t('tgcAihub.modelCenter.create.baseUrl')}
              </span>
              <Input
                value={form.baseUrl ?? ''}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    baseUrl: event.target.value,
                  }))
                }
                placeholder="https://api.example.com/v1"
              />
            </label>
          </div>
          <label className="grid gap-1.5 text-sm">
            <span className="text-text-secondary">
              {t('tgcAihub.modelCenter.create.apiKey')}
            </span>
            <Input
              type="password"
              value={form.apiKey ?? ''}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  apiKey: event.target.value,
                }))
              }
              placeholder={t('tgcAihub.modelCenter.create.apiKeyPlaceholder')}
            />
          </label>
          <label className="grid gap-1.5 text-sm">
            <span className="text-text-secondary">
              {t('tgcAihub.modelCenter.create.descriptionLabel')}
            </span>
            <Textarea
              value={form.description ?? ''}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  description: event.target.value,
                }))
              }
              rows={3}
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
              : t('tgcAihub.modelCenter.create.submit')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
