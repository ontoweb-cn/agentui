import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useParams } from 'react-router';

import { Button } from '@/components/ui/button';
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
  getDataset,
  listAidevopsTeamMembers,
  listAidevopsTeams,
} from '../aidevops-api';
import {
  listDatasetMembersCompat,
  listResourceMembers,
  ResourceMemberApiError,
  revokeResourceMember,
  upsertResourceMember,
  type ResourceMemberRole,
} from '../members-api';

export default function DatasetMembersPage() {
  const { datasetId = '' } = useParams();
  const resourceId = `aidevops:${datasetId}`;
  const queryClient = useQueryClient();
  const [teamId, setTeamId] = useState('');
  const [memberId, setMemberId] = useState('');
  const [role, setRole] = useState<ResourceMemberRole>('viewer');

  const members = useQuery({
    queryKey: ['dataset-members', resourceId],
    queryFn: async () => {
      try {
        return await listResourceMembers('dataset', resourceId);
      } catch (error) {
        if (error instanceof ResourceMemberApiError && error.status === 403) {
          return listDatasetMembersCompat(resourceId);
        }
        throw error;
      }
    },
    enabled: Boolean(datasetId),
  });
  const dataset = useQuery({
    queryKey: ['dataset', 'aidevops', datasetId],
    queryFn: () => getDataset(datasetId),
    enabled: Boolean(datasetId),
  });
  const teams = useQuery({
    queryKey: ['aidevops-teams'],
    queryFn: listAidevopsTeams,
  });
  const teamMembers = useQuery({
    queryKey: ['aidevops-team-members', teamId],
    queryFn: () => listAidevopsTeamMembers(Number(teamId)),
    enabled: Boolean(teamId),
  });
  const add = useMutation({
    mutationFn: () =>
      upsertResourceMember('dataset', resourceId, memberId.trim(), role),
    onSuccess: async () => {
      setMemberId('');
      await queryClient.invalidateQueries({
        queryKey: ['dataset-members', resourceId],
      });
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => revokeResourceMember('dataset', resourceId, id),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: ['dataset-members', resourceId],
      }),
  });

  return (
    <div
      className="flex flex-col gap-4 p-4 md:p-6"
      data-testid="aidevops-dataset-members"
    >
      <header className="flex flex-col gap-1">
        <h2 className="text-lg font-medium">成员权限</h2>
        <p className="text-sm text-text-secondary">
          {dataset.data?.label || dataset.data?.name || resourceId}
          {dataset.data ? ` · 责任人：${dataset.data.owner || '—'}` : ''}
        </p>
      </header>

      <div className="flex flex-wrap items-end gap-2 rounded-lg border border-border-button p-3">
        <label className="flex flex-col gap-1 text-sm">
          <span>标注团队</span>
          <Select
            value={teamId || 'none'}
            onValueChange={(value) => {
              setTeamId(value === 'none' ? '' : value);
              setMemberId('');
            }}
          >
            <SelectTrigger className="w-48">
              <SelectValue placeholder="选择团队" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">选择团队</SelectItem>
              {(teams.data ?? []).map((team) => (
                <SelectItem key={team.id} value={String(team.id)}>
                  {team.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span>团队成员</span>
          <Select
            value={memberId || 'none'}
            onValueChange={(value) =>
              setMemberId(value === 'none' ? '' : value)
            }
            disabled={!teamId || teamMembers.isLoading}
          >
            <SelectTrigger className="w-48">
              <SelectValue placeholder="选择成员" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">选择成员</SelectItem>
              {(teamMembers.data ?? []).map((member) => (
                <SelectItem key={member.userId} value={member.userId}>
                  {member.username || member.userId}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span>角色</span>
          <Select
            value={role}
            onValueChange={(value) => setRole(value as ResourceMemberRole)}
          >
            <SelectTrigger className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="viewer">viewer</SelectItem>
              <SelectItem value="editor">editor</SelectItem>
              <SelectItem value="owner">owner</SelectItem>
            </SelectContent>
          </Select>
        </label>
        <Button
          size="sm"
          disabled={!memberId.trim() || add.isPending}
          onClick={() => add.mutate()}
        >
          添加成员
        </Button>
      </div>

      {(teams.error ||
        teamMembers.error ||
        members.error ||
        add.error ||
        remove.error) && (
        <div className="rounded-md border border-state-error/40 bg-state-error/5 px-3 py-2 text-sm text-state-error">
          {
            (
              (teams.error ||
                teamMembers.error ||
                members.error ||
                add.error ||
                remove.error) as Error
            ).message
          }
        </div>
      )}
      {!teams.isLoading && (teams.data ?? []).length === 0 && (
        <p className="text-sm text-text-secondary">
          暂无可选团队，请先在 Aidevops 团队管理中准备成员。
        </p>
      )}

      <div className="overflow-x-auto rounded-lg border border-border-button">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>成员</TableHead>
              <TableHead>角色</TableHead>
              <TableHead>授权人</TableHead>
              <TableHead>创建时间</TableHead>
              <TableHead className="w-24">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(members.data ?? []).map((member) => (
              <TableRow key={member.id}>
                <TableCell>{member.memberId}</TableCell>
                <TableCell>{member.role}</TableCell>
                <TableCell>{member.grantedBy}</TableCell>
                <TableCell>{member.createdAt}</TableCell>
                <TableCell>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={remove.isPending}
                    onClick={() => remove.mutate(member.memberId)}
                  >
                    移除
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {members.isLoading && (
        <p className="text-sm text-text-secondary">正在加载成员…</p>
      )}
      {!members.isLoading && (members.data ?? []).length === 0 && (
        <p className="text-sm text-text-secondary">暂无成员权限记录</p>
      )}
    </div>
  );
}
