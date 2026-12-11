/**
 * 数据集版本页（#50 查看历史版本 / #52 新增版本）。
 *
 * 落点：数据集详情左侧第 5 个页签 `/dataset/versions/:id`。
 * 数据源：tgc-aihub-backend `/api/v1/datasets/{id}/versions`（D28-A 单源）。
 *
 * 权限：读=租户内可见；新增/删除=仅管理员。普通成员能看到列表但按钮禁用，
 * 并给出原因（不隐藏按钮，避免用户以为功能不存在）。
 */

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import {
  createDatasetVersion,
  DatasetVersionApiError,
  deleteDatasetVersion,
  listDatasetVersions,
  type DatasetVersion,
} from '@/ee/features/data/datasets/versions-api';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';

const PAGE_SIZE = 20;

function errMessage(error: unknown, fallback: string) {
  if (error instanceof DatasetVersionApiError) {
    if (error.status === 403) return null; // 调用方按「无权限」单独处理
    return error.message || fallback;
  }
  const msg = (error as { message?: string })?.message;
  return msg || fallback;
}

export default function DatasetVersions() {
  const { t } = useTranslation();
  const { id: datasetId } = useParams<{ id: string }>();

  const [items, setItems] = useState<DatasetVersion[]>([]);
  const [cursor, setCursor] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [total, setTotal] = useState<number | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [version, setVersion] = useState('');
  const [note, setNote] = useState('');
  // 注意：可能被 Input 组件塞进 number，见 onCreate 的 String() 归一化
  const [itemCount, setItemCount] = useState<string | number>('');
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** 写操作被 403 后记住，用于把按钮置灰并解释原因。 */
  const [writeForbidden, setWriteForbidden] = useState(false);

  const load = useCallback(async () => {
    if (!datasetId) return;
    setLoading(true);
    setError(null);
    setForbidden(false);
    try {
      const page = await listDatasetVersions(datasetId, {
        limit: PAGE_SIZE,
        withTotal: true,
      });
      setItems(page.items);
      setCursor(page.nextCursor);
      setHasMore(page.hasMore);
      setTotal(page.total);
    } catch (e) {
      if (e instanceof DatasetVersionApiError && e.status === 403) {
        setForbidden(true);
      } else {
        setError(errMessage(e, t('datasetVersions.loadFailed')) ?? '');
      }
    } finally {
      setLoading(false);
    }
  }, [datasetId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadMore = async () => {
    if (!datasetId || !hasMore || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await listDatasetVersions(datasetId, {
        limit: PAGE_SIZE,
        cursor,
      });
      setItems((prev) => [...prev, ...page.items]);
      setCursor(page.nextCursor);
      setHasMore(page.hasMore);
    } catch (e) {
      setActionError(errMessage(e, t('datasetVersions.loadFailed')));
    } finally {
      setLoadingMore(false);
    }
  };

  const onCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!datasetId || submitting) return;
    const v = version.trim();
    if (!v) {
      setActionError(t('datasetVersions.versionRequired'));
      return;
    }
    // 项目 Input 组件对 type="number" 会把 value 转成 number（见 components/ui/input.tsx
    // handleChange），所以这里不能假设是 string。
    const raw = String(itemCount ?? '').trim();
    const count = raw === '' ? 0 : Number(raw);
    if (!Number.isFinite(count) || count < 0 || !Number.isInteger(count)) {
      setActionError(t('datasetVersions.itemCountInvalid'));
      return;
    }
    setSubmitting(true);
    setActionError(null);
    setNotice(null);
    try {
      await createDatasetVersion(datasetId, {
        version: v,
        note: note.trim(),
        itemCount: count,
      });
      setVersion('');
      setNote('');
      setItemCount('');
      setNotice(t('datasetVersions.created'));
      await load();
    } catch (e) {
      if (e instanceof DatasetVersionApiError && e.status === 403) {
        setWriteForbidden(true);
        setActionError(t('datasetVersions.forbiddenWrite'));
      } else if (e instanceof DatasetVersionApiError && e.status === 409) {
        setActionError(t('datasetVersions.duplicate'));
      } else {
        setActionError(errMessage(e, t('datasetVersions.createFailed')));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const onDelete = async (row: DatasetVersion) => {
    if (!datasetId) return;
    setActionError(null);
    setNotice(null);
    try {
      await deleteDatasetVersion(datasetId, row.id);
      setNotice(t('datasetVersions.deleted', { version: row.version }));
      await load();
    } catch (e) {
      if (e instanceof DatasetVersionApiError && e.status === 403) {
        setWriteForbidden(true);
        setActionError(t('datasetVersions.forbiddenWrite'));
      } else {
        setActionError(errMessage(e, t('datasetVersions.deleteFailed')));
      }
    }
  };

  if (forbidden) {
    return (
      <div
        role="alert"
        className="p-7 text-sm text-state-error"
        data-testid="dataset-versions-forbidden"
      >
        {t('datasetVersions.forbidden')}
      </div>
    );
  }

  return (
    <div
      className="size-full overflow-y-auto p-5 md:p-7"
      data-testid="dataset-versions-page"
    >
      <header className="mb-6">
        <h2 className="text-xl font-medium text-text-primary">
          {t('datasetVersions.title')}
        </h2>
        <p className="mt-1 text-sm text-text-secondary">
          {t('datasetVersions.description')}
        </p>
      </header>

      {loading && (
        <div
          className="space-y-3"
          role="status"
          data-testid="dataset-versions-loading"
        >
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      )}

      {!loading && error && (
        <div role="alert" className="mb-4 text-sm text-state-error">
          {error}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="ml-3"
            onClick={() => void load()}
          >
            {t('datasetVersions.retry')}
          </Button>
        </div>
      )}

      {!loading && !error && (
        <>
          {(actionError || notice) && (
            <div
              role={actionError ? 'alert' : 'status'}
              className={
                actionError
                  ? 'mb-4 rounded-md border border-state-error/30 bg-state-error/5 p-3 text-sm text-state-error'
                  : 'mb-4 rounded-md border border-state-success/30 bg-state-success/5 p-3 text-sm text-state-success'
              }
              data-testid="dataset-versions-message"
            >
              {actionError || notice}
            </div>
          )}

          <form
            className="mb-8 space-y-3 rounded-lg border border-border-default p-4"
            data-testid="dataset-version-form"
            noValidate
            onSubmit={(e) => void onCreate(e)}
          >
            <p className="text-sm font-medium text-text-primary">
              {t('datasetVersions.createTitle')}
            </p>
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1">
                <Label htmlFor="ds-version">
                  {t('datasetVersions.version')}
                </Label>
                <Input
                  id="ds-version"
                  value={version}
                  placeholder="v1"
                  disabled={submitting || writeForbidden}
                  onChange={(e) => setVersion(e.target.value)}
                  data-testid="dataset-version-input"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ds-item-count">
                  {t('datasetVersions.itemCount')}
                </Label>
                <Input
                  id="ds-item-count"
                  type="number"
                  min={0}
                  value={itemCount}
                  placeholder="0"
                  disabled={submitting || writeForbidden}
                  onChange={(e) => setItemCount(e.target.value)}
                  data-testid="dataset-version-item-count"
                />
              </div>
              <div className="min-w-[240px] flex-1 space-y-1">
                <Label htmlFor="ds-note">{t('datasetVersions.note')}</Label>
                <Input
                  id="ds-note"
                  value={note}
                  disabled={submitting || writeForbidden}
                  onChange={(e) => setNote(e.target.value)}
                  data-testid="dataset-version-note"
                />
              </div>
              <Button
                type="submit"
                disabled={submitting || writeForbidden}
                data-testid="dataset-version-create"
              >
                {submitting
                  ? t('datasetVersions.creating')
                  : t('datasetVersions.create')}
              </Button>
            </div>
            {writeForbidden && (
              <p className="text-xs text-state-warning">
                {t('datasetVersions.forbiddenWrite')}
              </p>
            )}
          </form>

          <div className="mb-2 flex items-center gap-3 text-sm text-text-secondary">
            <span>{t('datasetVersions.listTitle')}</span>
            {typeof total === 'number' && (
              <span data-testid="dataset-versions-total">
                {t('datasetVersions.total', { total })}
              </span>
            )}
          </div>

          {items.length === 0 ? (
            <p
              className="text-sm text-text-secondary"
              data-testid="dataset-versions-empty"
            >
              {t('datasetVersions.empty')}
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border-default text-left text-text-secondary">
                  <th className="py-2 pr-3 font-medium">
                    {t('datasetVersions.version')}
                  </th>
                  <th className="py-2 pr-3 font-medium max-md:whitespace-nowrap">
                    {t('datasetVersions.itemCount')}
                  </th>
                  {/* 手机上不显示说明、创建人两列：次要信息，列表才放得下 */}
                  <th className="hidden py-2 pr-3 font-medium md:table-cell">
                    {t('datasetVersions.note')}
                  </th>
                  <th className="hidden py-2 pr-3 font-medium md:table-cell">
                    {t('datasetVersions.createdBy')}
                  </th>
                  <th className="py-2 pr-3 font-medium max-md:whitespace-nowrap">
                    {t('datasetVersions.createdAt')}
                  </th>
                  <th className="py-2 font-medium" />
                </tr>
              </thead>
              <tbody>
                {items.map((row) => (
                  <tr
                    key={row.id}
                    className="border-b border-border-subtle"
                    data-testid={`dataset-version-row-${row.version}`}
                  >
                    <td className="py-2 pr-3 font-medium">{row.version}</td>
                    <td className="py-2 pr-3 max-md:whitespace-nowrap">
                      {row.itemCount}
                    </td>
                    <td className="hidden py-2 pr-3 text-text-secondary md:table-cell">
                      {row.note || '—'}
                    </td>
                    <td className="hidden py-2 pr-3 text-text-secondary md:table-cell">
                      {row.createdBy || '—'}
                    </td>
                    <td className="py-2 pr-3 text-text-secondary max-md:whitespace-nowrap">
                      {row.createdAt?.replace('T', ' ').slice(0, 19) || '—'}
                    </td>
                    <td className="py-2 text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={writeForbidden}
                        onClick={() => void onDelete(row)}
                        data-testid={`dataset-version-delete-${row.version}`}
                      >
                        {t('datasetVersions.delete')}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {hasMore && (
            <div className="mt-4">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={loadingMore}
                onClick={() => void loadMore()}
                data-testid="dataset-versions-load-more"
              >
                {loadingMore
                  ? t('datasetVersions.loading')
                  : t('datasetVersions.loadMore')}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
