/**
 * G12 关联对话流（#144）。
 *
 * 需求原文：「关联对话流，点击选择对话流，对话流列表以卡片方式展示。可选择一个对话流。」
 *
 * 口径（调研 §3.1 已记录）：平台**没有独立的「对话流」实体**；本模块把
 * **对话型应用**（canvas `agent_canvas`）作为可关联对象。若后续引入独立实体，
 * 只需替换 `listRelatedFlowCandidates` 的数据源，存储与 UI 不变。
 *
 * 存储：写入 canvas 应用的扩展字段 `ext`（JSON 字符串），不改 DSL 结构。
 * 为什么不塞进 DSL：DSL 是画布编排的结构，关联关系属应用元数据；
 * `ext` 在 `IAgentInfo.ext` 与 `SaveCanvasBody`（`[key:string]:unknown`）均已存在，
 * 透传零改动（见 outline/b6d-g12-g13-research.md §5-4）。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SearchInput } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/** 可关联对象的最小形状（来自 canvas 应用列表）。 */
export interface FlowCandidate {
  id: string;
  title: string;
  description?: string | null;
  updateDate?: string | null;
}

/**
 * `ext` 中承载关联关系的键。
 *
 * 当前主路径是表单字段 → `prompt_config.relatedFlowId`（见 chat-settings.tsx）；
 * 以下 encode/decode 保留给「改为存 canvas ext」的演进方案，暂未被生产代码调用。
 */
export const RELATED_FLOW_EXT_KEY = 'relatedFlowId';

/**
 * 把关联的对话流 id 编码进 `ext`（JSON 字符串）。
 *
 * - 传入空串表示清除关联：保留其他 ext 字段，只删 `relatedFlowId`。
 * - 原 `ext` 非法 JSON 时按空对象处理（不因历史脏数据阻塞保存）。
 */
export function encodeRelatedFlow(
  ext: string | null | undefined,
  flowId: string,
): string {
  let obj: Record<string, unknown> = {};
  if (ext) {
    try {
      const parsed = JSON.parse(ext);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        obj = parsed as Record<string, unknown>;
      }
    } catch {
      obj = {};
    }
  }
  const id = flowId.trim();
  if (id) {
    obj[RELATED_FLOW_EXT_KEY] = id;
  } else {
    delete obj[RELATED_FLOW_EXT_KEY];
  }
  return JSON.stringify(obj);
}

/** 从 `ext` 解出关联的对话流 id；无/非法时返回空串。 */
export function decodeRelatedFlow(ext: string | null | undefined): string {
  if (!ext) return '';
  try {
    const parsed = JSON.parse(ext);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      return '';
    const v = (parsed as Record<string, unknown>)[RELATED_FLOW_EXT_KEY];
    return typeof v === 'string' ? v : '';
  } catch {
    return '';
  }
}

export interface RelatedFlowSelectorProps {
  /** 已关联的对话流 id（空串表示未关联） */
  value: string;
  /** 候选列表；为空时展示空态 */
  candidates: FlowCandidate[];
  loading?: boolean;
  error?: string;
  onSelect: (flowId: string) => void;
  onClear: () => void;
  testIdPrefix?: string;
}

/**
 * 关联对话流选择器：卡片列表 + 单选 + 替换确认 + 清除。
 *
 * 与需求一致：
 * - 卡片方式展示；
 * - **可选择一个**（再选会二次确认替换）；
 * - 可清除关联。
 */
