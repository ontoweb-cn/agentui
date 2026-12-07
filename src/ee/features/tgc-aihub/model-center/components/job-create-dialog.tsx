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
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

// 数据集目录与版本接口自 v0.8 起归属 data 模块；微调任务创建时按目录选数据集。
import { listDatasetOptions } from '@/ee/features/data/datasets/catalog-api';
import { listDatasetVersions } from '@/ee/features/data/datasets/versions-api';
import type { TgcJobCreateInput } from '../../tasks/api';
import { listModels } from '../api';

export type ModelJobKind = 'fineTuning' | 'evaluation';

interface JobDraft {
  name: string;
  version: string;
  creator: string;
  description: string;
  modelPath: string;
  datasetName: string;
  datasetVersion: string;
  modelTemplate: string;
  stage: string;
  learningRate: string;
  epochs: string;
  maxGradNorm: string;
  batchSize: string;
  gradientAccumulation: string;
  validationRatio: string;
  lrScheduler: string;
  quantization: string;
  loraRank: string;
  loraAlpha: string;
  loraDropout: string;
  loraTarget: string;
  computeType: string;
  cutoffLength: string;
  maxSamples: string;
  maxTokens: string;
  topP: string;
  temperature: string;
  cluster: string;
  namespace: string;
  gpu: string;
  cpu: string;
  cpuMax: string;
  memory: string;
  memoryMax: string;
  node: string;
}

const DEFAULT_DRAFT: JobDraft = {
  name: '',
  version: 'v1',
  creator: '',
  description: '',
  modelPath: '',
  datasetName: '',
  datasetVersion: 'v1',
  modelTemplate: 'qwen',
  stage: 'sft',
  learningRate: '0.0002',
  epochs: '3',
  maxGradNorm: '1',
  batchSize: '4',
  gradientAccumulation: '8',
  validationRatio: '0.1',
  lrScheduler: 'cosine',
  quantization: '4',
  loraRank: '8',
  loraAlpha: '16',
  loraDropout: '0.05',
  loraTarget: 'all',
  computeType: 'fp16',
  cutoffLength: '1024',
  maxSamples: '1000',
  maxTokens: '1024',
  topP: '0.9',
  temperature: '0.2',
  cluster: '',
  namespace: '',
  gpu: '',
  cpu: '',
  cpuMax: '',
  memory: '',
  memoryMax: '',
  node: '',
};

