import {
  ConfirmDeleteDialog,
  ConfirmDeleteDialogNode,
} from '@/components/confirm-delete-dialog';
import { IntellectAvatar } from '@/components/intellect-avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  batchJoinResources,
  listMyResources,
} from '@/ee/features/data/datasets/members-api';
import { useFetchAllAgentList } from '@/hooks/use-agent-request';
import { useListTenantUser } from '@/hooks/use-user-setting-request';
import { toFlowCandidates } from '@/pages/next-chats/chat/app-settings/related-flow-selector';
import { listDataset } from '@/services/knowledge-service';
import { formatDate } from '@/utils/date';
import { upperFirst } from 'lodash';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  FolderPlus,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TenantRole } from '../constants';
import { useHandleDeleteUser } from './hooks';
import { JoinProjectDialog, type ResourceMap } from './join-project-dialog';

const ColorMap: Record<string, string> = {
  [TenantRole.Normal]: 'bg-transparent text-white',
  [TenantRole.Invite]: 'bg-accent-primary-5 bg-accent-primary rounded-sm',
  [TenantRole.Owner]: 'bg-red-100 text-red-800',
};

const UserTable = ({ searchUser }: { searchUser: string }) => {
  const { data, loading } = useListTenantUser();
  const { deleteTenantUser } = useHandleDeleteUser();

  // G13 加入项目（D34-A）：目标成员 + 两类资源候选（应用 / 数据集）+ 已加入态
  const [joinTarget, setJoinTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [datasets, setDatasets] = useState<{ id: string; name: string }[]>([]);
  const [joinedDatasets, setJoinedDatasets] = useState<string[]>([]);
  const [joinedApps, setJoinedApps] = useState<string[]>([]);

  // 应用候选来自 canvas（对话型 + 数据流）；数据集候选来自 kb-app 列表。
  const { data: flowRows } = useFetchAllAgentList();
  const applications = useMemo(
    () =>
      toFlowCandidates(
        (flowRows ?? []) as Parameters<typeof toFlowCandidates>[0],
      ).map((a) => ({ id: a.id, name: a.title })),
    [flowRows],
  );

  useEffect(() => {
    if (!joinTarget) return;
    let cancelled = false;
    void (async () => {
      try {
        // listDataset 返回 { data: { code, data: kb[] } } —— 数据集数组在 data.data
        const res = await listDataset({ page: 1, page_size: 200 } as never);
        const raw = (res?.data as { data?: unknown } | undefined)?.data;
        const rows = Array.isArray(raw)
          ? (raw as { id: string; name: string }[])
          : [];
        if (!cancelled) {
          setDatasets(
            rows
              .filter((r) => r && r.id && r.name)
              .map((r) => ({ id: String(r.id), name: String(r.name) })),
          );
        }
      } catch {
        if (!cancelled) setDatasets([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [joinTarget]);

  // 已加入态：两类各一次请求（/resources/members/me），不再按资源逐个查。
  useEffect(() => {
    if (!joinTarget) return;
    let cancelled = false;
    void (async () => {
      const [ds, app] = await Promise.all([
        listMyResources('dataset').catch(() => []),
        listMyResources('application').catch(() => []),
      ]);
      if (!cancelled) {
        setJoinedDatasets(ds);
        setJoinedApps(app);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [joinTarget]);

  const joinResources: ResourceMap = useMemo(
    () => ({
      application: applications.map((a) => ({
        id: a.id,
        name: a.name,
        joined: joinedApps.includes(a.id),
      })),
      dataset: datasets.map((d) => ({
        id: d.id,
        name: d.name,
        joined: joinedDatasets.includes(d.id),
      })),
    }),
    [applications, datasets, joinedApps, joinedDatasets],
  );

  const handleJoin = useCallback(
    async (selected: { type: 'application' | 'dataset'; id: string }[]) => {
      if (!joinTarget || selected.length === 0) return { ok: [], failed: [] };
      const res = await batchJoinResources([joinTarget.id], selected, 'viewer');
      const nameOf = (type: string, id: string) =>
        (type === 'application' ? applications : datasets).find(
          (x) => x.id === id,
        )?.name ?? id;
      return {
        ok: res.ok,
        failed: res.failed.map((f) => ({
          id: f.resourceId,
          // 用后端返回的 type 判定，不靠 id 前缀猜（应用 id 与数据集 id 可能重名）。
          name: nameOf(f.type, f.resourceId),
          error: f.error,
        })),
      };
    },
    [joinTarget, applications, datasets],
  );
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc' | null>(null);
  const { t } = useTranslation();
  const sortedData = useMemo(() => {
    console.log('sortedData', data, searchUser);
    if (!data || data.length === 0) return data;
    let filtered = data;
    if (searchUser) {
      filtered = filtered.filter(
        (tenant) =>
          tenant.nickname.toLowerCase().includes(searchUser.toLowerCase()) ||
          tenant.email.toLowerCase().includes(searchUser.toLowerCase()),
      );
    }
    if (sortOrder) {
      filtered = [...filtered].sort((a, b) => {
        const dateA = new Date(a.update_date).getTime();
        const dateB = new Date(b.update_date).getTime();

        if (sortOrder === 'asc') {
          return dateA - dateB;
        } else {
          return dateB - dateA;
        }
      });
    }

    return filtered;
  }, [data, sortOrder, searchUser]);
  const toggleSortOrder = () => {
    if (sortOrder === 'asc') {
      setSortOrder('desc');
    } else if (sortOrder === 'desc') {
      setSortOrder(null);
    } else {
      setSortOrder('asc');
    }
  };

  const renderSortIcon = () => {
    if (sortOrder === 'asc') {
      return <ArrowUp className="size-[1em] " />;
    } else if (sortOrder === 'desc') {
      return <ArrowDown className="size-[1em]" />;
    } else {
      return <ArrowUpDown className="size-[1em]" />;
    }
  };
  return (
    <div className="rounded-lg bg-bg-input scrollbar-auto overflow-hidden border border-border-default">
      <Table rootClassName="rounded-lg">
        <TableHeader className="bg-bg-title">
          <TableRow className="hover:bg-bg-title">
            <TableHead className="h-12 px-4">{t('common.name')}</TableHead>
            <TableHead className="h-12 px-4">
              <div className="flex items-center gap-1">
                {t('setting.updateDate')}
                <Button
                  variant="ghost"
                  size="icon-xs"
                  onClick={toggleSortOrder}
                >
                  {renderSortIcon()}
                </Button>
              </div>
            </TableHead>
            <TableHead className="h-12 px-4">{t('setting.email')}</TableHead>
            <TableHead className="h-12 px-4">{t('setting.role')}</TableHead>
            <TableHead className="h-12 px-4">{t('common.action')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className="bg-bg-base">
          {loading ? (
            <TableRow>
              <TableCell colSpan={5} className="h-24 text-center">
                <div className="flex items-center justify-center">
                  <div className="h-4 w-4 animate-spin rounded-full border-2 border-solid border-current border-r-transparent align-[-0.125em] motion-reduce:animate-[spin_1.5s_linear_infinite]"></div>
                </div>
              </TableCell>
            </TableRow>
          ) : sortedData && sortedData.length > 0 ? (
            sortedData.map((record) => (
              <TableRow key={record.user_id} className="hover:bg-bg-card">
                <TableCell className="p-4">
                  <div className="flex gap-1 items-center">
                    <IntellectAvatar
                      isPerson
                      className="size-4"
                      avatar={record.avatar}
                      name={record.nickname}
                    />
                    {record.nickname}
                  </div>
                </TableCell>
                <TableCell className="p-4">
                  {formatDate(record.update_date)}
                </TableCell>
                <TableCell className="p-4">{record.email}</TableCell>
                <TableCell className="p-4">
                  {record.role === TenantRole.Normal && (
                    <Badge className={ColorMap[record.role]}>
                      {upperFirst('Member')}
                    </Badge>
                  )}
                  {record.role !== TenantRole.Normal && (
                    <Badge className={ColorMap[record.role]}>
                      {upperFirst(record.role)}
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="p-4">
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 p-0"
                      title={t('joinProject.title', {
                        defaultValue: '加入项目',
                      })}
                      onClick={() =>
                        setJoinTarget({
                          id: record.user_id,
                          name: record.nickname,
                        })
                      }
                      data-testid={`join-project-trigger-${record.user_id}`}
                    >
                      <FolderPlus className="h-4 w-4" />
                    </Button>
                    <ConfirmDeleteDialog
                      title={t('deleteModal.delMember')}
                      onOk={async () => {
                        await deleteTenantUser({
                          userId: record.user_id,
                        });
                        return;
                      }}
                      content={{
                        node: (
                          <ConfirmDeleteDialogNode
                            avatar={{
                              avatar: record.avatar,
                              name: record.nickname,
                              isPerson: true,
                            }}
                            name={record.email}
                          ></ConfirmDeleteDialogNode>
                        ),
                      }}
                    >
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 p-0 hover:bg-state-error-5 hover:text-state-error"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </ConfirmDeleteDialog>
                  </div>
                </TableCell>
              </TableRow>
            ))
          ) : (
            <TableRow>
              <TableCell colSpan={5} className="h-24 text-center">
                {t('common.noData')}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>

      {/* G13 加入项目：把成员加入所选数据集的成员列表（多选） */}
      <JoinProjectDialog
        open={Boolean(joinTarget)}
        memberName={joinTarget?.name ?? ''}
        resources={joinResources}
        onJoin={handleJoin}
        onOpenChange={(open) => {
          if (!open) setJoinTarget(null);
        }}
      />
    </div>
  );
};

export default UserTable;
