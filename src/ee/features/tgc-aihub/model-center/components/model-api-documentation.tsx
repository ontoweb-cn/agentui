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
import { bffPath } from '@/utils/bff-base';
import { LucidePlus, LucideTrash2, LucideWandSparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { ModelRecord } from '../types';

export type ApiParameterType =
  | 'string'
  | 'integer'
  | 'float'
  | 'bool'
  | 'decimal'
  | 'object'
  | 'array';

export interface ModelApiParameter {
  name: string;
  type: ApiParameterType;
  required: boolean;
  defaultValue?: string;
  description?: string;
  itemType?: ApiParameterType;
  children?: ModelApiParameter[];
}

export interface ModelApiDocument {
  url: string;
  method: 'POST' | 'GET';
  contentType: 'application/json' | 'application/x-www-form-urlencoded';
  requestParameters: ModelApiParameter[];
  responseParameters: ModelApiParameter[];
  requestExample?: unknown;
  responseExample?: unknown;
  pythonExample?: string;
}

const PARAMETER_TYPES: ApiParameterType[] = [
  'string',
  'integer',
  'float',
  'bool',
  'decimal',
  'object',
  'array',
];

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : {};
}

function normalizeParameter(value: unknown): ModelApiParameter | undefined {
  const raw = asRecord(value);
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) return undefined;
  const rawType = String(raw.type ?? 'string');
  const type = PARAMETER_TYPES.includes(rawType as ApiParameterType)
    ? (rawType as ApiParameterType)
    : 'string';
  return {
    name,
    type,
    required: raw.required === true,
    defaultValue:
      raw.defaultValue == null ? undefined : String(raw.defaultValue),
    description:
      typeof raw.description === 'string' ? raw.description : undefined,
    itemType:
      typeof raw.itemType === 'string' &&
      PARAMETER_TYPES.includes(raw.itemType as ApiParameterType)
        ? (raw.itemType as ApiParameterType)
        : undefined,
    children: Array.isArray(raw.children)
      ? raw.children
          .map(normalizeParameter)
          .filter((item): item is ModelApiParameter => Boolean(item))
      : undefined,
  };
}

export function readModelApiDocument(
  meta: Record<string, unknown> | undefined,
  modelId: string,
): ModelApiDocument {
  const raw = asRecord(meta?.api_document ?? meta?.apiDocument);
  const method = raw.method === 'GET' ? 'GET' : 'POST';
  const contentType =
    raw.contentType === 'application/x-www-form-urlencoded'
      ? 'application/x-www-form-urlencoded'
      : 'application/json';
  return {
    url:
      typeof raw.url === 'string' && raw.url.trim()
        ? raw.url
        : '/v1/chat/completions',
    method,
    contentType,
    requestParameters: Array.isArray(raw.requestParameters)
      ? raw.requestParameters
          .map(normalizeParameter)
          .filter((item): item is ModelApiParameter => Boolean(item))
      : [
          {
            name: 'model',
            type: 'string',
            required: true,
            defaultValue: modelId,
            description: 'AIStack model ID',
          },
          {
            name: 'messages',
            type: 'array',
            required: true,
            itemType: 'object',
            children: [
              { name: 'role', type: 'string', required: true },
              { name: 'content', type: 'string', required: true },
            ],
          },
          {
            name: 'stream',
            type: 'bool',
            required: false,
            defaultValue: 'false',
          },
        ],
    responseParameters: Array.isArray(raw.responseParameters)
      ? raw.responseParameters
          .map(normalizeParameter)
          .filter((item): item is ModelApiParameter => Boolean(item))
      : [],
    requestExample: raw.requestExample,
    responseExample: raw.responseExample,
    pythonExample:
      typeof raw.pythonExample === 'string' ? raw.pythonExample : '',
  };
}

function jsonText(value: unknown, fallback: unknown): string {
  return JSON.stringify(value ?? fallback, null, 2);
}

function sampleValue(parameter: ModelApiParameter): unknown {
  if (parameter.defaultValue !== undefined) {
    if (
      parameter.type === 'integer' ||
      parameter.type === 'float' ||
      parameter.type === 'decimal'
    ) {
      const numberValue = Number(parameter.defaultValue);
      if (Number.isFinite(numberValue)) return numberValue;
    }
    if (parameter.type === 'bool') return parameter.defaultValue === 'true';
    return parameter.defaultValue;
  }
  switch (parameter.type) {
    case 'integer':
    case 'float':
    case 'decimal':
      return 0;
    case 'bool':
      return false;
    case 'array': {
      const child = parameter.children?.[0];
      return child ? [sampleValue(child)] : [];
    }
    case 'object':
      return sampleObject(parameter.children ?? []);
    default:
      return parameter.name === 'model' ? (parameter.defaultValue ?? '') : '';
  }
}

function sampleObject(
  parameters: ModelApiParameter[],
): Record<string, unknown> {
  return Object.fromEntries(
    parameters.map((parameter) => [parameter.name, sampleValue(parameter)]),
  );
}

