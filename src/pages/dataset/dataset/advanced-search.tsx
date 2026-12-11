/**
 * G10 高级搜索（#176/#201）：条件构造、校验与面板组件。
 *
 * 设计要点：
 * - **不新增后端接口**：知识库文档列表 `GET /datasets/{id}/documents` 已支持
 *   `keywords` / `run` / `suffix` / `create_time_from` / `create_time_to`，
 *   本模块只做条件拼装（见 outline/b6d-g12-g13.md §A.3 D-G10-1）。
 * - 时间以 Unix 秒传输（与 kb-app `_get_docs_with_request` 口径一致）。
 * - 已知缺口如实处理：「失效时间」条件上游无字段、「标准问/相似问」是片段级字段，
 *   两者面板不提供（手册 §1 已声明）。
 */
import { CalendarDays, ChevronDown, Filter, RotateCcw } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/** 高级搜索条件。日期为 `YYYY-MM-DD`（Input type=date）。 */
export interface AdvancedSearchState {
  keyword: string;
  /** 处理状态码（字符串，与 kb-app run 字段口径一致） */
  statuses: string[];
  /** 文件扩展名（不含点），如 pdf */
  suffixes: string[];
  from: string;
  to: string;
}

export const EMPTY_ADVANCED_SEARCH: AdvancedSearchState = {
  keyword: '',
  statuses: [],
  suffixes: [],
  from: '',
  to: '',
};

/** 可查询参数（直接喂给 listDocument 的 body）。 */
export interface AdvancedSearchQuery {
  keywords?: string;
  run_status?: string[];
  suffix?: string[];
  create_time_from?: number;
  create_time_to?: number;
}

function dayStartUnix(date: string): number {
  return Math.floor(new Date(`${date}T00:00:00`).getTime() / 1000);
}

function dayEndUnix(date: string): number {
  return Math.floor(new Date(`${date}T23:59:59`).getTime() / 1000);
}

/** 条件 → 查询参数。空条件不产出键（避免把空数组传给上游）。 */
export function buildAdvancedSearch(
  state: AdvancedSearchState,
): AdvancedSearchQuery {
  const q: AdvancedSearchQuery = {};
  const keyword = state.keyword.trim();
  if (keyword) q.keywords = keyword;
  if (state.statuses.length > 0) q.run_status = [...state.statuses];
  if (state.suffixes.length > 0) q.suffix = [...state.suffixes];
  if (state.from) q.create_time_from = dayStartUnix(state.from);
  if (state.to) q.create_time_to = dayEndUnix(state.to);
  return q;
}

/**
 * 校验条件。返回 i18n key，合法时返回 undefined。
 *
 * 只校验「起始晚于结束」——其余条件的非法值由控件本身约束（日期选择器、多选列表）。
 */
export function validateAdvancedSearch(
  state: AdvancedSearchState,
): string | undefined {
  if (state.from && state.to && state.from > state.to) {
    return 'advancedSearch.errorDateRange';
  }
  return undefined;
}

/** 已启用条件项数（关键字/状态/类型/时间各算一项）。 */
export function countActiveConditions(state: AdvancedSearchState): number {
  let n = 0;
  if (state.keyword.trim()) n += 1;
  if (state.statuses.length > 0) n += 1;
  if (state.suffixes.length > 0) n += 1;
  if (state.from || state.to) n += 1;
  return n;
}

/** 可选项定义（值→文案 key；文案由调用方翻译）。 */
export const STATUS_CHOICES: { value: string; labelKey: string }[] = [
  { value: '0', labelKey: 'advancedSearch.status.unstart' },
  { value: '1', labelKey: 'advancedSearch.status.running' },
  { value: '2', labelKey: 'advancedSearch.status.cancel' },
  { value: '3', labelKey: 'advancedSearch.status.done' },
  { value: '4', labelKey: 'advancedSearch.status.fail' },
];

export const SUFFIX_CHOICES: { value: string; labelKey: string }[] = [
  { value: 'pdf', labelKey: 'PDF' },
  { value: 'docx', labelKey: 'DOCX' },
  { value: 'doc', labelKey: 'DOC' },
  { value: 'txt', labelKey: 'TXT' },
  { value: 'md', labelKey: 'MD' },
  { value: 'xlsx', labelKey: 'XLSX' },
  { value: 'csv', labelKey: 'CSV' },
];

function toggle(list: string[], value: string): string[] {
  return list.includes(value)
    ? list.filter((v) => v !== value)
    : [...list, value];
}

export interface AdvancedSearchPanelProps {
  value: AdvancedSearchState;
  onSearch: (state: AdvancedSearchState) => void;
  testIdPrefix?: string;
}

/**
 * 高级搜索面板：可折叠，条件组合后点「查询」触发 onSearch。
 *
 * 校验失败时展示提示且**不调用** onSearch（手册 §1 出错表）。
 */
