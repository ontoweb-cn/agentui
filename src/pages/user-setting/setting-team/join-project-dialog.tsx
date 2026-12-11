/**
 * G13 加入项目（#132）。
 *
 * 需求原文：「点击加入项目，弹出项目选择页面，页面包含我的系统列表、我的应用列表、
 * 我的知识列表、我的数据列表。选择页面支持多选，点击确定后当前成员加入所选项目。
 * 被选中的我的应用、我的知识、我的数据中的团队成员列表中增加当前成员。」
 *
 * 语义核对（tgc-aihub-web/docs/menu-placement-analysis.md §3.1）：
 * 需求里的「项目」是**资源**（系统/应用/知识/数据），「加入项目」= 把成员写入这些
 * 资源的成员列表，属**资源级成员授权**，与门户的教学科研项目无关。
 *
 * 本批范围：只交付「我的数据（数据集）」一类——其余三类平台无成员模型
 * （见 outline/b6d-g12-g13-research.md §3.2）。UI 对不可用类型显式置灰并说明，
 * 不假装支持。
 */
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { SearchInput } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/** 可授权的资源类型（顺序即需求列举顺序）。 */
export const RESOURCE_KINDS = [
  'system',
  'application',
  'knowledge',
  'dataset',
] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];

/** 本批实际支持的资源类型。 */
export const SUPPORTED_KINDS: readonly ResourceKind[] = [
  'application',
  'dataset',
];

/** 资源项。 */
export interface ResourceOption {
  id: string;
  name: string;
  /** 成员是否已在此资源内（用于展示「已加入」并默认不选） */
  joined?: boolean;
}

/** 各类型资源候选（由调用方按可用类型提供）。 */
export type ResourceMap = Partial<Record<ResourceKind, ResourceOption[]>>;

/** 选中项：跨类型需要带上 type（D34-A）。 */
export interface SelectedItem {
  type: 'application' | 'dataset';
  id: string;
}

/** 加入结果（部分失败要用）。 */
export interface JoinResult {
  /** 成功加入的资源 id */
  ok: string[];
  /** 失败项与原因 */
  failed: { id: string; name: string; error: string }[];
}

export interface JoinProjectDialogProps {
  open: boolean;
  /** 被操作的成员（展示用） */
  memberName: string;
  resources: ResourceMap;
  /** 提交：对每个选中资源调用一次成员授予。抛错表示失败。 */
  onJoin: (selected: SelectedItem[]) => Promise<JoinResult>;
  onOpenChange: (open: boolean) => void;
  testIdPrefix?: string;
}

/**
 * 加入项目弹窗：按资源类型分组、多选、提交。
 *
 * 规则（手册 §G13）：
 * - 多选；
 * - 已加入的显示「已加入」且默认不选；
 * - 不可用类型置灰并标注「暂不支持」；
 * - 一个都没选时「确定」禁用；
 * - 部分失败逐项列出。
 */
