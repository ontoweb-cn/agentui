import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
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
  const { t } = useTranslation();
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
        <h2 className="text-lg font-medium">
          {t('data.datasets.memberPermissions')}
        </h2>
        <p className="text-sm text-text-secondary">
          {dataset.data?.label || dataset.data?.name || resourceId}
          {dataset.data
            ? t('data.datasets.ownerLine', { owner: dataset.data.owner || '—' })
            : ''}
        </p>
      </header>

      <div className="flex flex-wrap items-end gap-2 rounded-lg border border-border-button p-3">
        <label className="flex flex-col gap-1 text-sm">
          <span>{t('data.annotations.assign.team')}</span>
          <Select
            value={teamId || 'none'}
            onValueChange={(value) => {
              setTeamId(value === 'none' ? '' : value);
              setMemberId('');
            }}
          >
            <SelectTrigger className="w-48">
              <SelectValue placeholder={t('data.datasets.selectTeam')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{t('data.datasets.selectTeam')}</SelectItem>
              {(teams.data ?? []).map((team) => (
                <SelectItem key={team.id} value={String(team.id)}>
                  {team.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span>{t('data.datasets.teamMembers')}</span>
          <Select
            value={memberId || 'none'}
            onValueChange={(value) =>
              setMemberId(value === 'none' ? '' : value)
            }
            disabled={!teamId || teamMembers.isLoading}
          >
            <SelectTrigger className="w-48">
              <SelectValue placeholder={t('data.datasets.selectMember')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">
                {t('data.datasets.selectMember')}
              </SelectItem>
              {(teamMembers.data ?? []).map((member) => (
                <SelectItem key={member.userId} value={member.userId}>
                  {member.username || member.userId}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span>{t('data.datasets.role')}</span>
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
          {t('data.datasets.addMember')}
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
          {t('data.datasets.noTeams')}
        </p>
      )}

      <div className="overflow-x-auto rounded-lg border border-border-button">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('data.datasets.members')}</TableHead>
              <TableHead>{t('data.datasets.role')}</TableHead>
              <TableHead>{t('data.datasets.grantedBy')}</TableHead>
              <TableHead>{t('data.annotations.col.createdAt')}</TableHead>
              <TableHead className="w-24">
                {t('data.annotations.col.actions')}
              </TableHead>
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
                    {t('common.remove')}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {members.isLoading && (
        <p className="text-sm text-text-secondary">
          {t('data.datasets.loadingMembers')}
        </p>
      )}
      {!members.isLoading && (members.data ?? []).length === 0 && (
        <p className="text-sm text-text-secondary">
          {t('data.datasets.emptyMembers')}
        </p>
      )}
    </div>
  );
}
