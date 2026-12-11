import { confirmDialog } from '@/components/ui/confirm-dialog';
import isEqual from 'lodash/isEqual';
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

export const useSetModalState = (initialVisible = false) => {
  const [visible, setVisible] = useState(initialVisible);

  const showModal = useCallback(() => {
    setVisible(true);
  }, []);
  const hideModal = useCallback(() => {
    setVisible(false);
  }, []);

  const switchVisible = useCallback(() => {
    setVisible(!visible);
  }, [visible]);

  return { visible, showModal, hideModal, switchVisible };
};

export const useDeepCompareEffect = (
  effect: React.EffectCallback,
  deps: React.DependencyList,
) => {
  const ref = useRef<React.DependencyList | undefined>(undefined);
  let callback: ReturnType<React.EffectCallback> = () => {};
  if (!isEqual(deps, ref.current)) {
    callback = effect();
    ref.current = deps;
  }
  useEffect(() => {
    return () => {
      if (callback) {
        callback();
      }
    };
  }, []);
};

export interface UseDynamicSVGImportOptions {
  onCompleted?: (
    name: string,
    SvgIcon: React.FC<React.SVGProps<SVGSVGElement>> | undefined,
  ) => void;
  onError?: (err: Error) => void;
}

export function useDynamicSVGImport(
  name: string,
  options: UseDynamicSVGImportOptions = {},
) {
  const ImportedIconRef = useRef<
    React.FC<React.SVGProps<SVGSVGElement>> | undefined
  >(undefined);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error>();

  const { onCompleted, onError } = options;
  useEffect(() => {
    setLoading(true);
    const importIcon = async (): Promise<void> => {
      try {
        ImportedIconRef.current = (
          await import(/* @vite-ignore */ name)
        ).ReactComponent;
        onCompleted?.(name, ImportedIconRef.current);
      } catch (err: any) {
        onError?.(err);
        setError(err);
      } finally {
        setLoading(false);
      }
    };
    importIcon();
  }, [name, onCompleted, onError]);

  return { error, loading, SvgIcon: ImportedIconRef.current };
}

interface IProps {
  header?: string | ReactNode;
  title?: string;
  content?: ReactNode;
  onOk?: (...args: any[]) => any;
  onCancel?: (...args: any[]) => any;
}

export const useShowDeleteConfirm = () => {
  const { t } = useTranslation();
  const showDeleteConfirm = useCallback(
    ({ title, content, onOk, onCancel, header }: IProps): Promise<number> => {
      // U2（ui-audit 2026-12-11）：Modal.show 命令式接口退役，改 AlertDialog 命令式确认框。
      // 契约保持 Promise<number>（消费方以 resCode===0 判成功，onOk 返回值透传）；
      // 行为差异注记：旧实现 onCancel 只销毁弹窗、Promise 永不 settle（悬挂缺陷），
      // 新实现取消显式 resolve(-1)（非 0=未确认）。
      return confirmDialog({
        title: header,
        okText: t('common.delete'),
        cancelText: t('common.cancel'),
        okClassName: 'bg-state-error text-white hover:bg-state-error hover:text-white',
        content: (
          <div className="flex flex-col justify-start items-start gap-1">
            <div className="text-lg font-medium">
              {title ?? t('common.deleteModalTitle')}
            </div>
            <div className="text-base font-normal">{content}</div>
          </div>
        ),
      }).then(async (ok) => {
        if (!ok) {
          onCancel?.();
          return -1;
        }
        const ret = await onOk?.();
        return (ret as number) ?? 0;
      });
    },
    [t],
  );

  return showDeleteConfirm;
};

export const useTranslate = (keyPrefix: string) => {
  return useTranslation('translation', { keyPrefix });
};

export const useCommonTranslation = () => {
  return useTranslation('translation', { keyPrefix: 'common' });
};
