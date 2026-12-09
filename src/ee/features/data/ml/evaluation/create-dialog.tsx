/**
 * 新建评估任务弹窗（schema 驱动）。
 *
 * 迁移自 aidevops `CreateTaskModal.tsx`：保留模板/项目/参数/资源四段与幂等键，
 * 交互与校验口径不变，仅替换为 AgentUI 组件。
 */

import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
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

import type {
  PortalContext,
  PortalTemplate,
  TaskCreatePayload,
  TaskCreateResult,
} from './api';
import { createTask, portalErrorMessage, startTask } from './api';
import {
  buildArgsDefaults,
  normalizeArgsForSubmit,
  validateArgs,
} from './schema';
import { SchemaForm } from './schema-form';

const DEFAULT_EVAL_TEMPLATE = 'model-evaluation';

function newRequestId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  return `agentui-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

const DEFAULT_RESOURCES = {
  gpu: '1',
  cpu: '8',
  memory: '32G',
  node_selector: 'cpu=true;train=true',
};

export function CreateEvaluationDialog({
  open,
  onOpenChange,
  context,
  templates,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  context: PortalContext;
  templates: PortalTemplate[];
  onCreated: (result: TaskCreateResult, started: boolean) => void;
}) {
  const { t } = useTranslation();
  const [templateName, setTemplateName] = useState('');
  const [name, setName] = useState('');
  const [version, setVersion] = useState('v1');
  const [description, setDescription] = useState('');
  const [creator, setCreator] = useState(context.username);
  const [project, setProject] = useState(context.default_project);
  const [args, setArgs] = useState<Record<string, unknown>>({});
  const [resources, setResources] = useState(DEFAULT_RESOURCES);
  const [clientRequestId, setClientRequestId] = useState(newRequestId);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const projectOptions = useMemo(() => {
    const list = context.projects || [];
    if (context.is_admin) return list;
    return list.filter((item) => item.name === context.default_project);
  }, [context]);

  const currentTemplate = useMemo(
    () =>
      templates.find((item) => item.name === templateName) ||
      templates.find((item) => item.name === DEFAULT_EVAL_TEMPLATE) ||
      templates[0],
    [templates, templateName],
  );

  useEffect(() => {
    if (!open) return;
    const nextTemplate =
      templates.find((item) => item.name === DEFAULT_EVAL_TEMPLATE) ||
      templates[0];
    setTemplateName(nextTemplate ? nextTemplate.name : '');
    setArgs(nextTemplate ? buildArgsDefaults(nextTemplate.args) : {});
    setName('');
    setVersion('v1');
    setDescription('');
    setCreator(context.username);
    setProject(context.default_project);
    setResources(DEFAULT_RESOURCES);
    setClientRequestId(newRequestId());
    setError('');
    setBusy(false);
  }, [open, templates, context]);

  const changeTemplate = (nextName: string) => {
    setTemplateName(nextName);
    const nextTemplate = templates.find((item) => item.name === nextName);
    setArgs(nextTemplate ? buildArgsDefaults(nextTemplate.args) : {});
    setError('');
  };

  const submit = async (start: boolean) => {
    if (!currentTemplate) {
      setError(t('data.ml.eval.create.templateMissing'));
      return;
    }
    const trimmedName = name.trim();
    if (!/^[a-z][a-z0-9-]{2,54}$/.test(trimmedName)) {
      setError(t('data.ml.eval.create.nameInvalid'));
      return;
    }
    const argError = validateArgs(currentTemplate.args, args);
    if (argError) {
      setError(argError);
      return;
    }
    let normalizedArgs: Record<string, unknown>;
    try {
      normalizedArgs = normalizeArgsForSubmit(currentTemplate.args, args);
    } catch {
      setError(t('data.ml.eval.create.argsJsonInvalid'));
      return;
    }
    const payload: TaskCreatePayload = {
      template: currentTemplate.name,
      name: trimmedName,
      creator: creator.trim() || context.username,
      client_request_id: clientRequestId,
      project,
      version: version.trim(),
      description: description.trim(),
      args: normalizedArgs,
      resources: {
        gpu: resources.gpu || '1',
        cpu: resources.cpu || '8',
        memory: resources.memory || '32G',
        node_selector: resources.node_selector || 'cpu=true;train=true',
      },
    };
    setBusy(true);
    setError('');
    try {
      const created = await createTask(payload);
      if (start) {
        try {
          await startTask(created.task_id);
        } catch (startError) {
          onCreated(created, false);
          setError(
            t('data.ml.eval.create.startFailed', {
              id: created.task_id,
              message: portalErrorMessage(startError),
            }),
          );
          return;
        }
      }
      onCreated(created, start);
    } catch (submitError) {
      setError(portalErrorMessage(submitError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={busy ? undefined : onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('data.ml.eval.create.title')}</DialogTitle>
        </DialogHeader>

        <div className="grid gap-4">
          {projectOptions.length === 0 && (
            <p className="rounded-lg border border-state-warning/20 bg-state-warning/10 px-3 py-2 text-sm text-state-warning">
              {t('data.ml.eval.create.notMember', {
                project: context.default_project,
              })}
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5 text-xs text-text-secondary">
              {t('data.ml.eval.create.template')}
              <Select
                value={currentTemplate?.name ?? ''}
                onValueChange={changeTemplate}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {templates.map((item) => (
                    <SelectItem key={item.name} value={item.name}>
                      {item.name}
                      {item.describe ? `（${item.describe}）` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="grid gap-1.5 text-xs text-text-secondary">
              {t('data.ml.eval.create.name')}
              <Input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="qwen-eval-test"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="grid gap-1.5 text-xs text-text-secondary">
              {t('data.ml.eval.create.version')}
              <Input
                value={version}
                onChange={(event) => setVersion(event.target.value)}
              />
            </label>
            <label className="grid gap-1.5 text-xs text-text-secondary">
              {t('data.ml.eval.create.creator')}
              <Input
                value={creator}
                disabled={!context.is_admin}
                onChange={(event) => setCreator(event.target.value)}
              />
            </label>
            <label className="grid gap-1.5 text-xs text-text-secondary">
              {t('data.ml.eval.create.project')}
              <Select value={project} onValueChange={setProject}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {projectOptions.map((item) => (
                    <SelectItem key={item.name} value={item.name}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
          </div>

          <label className="grid gap-1.5 text-xs text-text-secondary">
            {t('data.ml.eval.create.description')}
            <textarea
              rows={2}
              value={description}
              placeholder={t('data.ml.eval.create.descriptionPlaceholder')}
              className="w-full rounded-md border-0.5 border-border-button bg-bg-input px-3 py-2 text-sm text-text-primary outline-hidden placeholder:text-text-secondary focus-visible:border-accent-primary"
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>

          <div className="grid gap-2">
            <span className="text-sm font-medium text-text-primary">
              {t('data.ml.eval.create.args')}
            </span>
            {currentTemplate ? (
              <SchemaForm
                schema={currentTemplate.args}
                value={args}
                onChange={setArgs}
                disabled={busy}
              />
            ) : (
              <p className="text-sm text-state-error">
                {t('data.ml.eval.create.templateMissing')}
              </p>
            )}
          </div>

          <div className="grid gap-2">
            <span className="text-sm font-medium text-text-primary">
              {t('data.ml.eval.create.resources')}
            </span>
            <div className="grid gap-3 sm:grid-cols-4">
              {(
                [
                  ['gpu', t('data.ml.eval.create.gpu')],
                  ['cpu', t('data.ml.eval.create.cpu')],
                  ['memory', t('data.ml.eval.create.memory')],
                  ['node_selector', t('data.ml.eval.create.nodeSelector')],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="grid gap-1.5 text-xs text-text-secondary"
                >
                  {label}
                  <Input
                    value={resources[key]}
                    onChange={(event) =>
                      setResources((current) => ({
                        ...current,
                        [key]: event.target.value,
                      }))
                    }
                  />
                </label>
              ))}
            </div>
          </div>

          {error && (
            <p className="rounded-lg border border-state-error/20 bg-state-error/10 px-3 py-2 text-sm text-state-error">
              {error}
            </p>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            {t('data.ml.eval.create.cancel')}
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => void submit(false)}
          >
            {t('data.ml.eval.create.saveDraft')}
          </Button>
          <Button disabled={busy} onClick={() => void submit(true)}>
            {busy
              ? t('data.ml.eval.create.submitting')
              : t('data.ml.eval.create.createAndStart')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
