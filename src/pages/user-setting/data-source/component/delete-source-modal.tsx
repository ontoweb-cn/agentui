import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { t } from 'i18next';
import { createRoot } from 'react-dom/client';
import { IDataSourceBase, IDataSourceInfoMap } from '../interface';

export type IDelSourceModalProps<T> = {
  data?: T;
  type?: 'delete' | 'unlink';
  onOk?: (data?: T) => void;
  dataSourceInfo: IDataSourceInfoMap;
};

export const delSourceModal = <T extends IDataSourceBase>(
  props: IDelSourceModalProps<T>,
) => {
  const { data, onOk, type = 'delete', dataSourceInfo } = props;
  const config = {
    title:
      type === 'delete'
        ? t('setting.deleteSourceModalTitle')
        : t('dataflowParser.unlinkSourceModalTitle'),
    content: (
      <div className="px-2 space-y-6 pt-5 pb-3">
        {type === 'delete' ? (
          <div
            className="text-base text-text-primary"
            dangerouslySetInnerHTML={{
              __html: t('setting.deleteSourceModalContent'),
            }}
          ></div>
        ) : (
          <div
            className="text-base text-text-primary"
            dangerouslySetInnerHTML={{
              __html: t('dataflowParser.unlinkSourceModalContent'),
            }}
          />
        )}
        <div className="flex items-center gap-1 p-2 border border-border-button rounded-md mb-3">
          <div className="w-6 h-6 shrink-0">
            {data?.source ? dataSourceInfo[data?.source].icon : ''}
          </div>
          <div className="flex items-center gap-2 text-text-secondary text-xs">
            {/* <div className="h-6 shrink-0 text-text-primary text-base">
              {data?.source ? DataSourceInfo[data?.source].name : ''}
            </div> */}
            {data?.name}
          </div>
        </div>
      </div>
    ),
    confirmText:
      type === 'delete'
        ? t('setting.deleteSourceModalConfirmText')
        : t('dataflowParser.unlinkSourceModalConfirmText'),
  };

  // Imperative entry (replaces the retired Modal.show/Modal.destroy API).
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root = createRoot(host);
  let destroyed = false;
  const destroy = () => {
    if (destroyed) {
      return;
    }
    destroyed = true;
    root.unmount();
    host.remove();
  };

  root.render(
    <Dialog open onOpenChange={(open) => !open && destroy()}>
      <DialogContent className="max-w-2xl !w-[min(560px,calc(100vw-2rem))]">
        <DialogHeader>
          <DialogTitle className="border-b border-border-button">
            {config.title}
          </DialogTitle>
        </DialogHeader>
        {config.content}
        <DialogFooter>
          <div className="flex justify-end gap-2">
            <Button variant={'outline'} onClick={destroy}>
              {t('dataflowParser.changeStepModalCancelText')}
            </Button>
            <Button
              variant={'secondary'}
              className="!bg-state-error text-text-base"
              onClick={() => {
                onOk?.(data);
                destroy();
              }}
            >
              {config.confirmText}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>,
  );
};
