/**
 * 成长记录（用户设置 → 成长记录）。
 *
 * 口径（需求 #147）：列表展示序号/版号/发布人/发布日期/记录；查看详情展示发布时刻快照
 * （智能体配置、关联 FAQ 知识、关联文档知识、关联应用、关联对话流、敏感词）。
 * 读：所有登录用户；写：仅管理员（后端判定，前端按角色隐藏入口）。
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
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';

import { useModelCenterPermissions } from '@/ee/features/models/center/use-permissions';
import {
  createGrowthRecord,
  deleteGrowthRecord,
  getGrowthRecord,
  listGrowthRecords,
  type GrowthRecord,
} from '@/ee/features/policies/api';
import { readApiMessage } from '@/utils/tgc-api-client';
import { ProfileSettingWrapperCard } from '../components/user-setting-header';

const PAGE_SIZE = 50;

/** 快照内的六组业务键（与需求 #147 一一对应）。 */
const SNAPSHOT_SECTIONS = [
  { key: 'agentConfig', labelKey: 'setting.growthRecords.sectionAgentConfig' },
  { key: 'faqKnowledge', labelKey: 'setting.growthRecords.sectionFaq' },
  { key: 'docKnowledge', labelKey: 'setting.growthRecords.sectionDoc' },
  { key: 'apps', labelKey: 'setting.growthRecords.sectionApps' },
  { key: 'dialogFlows', labelKey: 'setting.growthRecords.sectionFlows' },
  {
    key: 'sensitiveWords',
    labelKey: 'setting.growthRecords.sectionSensitiveWords',
  },
] as const;

interface DraftState {
  appId: string;
  version: string;
  publishedAt: string;
  summary: string;
  snapshot: string;
}

const EMPTY_DRAFT: DraftState = {
  appId: '',
  version: 'v1',
  publishedAt: '',
  summary: '',
  snapshot: '',
};

function toRfc3339(localValue: string): string {
  if (!localValue) return '';
  const parsed = new Date(localValue);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString();
}