function pythonExample(document: ModelApiDocument): string {
  const endpoint =
    document.url.startsWith('http') || typeof window === 'undefined'
      ? document.url
      : `${window.location.origin}${bffPath(`/aistack${document.url}`)}`;
  return `import requests

response = requests.request(
    "${document.method}",
    "${endpoint}",
    headers={"Content-Type": "${document.contentType}"},
    json=${JSON.stringify(document.requestExample ?? sampleObject(document.requestParameters), null, 4)},
)
print(response.status_code)
print(response.text)`;
}

export function ModelApiDocumentationEditor({
  model,
  busy,
  canEdit,
  onSave,
}: {
  model: ModelRecord;
  busy?: boolean;
  canEdit: boolean;
  onSave: (document: ModelApiDocument) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [document, setDocument] = useState(() =>
    readModelApiDocument(model.meta, model.id),
  );
  const [requestJson, setRequestJson] = useState('');
  const [responseJson, setResponseJson] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const next = readModelApiDocument(model.meta, model.id);
    setDocument(next);
    setRequestJson(
      jsonText(next.requestExample, sampleObject(next.requestParameters)),
    );
    setResponseJson(
      jsonText(next.responseExample, sampleObject(next.responseParameters)),
    );
    setError('');
  }, [model]);

  const update = <K extends keyof ModelApiDocument>(
    key: K,
    value: ModelApiDocument[K],
  ) => setDocument((current) => ({ ...current, [key]: value }));

  const generateExamples = () => {
    const requestExample = sampleObject(document.requestParameters);
    const responseExample = sampleObject(document.responseParameters);
    setRequestJson(JSON.stringify(requestExample, null, 2));
    setResponseJson(JSON.stringify(responseExample, null, 2));
    setDocument((current) => ({
      ...current,
      requestExample,
      responseExample,
      pythonExample: pythonExample({
        ...current,
        requestExample,
      }),
    }));
  };

  const save = async () => {
    let requestExample: unknown;
    let responseExample: unknown;
    try {
      requestExample = JSON.parse(requestJson || '{}');
      responseExample = JSON.parse(responseJson || '{}');
    } catch {
      setError(t('tgcAihub.modelCenter.detail.apiDoc.invalidJson'));
      return;
    }
    setError('');
    try {
      await onSave({
        ...document,
        requestExample,
        responseExample,
        pythonExample:
          document.pythonExample?.trim() ||
          pythonExample({ ...document, requestExample }),
      });
    } catch (saveError) {
      setError((saveError as Error).message);
    }
  };

  return (
    <div className="space-y-5 text-sm">
      <div className="grid gap-3 md:grid-cols-[8rem_minmax(0,1fr)_14rem]">
        <Field label={t('tgcAihub.modelCenter.detail.apiDoc.method')}>
          <Select
            value={document.method}
            onValueChange={(value) =>
              update('method', value as ModelApiDocument['method'])
            }
            disabled={!canEdit}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="POST">POST</SelectItem>
              <SelectItem value="GET">GET</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field label={t('tgcAihub.modelCenter.detail.apiDoc.url')}>
          <Input
            value={document.url}
            onChange={(event) => update('url', event.target.value)}
            disabled={!canEdit}
          />
        </Field>
        <Field label={t('tgcAihub.modelCenter.detail.apiDoc.contentType')}>
          <Select
            value={document.contentType}
            onValueChange={(value) =>
              update('contentType', value as ModelApiDocument['contentType'])
            }
            disabled={!canEdit}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="application/json">application/json</SelectItem>
              <SelectItem value="application/x-www-form-urlencoded">
                application/x-www-form-urlencoded
              </SelectItem>
            </SelectContent>
          </Select>
        </Field>
      </div>

      <ParameterSection
        title={t('tgcAihub.modelCenter.detail.apiDoc.requestParameters')}
        parameters={document.requestParameters}
        canEdit={canEdit}
        onChange={(value) => update('requestParameters', value)}
      />
      <ParameterSection
        title={t('tgcAihub.modelCenter.detail.apiDoc.responseParameters')}
        parameters={document.responseParameters}
        canEdit={canEdit}
        onChange={(value) => update('responseParameters', value)}
      />

      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!canEdit}
          onClick={generateExamples}
        >
          <LucideWandSparkles className="size-4" />
          {t('tgcAihub.modelCenter.detail.apiDoc.generate')}
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={!canEdit || busy}
          onClick={() => void save()}
        >
          {busy
            ? t('tgcAihub.modelCenter.common.submitting')
            : t('tgcAihub.modelCenter.common.save')}
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Field label={t('tgcAihub.modelCenter.detail.apiDoc.requestExample')}>
          <Textarea
            className="min-h-56 font-mono text-xs"
            value={requestJson}
            onChange={(event) => setRequestJson(event.target.value)}
            disabled={!canEdit}
          />
        </Field>
        <Field label={t('tgcAihub.modelCenter.detail.apiDoc.responseExample')}>
          <Textarea
            className="min-h-56 font-mono text-xs"
            value={responseJson}
            onChange={(event) => setResponseJson(event.target.value)}
            disabled={!canEdit}
          />
        </Field>
      </div>

      <Field label={t('tgcAihub.modelCenter.detail.apiDoc.pythonExample')}>
        <Textarea
          className="min-h-64 font-mono text-xs"
          value={document.pythonExample ?? ''}
          onChange={(event) => update('pythonExample', event.target.value)}
          disabled={!canEdit}
        />
      </Field>

      {error ? <p className="text-state-error">{error}</p> : null}
    </div>
  );
}

