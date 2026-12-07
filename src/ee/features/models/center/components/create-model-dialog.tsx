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
import { Textarea } from '@/components/ui/textarea';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { CreateModelPayload } from '../api';

const DEFAULT_FORM: CreateModelPayload = {
  name: '',
  version: 'v1',
  description: '',
  tags: [],
  categories: ['llm'],
  source: 'huggingface',
  sourceRef: '',
  contextLength: 32768,
  clusterId: '1',
  replicas: 1,
};

export function CreateModelDialog({
  open,
  busy,
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  busy?: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (payload: CreateModelPayload) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [form, setForm] = useState<CreateModelPayload>(DEFAULT_FORM);
  const [tagText, setTagText] = useState('');
  const [error, setError] = useState('');

  const update = <K extends keyof CreateModelPayload>(
    key: K,
    value: CreateModelPayload[K],
  ) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async () => {
    if (!form.name.trim()) {
      setError(t('models.center.create.nameRequired'));
      return;
    }
    if (!form.sourceRef?.trim()) {
      setError(t('models.center.create.sourceRequired'));
      return;
    }
    setError('');
    const tags = tagText
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean);
    try {
      await onSubmit({
        ...form,
        name: form.name.trim(),
        sourceRef: form.sourceRef?.trim(),
        tags,
        categories: form.categories?.length ? form.categories : ['llm'],
      });
      setForm(DEFAULT_FORM);
      setTagText('');
    } catch (submitError) {
      setError((submitError as Error).message);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('models.center.create.title')}</DialogTitle>
          <DialogDescription>
            {t('models.center.create.description')}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <label className="grid gap-1.5 text-sm">
            <span className="text-text-secondary">
              {t('models.center.create.name')} *
            </span>
            <Input
              value={form.name}
              onChange={(event) => update('name', event.target.value)}
              data-testid="create-model-name"
            />
          </label>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="grid gap-1.5 text-sm">
              <span className="text-text-secondary">
                {t('models.center.create.version')}
              </span>
              <Input
                value={form.version}
                onChange={(event) => update('version', event.target.value)}
              />
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="text-text-secondary">
                {t('models.center.create.contextLength')}
              </span>
              <Input
                type="number"
                value={form.contextLength ?? ''}
                onChange={(event) =>
                  update(
                    'contextLength',
                    Number(event.target.value) || undefined,
                  )
                }
              />
            </label>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="grid gap-1.5 text-sm">
              <span className="text-text-secondary">
                {t('models.center.create.source')}
              </span>
              <Select
                value={form.source}
                onValueChange={(value) =>
                  update('source', value as CreateModelPayload['source'])
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="huggingface">Hugging Face</SelectItem>
                  <SelectItem value="model_scope">ModelScope</SelectItem>
                  <SelectItem value="local_path">
                    {t('models.center.create.localPath')}
                  </SelectItem>
                </SelectContent>
              </Select>
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="text-text-secondary">
                {t('models.center.create.cluster')}
              </span>
              <Input
                type="number"
                min="1"
                value={form.clusterId ?? '1'}
                onChange={(event) => update('clusterId', event.target.value)}
              />
            </label>
            <label className="grid gap-1.5 text-sm">
              <span className="text-text-secondary">
                {t('models.center.create.replicas')}
              </span>
              <Input
                type="number"
                min="0"
                value={form.replicas ?? 1}
                onChange={(event) =>
                  update('replicas', Number(event.target.value) || 0)
                }
              />
            </label>
          </div>
          <label className="grid gap-1.5 text-sm">
            <span className="text-text-secondary">
              {t('models.center.create.sourceRef')} *
            </span>
            <Input
              value={form.sourceRef}
              onChange={(event) => update('sourceRef', event.target.value)}
              placeholder={t(
                'models.center.create.sourceRefPlaceholder',
              )}
            />
          </label>
          <label className="grid gap-1.5 text-sm">
            <span className="text-text-secondary">
              {t('models.center.create.tags')}
            </span>
            <Input
              value={tagText}
              onChange={(event) => setTagText(event.target.value)}
              placeholder={t('models.center.create.tagsPlaceholder')}
            />
          </label>
          <label className="grid gap-1.5 text-sm">
            <span className="text-text-secondary">
              {t('models.center.create.descriptionLabel')}
            </span>
            <Textarea
              value={form.description}
              onChange={(event) => update('description', event.target.value)}
              rows={4}
            />
          </label>
          {error ? <p className="text-sm text-state-error">{error}</p> : null}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('models.center.common.cancel')}
          </Button>
          <Button onClick={() => void submit()} disabled={busy}>
            {busy
              ? t('models.center.common.submitting')
              : t('models.center.create.submit')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
