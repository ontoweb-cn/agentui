import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { IModalProps } from '@/interfaces/common';
import DebugContent from '@agentui/canvas-plugin/editor/debug-content';
import { buildBeginInputListFromObject } from '@agentui/canvas-plugin/editor/form/begin-form/utils';
import { BeginQuery } from '@agentui/canvas-plugin/editor/interface';

interface IProps extends IModalProps<any> {
  ok(parameters: any[]): void;
  data: Record<string, Omit<BeginQuery, 'key'>>;
}
export function ParameterDialog({ ok, data }: IProps) {
  return (
    <Dialog open>
      <DialogContent
        showCloseButton={false}
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Parameter</DialogTitle>
        </DialogHeader>
        <div className="mb-8">
          <DebugContent
            parameters={buildBeginInputListFromObject(data)}
            ok={ok}
            isNext={false}
            btnText={'Submit'}
          ></DebugContent>
        </div>
      </DialogContent>
    </Dialog>
  );
}