export function AdvancedSearchPanel({
  value,
  onSearch,
  testIdPrefix = 'advanced-search',
}: AdvancedSearchPanelProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<AdvancedSearchState>(value);
  const [error, setError] = useState<string | undefined>();

  const activeCount = useMemo(() => countActiveConditions(draft), [draft]);

  const submit = useCallback(() => {
    const err = validateAdvancedSearch(draft);
    setError(err);
    if (err) return;
    onSearch(draft);
  }, [draft, onSearch]);

  const reset = useCallback(() => {
    const empty = { ...EMPTY_ADVANCED_SEARCH };
    setDraft(empty);
    setError(undefined);
    onSearch(empty);
  }, [onSearch]);

  return (
    <div className="flex flex-col gap-2" data-testid={testIdPrefix}>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setOpen((v) => !v)}
          data-testid={`${testIdPrefix}-toggle`}
        >
          <Filter className="mr-1 size-4" />
          {t('advancedSearch.title', { defaultValue: '高级搜索' })}
          <ChevronDown
            className={cn(
              'ml-1 size-4 transition-transform',
              open && 'rotate-180',
            )}
          />
          {activeCount > 0 && (
            <Badge
              variant="secondary"
              className="ml-1"
              data-testid={`${testIdPrefix}-active-count`}
            >
              {t('advancedSearch.activeCount', { count: activeCount })}
            </Badge>
          )}
        </Button>
      </div>

      {open && (
        <div className="flex flex-col gap-3 rounded-lg border border-border-button bg-bg-card p-3">
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-xs text-text-secondary">
              {t('advancedSearch.keyword', { defaultValue: '关键字' })}
              <Input
                className="h-8 w-56"
                value={draft.keyword}
                placeholder={t('advancedSearch.keywordPlaceholder', {
                  defaultValue: '文档名称包含…',
                })}
                onChange={(e) =>
                  setDraft({ ...draft, keyword: e.target.value })
                }
                data-testid={`${testIdPrefix}-keyword`}
              />
            </label>

            <label className="flex flex-col gap-1 text-xs text-text-secondary">
              {t('advancedSearch.from', { defaultValue: '创建时间起' })}
              <Input
                type="date"
                className="h-8 w-40"
                value={draft.from}
                onChange={(e) => setDraft({ ...draft, from: e.target.value })}
                data-testid={`${testIdPrefix}-from`}
              />
            </label>

            <label className="flex flex-col gap-1 text-xs text-text-secondary">
              {t('advancedSearch.to', { defaultValue: '创建时间止' })}
              <Input
                type="date"
                className="h-8 w-40"
                value={draft.to}
                onChange={(e) => setDraft({ ...draft, to: e.target.value })}
                data-testid={`${testIdPrefix}-to`}
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-text-secondary">
              {t('advancedSearch.statusLabel', { defaultValue: '处理状态' })}
            </span>
            {STATUS_CHOICES.map((c) => {
              const active = draft.statuses.includes(c.value);
              return (
                <button
                  key={c.value}
                  type="button"
                  role="checkbox"
                  aria-checked={active}
                  onClick={() =>
                    setDraft({
                      ...draft,
                      statuses: toggle(draft.statuses, c.value),
                    })
                  }
                  className={cn(
                    'rounded-full border px-2.5 py-0.5 text-xs transition-colors',
                    active
                      ? 'border-accent-primary bg-accent-primary/10 text-accent-primary'
                      : 'border-border-button text-text-secondary hover:text-text-primary',
                  )}
                  data-testid={`${testIdPrefix}-status-${c.value}`}
                >
                  {t(c.labelKey, { defaultValue: c.labelKey })}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-text-secondary">
              {t('advancedSearch.suffixLabel', { defaultValue: '文件类型' })}
            </span>
            {SUFFIX_CHOICES.map((c) => {
              const active = draft.suffixes.includes(c.value);
              return (
                <button
                  key={c.value}
                  type="button"
                  role="checkbox"
                  aria-checked={active}
                  onClick={() =>
                    setDraft({
                      ...draft,
                      suffixes: toggle(draft.suffixes, c.value),
                    })
                  }
                  className={cn(
                    'rounded-full border px-2.5 py-0.5 text-xs transition-colors',
                    active
                      ? 'border-accent-primary bg-accent-primary/10 text-accent-primary'
                      : 'border-border-button text-text-secondary hover:text-text-primary',
                  )}
                  data-testid={`${testIdPrefix}-suffix-${c.value}`}
                >
                  {c.labelKey}
                </button>
              );
            })}
          </div>

          {error && (
            <p
              className="text-xs text-state-error"
              data-testid={`${testIdPrefix}-error`}
            >
              {t(error, { defaultValue: error })}
            </p>
          )}

          <div className="flex gap-2">
            <Button
              size="sm"
              onClick={submit}
              data-testid={`${testIdPrefix}-submit`}
            >
              {t('advancedSearch.search', { defaultValue: '查询' })}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={reset}
              data-testid={`${testIdPrefix}-reset`}
            >
              <RotateCcw className="mr-1 size-4" />
              {t('advancedSearch.reset', { defaultValue: '重置' })}
            </Button>
          </div>

          <p className="text-xs text-text-secondary">
            <CalendarDays className="mr-1 inline size-3" />
            {t('advancedSearch.timeHint', {
              defaultValue: '时间范围按自然日（含起止当天）',
            })}
          </p>
        </div>
      )}
    </div>
  );
}

/**
 * 文档查看页的「解析设置」入口（#211）。
 *
 * 解析对话框本身复用文档列表页的 `ReparseDialog`（避免两套实现）；
 * 本组件只负责入口与参数传递，无文档时禁用。
 */
export function ReparseEntryButton({
  documentId,
  datasetId,
  onOpen,
  disabled,
}: {
  documentId: string;
  datasetId: string;
  onOpen: (target: { documentId: string; datasetId: string }) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const blocked = disabled || !documentId || !datasetId;
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={blocked}
      onClick={() => onOpen({ documentId, datasetId })}
      data-testid="reparse-entry"
      title={
        blocked
          ? t('reparseSettings.unavailable', {
              defaultValue: '当前文档不支持重新解析',
            })
          : undefined
      }
    >
      <RotateCcw className="mr-1 size-4" />
      {t('reparseSettings', { defaultValue: '解析设置' })}
    </Button>
  );
}
