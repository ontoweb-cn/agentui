import { PageHeader } from '@/components/page-header';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import { Segmented, SegmentedValue } from '@/components/ui/segmented';
import {
  QueryStringMap,
  useNavigatePage,
} from '@/hooks/logic-hooks/navigate-hooks';
import { Routes } from '@/routes';
import { EllipsisVertical, Save } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Outlet, useLocation, useSearchParams } from 'react-router';
import { ReparseEntryButton } from '@/pages/dataset/dataset/advanced-search';
import { ReparseDialog } from '@/pages/dataset/dataset/reparse-dialog';
import { useHandleRunDocumentByIds } from '@/pages/dataset/dataset/use-run-document';

export default function ChunkPage() {
  const { navigateToDataset, getQueryString, navigateToChunk } =
    useNavigatePage();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  // G10 #211：文档查看界面提供「解析设置」入口（复用文档列表页的 ReparseDialog）。
  const datasetId = searchParams.get(QueryStringMap.KnowledgeId) ?? '';
  const documentId = searchParams.get(QueryStringMap.id) ?? '';
  const [reparseTarget, setReparseTarget] = useState<{
    documentId: string;
    datasetId: string;
  } | null>(null);
  // 解析/重新解析（hook 需当前文档 id）
  const { handleRunDocumentByIds } = useHandleRunDocumentByIds(documentId);

  const options = useMemo(() => {
    return [
      {
        label: 'Parsed results',
        value: Routes.ParsedResult,
      },
      {
        label: 'Chunk result',
        value: Routes.ChunkResult,
      },
      {
        label: 'Result view',
        value: Routes.ResultView,
      },
    ];
  }, []);

  const path = useMemo(() => {
    return location.pathname.split('/').slice(0, 3).join('/');
  }, [location.pathname]);

  return (
    <section>
      <PageHeader>
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink
                onClick={navigateToDataset(
                  getQueryString(QueryStringMap.KnowledgeId) as string,
                )}
              >
                Agent
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage>xxx</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        <div>
          <Segmented
            options={options}
            value={path}
            onChange={navigateToChunk as (val: SegmentedValue) => void}
          ></Segmented>
        </div>
        <div className="flex items-center gap-2">
          {/* G10 #211 解析设置：无文档上下文时按钮自带禁用与提示 */}
          <ReparseEntryButton
            documentId={documentId}
            datasetId={datasetId}
            onOpen={setReparseTarget}
          />
          <Button variant={'ghost'} size={'icon'}>
            <EllipsisVertical />
          </Button>
          <Button size={'sm'}>
            <Save />
            Save
          </Button>
        </div>
      </PageHeader>
      <Outlet />

      {reparseTarget && (
        <ReparseDialog
          visible
          chunk_num={0}
          hideModal={() => setReparseTarget(null)}
          handleOperationIconClick={(opts) => {
            // 重新解析：opts.delete 表示先删旧片段（apply_kb 保持默认）
            void handleRunDocumentByIds(
              reparseTarget.documentId,
              true,
              { delete: Boolean(opts?.delete), apply_kb: Boolean(opts?.apply_kb) },
            );
            setReparseTarget(null);
          }}
        />
      )}
    </section>
  );
}
