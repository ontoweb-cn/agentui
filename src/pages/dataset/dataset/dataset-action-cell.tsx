import { ConfirmDeleteDialog } from '@/components/confirm-delete-dialog';
import { useMediaQuery } from '@/components/hooks/use-media-query';
import { Button } from '@/components/ui/button';
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from '@/components/ui/hover-card';
import { DocumentType } from '@/constants/knowledge';
import { useRemoveDocument } from '@/hooks/use-document-request';
import { IDocumentInfo } from '@/interfaces/database/document';
import { downloadDatasetDocument } from '@/services/file-manager-service';
import { formatFileSize } from '@/utils/common-util';
import { formatDate } from '@/utils/date';
import { downloadFileFromBlob } from '@/utils/file-util';
import { Download, Eye, PenLine, Trash2 } from 'lucide-react';
import { useCallback, useState } from 'react';
import { UseRenameDocumentShowType } from './use-rename-document';
import { isParserRunning } from './utils';

const Fields = ['name', 'size', 'type', 'create_time', 'update_time'];

const FunctionMap = {
  size: formatFileSize,
  create_time: formatDate,
  update_time: formatDate,
};

export function DatasetActionCell({
  record,
  showRenameModal,
}: { record: IDocumentInfo } & UseRenameDocumentShowType) {
  const { id, run, type } = record;
  const isRunning = isParserRunning(run);
  const isVirtualDocument = type === DocumentType.Virtual;

  const { removeDocument } = useRemoveDocument();

  const onDownloadDocument = useCallback(async () => {
    try {
      const ext = record.name.split('.').pop()?.toLowerCase() || 'bin';
      const response = await downloadDatasetDocument({
        datasetId: record.dataset_id,
        docId: id,
        ext,
      });
      const blob = new Blob([response.data], {
        type: response.data.type,
      });
      downloadFileFromBlob(blob, record.name);
    } catch (error) {
      console.error('Error downloading document:', error);
    }
  }, [id, record.dataset_id, record.name]);

  const handleRemove = useCallback(() => {
    removeDocument(id);
  }, [id, removeDocument]);

  // 触屏没有悬停:指针不精细的设备上改受控点按(忽略 Radix 自己的开合事件),
  // 桌面保持纯悬停,行为与改前一致
  const isCoarse = useMediaQuery('(pointer: coarse)');
  const [open, setOpen] = useState(false);
  const handleToggle = useCallback(() => setOpen((o) => !o), []);

  const handleRename = useCallback(() => {
    showRenameModal(record);
  }, [record, showRenameModal]);

  return (
    // 触屏没有悬停:指针不精细的设备上常显,否则这四个按钮在手机上永远看不见
    <div
      className="
      flex gap-2 items-center opacity-0
      transition-opacity group-hover:opacity-100 group-focus-within:opacity-100
      pointer-coarse:opacity-100"
    >
      <Button
        size="icon-xs"
        variant="ghost"
        disabled={isRunning}
        aria-label="重命名"
        onClick={handleRename}
      >
        <PenLine className="size-[1em]" />
      </Button>
      {/* 触屏没有悬停:受控开关让点按也能展开文档详情,悬停行为保留 */}
      <HoverCard
        // 触屏只认点按(再点一次收起);不接 onOpenChange——Radix 的悬停开合在触屏上会立刻把卡片关掉
        {...(isCoarse ? { open } : {})}
      >
        <HoverCardTrigger>
          <Button
            size="icon-xs"
            variant="ghost"
            disabled={isRunning}
            onClick={isCoarse ? handleToggle : undefined}
            aria-label="查看文档详情"
            aria-expanded={isCoarse ? open : undefined}
          >
            <Eye className="size-[1em]" />
          </Button>
        </HoverCardTrigger>
        <HoverCardContent className="w-[40vw] max-h-[40vh] overflow-auto">
          <ul className="space-y-2">
            {Object.entries(record)
              .filter(([key]) => Fields.some((x) => x === key))

              .map(([key, value], idx) => {
                return (
                  <li key={idx} className="flex gap-2">
                    {key}:
                    <div>
                      {key in FunctionMap
                        ? FunctionMap[key as keyof typeof FunctionMap](value)
                        : value}
                    </div>
                  </li>
                );
              })}
          </ul>
        </HoverCardContent>
      </HoverCard>

      {isVirtualDocument || (
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label="下载"
          onClick={onDownloadDocument}
          disabled={isRunning}
        >
          <Download className="size-[1em]" />
        </Button>
      )}
      <ConfirmDeleteDialog onOk={handleRemove}>
        <Button
          data-testid="document-delete"
          size="icon-xs"
          variant="ghost"
          disabled={isRunning}
          aria-label="删除"
        >
          <Trash2 className="size-[1em]" />
        </Button>
      </ConfirmDeleteDialog>
    </div>
  );
}
