/**
 * 评估模板 schema → 表单默认值/校验/提交归一化。
 *
 * 从 aidevops `myapp/frontend/src/pages/PortalJobs/schema.ts`（portal-ui v1.1）迁移，
 * 去掉 antd 依赖，仅保留纯函数，便于单测。
 */

import type { SchemaField, TemplateArgs } from './api';

export interface NumberRange {
  min?: number;
  max?: number;
}

export function parseRange(range?: string): NumberRange {
  if (!range || range.indexOf(',') < 0) return {};
  const [lo, hi] = range.split(',', 2).map((item) => item.trim());
  const min = lo !== '' && Number.isFinite(Number(lo)) ? Number(lo) : undefined;
  const max = hi !== '' && Number.isFinite(Number(hi)) ? Number(hi) : undefined;
  return { min, max };
}

export function fieldLabel(field: SchemaField, key: string): string {
  return field.label || key.replace(/^--/, '');
}

export function fieldEditable(field: SchemaField): boolean {
  return field.editable !== 0;
}

function defaultValueOf(field: SchemaField): unknown {
  if (field.default !== undefined) return field.default;
  if (field.type === 'bool') return false;
  if (field.type === 'enum') {
    return field.choice && field.choice.length ? field.choice[0] : '';
  }
  if (['str', 'text', 'file', 'list'].includes(field.type)) return '';
  return undefined;
}

export function buildArgsDefaults(
  schema: TemplateArgs,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  Object.keys(schema || {}).forEach((group) => {
    Object.keys(schema[group] || {}).forEach((key) => {
      const value = defaultValueOf(schema[group][key]);
      if (value !== undefined) result[key] = value;
    });
  });
  return result;
}

function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || value === '';
}

export function validateArgs(
  schema: TemplateArgs,
  args: Record<string, unknown>,
): string | null {
  for (const group of Object.keys(schema || {})) {
    const fields = schema[group] || {};
    for (const key of Object.keys(fields)) {
      const field = fields[key];
      const value = args[key];
      const label = fieldLabel(field, key);
      if (field.require === 1 && isEmpty(value)) {
        return `请填写「${label}」`;
      }
      if (isEmpty(value)) continue;
      if (field.type === 'int' || field.type === 'float') {
        const num = Number(value);
        if (!Number.isFinite(num)) return `「${label}」必须是数字`;
        const { min, max } = parseRange(field.range);
        if (min !== undefined && num < min)
          return `「${label}」不能小于 ${min}`;
        if (max !== undefined && num > max)
          return `「${label}」不能大于 ${max}`;
      }
      if (field.type === 'enum' && field.choice && field.choice.length) {
        const allowed = field.choice.map((item) => String(item));
        if (!allowed.includes(String(value))) {
          return `「${label}」不在可选值内`;
        }
      }
      if (field.type === 'json' || field.type === 'dict') {
        if (typeof value === 'string') {
          try {
            JSON.parse(value);
          } catch {
            return `「${label}」不是合法 JSON`;
          }
        }
      }
    }
  }
  return null;
}

export function normalizeArgsForSubmit(
  schema: TemplateArgs,
  args: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  Object.keys(schema || {}).forEach((group) => {
    Object.keys(schema[group] || {}).forEach((key) => {
      const field = schema[group][key];
      let value = args[key];
      if (isEmpty(value)) return;
      if (
        (field.type === 'json' || field.type === 'dict') &&
        typeof value === 'string'
      ) {
        value = JSON.parse(value);
      }
      result[key] = value;
    });
  });
  return result;
}

export const TASK_STATUS_TEXT: Record<string, string> = {
  pending: '等待中',
  running: '运行中',
  succeeded: '成功',
  failed: '失败',
  stopped: '已停止',
};

export function statusText(status: string): string {
  return TASK_STATUS_TEXT[status] || status || '未知';
}

/** 状态徽标配色（与 AgentUI 语义色对齐）。 */
export function statusClass(status: string): string {
  switch (status) {
    case 'succeeded':
      return 'bg-state-success/10 text-state-success';
    case 'running':
      return 'bg-accent-primary/10 text-accent-primary';
    case 'failed':
      return 'bg-state-error/10 text-state-error';
    case 'stopped':
      return 'bg-state-warning/10 text-state-warning';
    default:
      return 'bg-bg-card text-text-secondary';
  }
}