export function JoinProjectDialog({
  open,
  memberName,
  resources,
  onJoin,
  onOpenChange,
  testIdPrefix = 'join-project',
}: JoinProjectDialogProps) {
  const { t } = useTranslation();
  const [selected, setSelected] = useState<SelectedItem[]>([]);
  const [keyword, setKeyword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<JoinResult | null>(null);

  // 可选资源按类型分组（应用 / 数据集），各自搜索过滤
  const groups = useMemo(() => {
    const k = keyword.trim().toLowerCase();
    const pick = (kind: 'application' | 'dataset') =>
      (resources[kind] ?? [])
        .filter((o) => !k || o.name.toLowerCase().includes(k))
        .map((o) => ({ ...o, type: kind as 'application' | 'dataset' }));
    return { application: pick('application'), dataset: pick('dataset') };
  }, [resources, keyword]);

  const toggle = useCallback((item: SelectedItem) => {
    setSelected((prev) => {
      const key = `${item.type}:${item.id}`;
      return prev.some((x) => `${x.type}:${x.id}` === key)
        ? prev.filter((x) => `${x.type}:${x.id}` !== key)
        : [...prev, item];
    });
  }, []);

  const close = useCallback(() => {
    setSelected([]);
    setKeyword('');
    setError('');
    setResult(null);
    setBusy(false);
    onOpenChange(false);
  }, [onOpenChange]);

  const submit = useCallback(async () => {
    if (selected.length === 0) return;
    setBusy(true);
    setError('');
    try {
      const res = await onJoin(selected);
      setResult(res);
      if (res.failed.length === 0) {
        close();
      }
    } catch (e) {
      setError((e as Error).message || String(e));
    } finally {
      setBusy(false);
    }
  }, [selected, onJoin, close]);

  const unavailable = RESOURCE_KINDS.filter(
    (k) => !SUPPORTED_KINDS.includes(k),
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => (v ? onOpenChange(true) : close())}
    >
      <DialogContent
        className="max-w-2xl"
        data-testid={`${testIdPrefix}-dialog`}
      >
        <DialogHeader>
          <DialogTitle>
            {t('joinProject.title', { defaultValue: '加入项目' })} ·{' '}
            {memberName}
          </DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {unavailable.map((k) => (
              <Badge
                key={k}
                variant="secondary"
                className="opacity-60"
                data-testid={`${testIdPrefix}-kind-${k}-disabled`}
                title={t('joinProject.unsupported', {
                  defaultValue: '当前版本暂不支持该资源类型',
                })}
              >
                {t(`joinProject.kind.${k}`, { defaultValue: k })}
                {' · '}
                {t('joinProject.unsupportedShort', {
                  defaultValue: '暂不支持',
                })}
              </Badge>
            ))}
            <Badge
              variant="secondary"
              data-testid={`${testIdPrefix}-kind-dataset`}
            >
              {t('joinProject.kind.dataset', { defaultValue: '我的数据' })}
            </Badge>
          </div>

          <SearchInput
            className="w-64"
            placeholder={t('joinProject.search', { defaultValue: '搜索资源' })}
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            data-testid={`${testIdPrefix}-search`}
          />

          {groups.application.length === 0 && groups.dataset.length === 0 ? (
            <p
              className="py-8 text-center text-sm text-text-secondary"
              data-testid={`${testIdPrefix}-empty`}
            >
              {t('joinProject.noResources', {
                defaultValue: '没有可加入的资源',
              })}
            </p>
          ) : (
            <div className="max-h-72 overflow-auto rounded-md border border-border-button">
              {(
                [
                  [
                    'application',
                    t('joinProject.kind.application', {
                      defaultValue: '我的应用',
                    }),
                  ],
                  [
                    'dataset',
                    t('joinProject.kind.dataset', { defaultValue: '我的数据' }),
                  ],
                ] as const
              ).map(([kind, label]) =>
                groups[kind].length === 0 ? null : (
                  <div key={kind}>
                    <p
                      className="sticky top-0 z-[1] border-b border-border-button bg-bg-title px-3 py-1.5 text-xs font-medium text-text-secondary"
                      data-testid={`${testIdPrefix}-group-${kind}`}
                    >
                      {label}（{groups[kind].length}）
                    </p>
                    <ul>
                      {groups[kind].map((o) => {
                        const checked = selected.some(
                          (x) => x.type === kind && x.id === o.id,
                        );
                        return (
                          <li
                            key={`${kind}:${o.id}`}
                            className={cn(
                              'flex items-center gap-3 border-b border-border-button px-3 py-2 last:border-b-0',
                              o.joined && 'opacity-60',
                            )}
                            data-testid={`${testIdPrefix}-item-${o.id}`}
                          >
                            <Checkbox
                              checked={o.joined ? false : checked}
                              disabled={Boolean(o.joined)}
                              onCheckedChange={() =>
                                toggle({ type: kind, id: o.id })
                              }
                              aria-label={o.name}
                              data-testid={`${testIdPrefix}-check-${o.id}`}
                            />
                            <span className="flex-1 truncate text-sm">
                              {o.name}
                            </span>
                            {o.joined && (
                              <Badge
                                variant="secondary"
                                data-testid={`${testIdPrefix}-joined-${o.id}`}
                              >
                                {t('joinProject.joined', {
                                  defaultValue: '已加入',
                                })}
                              </Badge>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ),
              )}
            </div>
          )}

          {error && (
            <p
              className="text-sm text-state-error"
              data-testid={`${testIdPrefix}-error`}
            >
              {error}
            </p>
          )}

          {result && result.failed.length > 0 && (
            <div
              className="rounded-md border border-state-warning/40 bg-state-warning/5 p-2 text-xs text-state-warning"
              data-testid={`${testIdPrefix}-partial`}
            >
              <p>
                {t('joinProject.partialFailed', {
                  defaultValue: '部分数据集加入失败',
                })}
              </p>
              <ul className="mt-1 list-disc pl-4">
                {result.failed.map((f) => (
                  <li key={f.id}>
                    {f.name}: {f.error}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={close}
            data-testid={`${testIdPrefix}-cancel`}
          >
            {t('joinProject.cancel', { defaultValue: '取消' })}
          </Button>
          <Button
            onClick={() => void submit()}
            disabled={selected.length === 0 || busy}
            data-testid={`${testIdPrefix}-submit`}
          >
            {t('joinProject.submit', { defaultValue: '确定' })}
            {selected.length > 0 ? ` (${selected.length})` : ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** 把选中项按资源类型拆分（只保留候选列表里存在的项），供调用方拼批量请求。 */
export function splitSelected(
  selected: SelectedItem[],
  resources: ResourceMap,
): { application: string[]; dataset: string[] } {
  const out = { application: [] as string[], dataset: [] as string[] };
  for (const s of selected) {
    const pool = resources[s.type] ?? [];
    if (pool.some((o) => o.id === s.id)) out[s.type].push(s.id);
  }
  return out;
}