export function JobCreateDialog({
  kind,
  open,
  onOpenChange,
  busy,
  onSubmit,
}: {
  kind: ModelJobKind;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  busy?: boolean;
  onSubmit: (
    payload: Omit<TgcJobCreateInput, 'start'>,
    start: boolean,
  ) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [metrics, setMetrics] = useState<string[]>(['accuracy', 'f1']);
  const [draft, setDraft] = useState<JobDraft>(DEFAULT_DRAFT);
  const [error, setError] = useState('');
  const [clientRequestId, setClientRequestId] = useState(
    () =>
      globalThis.crypto?.randomUUID?.() ??
      `tgc-${Date.now()}-${Math.random().toString(16).slice(2)}`,
  );
  const modelOptionsQuery = useQuery({
    queryKey: ['model-center', 'job-model-options'],
    queryFn: () => listModels({ page: 1, pageSize: 100 }),
    enabled: open,
    retry: false,
  });
  const datasetOptionsQuery = useQuery({
    queryKey: ['model-center', 'job-dataset-options'],
    queryFn: async () => listDatasetOptions(),
    enabled: open,
    retry: false,
  });
  const selectedDatasetId = useMemo(
    () =>
      (datasetOptionsQuery.data ?? []).find(
        (dataset) => dataset.name === draft.datasetName,
      )?.id,
    [datasetOptionsQuery.data, draft.datasetName],
  );
  const datasetVersionsQuery = useQuery({
    queryKey: ['model-center', 'job-dataset-versions', selectedDatasetId],
    queryFn: () =>
      listDatasetVersions(selectedDatasetId!, { limit: 100, withTotal: true }),
    enabled: open && Boolean(selectedDatasetId),
    retry: false,
  });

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

  const submit = async (start: boolean) => {
    if (!draft.name.trim()) {
      setError(t('tgcAihub.modelCenter.jobs.nameRequired'));
      return;
    }
    if (!/^[a-z][a-z0-9-]{2,54}$/.test(draft.name.trim())) {
      setError(t('tgcAihub.modelCenter.jobs.nameInvalid'));
      return;
    }
    if (!draft.creator.trim()) {
      setError(t('tgcAihub.modelCenter.jobs.creatorRequired'));
      return;
    }
    if (!draft.modelPath.trim()) {
      setError(t('tgcAihub.modelCenter.jobs.modelRequired'));
      return;
    }
    if (!draft.datasetName.trim()) {
      setError(t('tgcAihub.modelCenter.jobs.datasetRequired'));
      return;
    }

    const args: Record<string, unknown> =
      kind === 'fineTuning'
        ? {
            '--stage': 'sft',
            '--model_name_or_path': draft.modelPath.trim(),
            '--dataset_name': draft.datasetName.trim(),
            '--dataset_version': draft.datasetVersion.trim() || 'v1',
            '--template': draft.modelTemplate,
            '--learning_rate': Number(draft.learningRate),
            '--num_train_epochs': Number(draft.epochs),
            '--max_grad_norm': Number(draft.maxGradNorm),
            '--max_samples': Number(draft.maxSamples),
            '--compute_type': draft.computeType,
            '--cutoff_len': Number(draft.cutoffLength),
            '--per_device_train_batch_size': Number(draft.batchSize),
            '--gradient_accumulation_steps': Number(draft.gradientAccumulation),
            '--val_size': Number(draft.validationRatio),
            '--lr_scheduler_type': draft.lrScheduler,
            '--quantization_bit': draft.quantization,
            '--lora_rank': Number(draft.loraRank),
            '--lora_alpha': Number(draft.loraAlpha),
            '--lora_dropout': Number(draft.loraDropout),
            '--lora_target': draft.loraTarget,
          }
        : {
            '--stage': 'eval',
            '--model_name_or_path': draft.modelPath.trim(),
            '--dataset_name': draft.datasetName.trim(),
            '--dataset_version': draft.datasetVersion.trim() || 'v1',
            '--template': draft.modelTemplate,
            '--cutoff_len': Number(draft.cutoffLength),
            '--max_samples': Number(draft.maxSamples),
            '--per_device_eval_batch_size': Number(draft.batchSize),
            '--metric_acc': metrics.includes('accuracy'),
            '--metric_recall': metrics.includes('recall'),
            '--metric_f1': metrics.includes('f1'),
            '--metric_auc': metrics.includes('auc'),
            '--max_new_tokens': Number(draft.maxTokens),
            '--top_p': Number(draft.topP),
            '--temperature': Number(draft.temperature),
          };

    const resources: Record<string, unknown> = {
      gpu: draft.gpu || '1',
      cpu: draft.cpu || '8',
      memory: draft.memory || '32G',
    };
    if (draft.cluster.trim()) resources.cluster = draft.cluster.trim();
    if (draft.namespace.trim()) resources.namespace = draft.namespace.trim();
    if (draft.node.trim()) resources.node_selector = draft.node.trim();
    if (draft.cpuMax.trim()) resources.cpu_max = draft.cpuMax.trim();
    if (draft.memoryMax.trim()) resources.memory_max = draft.memoryMax.trim();

    setError('');
    try {
      await onSubmit(
        {
          template:
            kind === 'fineTuning' ? 'llama-factory-sft' : 'model-evaluation',
          name: draft.name.trim(),
          creator: draft.creator.trim(),
          client_request_id: clientRequestId,
          project: 'portal-gpu',
          version: draft.version.trim(),
          description: draft.description.trim(),
          args,
          resources,
        },
        start,
      );
      setDraft(DEFAULT_DRAFT);
      setClientRequestId(
        globalThis.crypto?.randomUUID?.() ??
          `tgc-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      );
    } catch (submitError) {
      setError((submitError as Error).message);
    }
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
          <div className="rounded-md border border-border-button bg-bg-card px-3 py-2 text-sm text-text-secondary">
            {t('tgcAihub.modelCenter.jobs.creatorHint')}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <FormField label={t('tgcAihub.modelCenter.jobs.name')}>
              <Input
                value={draft.name}
                onChange={(event) => update('name', event.target.value)}
                placeholder={t('tgcAihub.modelCenter.jobs.namePlaceholder')}
                pattern="[a-z][a-z0-9-]{2,54}"
                data-testid="job-create-name"
              />
            </FormField>
            <FormField label={t('tgcAihub.modelCenter.jobs.version')}>
              <Input
                value={draft.version}
                onChange={(event) => update('version', event.target.value)}
                data-testid="job-create-version"
              />
            </FormField>
          </div>

          <FormField label={t('tgcAihub.modelCenter.jobs.creator')}>
            <Input
              value={draft.creator}
              onChange={(event) => update('creator', event.target.value)}
              placeholder={t('tgcAihub.modelCenter.jobs.creatorPlaceholder')}
              data-testid="job-create-creator"
            />
          </FormField>

          <div className="grid gap-4 md:grid-cols-2">
            <FormField label={t('tgcAihub.modelCenter.jobs.modelPath')}>
              <Input
                list="model-center-job-model-options"
                value={draft.modelPath}
                onChange={(event) => update('modelPath', event.target.value)}
                placeholder="/mnt/user/models/Qwen-7B"
                data-testid="job-create-model-path"
              />
              <datalist id="model-center-job-model-options">
                {(modelOptionsQuery.data?.items ?? []).map((model) => {
                  const value = model.sourceRef?.trim() || model.name;
                  return (
                    <option key={model.id} value={value}>
                      {model.name}
                    </option>
                  );
                })}
              </datalist>
            </FormField>
            <FormField label={t('tgcAihub.modelCenter.jobs.modelTemplate')}>
              <Select
                value={draft.modelTemplate}
                onValueChange={(value) => update('modelTemplate', value)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {['qwen', 'glm4', 'deepseek', 'llama3', 'baichuan2'].map(
                    (value) => (
                      <SelectItem key={value} value={value}>
                        {value}
                      </SelectItem>
                    ),
                  )}
                </SelectContent>
              </Select>
            </FormField>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <FormField
              label={
                kind === 'fineTuning'
                  ? t('tgcAihub.modelCenter.jobs.dataset')
                  : t('tgcAihub.modelCenter.jobs.testSet')
              }
            >
              <Input
                list="model-center-job-dataset-options"
                value={draft.datasetName}
                onChange={(event) => update('datasetName', event.target.value)}
                placeholder={t('tgcAihub.modelCenter.jobs.datasetPlaceholder')}
                data-testid="job-create-dataset"
              />
              <datalist id="model-center-job-dataset-options">
                {(datasetOptionsQuery.data ?? []).map((dataset) => (
                  <option key={dataset.id} value={dataset.name}>
                    {dataset.name}
                  </option>
                ))}
              </datalist>
            </FormField>
            <FormField label={t('tgcAihub.modelCenter.jobs.datasetVersion')}>
              <Input
                list="model-center-job-dataset-version-options"
                value={draft.datasetVersion}
                onChange={(event) =>
                  update('datasetVersion', event.target.value)
                }
              />
              <datalist id="model-center-job-dataset-version-options">
                {(datasetVersionsQuery.data?.items ?? []).map((version) => (
                  <option key={version.id} value={version.version}>
                    {version.version}
                  </option>
                ))}
              </datalist>
            </FormField>
          </div>

          <FormField label={t('tgcAihub.modelCenter.jobs.stage')}>
            <Select value={draft.stage} disabled>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={kind === 'fineTuning' ? 'sft' : 'eval'}>
                  {kind === 'fineTuning' ? 'SFT' : 'Evaluation'}
                </SelectItem>
              </SelectContent>
            </Select>
          </FormField>

          <FormField label={t('tgcAihub.modelCenter.jobs.description')}>
            <Textarea
              value={draft.description}
              onChange={(event) => update('description', event.target.value)}
              rows={3}
              data-testid="job-create-description"
            />
          </FormField>

          {kind === 'fineTuning' ? (
            <>
              <SectionTitle>
                {t('tgcAihub.modelCenter.jobs.trainingParams')}
              </SectionTitle>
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
                <FormField
                  label={t('tgcAihub.modelCenter.jobs.validationRatio')}
                >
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
                    onChange={(event) =>
                      update('loraAlpha', event.target.value)
                    }
                  />
                </FormField>
                <FormField label={t('tgcAihub.modelCenter.jobs.maxGradNorm')}>
                  <Input
                    type="number"
                    value={draft.maxGradNorm}
                    onChange={(event) =>
                      update('maxGradNorm', event.target.value)
                    }
                    step="0.1"
                  />
                </FormField>
                <FormField
                  label={t('tgcAihub.modelCenter.jobs.gradientAccumulation')}
                >
                  <Input
                    type="number"
                    value={draft.gradientAccumulation}
                    onChange={(event) =>
                      update('gradientAccumulation', event.target.value)
                    }
                  />
                </FormField>
                <FormField label={t('tgcAihub.modelCenter.jobs.cutoffLength')}>
                  <Input
                    type="number"
                    value={draft.cutoffLength}
                    onChange={(event) =>
                      update('cutoffLength', event.target.value)
                    }
                  />
                </FormField>
                <FormField label={t('tgcAihub.modelCenter.jobs.maxSamples')}>
                  <Input
                    type="number"
                    value={draft.maxSamples}
                    onChange={(event) =>
                      update('maxSamples', event.target.value)
                    }
                  />
                </FormField>
                <FormField label={t('tgcAihub.modelCenter.jobs.computeType')}>
                  <Select
                    value={draft.computeType}
                    onValueChange={(value) => update('computeType', value)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {['fp16', 'bf16', 'pure_bf16'].map((value) => (
                        <SelectItem key={value} value={value}>
                          {value}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>
                <FormField label={t('tgcAihub.modelCenter.jobs.lrScheduler')}>
                  <Select
                    value={draft.lrScheduler}
                    onValueChange={(value) => update('lrScheduler', value)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {[
                        'linear',
                        'cosine',
                        'constant',
                        'cosine_with_restarts',
                        'polynomial',
                        'constant_with_warmup',
                      ].map((value) => (
                        <SelectItem key={value} value={value}>
                          {value}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>
                <FormField label={t('tgcAihub.modelCenter.jobs.quantization')}>
                  <Select
                    value={draft.quantization}
                    onValueChange={(value) => update('quantization', value)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {['none', '4', '8'].map((value) => (
                        <SelectItem key={value} value={value}>
                          {value}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>
                <FormField label={t('tgcAihub.modelCenter.jobs.loraDropout')}>
                  <Input
                    type="number"
                    value={draft.loraDropout}
                    onChange={(event) =>
                      update('loraDropout', event.target.value)
                    }
                    step="0.01"
                  />
                </FormField>
                <FormField label={t('tgcAihub.modelCenter.jobs.loraTarget')}>
                  <Input
                    value={draft.loraTarget}
                    onChange={(event) =>
                      update('loraTarget', event.target.value)
                    }
                  />
                </FormField>
              </div>
            </>
          ) : (
            <>
              <SectionTitle>
                {t('tgcAihub.modelCenter.jobs.metrics')}
              </SectionTitle>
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
                <FormField label={t('tgcAihub.modelCenter.jobs.cutoffLength')}>
                  <Input
                    type="number"
                    value={draft.cutoffLength}
                    onChange={(event) =>
                      update('cutoffLength', event.target.value)
                    }
                  />
                </FormField>
                <FormField label={t('tgcAihub.modelCenter.jobs.maxSamples')}>
                  <Input
                    type="number"
                    value={draft.maxSamples}
                    onChange={(event) =>
                      update('maxSamples', event.target.value)
                    }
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
                <FormField label={t('tgcAihub.modelCenter.jobs.maxTokens')}>
                  <Input
                    type="number"
                    value={draft.maxTokens}
                    onChange={(event) =>
                      update('maxTokens', event.target.value)
                    }
                  />
                </FormField>
                <FormField label={t('tgcAihub.modelCenter.jobs.topP')}>
                  <Input
                    type="number"
                    value={draft.topP}
                    onChange={(event) => update('topP', event.target.value)}
                    step="0.1"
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
            <FormField label={t('tgcAihub.modelCenter.jobs.cpuMax')}>
              <Input
                value={draft.cpuMax}
                onChange={(event) => update('cpuMax', event.target.value)}
              />
            </FormField>
            <FormField label={t('tgcAihub.modelCenter.jobs.memory')}>
              <Input
                value={draft.memory}
                onChange={(event) => update('memory', event.target.value)}
              />
            </FormField>
            <FormField label={t('tgcAihub.modelCenter.jobs.memoryMax')}>
              <Input
                value={draft.memoryMax}
                onChange={(event) => update('memoryMax', event.target.value)}
              />
            </FormField>
            <FormField label={t('tgcAihub.modelCenter.jobs.node')}>
              <Input
                value={draft.node}
                onChange={(event) => update('node', event.target.value)}
              />
            </FormField>
          </div>
          {error ? (
            <p className="rounded-md border border-state-error/30 bg-state-error/5 px-3 py-2 text-sm text-state-error">
              {error}
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('tgcAihub.modelCenter.common.cancel')}
          </Button>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => void submit(false)}
            data-testid="job-create-draft"
          >
            {t('tgcAihub.modelCenter.jobs.saveDraft')}
          </Button>
          <Button
            disabled={busy}
            onClick={() => void submit(true)}
            data-testid="job-create-submit"
          >
            {busy
              ? t('tgcAihub.modelCenter.common.submitting')
              : t('tgcAihub.modelCenter.jobs.createAndStart')}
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
