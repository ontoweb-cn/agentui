/**
 * 模板参数表单（schema 驱动，按分组折叠）。
 *
 * 从 aidevops `SchemaForm.tsx` 迁移为 AgentUI 组件，保持字段类型语义一致：
 * enum/multiple → Select，bool → Switch，int/float → 数字输入，
 * text/json/dict → 多行文本，其余 → 单行输入。
 */

import { LucideChevronDown } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';

import type { SchemaField, TemplateArgs } from './api';
import { fieldEditable, fieldLabel, parseRange } from './schema';

const TEXTAREA_CLASS = cn(
  'w-full rounded-md border-0.5 border-border-button bg-bg-input px-3 py-2 text-sm text-text-primary',
  'outline-hidden placeholder:text-text-secondary focus-visible:border-accent-primary',
  'disabled:cursor-not-allowed disabled:opacity-60',
);

function FieldControl({
  field,
  value,
  disabled,
  onChange,
}: {
  field: SchemaField;
  value: unknown;
  disabled: boolean;
  onChange: (value: unknown) => void;
}) {
  const editable = fieldEditable(field) && !disabled;
  const { t } = useTranslation();

  if (field.type === 'enum' || field.type === 'multiple') {
    const options = (field.choice || []).map((item) => ({
      label: String(item),
      value: String(item),
    }));

    if (field.type === 'multiple') {
      // 多选以「逗号分隔」呈现，避免引入额外的多选态组件；提交时按数组还原。
      const current = Array.isArray(value) ? value.map(String) : [];
      return (
        <Input
          value={current.join(',')}
          disabled={!editable}
          placeholder={
            field.placeholder || t('data.ml.eval.schema.multiPlaceholder')
          }
          onChange={(event) =>
            onChange(
              event.target.value
                .split(',')
                .map((item) => item.trim())
                .filter(Boolean),
            )
          }
        />
      );
    }

    const current =
      value === '' || value === null || value === undefined
        ? undefined
        : String(value);
    return (
      <Select
        value={current}
        disabled={!editable}
        onValueChange={(next) => onChange(next)}
      >
        <SelectTrigger className="w-full">
          <SelectValue placeholder={field.placeholder || t('common.pleaseSelect')} />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }

  if (field.type === 'bool') {
    return (
      <Switch
        checked={Boolean(value)}
        disabled={!editable}
        onCheckedChange={(checked) => onChange(checked)}
      />
    );
  }

  if (field.type === 'int' || field.type === 'float') {
    const { min, max } = parseRange(field.range);
    const current =
      value === '' || value === null || value === undefined
        ? ''
        : String(value);
    return (
      <Input
        type="number"
        value={current}
        min={min}
        max={max}
        step={field.type === 'float' ? 'any' : 1}
        disabled={!editable}
        placeholder={field.placeholder || ''}
        onChange={(event) =>
          onChange(event.target.value === '' ? '' : Number(event.target.value))
        }
      />
    );
  }

  if (field.type === 'text' || field.type === 'json' || field.type === 'dict') {
    const text =
      typeof value === 'string'
        ? value
        : value === undefined || value === null
          ? ''
          : JSON.stringify(value, null, 2);
    return (
      <textarea
        rows={field.type === 'text' ? 3 : 4}
        value={text}
        disabled={!editable}
        placeholder={field.placeholder || (field.type === 'text' ? '' : 'JSON')}
        className={TEXTAREA_CLASS}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  }

  return (
    <Input
      value={value === undefined || value === null ? '' : String(value)}
      disabled={!editable}
      placeholder={field.placeholder || ''}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

export function SchemaForm({
  schema,
  value,
  onChange,
  disabled,
}: {
  schema: TemplateArgs;
  value: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
  disabled?: boolean;
}) {
  const groups = Object.keys(schema || {});
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const { t } = useTranslation();

  if (!groups.length) {
    return (
      <p className="rounded-lg border border-border-default p-3 text-sm text-text-secondary">
        {t('data.ml.eval.schema.noSchema')}
      </p>
    );
  }

  const setField = (key: string, next: unknown) => {
    onChange({ ...(value || {}), [key]: next });
  };

  return (
    <div className="flex flex-col gap-3">
      {groups.map((group) => {
        const isCollapsed = collapsed[group] === true;
        return (
          <section
            key={group}
            className="rounded-lg border border-border-default"
          >
            <button
              type="button"
              className="flex w-full items-center justify-between px-3 py-2 text-sm font-medium text-text-primary"
              onClick={() =>
                setCollapsed((current) => ({
                  ...current,
                  [group]: !current[group],
                }))
              }
            >
              <span>{group}</span>
              <LucideChevronDown
                className={cn(
                  'size-4 transition-transform',
                  isCollapsed && '-rotate-90',
                )}
              />
            </button>
            {!isCollapsed && (
              <div className="grid gap-3 border-t border-border-default px-3 py-3">
                {Object.keys(schema[group] || {}).map((key) => {
                  const field = schema[group][key];
                  return (
                    <div key={key} className="grid gap-1.5">
                      <span className="text-xs text-text-secondary">
                        {fieldLabel(field, key)}
                        {field.require === 1 && (
                          <span className="ml-1 text-state-error">*</span>
                        )}
                        {!fieldEditable(field) && (
                          <span className="ml-1.5 text-text-secondary">
                            {t('data.ml.eval.schema.readonly')}
                          </span>
                        )}
                      </span>
                      <FieldControl
                        field={field}
                        value={(value || {})[key]}
                        disabled={Boolean(disabled)}
                        onChange={(next) => setField(key, next)}
                      />
                      {field.describe && (
                        <span className="whitespace-pre-wrap text-xs text-text-secondary">
                          {field.describe}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
