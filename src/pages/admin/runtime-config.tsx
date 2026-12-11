import { useMemo, useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { LucidePencil, LucideRefreshCw } from 'lucide-react';

import { TableEmpty } from '@/components/table-skeleton';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input, SearchInput } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

import {
  listServiceConfigs,
  listSystemEnvironments,
  listSystemVariables,
  updateSystemVariable,
  type AdminSystemVariable,
} from '@/services/admin-service';

/**
 * 运行时配置页：系统变量 / 运行环境 / 服务配置。
 *
 * GET /variables、GET /environments、GET /configs 是 kb-platform 1b-rest 端点
 * （extra 里的口令由服务端脱敏为 `***`）。变量值在本页可编辑（1b-residual A6）：
 * PUT /variables 只改 value，name/data_type 只读；校验失败文案由后端给出并原样
 * 展示（BFF 把真实状态码压成 200 + 业务 code，不能只看 HTTP status）。
 */
const AdminRuntimeConfig = () => {
  const { t } = useTranslation();
  const [keyword, setKeyword] = useState('');
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<AdminSystemVariable | null>(null);
  const [editValue, setEditValue] = useState('');
  const [editError, setEditError] = useState('');

  const variablesQuery = useQuery({
    queryKey: ['admin/runtime-config/variables'],
    queryFn: async () => (await listSystemVariables())?.data?.data ?? [],
  });
  const environmentsQuery = useQuery({
    queryKey: ['admin/runtime-config/environments'],
    queryFn: async () => (await listSystemEnvironments())?.data?.data ?? [],
  });
  const configsQuery = useQuery({
    queryKey: ['admin/runtime-config/configs'],
    queryFn: async () => (await listServiceConfigs())?.data?.data ?? [],
  });

  const saveMutation = useMutation({
    mutationFn: (params: { varName: string; varValue: string }) =>
      updateSystemVariable(params),
    onSuccess: (res) => {
      const payload = res?.data as
        | { code?: number; message?: string }
        | undefined;
      if (payload?.code !== 0) {
        // 后端校验文案（如 Invalid bool value for x: expected true or false）
        setEditError(payload?.message || t('admin.runtimeConfig.saveFailed'));
        return;
      }
      setEditing(null);
      setEditError('');
      void queryClient.invalidateQueries({
        queryKey: ['admin/runtime-config/variables'],
      });
    },
    onError: () => setEditError(t('admin.runtimeConfig.saveFailedRetry')),
    retry: false,
  });

  const openEdit = (item: AdminSystemVariable) => {
    setEditing(item);
    setEditValue(item.value);
    setEditError('');
  };

  const variables = useMemo(() => {
    const items = variablesQuery.data ?? [];
    const needle = keyword.trim().toLowerCase();
    if (!needle) {
      return items;
    }
    return items.filter((it) => it.name.toLowerCase().includes(needle));
  }, [variablesQuery.data, keyword]);

  const refreshing =
    variablesQuery.isFetching ||
    environmentsQuery.isFetching ||
    configsQuery.isFetching;

  const refresh = () => {
    void variablesQuery.refetch();
    void environmentsQuery.refetch();
    void configsQuery.refetch();
  };

  return (
    <div className="h-full overflow-auto space-y-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">
            {t('admin.runtimeConfig.title')}
          </h1>
          <p className="mt-1 text-sm text-text-secondary">
            {t('admin.runtimeConfig.description')}
          </p>
        </div>
        <Button variant="outline" onClick={refresh} disabled={refreshing}>
          <LucideRefreshCw className="size-4 mr-2" />
          {t('admin.runtimeConfig.refresh')}
        </Button>
      </header>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>{t('admin.runtimeConfig.variablesTitle')}</CardTitle>
          <SearchInput
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder={t('admin.runtimeConfig.filterByName')}
            className="w-64"
          />
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('common.name')}</TableHead>
                <TableHead>{t('admin.runtimeConfig.type')}</TableHead>
                <TableHead>{t('admin.runtimeConfig.value')}</TableHead>
                <TableHead className="w-24 text-right">
                  {t('common.action')}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {variables.map((item) => (
                <TableRow key={item.name}>
                  <TableCell className="font-mono text-xs">
                    {item.name}
                  </TableCell>
                  <TableCell>{item.data_type}</TableCell>
                  <TableCell className="font-mono text-xs break-all">
                    {item.value}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => openEdit(item)}
                      aria-label={t('admin.runtimeConfig.editNamed', {
                        name: item.name,
                      })}
                    >
                      <LucidePencil className="size-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {variables.length === 0 && <TableEmpty columnsLength={4} />}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('admin.runtimeConfig.environmentsTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('admin.runtimeConfig.variable')}</TableHead>
                <TableHead>{t('admin.runtimeConfig.value')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(environmentsQuery.data ?? []).map((item) => (
                <TableRow key={item.env}>
                  <TableCell className="font-mono text-xs">
                    {item.env}
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {item.value ?? t('admin.runtimeConfig.notSet')}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {(environmentsQuery.data ?? []).length === 0 && (
            <TableEmpty columnsLength={2} />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('admin.runtimeConfig.servicesTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ID</TableHead>
                <TableHead>{t('common.name')}</TableHead>
                <TableHead>{t('admin.runtimeConfig.address')}</TableHead>
                <TableHead>{t('admin.runtimeConfig.type')}</TableHead>
                <TableHead>extra</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(configsQuery.data ?? []).map((item) => (
                <TableRow key={item.id}>
                  <TableCell>{item.id}</TableCell>
                  <TableCell className="font-mono text-xs">
                    {item.name}
                  </TableCell>
                  <TableCell className="font-mono text-xs">
                    {item.host}:{item.port}
                  </TableCell>
                  <TableCell>{item.service_type}</TableCell>
                  <TableCell className="font-mono text-xs break-all">
                    {JSON.stringify(item.extra)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {(configsQuery.data ?? []).length === 0 && (
            <TableEmpty columnsLength={5} />
          )}
        </CardContent>
      </Card>

      <Dialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) {
            setEditing(null);
            setEditError('');
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('admin.runtimeConfig.editVariableTitle')}</DialogTitle>
            <DialogDescription>
              {t('admin.runtimeConfig.editVariableDescription')}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 px-6">
            <div className="space-y-2">
              <Label>{t('common.name')}</Label>
              <Input value={editing?.name ?? ''} disabled readOnly />
            </div>
            <div className="space-y-2">
              <Label>{t('admin.runtimeConfig.dataType')}</Label>
              <Input value={editing?.data_type ?? ''} disabled readOnly />
            </div>
            <div className="space-y-2">
              <Label>{t('admin.runtimeConfig.value')}</Label>
              <Input
                value={editValue}
                onChange={(e) => {
                  setEditValue(e.target.value);
                  setEditError('');
                }}
                autoFocus
              />
              {editError && (
                <p className="text-sm text-state-error">{editError}</p>
              )}
            </div>
          </div>
          <DialogFooter className="gap-4 px-6 py-4">
            <Button
              variant="outline"
              onClick={() => {
                setEditing(null);
                setEditError('');
              }}
              disabled={saveMutation.isPending}
            >
              {t('common.cancel')}
            </Button>
            <Button
              onClick={() =>
                editing &&
                saveMutation.mutate({
                  varName: editing.name,
                  varValue: editValue,
                })
              }
              disabled={saveMutation.isPending}
              loading={saveMutation.isPending}
            >
              {t('common.save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminRuntimeConfig;
