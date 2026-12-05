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
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

export type ModelJobKind = 'fineTuning' | 'evaluation';

interface JobDraft {
  name: string;
  version: string;
  description: string;
  learningRate: string;
  epochs: string;
  batchSize: string;
  validationRatio: string;
  loraRank: string;
  loraAlpha: string;
  maxSamples: string;
  maxTokens: string;
  temperature: string;
  cluster: string;
  namespace: string;
  gpu: string;
  cpu: string;
  memory: string;
  node: string;
}

const DEFAULT_DRAFT: JobDraft = {
  name: '',
  version: 'v1',
  description: '',
  learningRate: '0.0002',
  epochs: '3',
  batchSize: '4',
  validationRatio: '0.1',
  loraRank: '8',
  loraAlpha: '16',
  maxSamples: '1000',
  maxTokens: '1024',
  temperature: '0.2',
  cluster: '',
  namespace: '',
  gpu: '',
  cpu: '',
  memory: '',
  node: '',
};

export function JobCreateDialog({
  kind,
  open,
  onOpenChange,
}: {
  kind: ModelJobKind;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const [metrics, setMetrics] = useState<string[]>(['accuracy', 'f1']);
  const [draft, setDraft] = useState<JobDraft>(DEFAULT_DRAFT);

  const update = (key: keyof JobDraft, value: string) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const toggleMetric = (metric: string) => {
    setMetrics((current) =>
      current.includes(metric)
        ? current.filter((item) => item !== metric)
        : [...current, metric],
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {t(`tgcAihub.modelCenter.jobs.${kind}.createTitle`)}
          </DialogTitle>
          <DialogDescription>
            {t(`tgcAihub.modelCenter.jobs.${kind}.createDescription`)}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <div className="rounded-md border border-state-warning/30 bg-state-warning/5 px-3 py-2 text-sm text-state-warning">
            {t('tgcAihub.modelCenter.jobs.upstreamPending')}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <FormField label={t('tgcAihub.modelCenter.jobs.name')}>
              <Input
                value={draft.name}
                onChange={(event) => update('name', event.target.value)}
                placeholder={t('tgcAihub.modelCenter.jobs.namePlaceholder')}
                data-testid="job-create-name"
              />
            </FormField>
            <FormField label={t('tgcAihub.modelCenter.jobs.version')}>
              <Input
                value={draft.version}
                onChange={(event) => update('version', event.target.value)}
              />
            </FormField>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <FormField label={t('tgcAihub.modelCenter.jobs.model')}>
              <Select disabled>
                <SelectTrigger>
                  <SelectValue placeholder={t('tgcAihub.modelCenter.jobs.selectModel')} />
                </SelectTrigger>
                <SelectContent />
              </Select>
            </FormField>
            <FormField
              label={
                kind === 'fineTuning'
                  ? t('tgcAihub.modelCenter.jobs.dataset')
                  : t('tgcAihub.modelCenter.jobs.testSet')
              }
            >
              <Select disabled>
                <SelectTrigger>
                  <SelectValue placeholder={t('tgcAihub.modelCenter.jobs.selectDataset')} />
                </SelectTrigger>
                <SelectContent />
              </Select>
            </FormField>
          </div>

          <FormField label={t('tgcAihub.modelCenter.jobs.description')}>
            <Textarea
              value={draft.description}
              onChange={(event) => update('description', event.target.value)}
              rows={3}
            />
          </FormField>

          {kind === 'fineTuning' ? (
            <>
              <SectionTitle>{t('tgcAihub.modelCenter.jobs.trainingParams')}</SectionTitle>
              <div className="grid gap-4 md:grid-cols-3">
                <FormField label={t('tgcAihub.modelCenter.jobs.learningRate')}>
                  <Input
                    type="number"
                    value={draft.learningRate}
                    onChange={(event) =>
                      update('learningRate', event.target.value)
                    }
                    step="0.0001"
                  />
                </FormField>
                <FormField label={t('tgcAihub.modelCenter.jobs.epochs')}>
                  <Input
                    type="number"
                    value={draft.epochs}
                    onChange={(event) => update('epochs', event.target.value)}
                  />
                </FormField>
                <FormField label={t('tgcAihub.modelCenter.jobs.batchSize')}>
                  <Input
                    type="number"
                    value={draft.batchSize}
                    onChange={(event) =>
                      update('batchSize', event.target.value)
                    }
                  />
                </FormField>
                <FormField label={t('tgcAihub.modelCenter.jobs.validationRatio')}>
                  <Input
                    type="number"
                    value={draft.validationRatio}
                    onChange={(event) =>
                      update('validationRatio', event.target.value)
                    }
                    step="0.01"
                  />
                </FormField>
                <FormField label={t('tgcAihub.modelCenter.jobs.loraRank')}>
                  <Input
                    type="number"
                    value={draft.loraRank}
                    onChange={(event) => update('loraRank', event.target.value)}
                  />
                </FormField>
                <FormField label={t('tgcAihub.modelCenter.jobs.loraAlpha')}>
                  <Input
                    type="number"
                    value={draft.loraAlpha}
                    onChange={(event) => update('loraAlpha', event.target.value)}
                  />
                </FormField>
              </div>
            </>
          ) : (
            <>
              <SectionTitle>{t('tgcAihub.modelCenter.jobs.metrics')}</SectionTitle>
              <div className="flex flex-wrap gap-2">
                {['accuracy', 'recall', 'f1', 'auc'].map((metric) => (
                  <Button
                    key={metric}
                    type="button"
                    size="auto"
                    variant={metrics.includes(metric) ? 'default' : 'secondary'}
                    className="px-2 py-1 text-xs"
                    onClick={() => toggleMetric(metric)}
                  >
                    {t(`tgcAihub.modelCenter.metrics.${metric}`)}
                  </Button>
                ))}
              </div>
              <div className="grid gap-4 md:grid-cols-3">
                <FormField label={t('tgcAihub.modelCenter.jobs.maxSamples')}>
                  <Input
                    type="number"
                    value={draft.maxSamples}
                    onChange={(event) =>
                      update('maxSamples', event.target.value)
                    }
                  />
                </FormField>
                <FormField label={t('tgcAihub.modelCenter.jobs.maxTokens')}>
                  <Input
                    type="number"
                    value={draft.maxTokens}
                    onChange={(event) => update('maxTokens', event.target.value)}
                  />
                </FormField>
                <FormField label={t('tgcAihub.modelCenter.jobs.temperature')}>
                  <Input
                    type="number"
                    value={draft.temperature}
                    onChange={(event) =>
                      update('temperature', event.target.value)
                    }
                    step="0.1"
                  />
                </FormField>
              </div>
            </>
          )}

          <SectionTitle>{t('tgcAihub.modelCenter.jobs.compute')}</SectionTitle>
          <div className="grid gap-4 md:grid-cols-3">
            <FormField label={t('tgcAihub.modelCenter.jobs.cluster')}>
              <Input
                value={draft.cluster}
                onChange={(event) => update('cluster', event.target.value)}
              />
            </FormField>
            <FormField label={t('tgcAihub.modelCenter.jobs.namespace')}>
              <Input
                value={draft.namespace}
                onChange={(event) => update('namespace', event.target.value)}
              />
            </FormField>
            <FormField label={t('tgcAihub.modelCenter.jobs.gpu')}>
              <Input
                type="number"
                min="0"
                value={draft.gpu}
                onChange={(event) => update('gpu', event.target.value)}
              />
            </FormField>
            <FormField label={t('tgcAihub.modelCenter.jobs.cpu')}>
              <Input
                value={draft.cpu}
                onChange={(event) => update('cpu', event.target.value)}
              />
            </FormField>
            <FormField label={t('tgcAihub.modelCenter.jobs.memory')}>
              <Input
                value={draft.memory}
                onChange={(event) => update('memory', event.target.value)}
              />
            </FormField>
            <FormField label={t('tgcAihub.modelCenter.jobs.node')}>
              <Input
                value={draft.node}
                onChange={(event) => update('node', event.target.value)}
              />
            </FormField>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('tgcAihub.modelCenter.common.cancel')}
          </Button>
          <Button
            disabled
            title={t('tgcAihub.modelCenter.jobs.upstreamPending')}
            data-testid="job-create-submit"
          >
            {t('tgcAihub.modelCenter.jobs.create')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FormField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="grid gap-1.5 text-sm">
      <span className="text-text-secondary">{label}</span>
      {children}
    </label>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="border-t border-border-button pt-4 text-sm font-medium text-text-primary">
      {children}
    </h3>
  );
}