export default function GrowthRecordsPage() {
  const { t } = useTranslation();
  const { permissions } = useModelCenterPermissions();
  const isAdmin = permissions.role === 'admin';

  const [appId, setAppId] = useState('');
  const [debouncedAppId, setDebouncedAppId] = useState('');
  const [items, setItems] = useState<GrowthRecord[]>([]);
  const [nextCursor, setNextCursor] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [detail, setDetail] = useState<GrowthRecord | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [draft, setDraft] = useState<DraftState>(EMPTY_DRAFT);
  const [draftError, setDraftError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<GrowthRecord | null>(null);
  const [busy, setBusy] = useState(false);
  // 请求序号：过滤条件快速切换时丢弃过期响应，避免旧结果覆盖新结果。
  const requestSeq = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedAppId(appId.trim()), 300);
    return () => clearTimeout(timer);
  }, [appId]);

  const load = useCallback(
    async (cursor = '') => {
      const seq = ++requestSeq.current;
      setLoading(true);
      setError('');
      try {
        const data = await listGrowthRecords({
          appId: debouncedAppId,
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
      } catch (e) {
        if (seq !== requestSeq.current) return;
        setError(readApiMessage(e, t('setting.growthRecords.loadFailed')));
        if (!cursor) setItems([]);
      } finally {
        if (seq === requestSeq.current) setLoading(false);
      }
    },
    [debouncedAppId, t],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const openDetail = async (id: number) => {
    setDetailOpen(true);
    setDetail(null);
    setDetailError('');
    try {
      const record = await getGrowthRecord(id);
      setDetail(record);
    } catch (e) {
      setDetailError(
        readApiMessage(e, t('setting.growthRecords.detailFailed')),
      );
    }
  };

  const snapshotSections = useMemo(() => {
    const raw = detail?.snapshot;
    if (!raw)
      return { parsed: null as Record<string, unknown> | null, pretty: '' };
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return { parsed, pretty: JSON.stringify(parsed, null, 2) };
    } catch {
      return { parsed: null, pretty: raw };
    }
  }, [detail?.snapshot]);

  const handleCreate = async () => {
    if (!draft.appId.trim() || !draft.version.trim()) {
      setDraftError(t('setting.growthRecords.appIdVersionRequired'));
      return;
    }
    let snapshot: unknown;
    if (draft.snapshot.trim()) {
      try {
        snapshot = JSON.parse(draft.snapshot);
      } catch {
        setDraftError(t('setting.growthRecords.snapshotInvalid'));
        return;
      }
    }
    setBusy(true);
    setDraftError('');
    try {
      await createGrowthRecord({
        appId: draft.appId.trim(),
        version: draft.version.trim(),
        summary: draft.summary,
        publishedAt: toRfc3339(draft.publishedAt) || undefined,
        snapshot,
      });
      setNotice(t('setting.growthRecords.created'));
      setCreateOpen(false);
      setDraft(EMPTY_DRAFT);
      await load();
    } catch (e) {
      setDraftError(readApiMessage(e, t('setting.growthRecords.createFailed')));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await deleteGrowthRecord(deleteTarget.id);
      setNotice(t('setting.growthRecords.deleted'));
      setDeleteTarget(null);
      await load();
    } catch (e) {
      setError(readApiMessage(e, t('setting.growthRecords.deleteFailed')));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ProfileSettingWrapperCard
      header={
        <header>
          <h2 className="text-2xl font-medium text-text-primary">
            {t('setting.growthRecords.title')}
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            {t('setting.growthRecords.description')}
          </p>
        </header>
      }
    >
      <div
        className="flex h-full flex-col gap-4 overflow-y-auto p-7"
        data-testid="growth-records-page"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Input
            className="w-64"
            value={appId}
            onChange={(event) => setAppId(event.target.value)}
            placeholder={t('setting.growthRecords.appIdPlaceholder')}
            data-testid="growth-records-appid"
          />
          <Button
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={() => void load()}
            data-testid="growth-records-refresh"
          >
            {t('setting.growthRecords.refresh')}
          </Button>
          {isAdmin && (
            <Button
              size="sm"
              className="ml-auto"
              onClick={() => {
                setDraft(EMPTY_DRAFT);
                setDraftError('');
                setCreateOpen(true);
              }}
              data-testid="growth-records-add"
            >
              {t('setting.growthRecords.add')}
            </Button>
          )}
        </div>

        {notice && (
          <div
            role="status"
            className="rounded-md border border-state-success/40 bg-state-success/5 px-3 py-2 text-sm text-state-success"
            data-testid="growth-records-notice"
          >
            {notice}
          </div>
        )}
        {error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-state-error/40 bg-state-error/5 px-3 py-2 text-sm text-state-error"
            data-testid="growth-records-error"
          >
            <span>{error}</span>
            <Button variant="outline" size="sm" onClick={() => void load()}>
              {t('setting.growthRecords.retry')}
            </Button>
          </div>
        )}

        <div className="overflow-x-auto rounded-lg border border-border-button">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-16">
                  {t('setting.growthRecords.colIndex')}
                </TableHead>
                <TableHead className="w-40">
                  {t('setting.growthRecords.colVersion')}
                </TableHead>
                <TableHead className="w-40">
                  {t('setting.growthRecords.colPublisher')}
                </TableHead>
                <TableHead className="w-48">
                  {t('setting.growthRecords.colPublishedAt')}
                </TableHead>
                <TableHead>{t('setting.growthRecords.colSummary')}</TableHead>
                <TableHead className="w-32">
                  {t('setting.growthRecords.colActions')}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((row, index) => (
                <TableRow key={row.id} data-testid={`growth-record-${row.id}`}>
                  <TableCell>{index + 1}</TableCell>
                  <TableCell>{row.version}</TableCell>
                  <TableCell>{row.publisher || '—'}</TableCell>
                  <TableCell>{row.publishedAt || '—'}</TableCell>
                  <TableCell className="max-w-96 truncate" title={row.summary}>
                    {row.summary || '—'}
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void openDetail(row.id)}
                        data-testid={`growth-record-view-${row.id}`}
                      >
                        {t('setting.growthRecords.view')}
                      </Button>
                      {isAdmin && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-state-error"
                          onClick={() => setDeleteTarget(row)}
                        >
                          {t('setting.growthRecords.delete')}
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {!loading && items.length === 0 && (
            <p
              className="px-4 py-10 text-center text-sm text-text-secondary"
              data-testid="growth-records-empty"
            >
              {t('setting.growthRecords.empty')}
            </p>
          )}
          {loading && (
            <p className="px-4 py-6 text-center text-sm text-text-secondary">
              {t('setting.growthRecords.loading')}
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
              data-testid="growth-records-load-more"
            >
              {t('setting.growthRecords.loadMore')}
            </Button>
          </div>
        )}
      </div>

      <Sheet open={detailOpen} onOpenChange={setDetailOpen}>
        <SheetContent className="w-[min(720px,96vw)] max-w-none overflow-y-auto">
          <SheetHeader>
            <SheetTitle>
              {t('setting.growthRecords.detailTitle', {
                version: detail?.version ?? '—',
              })}
            </SheetTitle>
            <SheetDescription>
              {t('setting.growthRecords.detailDescription')}
            </SheetDescription>
          </SheetHeader>
          <div
            className="mt-4 flex flex-col gap-4"
            data-testid="growth-record-detail"
          >
            {detailError && (
              <p role="alert" className="text-sm text-state-error">
                {detailError}
              </p>
            )}
            {detail && (
              <>
                <dl className="grid grid-cols-2 gap-2 text-sm">
                  <dt className="text-text-secondary">
                    {t('setting.growthRecords.appId')}
                  </dt>
                  <dd className="break-all">{detail.appId}</dd>
                  <dt className="text-text-secondary">
                    {t('setting.growthRecords.colVersion')}
                  </dt>
                  <dd>{detail.version}</dd>
                  <dt className="text-text-secondary">
                    {t('setting.growthRecords.colPublisher')}
                  </dt>
                  <dd>{detail.publisher || '—'}</dd>
                  <dt className="text-text-secondary">
                    {t('setting.growthRecords.colPublishedAt')}
                  </dt>
                  <dd>{detail.publishedAt || '—'}</dd>
                </dl>
                <section>
                  <h3 className="text-sm font-medium">
                    {t('setting.growthRecords.colSummary')}
                  </h3>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-text-secondary">
                    {detail.summary || '—'}
                  </p>
                </section>
                <section className="flex flex-col gap-3">
                  <h3 className="text-sm font-medium">
                    {t('setting.growthRecords.snapshot')}
                  </h3>
                  {snapshotSections.parsed ? (
                    SNAPSHOT_SECTIONS.map((section) => (
                      <div key={section.key}>
                        <p className="text-xs text-text-secondary">
                          {t(section.labelKey)}
                        </p>
                        <pre className="mt-1 max-h-60 overflow-auto rounded-md bg-bg-card p-2 text-xs">
                          {snapshotSections.parsed?.[section.key] === undefined
                            ? '—'
                            : JSON.stringify(
                                snapshotSections.parsed[section.key],
                                null,
                                2,
                              )}
                        </pre>
                      </div>
                    ))
                  ) : (
                    <pre className="max-h-80 overflow-auto rounded-md bg-bg-card p-2 text-xs">
                      {snapshotSections.pretty || '—'}
                    </pre>
                  )}
                </section>
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t('setting.growthRecords.addTitle')}</DialogTitle>
            <DialogDescription>
              {t('setting.growthRecords.addDescription')}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3 py-2">
            <label className="flex flex-col gap-1 text-sm">
              <span>{t('setting.growthRecords.appId')}</span>
              <Input
                value={draft.appId}
                onChange={(event) =>
                  setDraft({ ...draft, appId: event.target.value })
                }
                data-testid="growth-record-appid-input"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span>{t('setting.growthRecords.colVersion')}</span>
              <Input
                value={draft.version}
                onChange={(event) =>
                  setDraft({ ...draft, version: event.target.value })
                }
                data-testid="growth-record-version-input"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span>{t('setting.growthRecords.colPublishedAt')}</span>
              <Input
                type="datetime-local"
                value={draft.publishedAt}
                onChange={(event) =>
                  setDraft({ ...draft, publishedAt: event.target.value })
                }
                data-testid="growth-record-publishedat-input"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span>{t('setting.growthRecords.colSummary')}</span>
              <Textarea
                rows={3}
                value={draft.summary}
                onChange={(event) =>
                  setDraft({ ...draft, summary: event.target.value })
                }
                data-testid="growth-record-summary-input"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span>{t('setting.growthRecords.snapshot')}</span>
              <Textarea
                rows={6}
                value={draft.snapshot}
                placeholder={t('setting.growthRecords.snapshotPlaceholder')}
                onChange={(event) =>
                  setDraft({ ...draft, snapshot: event.target.value })
                }
                data-testid="growth-record-snapshot-input"
              />
            </label>
            {draftError && (
              <p role="alert" className="text-sm text-state-error">
                {draftError}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              {t('setting.growthRecords.cancel')}
            </Button>
            <Button
              loading={busy}
              onClick={() => void handleCreate()}
              data-testid="growth-record-save"
            >
              {t('setting.growthRecords.save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('setting.growthRecords.deleteTitle')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('setting.growthRecords.deleteDescription', {
                version: deleteTarget?.version ?? '',
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              {t('setting.growthRecords.cancel')}
            </AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleDelete()}>
              {t('setting.growthRecords.confirmDelete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ProfileSettingWrapperCard>
  );
}
