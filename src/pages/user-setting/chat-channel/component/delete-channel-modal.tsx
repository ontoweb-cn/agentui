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
import { IChatChannelBase, IChatChannelInfoMap } from '../interface';

export type IDelChannelModalProps = {
  data?: IChatChannelBase;
  onOk?: (data?: IChatChannelBase) => void;
  chatChannelInfo: IChatChannelInfoMap;
};

export const delChannelModal = (props: IDelChannelModalProps) => {
  const { data, onOk, chatChannelInfo } = props;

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
            {t('setting.deleteChannelModalTitle')}
          </DialogTitle>
        </DialogHeader>
        <div className="px-2 space-y-6 pt-5 pb-3">
          <div
            className="text-base text-text-primary"
            dangerouslySetInnerHTML={{
              __html: t('setting.deleteChannelModalContent'),
            }}
          />
          <div className="flex items-center gap-1 p-2 border border-border-button rounded-md mb-3">
            <div className="w-6 h-6 shrink-0">
              {data?.channel ? chatChannelInfo[data.channel].icon : ''}
            </div>
            <div className="flex items-center gap-2 text-text-secondary text-xs">
              {data?.name}
            </div>
          </div>
        </div>
        <DialogFooter>
          <div className="flex justify-end gap-2">
            <Button variant={'outline'} onClick={destroy}>
              {t('common.cancel')}
            </Button>
            <Button
              variant={'secondary'}
              className="!bg-state-error text-text-base"
              onClick={() => {
                onOk?.(data);
                destroy();
              }}
            >
              {t('common.delete')}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>,
  );
};
