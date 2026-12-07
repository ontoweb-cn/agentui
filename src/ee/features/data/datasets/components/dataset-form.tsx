import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';

import type { DatasetDraft } from '../types';

const EMPTY: DatasetDraft = {
  name: '',
  label: '',
  description: '',
  version: 'latest',
  kind: 'qa',
  publicationStatus: 'draft',
  owner: '',
  path: '',
  downloadUrl: '',
};

export function DatasetForm({
  initial,
  submitting,
  onSubmit,
  onCancel,
  nameReadOnly = false,
}: {
  initial?: Partial<DatasetDraft>;
  submitting?: boolean;
  onSubmit: (draft: DatasetDraft) => void;
  onCancel?: () => void;
  nameReadOnly?: boolean;
}) {
  const [draft, setDraft] = useState<DatasetDraft>({ ...EMPTY, ...initial });
  const [error, setError] = useState('');

  const patch = (value: Partial<DatasetDraft>) =>
    setDraft((current) => ({ ...current, ...value }));

  return (
    <form
      className="flex max-w-3xl flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!draft.name.trim()) {
          setError('数据集名称必填');
          return;
        }
        if (!draft.label.trim()) {
          setError('标签必填');
          return;
        }
        if (
          !nameReadOnly &&
          !/^[a-z][a-z0-9_]*[a-z0-9]$/.test(draft.name.trim())
        ) {
          setError('名称只能使用小写字母、数字和下划线，且必须以字母开头');
          return;
        }
        if (!/^[a-z0-9_.-]*$/.test(draft.version.trim())) {
          setError('版本只能使用小写字母、数字、点、下划线和短横线');
          return;
        }
        if (!draft.description.trim()) {
          setError('描述必填');
          return;
        }
        setError('');
        onSubmit(draft);
      }}
      data-testid="aidevops-dataset-form"
    >
      {error && (
        <div className="rounded-md border border-state-error/40 bg-state-error/5 px-3 py-2 text-sm text-state-error">
          {error}
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm">
          <span>名称 *</span>
          <Input
            value={draft.name}
            onChange={(event) => patch({ name: event.target.value })}
            placeholder="dataset_name"
            disabled={nameReadOnly}
            data-testid="aidevops-dataset-name"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span>标签 *</span>
          <Input
            value={draft.label}
            onChange={(event) => patch({ label: event.target.value })}
            placeholder="数据集中文名"
            data-testid="aidevops-dataset-label"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span>版本</span>
          <Input
            value={draft.version}
            onChange={(event) => patch({ version: event.target.value })}
            data-testid="aidevops-dataset-version"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span>数据类型</span>
          <Select
            value={draft.kind}
            onValueChange={(value) =>
              patch({ kind: value as DatasetDraft['kind'] })
            }
          >
            <SelectTrigger data-testid="aidevops-dataset-kind">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="qa">Prompt + Response</SelectItem>
              <SelectItem value="text">纯文本</SelectItem>
              <SelectItem value="ranking">Prompt + 多 Response 排序</SelectItem>
            </SelectContent>
          </Select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span>责任人</span>
          <Input
            value={draft.owner}
            onChange={(event) => patch({ owner: event.target.value })}
            placeholder="留空表示当前用户与公开"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span>存储路径</span>
          <Input
            value={draft.path ?? ''}
            onChange={(event) => patch({ path: event.target.value })}
            placeholder="/mnt/user/dataset/data.csv"
          />
        </label>
      </div>

      <label className="flex flex-col gap-1 text-sm">
        <span>描述</span>
        <Textarea
          rows={4}
          value={draft.description}
          onChange={(event) => patch({ description: event.target.value })}
        />
      </label>

      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            取消
          </Button>
        )}
        <Button
          type="submit"
          disabled={submitting}
          data-testid="aidevops-dataset-submit"
        >
          {submitting ? '提交中…' : '保存'}
        </Button>
      </div>
    </form>
  );
}
