import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { AdminFileShare, listFileShares } from '@/services/admin-service';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { useState } from 'react';

const PAGE_SIZE = 50;

/**
 * 文件共享审计页（知识「文件」共享范围切片 4，R6-FS-09）。
 *
 * 只读消费 GET /api/v1/admin/files/shares：跨租户列出非默认共享范围的
 * 文件（private/team/members）、上传人与 members 名单。租户筛选为
 * 文本输入（审计是低频运维动作，下拉数据源属 identity 域管理面，
 * 留待量级出现）。
 */
export default function FileShares() {
  const [tenantId, setTenantId] = useState('');
  const [queryTenant, setQueryTenant] = useState('');
  const [page, setPage] = useState(1);

  const { data, isPending, isError } = useQuery({
    queryKey: ['admin/listFileShares', queryTenant, page],
    queryFn: () =>
      listFileShares({ tenant_id: queryTenant || undefined, page, page_size: PAGE_SIZE }),
  });

  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="p-5 flex flex-col gap-4 size-full overflow-auto">
      <div className="flex items-center gap-3">
        <h1 className="text-lg font-semibold">{t('admin.fileShares.title')}</h1>
        <div className="flex items-center gap-2 ml-auto">
          <Input
            className="w-64"
            placeholder={t('admin.fileShares.tenantPlaceholder')}
            value={tenantId}
            onChange={(event) => setTenantId(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                setPage(1);
                setQueryTenant(tenantId.trim());
              }
            }}
          />
          <Button
            variant="outline"
            onClick={() => {
              setPage(1);
              setQueryTenant(tenantId.trim());
            }}
          >
            {t('admin.fileShares.filter')}
          </Button>
        </div>
      </div>

      {isError && (
        <div className="text-sm text-state-error">
          {t('admin.fileShares.loadFailed')}
        </div>
      )}

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t('admin.fileShares.file')}</TableHead>
            <TableHead>{t('admin.fileShares.tenant')}</TableHead>
            <TableHead>{t('admin.fileShares.owner')}</TableHead>
            <TableHead>{t('admin.fileShares.scope')}</TableHead>
            <TableHead>{t('admin.fileShares.team')}</TableHead>
            <TableHead>{t('admin.fileShares.members')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {isPending && (
            <TableRow>
              <TableCell colSpan={6}>{t('admin.fileShares.loading')}</TableCell>
            </TableRow>
          )}
          {!isPending && (data?.items ?? []).length === 0 && (
            <TableRow>
              <TableCell colSpan={6}>
                {t('admin.fileShares.empty')}
              </TableCell>
            </TableRow>
          )}
          {(data?.items ?? []).map((share: AdminFileShare) => (
            <TableRow key={share.file_id}>
              <TableCell>{share.name}</TableCell>
              <TableCell className="font-mono text-xs">
                {share.tenant_id}
              </TableCell>
              <TableCell className="font-mono text-xs">
                {share.owner_id}
              </TableCell>
              <TableCell>{share.visibility}</TableCell>
              <TableCell className="font-mono text-xs">
                {share.team_id || '-'}
              </TableCell>
              <TableCell className="font-mono text-xs">
                {share.members.length > 0 ? share.members.join(', ') : '-'}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <div className="flex items-center gap-3 text-sm">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => setPage((p) => Math.max(1, p - 1))}
        >
          {t('admin.fileShares.prev')}
        </Button>
        <span>
          {t('admin.fileShares.pageOf', { page, total: totalPages })}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => setPage((p) => p + 1)}
        >
          {t('admin.fileShares.next')}
        </Button>
        <span className="text-text-secondary">
          {t('admin.fileShares.total', { total })}
        </span>
      </div>
    </div>
  );
}
