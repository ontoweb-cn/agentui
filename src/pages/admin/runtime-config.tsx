import { useMemo, useState } from 'react';

import { useQuery } from '@tanstack/react-query';

import { LucideRefreshCw } from 'lucide-react';

import { TableEmpty } from '@/components/table-skeleton';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { SearchInput } from '@/components/ui/input';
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
} from '@/services/admin-service';

/**
 * 1b-rest 只读运行时配置页。
 *
 * 这三个端点在 1b-rest 里只有契约级证据（无前端消费者，04-results R6-4）；
 * 本页把它们接到真实 UI 上：GET /variables（系统变量）、GET /environments
 * （运行环境）、GET /configs（服务配置投影，extra 里的口令由服务端脱敏为
 * `***`）。全部只读，写入口仍留在 Flask / 后续切片。
 */
const AdminRuntimeConfig = () => {
  const [keyword, setKeyword] = useState('');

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
          <h1 className="text-2xl font-bold">运行时配置</h1>
          <p className="mt-1 text-sm text-text-secondary">
            只读视图：系统变量、运行环境与服务配置（均为 kb-platform 1b-rest 端点）。
          </p>
        </div>
        <Button variant="outline" onClick={refresh} disabled={refreshing}>
          <LucideRefreshCw className="size-4 mr-2" />
          刷新
        </Button>
      </header>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>系统变量</CardTitle>
          <SearchInput
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="按名称过滤"
            className="w-64"
          />
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>名称</TableHead>
                <TableHead>类型</TableHead>
                <TableHead>值</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {variables.map((item) => (
                <TableRow key={item.name}>
                  <TableCell className="font-mono text-xs">{item.name}</TableCell>
                  <TableCell>{item.data_type}</TableCell>
                  <TableCell className="font-mono text-xs break-all">
                    {item.value}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {variables.length === 0 && (
            <TableEmpty columnsLength={3} />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>运行环境</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>变量</TableHead>
                <TableHead>值</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(environmentsQuery.data ?? []).map((item) => (
                <TableRow key={item.env}>
                  <TableCell className="font-mono text-xs">{item.env}</TableCell>
                  <TableCell className="font-mono text-xs">
                    {item.value ?? '(未设置)'}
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
          <CardTitle>服务配置</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ID</TableHead>
                <TableHead>名称</TableHead>
                <TableHead>地址</TableHead>
                <TableHead>类型</TableHead>
                <TableHead>extra</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(configsQuery.data ?? []).map((item) => (
                <TableRow key={item.id}>
                  <TableCell>{item.id}</TableCell>
                  <TableCell className="font-mono text-xs">{item.name}</TableCell>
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
    </div>
  );
};

export default AdminRuntimeConfig;