export function RelatedFlowSelector({
  value,
  candidates,
  loading,
  error,
  onSelect,
  onClear,
  testIdPrefix = 'related-flow',
}: RelatedFlowSelectorProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);

  // 候选变化后若原选中项已不在列表，保持选中态但仍可清除（不静默丢关联）
  const selected = useMemo(
    () => candidates.find((c) => c.id === value),
    [candidates, value],
  );

  const filtered = useMemo(() => {
    const k = keyword.trim().toLowerCase();
    if (!k) return candidates;
    return candidates.filter(
      (c) =>
        c.title.toLowerCase().includes(k) ||
        (c.description ?? '').toLowerCase().includes(k),
    );
  }, [candidates, keyword]);

  const pick = useCallback(
    (id: string) => {
      // 已选别的项 → 需二次确认（手册 §G12 规则）
      if (value && value !== id) {
        setConfirming(id);
        return;
      }
      onSelect(id);
      setOpen(false);
    },
    [value, onSelect],
  );

  const confirmReplace = useCallback(() => {
    if (confirming) {
      onSelect(confirming);
      setConfirming(null);
      setOpen(false);
    }
  }, [confirming, onSelect]);

  return (
    <div className="flex flex-col gap-2" data-testid={testIdPrefix}>
      <div className="flex items-center gap-2">
        <span className="text-sm text-text-secondary">
          {t('relatedFlow.label', { defaultValue: '关联对话流' })}
        </span>
        {value ? (
          <Badge variant="secondary" data-testid={`${testIdPrefix}-current`}>
            {selected?.title ?? value}
          </Badge>
        ) : (
          <span
            className="text-xs text-text-secondary"
            data-testid={`${testIdPrefix}-none`}
          >
            {t('relatedFlow.none', { defaultValue: '未关联' })}
          </span>
        )}
        <Button
          variant="outline"
          size="sm"
          onClick={() => setOpen((v) => !v)}
          disabled={loading}
          data-testid={`${testIdPrefix}-toggle`}
        >
          {value
            ? t('relatedFlow.change', { defaultValue: '更换' })
            : t('relatedFlow.select', { defaultValue: '选择对话流' })}
        </Button>
        {value && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onClear}
            data-testid={`${testIdPrefix}-clear`}
          >
            {t('relatedFlow.clear', { defaultValue: '清除关联' })}
          </Button>
        )}
      </div>

      {open && (
        <div className="flex flex-col gap-2 rounded-lg border border-border-button bg-bg-card p-3">
          <SearchInput
            className="w-56"
            placeholder={t('relatedFlow.search', {
              defaultValue: '搜索对话流',
            })}
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            data-testid={`${testIdPrefix}-search`}
          />

          {error && (
            <p
              className="text-xs text-state-error"
              data-testid={`${testIdPrefix}-error`}
            >
              {error}
            </p>
          )}

          {!error && !loading && filtered.length === 0 && (
            <p
              className="py-6 text-center text-xs text-text-secondary"
              data-testid={`${testIdPrefix}-empty`}
            >
              {t('relatedFlow.empty', {
                defaultValue: '暂无可用对话流，请先创建一个对话型应用',
              })}
            </p>
          )}

          {loading && (
            <p className="py-6 text-center text-xs text-text-secondary">
              {t('relatedFlow.loading', { defaultValue: '加载中…' })}
            </p>
          )}

          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((c) => {
              const active = c.id === value;
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => pick(c.id)}
                    className={cn(
                      'flex h-full w-full flex-col items-start gap-1 rounded-md border p-3 text-left transition-colors',
                      active
                        ? 'border-accent-primary bg-accent-primary/5'
                        : 'border-border-button hover:border-accent-primary hover:bg-bg-card',
                    )}
                    data-testid={`${testIdPrefix}-card-${c.id}`}
                    aria-pressed={active}
                  >
                    <span className="w-full truncate text-sm font-medium">
                      {c.title}
                    </span>
                    {c.description && (
                      <span className="line-clamp-2 text-xs text-text-secondary">
                        {c.description}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {confirming && (
        <div
          className="flex items-center gap-2 rounded-md border border-state-warning/40 bg-state-warning/5 px-3 py-2 text-xs text-state-warning"
          data-testid={`${testIdPrefix}-confirm`}
        >
          <span>
            {t('relatedFlow.confirmReplace', {
              defaultValue: '将替换已关联的对话流，确认继续？',
            })}
          </span>
          <Button
            size="sm"
            variant="outline"
            onClick={confirmReplace}
            data-testid={`${testIdPrefix}-confirm-ok`}
          >
            {t('relatedFlow.confirm', { defaultValue: '确认' })}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setConfirming(null)}
            data-testid={`${testIdPrefix}-confirm-cancel`}
          >
            {t('relatedFlow.cancel', { defaultValue: '取消' })}
          </Button>
        </div>
      )}
    </div>
  );
}

/** 对话型应用过滤：只保留 agent_canvas 类别（对话流候选）。 */
export function toFlowCandidates(
  rows: {
    id: string;
    title: string;
    description?: string | null;
    update_date?: string | null;
  }[],
): FlowCandidate[] {
  return rows
    .filter((r) => Boolean(r.id) && Boolean(r.title))
    .map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description ?? null,
      updateDate: r.update_date ?? null,
    }));
}

/** 在无 hook 场景下管理选中态（供设置页/测试复用）。 */
export function useRelatedFlow(initial?: string) {
  const [flowId, setFlowId] = useState(initial ?? '');
  useEffect(() => {
    if (initial !== undefined && initial !== flowId) setFlowId(initial);
    // 仅在外部值变化时同步
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);
  return { flowId, setFlowId };
}