function ParameterSection({
  title,
  parameters,
  canEdit,
  onChange,
}: {
  title: string;
  parameters: ModelApiParameter[];
  canEdit: boolean;
  onChange: (parameters: ModelApiParameter[]) => void;
}) {
  const { t } = useTranslation();
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-medium">{title}</h3>
        {canEdit ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              onChange([
                ...parameters,
                { name: '', type: 'string', required: false },
              ])
            }
          >
            <LucidePlus className="size-4" />
            {t('tgcAihub.modelCenter.detail.apiDoc.addParameter')}
          </Button>
        ) : null}
      </div>
      <ParameterList
        parameters={parameters}
        canEdit={canEdit}
        onChange={onChange}
      />
    </section>
  );
}

function ParameterList({
  parameters,
  canEdit,
  onChange,
  depth = 0,
}: {
  parameters: ModelApiParameter[];
  canEdit: boolean;
  onChange: (parameters: ModelApiParameter[]) => void;
  depth?: number;
}) {
  const { t } = useTranslation();
  const updateAt = (index: number, patch: Partial<ModelApiParameter>) =>
    onChange(
      parameters.map((parameter, itemIndex) =>
        itemIndex === index ? { ...parameter, ...patch } : parameter,
      ),
    );

  if (!parameters.length) {
    return (
      <p className="rounded-md border border-border-button px-3 py-2 text-xs text-text-secondary">
        {t('tgcAihub.modelCenter.detail.apiDoc.noParameters')}
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {parameters.map((parameter, index) => (
        <div
          key={`${depth}-${index}`}
          className="space-y-2 rounded-md border border-border-button p-2"
          style={{ marginInlineStart: depth ? 16 : 0 }}
        >
          <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_9rem_5rem_minmax(0,1fr)_minmax(0,1.4fr)_auto]">
            <Input
              value={parameter.name}
              onChange={(event) =>
                updateAt(index, { name: event.target.value })
              }
              placeholder={t('tgcAihub.modelCenter.detail.apiDoc.fieldName')}
              disabled={!canEdit}
            />
            <Select
              value={parameter.type}
              onValueChange={(value) =>
                updateAt(index, { type: value as ApiParameterType })
              }
              disabled={!canEdit}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PARAMETER_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {type}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <label className="flex items-center gap-1.5 text-xs text-text-secondary">
              <Checkbox
                checked={parameter.required}
                onCheckedChange={(checked) =>
                  updateAt(index, { required: checked === true })
                }
                disabled={!canEdit}
              />
              {t('tgcAihub.modelCenter.detail.apiDoc.required')}
            </label>
            <Input
              value={parameter.defaultValue ?? ''}
              onChange={(event) =>
                updateAt(index, { defaultValue: event.target.value })
              }
              placeholder={t('tgcAihub.modelCenter.detail.apiDoc.defaultValue')}
              disabled={!canEdit}
            />
            <Input
              value={parameter.description ?? ''}
              onChange={(event) =>
                updateAt(index, { description: event.target.value })
              }
              placeholder={t('tgcAihub.modelCenter.detail.apiDoc.description')}
              disabled={!canEdit}
            />
            {canEdit ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() =>
                  onChange(
                    parameters.filter((_, itemIndex) => itemIndex !== index),
                  )
                }
                aria-label={t('tgcAihub.modelCenter.common.delete')}
              >
                <LucideTrash2 />
              </Button>
            ) : null}
          </div>

          {parameter.type === 'array' ? (
            <div className="grid gap-2 md:grid-cols-[9rem_minmax(0,1fr)]">
              <Select
                value={parameter.itemType ?? 'string'}
                onValueChange={(value) =>
                  updateAt(index, { itemType: value as ApiParameterType })
                }
                disabled={!canEdit}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PARAMETER_TYPES.map((type) => (
                    <SelectItem key={type} value={type}>
                      {type}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          {parameter.type === 'object' ||
          (parameter.type === 'array' && parameter.itemType === 'object') ? (
            <ParameterList
              parameters={parameter.children ?? []}
              canEdit={canEdit}
              onChange={(children) => updateAt(index, { children })}
              depth={depth + 1}
            />
          ) : null}
        </div>
      ))}
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="grid gap-1.5">
      <span className="text-text-secondary">{label}</span>
      {children}
    </label>
  );
}
