import { TimelineNode } from '@/components/originui/timeline';
import SvgIcon from '@/components/svg-icon';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { CircleAlert } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
interface RerunButtonProps {
  className?: string;
  step?: TimelineNode;
  onRerun?: () => void;
  loading?: boolean;
}
const RerunButton = (props: RerunButtonProps) => {
  const { step, onRerun, loading } = props;
  const { t } = useTranslation();
  const [confirmOpen, setConfirmOpen] = useState(false);

  // 旧 Modal.onCancel 语义：先关弹窗再回调；取消与 onOpenChange(false) 收敛到此。
  const closeWithCancel = () => {
    setConfirmOpen(false);
  };

  const clickFunc = () => {
    console.log('click rerun button');
    setConfirmOpen(true);
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="text-xs text-text-primary flex items-center gap-1">
        <CircleAlert color="#d29e2d" strokeWidth={1} size={12} />
        {t('dataflowParser.rerunFromCurrentStepTip')}
      </div>
      <Button onClick={clickFunc} disabled={loading}>
        <SvgIcon name="rerun" width={16} />
        {t('dataflowParser.rerunFromCurrentStep')}
      </Button>
      <Dialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!open) {
            closeWithCancel();
          }
        }}
      >
        <DialogContent className="!w-[min(560px,calc(100vw-2rem))]">
          <DialogHeader>
            <DialogTitle>{t('dataflowParser.confirmRerun')}</DialogTitle>
          </DialogHeader>
          <div
            dangerouslySetInnerHTML={{
              __html: t('dataflowParser.confirmRerunModalContent', {
                step: step?.title,
              }),
            }}
          ></div>
          <DialogFooter>
            <Button variant="outline" onClick={closeWithCancel}>
              {t('modal.cancelText')}
            </Button>
            <Button
              onClick={() => {
                onRerun?.();
                closeWithCancel();
              }}
            >
              {t('modal.okText')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default RerunButton;
