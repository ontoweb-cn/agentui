/**
 * 敏感词管理（用户设置 → 敏感词管理，仅管理员）。
 *
 * 能力：搜索 / 状态筛选 / 批量新增 / 启停 / 批量删除 / CSV 导入 / 导出 / 模板下载。
 * 契约：tgc-aihub-backend `internal/policies/handler.go`（读写均 admin-only）。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

import {
  addSensitiveWords,
  deleteSensitiveWords,
  downloadSensitiveWordsExport,
  downloadSensitiveWordsTemplate,
  importSensitiveWords,
  listSensitiveWords,
  setSensitiveWordEnabled,
  type SensitiveWord,
  type SensitiveWordInput,
} from '@/ee/features/policies/api';
import { readApiMessage } from '@/utils/tgc-api-client';
import { ProfileSettingWrapperCard } from '../components/user-setting-header';

const PAGE_SIZE = 100;
const MAX_IMPORT_BYTES = 10 * 1024 * 1024;

type EnabledFilter = 'all' | 'enabled' | 'disabled';

interface DraftRow {
  word: string;
  category: string;
  enabled: boolean;
}

const EMPTY_DRAFT: DraftRow = { word: '', category: '', enabled: true };

export default function SensitiveWordsPage() {
  const { t } = useTranslation();
  const [keyword, setKeyword] = useState('');
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  const [enabledFilter, setEnabledFilter] = useState<EnabledFilter>('all');
  const [items, setItems] = useState<SensitiveWord[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [addOpen, setAddOpen] = useState(false);
  const [draftRows, setDraftRows] = useState<DraftRow[]>([{ ...EMPTY_DRAFT }]);
  const [draftError, setDraftError] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // 请求序号：筛选快速切换时丢弃过期响应，避免旧结果覆盖新结果。
  const requestSeq = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedKeyword(keyword.trim()), 300);
    return () => clearTimeout(timer);
  }, [keyword]);

  const load = useCallback(
    async (cursor = '') => {
      const seq = ++requestSeq.current;
      setLoading(true);
      setError('');
      try {
        const data = await listSensitiveWords({
          keyword: debouncedKeyword,
          enabled:
            enabledFilter === 'all' ? undefined : enabledFilter === 'enabled',
          limit: PAGE_SIZE,
          cursor,
          withTotal: true,
        });
        if (seq !== requestSeq.current) return;
        setItems((prev) =>
          cursor ? [...prev, ...(data.items ?? [])] : (data.items ?? []),
        );
        setNextCursor(data.nextCursor ?? '');
        setHasMore(Boolean(data.hasMore));
        setSelected(new Set());
      } catch (e) {
        if (seq !== requestSeq.current) return;
        setError(readApiMessage(e, t('setting.sensitiveWords.loadFailed')));
        if (!cursor) setItems([]);
      } finally {
        if (seq === requestSeq.current) setLoading(false);
      }
    },
    [debouncedKeyword, enabledFilter, t],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const allSelected =
    items.length > 0 && items.every((row) => selected.has(row.id));

  const toggleAll = (checked: boolean) => {
    setSelected(checked ? new Set(items.map((row) => row.id)) : new Set());
  };

  const toggleOne = (id: number, checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const handleToggleEnabled = async (row: SensitiveWord) => {
    setBusy(true);
    setError('');
    try {
      await setSensitiveWordEnabled(row.id, !row.enabled);
      setItems((prev) =>
        prev.map((item) =>
          item.id === row.id ? { ...item, enabled: !item.enabled } : item,
        ),
      );
    } catch (e) {
      setError(readApiMessage(e, t('setting.sensitiveWords.toggleFailed')));
      await load();
    } finally {
      setBusy(false);
    }
  };

  const validDrafts = useMemo(
    () => draftRows.filter((row) => row.word.trim()),
    [draftRows],
  );

  const handleAdd = async () => {
    if (validDrafts.length === 0) {
      setDraftError(t('setting.sensitiveWords.wordRequired'));
      return;
    }
    const payload: SensitiveWordInput[] = validDrafts.map((row) => ({
      word: row.word.trim(),
      category: row.category.trim(),
      enabled: row.enabled,
    }));
    setBusy(true);
    setDraftError('');
    try {
      const resp = await addSensitiveWords(payload);
      setNotice(
        t('setting.sensitiveWords.added', {
          count: resp?.affected ?? payload.length,
        }),
      );
      setAddOpen(false);
      setDraftRows([{ ...EMPTY_DRAFT }]);
      await load();
    } catch (e) {
      setDraftError(readApiMessage(e, t('setting.sensitiveWords.addFailed')));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    const ids = [...selected];
    if (ids.length === 0) return;
    setBusy(true);
    try {
      const resp = await deleteSensitiveWords(ids);
      setNotice(
        t('setting.sensitiveWords.deleted', {
          count: resp?.deleted ?? ids.length,
        }),
      );
      setDeleteOpen(false);
      await load();
    } catch (e) {
      setError(readApiMessage(e, t('setting.sensitiveWords.deleteFailed')));
    } finally {
      setBusy(false);
    }
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setNotice('');
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setError(t('setting.sensitiveWords.importInvalidType'));
      return;
    }
    if (file.size > MAX_IMPORT_BYTES) {
      setError(t('setting.sensitiveWords.importTooLarge'));
      return;
    }
    setBusy(true);
    try {
      const resp = await importSensitiveWords(file);
      setNotice(
        t('setting.sensitiveWords.imported', {
          count: resp?.affected ?? 0,
        }),
      );
      await load();
    } catch (e) {
      setError(readApiMessage(e, t('setting.sensitiveWords.importFailed')));
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDownload = async (download: () => Promise<void>) => {
    setError('');
    setNotice('');
    try {
      await download();
    } catch (e) {
      // 4xx（如会话过期/无权限）在页面内提示，不把当前页导航到 JSON 响应
      setError(readApiMessage(e, t('setting.sensitiveWords.downloadFailed')));
    }
  };

  return (
    <ProfileSettingWrapperCard
      header={
        <header>
          <h2 className="text-2xl font-medium text-text-primary">
            {t('setting.sensitiveWords.title')}
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            {t('setting.sensitiveWords.description')}
          </p>
        </header>
      }
    >
      <div
        className="flex h-full flex-col gap-4 overflow-y-auto p-7"
        data-testid="sensitive-words-page"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Input
            className="w-64"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder={t('setting.sensitiveWords.searchPlaceholder')}
            data-testid="sensitive-words-search"
          />
          <Select
            value={enabledFilter}
            onValueChange={(value) => setEnabledFilter(value as EnabledFilter)}
          >
            <SelectTrigger
              className="w-32"
              data-testid="sensitive-words-enabled"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">
                {t('setting.sensitiveWords.enabledAll')}
              </SelectItem>
              <SelectItem value="enabled">
                {t('setting.sensitiveWords.enabledOnly')}
              </SelectItem>
              <SelectItem value="disabled">
                {t('setting.sensitiveWords.disabledOnly')}
              </SelectItem>
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void load()}
            disabled={loading}
            data-testid="sensitive-words-refresh"
          >
            {t('setting.sensitiveWords.refresh')}
          </Button>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              onClick={() => {
                setDraftRows([{ ...EMPTY_DRAFT }]);
                setDraftError('');
                setAddOpen(true);
              }}
              data-testid="sensitive-words-add"
            >
              {t('setting.sensitiveWords.add')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={selected.size === 0 || busy}
              onClick={() => setDeleteOpen(true)}
              data-testid="sensitive-words-batch-delete"
            >
              {t('setting.sensitiveWords.batchDelete')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                void handleDownload(downloadSensitiveWordsTemplate)
              }
              data-testid="sensitive-words-template"
            >
              {t('setting.sensitiveWords.template')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              data-testid="sensitive-words-import"
            >
              {t('setting.sensitiveWords.import')}
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              data-testid="sensitive-words-import-input"
              onChange={(event) =>
                void handleImportFile(event.target.files?.[0] ?? undefined)
              }
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() => void handleDownload(downloadSensitiveWordsExport)}
              data-testid="sensitive-words-export"
            >
              {t('setting.sensitiveWords.export')}
            </Button>
          </div>
        </div>

        {notice && (
          <div
            role="status"
            className="rounded-md border border-state-success/40 bg-state-success/5 px-3 py-2 text-sm text-state-success"
            data-testid="sensitive-words-notice"
          >
            {notice}
          </div>
        )}
        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-state-error/40 bg-state-error/5 px-3 py-2 text-sm text-state-error"
            data-testid="sensitive-words-error"
          >
            <span>{error}</span>
            <Button variant="outline" size="sm" onClick={() => void load()}>
              {t('setting.sensitiveWords.retry')}
            </Button>
          </div>
        )}

        <div className="overflow-x-auto rounded-lg border border-border-button">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12">
                  <Checkbox
                    checked={allSelected}
                    onCheckedChange={(checked) => toggleAll(checked === true)}
                    aria-label={t('setting.sensitiveWords.selectAll')}
                  />
                </TableHead>
                <TableHead className="w-16">
                  {t('setting.sensitiveWords.colIndex')}
                </TableHead>
                <TableHead>{t('setting.sensitiveWords.colWord')}</TableHead>
                <TableHead className="w-40">
                  {t('setting.sensitiveWords.colCategory')}
                </TableHead>
                <TableHead className="w-24">
                  {t('setting.sensitiveWords.colStatus')}
                </TableHead>
                <TableHead className="w-36">
                  {t('setting.sensitiveWords.colCreatedBy')}
                </TableHead>
                <TableHead className="w-48">
                  {t('setting.sensitiveWords.colCreatedAt')}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((row, index) => (
                <TableRow key={row.id} data-testid={`sensitive-word-${row.id}`}>
                  <TableCell>
                    <Checkbox
                      checked={selected.has(row.id)}
                      onCheckedChange={(checked) =>
                        toggleOne(row.id, checked === true)
                      }
                      aria-label={t('setting.sensitiveWords.selectRow')}
                    />
                  </TableCell>
                  <TableCell>{index + 1}</TableCell>
                  <TableCell className="max-w-80 truncate" title={row.word}>
                    {row.word}
                  </TableCell>
                  <TableCell>{row.category || '—'}</TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      aria-pressed={row.enabled}
                      onClick={() => void handleToggleEnabled(row)}
                      className={
                        row.enabled
                          ? 'text-state-success'
                          : 'text-text-secondary'
                      }
                      data-testid={`sensitive-word-toggle-${row.id}`}
                    >
                      {row.enabled
                        ? t('setting.sensitiveWords.enabled')
                        : t('setting.sensitiveWords.disabled')}
                    </Button>
                  </TableCell>
                  <TableCell>{row.createdBy || '—'}</TableCell>
                  <TableCell>{row.createdAt || '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {!loading && items.length === 0 && (
            <p
              className="px-4 py-10 text-center text-sm text-text-secondary"
              data-testid="sensitive-words-empty"
            >
              {t('setting.sensitiveWords.empty')}
            </p>
          )}
          {loading && (
            <p className="px-4 py-6 text-center text-sm text-text-secondary">
              {t('setting.sensitiveWords.loading')}
            </p>
          )}
        </div>

        {hasMore && (
          <div className="flex justify-center">
            <Button
              variant="outline"
              size="sm"
              disabled={loading}
              onClick={() => void load(nextCursor)}
              data-testid="sensitive-words-load-more"
            >
              {t('setting.sensitiveWords.loadMore')}
            </Button>
          </div>
        )}
      </div>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t('setting.sensitiveWords.addTitle')}</DialogTitle>
            <DialogDescription>
              {t('setting.sensitiveWords.addDescription')}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2 py-2">
            {draftRows.map((row, index) => (
              <div key={index} className="flex flex-wrap items-center gap-2">
                <Input
                  className="w-56"
                  value={row.word}
                  placeholder={t('setting.sensitiveWords.wordPlaceholder')}
                  onChange={(event) =>
                    setDraftRows((prev) =>
                      prev.map((item, i) =>
                        i === index
                          ? { ...item, word: event.target.value }
                          : item,
                      ),
                    )
                  }
                  data-testid={`sensitive-word-draft-word-${index}`}
                />
                <Input
                  className="w-40"
                  value={row.category}
                  placeholder={t('setting.sensitiveWords.categoryPlaceholder')}
                  onChange={(event) =>
                    setDraftRows((prev) =>
                      prev.map((item, i) =>
                        i === index
                          ? { ...item, category: event.target.value }
                          : item,
                      ),
                    )
                  }
                />
                <label className="flex items-center gap-1 text-sm text-text-secondary">
                  <Checkbox
                    checked={row.enabled}
                    onCheckedChange={(checked) =>
                      setDraftRows((prev) =>
                        prev.map((item, i) =>
                          i === index
                            ? { ...item, enabled: checked === true }
                            : item,
                        ),
                      )
                    }
                  />
                  {t('setting.sensitiveWords.enabled')}
                </label>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={draftRows.length === 1}
                  onClick={() =>
                    setDraftRows((prev) => prev.filter((_, i) => i !== index))
                  }
                >
                  {t('setting.sensitiveWords.removeRow')}
                </Button>
              </div>
            ))}
            <div>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setDraftRows((prev) => [...prev, { ...EMPTY_DRAFT }])
                }
                data-testid="sensitive-word-add-row"
              >
                {t('setting.sensitiveWords.addRow')}
              </Button>
            </div>
            {draftError && (
              <p role="alert" className="text-sm text-state-error">
                {draftError}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)}>
              {t('setting.sensitiveWords.cancel')}
            </Button>
            <Button
              onClick={() => void handleAdd()}
              loading={busy}
              data-testid="sensitive-word-save"
            >
              {t('setting.sensitiveWords.save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('setting.sensitiveWords.deleteTitle')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('setting.sensitiveWords.deleteDescription', {
                count: selected.size,
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              {t('setting.sensitiveWords.cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => void handleDelete()}
              data-testid="sensitive-word-delete-confirm"
            >
              {t('setting.sensitiveWords.confirmDelete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ProfileSettingWrapperCard>
  );
}
