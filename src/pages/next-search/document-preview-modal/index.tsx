import DocumentPreview from '@/components/document-preview';
import { FileIcon } from '@/components/icon-font';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  useGetChunkHighlights,
  useGetDocumentUrl,
} from '@/hooks/use-document-request';
import { IModalProps } from '@/interfaces/common';
import { IReferenceChunk } from '@/interfaces/database/chat';
import { IChunk } from '@/interfaces/database/dataset';
import { cn } from '@/lib/utils';
import { chunkDocumentName } from '@/utils/retrieval-compat';
import { useEffect, useState } from 'react';

interface IProps extends IModalProps<any> {
  documentId: string;
  chunk: IChunk &
    IReferenceChunk & {
      docnm_kwd?: string;
      document_name?: string;
      document_keyword?: string;
    };
}
function getFileExtensionRegex(filename: string): string {
  const match = filename.match(/\.([^.]+)$/);
  return match ? match[1].toLowerCase() : '';
}
const PdfDrawer = ({
  visible = false,
  hideModal,
  documentId,
  chunk,
}: IProps) => {
  const getDocumentUrl = useGetDocumentUrl(documentId);
  const { highlights, setWidthAndHeight } = useGetChunkHighlights(chunk);
  // const ref = useRef<(highlight: IHighlight) => void>(() => {});
  // const [loaded, setLoaded] = useState(false);
  const url = getDocumentUrl();

  const [fileType, setFileType] = useState('');

  useEffect(() => {
    const name = chunkDocumentName(chunk);
    if (name) {
      setFileType(getFileExtensionRegex(name));
    }
  }, [chunk]);
  return (
    <Dialog
      open={visible}
      onOpenChange={(open) => {
        if (!open) {
          hideModal?.();
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            <div className="flex items-center gap-2">
              <FileIcon name={chunkDocumentName(chunk)}></FileIcon>
              {chunkDocumentName(chunk)}
            </div>
          </DialogTitle>
        </DialogHeader>
        <DocumentPreview
          className={cn(
            '!h-[calc(100dvh-300px)] overflow-auto border-none padding-0 max-h-full',
          )}
          fileType={fileType}
          highlights={highlights}
          setWidthAndHeight={setWidthAndHeight}
          url={url}
        ></DocumentPreview>
      </DialogContent>
    </Dialog>
  );
};

export default PdfDrawer;
