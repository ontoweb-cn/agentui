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
import { useListTenantUser } from '@/hooks/use-user-setting-request';
import { formatDate } from '@/utils/date';
import { upperFirst } from 'lodash';
import { ArrowDown, ArrowUp, ArrowUpDown, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TenantRole } from '../constants';
import { useHandleDeleteUser } from './hooks';
import { FolderPlus } from 'lucide-react';
import { JoinProjectDialog, type ResourceMap } from './join-project-dialog';
import {
  joinDatasets,
  listDatasetMembers,
} from '@/ee/features/tgc-aihub/datasets/members-api';
import { listDataset } from '@/services/knowledge-service';

const ColorMap: Record<string, string> = {
  [TenantRole.Normal]: 'bg-transparent text-white',
  [TenantRole.Invite]: 'bg-accent-primary-5 bg-accent-primary rounded-sm',
  [TenantRole.Owner]: 'bg-red-100 text-red-800',
};

const UserTable = ({ searchUser }: { searchUser: string }) => {
  const { data, loading } = useListTenantUser();
  const { deleteTenantUser } = useHandleDeleteUser();

  // G13 加入项目：目标成员 + 可选数据集（来自 kb-app 列表）
  const [joinTarget, setJoinTarget] = useState<{ id: string; name: string } | null>(null);
  const [datasets, setDatasets] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => {
    if (!joinTarget) return;
    let cancelled = false;
    void (async () => {
      try {
        // listDataset 返回 { data: { code, data: kb[] } } —— 数据集数组在 data.data，
        // 不是 data.data.kbs（此前误读导致弹窗永远空态，用例因 mock 数据绕过而未暴露）。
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

  // 已加入态：逐个数据集查成员（数据量小：弹窗内按需加载）。
  // 失败时降级为「全部未加入」，不阻塞加入操作（服务端 upsert 幂等，重复加入无害）。
  const [joinedIds, setJoinedIds] = useState<string[]>([]);
  useEffect(() => {
    if (!joinTarget || datasets.length === 0) return;
    let cancelled = false;
    void (async () => {
      const hits = await Promise.all(
        datasets.map(async (d) => {
          try {
            const members = await listDatasetMembers(d.id);
            return members.some((m) => m.memberId === joinTarget.id) ? d.id : null;
          } catch {
            return null;
          }
        }),
      );
      if (!cancelled) setJoinedIds(hits.filter((v): v is string => Boolean(v)));
    })();
    return () => {
      cancelled = true;
    };
  }, [joinTarget, datasets]);

  const joinResources: ResourceMap = useMemo(
    () => ({
      dataset: datasets.map((d) => ({
        id: d.id,
        name: d.name,
        joined: joinedIds.includes(d.id),
      })),
    }),
    [datasets, joinedIds],
  );

  const handleJoin = useCallback(
    async (ids: string[]) => {
      if (!joinTarget) return { ok: [], failed: [] };
      const res = await joinDatasets(ids, joinTarget.id, 'viewer');
      // 失败项用数据集名称（而非 id）展示，便于用户理解
      return {
        ok: res.ok,
        failed: res.failed.map((f) => ({
          ...f,
          name: datasets.find((d) => d.id === f.id)?.name ?? f.name,
        })),
      };
    },
    [joinTarget, datasets],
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
                    title={t('joinProject.title', { defaultValue: '加入项目' })}
                    onClick={() =>
                      setJoinTarget({ id: record.user_id, name: record.nickname })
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
