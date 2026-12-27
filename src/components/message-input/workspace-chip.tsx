import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { ChevronDown, FolderOpen } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

const WORKSPACE_DEFAULT_STORAGE_KEY = 'chat_workspace_default';

/** 读取「新会话默认工作区」(本机记忆)。 */
export function getWorkspaceDefault(): string {
  try {
    return localStorage.getItem(WORKSPACE_DEFAULT_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

interface WorkspaceChipProps {
  /** 当前会话生效的工作区(空=未设置)。 */
  workspaceValue?: string;
  /** 保存回调;返回 true 表示网关已接受。 */
  onWorkspaceSave: (path: string, setAsDefault: boolean) => Promise<boolean>;
  /** 流式发送中禁用保存。 */
  disabled?: boolean;
}

/**
 * 工作区芯片(workspace-wire)。
 *
 * 展示当前会话工作区;Popover 内输入新的服务器绝对路径保存(PATCH 网关会话,
 * 网关按 gateway.workspace_roots fail-closed 校验),并可勾选「设为新会话默认」
 * (localStorage `chat_workspace_default`,新建会话时由创建链带出)。
 */
export function WorkspaceChip({
  workspaceValue,
  onWorkspaceSave,
  disabled = false,
}: WorkspaceChipProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [setAsDefault, setSetAsDefault] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // 打开时以当前生效值预填
  useEffect(() => {
    if (open) {
      setDraft(workspaceValue ?? '');
      setError('');
    }
  }, [open, workspaceValue]);

  const handleSave = useCallback(async () => {
    const path = draft.trim();
    if (!path.startsWith('/')) {
      setError(t('workspace.invalidPath'));
      return;
    }
    setSaving(true);
    setError('');
    try {
      const ok = await onWorkspaceSave(path, setAsDefault);
      if (ok) {
        setOpen(false);
      } else {
        setError(t('workspace.saveFailed'));
      }
    } catch {
      setError(t('workspace.saveFailed'));
    } finally {
      setSaving(false);
    }
  }, [draft, setAsDefault, onWorkspaceSave, t]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="transparent"
          className="h-7 border-0 px-2 text-sm text-text-secondary"
          disabled={disabled}
          data-testid="chat-workspace-chip"
        >
          <FolderOpen className="size-3.5" />
          <span className="max-w-36 truncate">
            {workspaceValue
              ? workspaceValue.split('/').filter(Boolean).pop() ||
                workspaceValue
              : t('workspace.chipUnset')}
          </span>
          <ChevronDown className="size-3" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-80 p-3"
        data-testid="chat-workspace-popover"
      >
        <p className="mb-1 text-xs font-medium text-text-primary">
          {t('workspace.inputLabel')}
        </p>
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={t('workspace.inputPlaceholder')}
          className="mb-2 h-8 w-full rounded-md border border-border-button bg-bg-card px-2 text-sm outline-none focus:border-accent-primary"
          data-testid="chat-workspace-input"
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !saving) {
              event.preventDefault();
              void handleSave();
            }
          }}
        />
        <label className="mb-2 flex items-center gap-2 text-xs text-text-secondary">
          <Checkbox
            checked={setAsDefault}
            onCheckedChange={(checked) => setSetAsDefault(checked === true)}
            data-testid="chat-workspace-default-checkbox"
          />
          {t('workspace.setAsDefault')}
        </label>
        {error && (
          <p className="mb-2 text-xs text-destructive" role="alert">
            {error}
          </p>
        )}
        <div className={cn('flex justify-end')}>
          <Button
            type="button"
            size="sm"
            disabled={saving || !draft.trim()}
            onClick={() => void handleSave()}
            data-testid="chat-workspace-save"
          >
            {saving ? t('workspace.saving') : t('workspace.save')}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
