import { DynamicForm, FormFieldConfig } from '@/components/dynamic-form';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { IModalProps } from '@/interfaces/common';
import { useEffect, useState } from 'react';
import { FieldValues } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import {
  DataSourceFormBaseFields,
  DataSourceFormDefaultValues,
  getCommonExtraDefaultValues,
  getDataSourceFieldsWithExtras,
  mergeDataSourceFormValues,
} from './constant';
import { IDataSorceInfo } from './interface';

const AddDataSourceModal = ({
  visible,
  hideModal,
  loading,
  sourceData,
  onOk,
}: IModalProps<FieldValues> & { sourceData?: IDataSorceInfo }) => {
  const { t } = useTranslation();
  const [fields, setFields] = useState<FormFieldConfig[]>([]);

  useEffect(() => {
    if (sourceData) {
      setFields([
        ...DataSourceFormBaseFields,
        ...getDataSourceFieldsWithExtras(sourceData.id as any),
      ] as FormFieldConfig[]);
    }
  }, [sourceData]);

  const handleOk = async (values?: FieldValues) => {
    await onOk?.(values);
    hideModal?.();
  };

  return (
    <Dialog
      open={visible || false}
      onOpenChange={(open) => !open && hideModal?.()}
    >
      <DialogContent
        className="max-w-2xl"
        onInteractOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>
            <div className="flex flex-col gap-4">
              <div className="size-6">{sourceData?.icon}</div>
              {t('setting.addDataSourceModalTitle', { name: sourceData?.name })}
            </div>
          </DialogTitle>
        </DialogHeader>
        <DynamicForm.Root
          fields={fields}
          onSubmit={(data) => {
            console.log(data);
          }}
          defaultValues={
            mergeDataSourceFormValues(
              DataSourceFormDefaultValues[
                sourceData?.id as keyof typeof DataSourceFormDefaultValues
              ] as FieldValues,
              getCommonExtraDefaultValues(),
            ) as FieldValues
          }
          labelClassName="font-normal"
        >
          <div className=" absolute bottom-0 right-0 left-0 flex items-center justify-end w-full gap-2 py-6 px-6">
            <DynamicForm.CancelButton
              handleCancel={() => {
                hideModal?.();
              }}
            />
            <DynamicForm.SavingButton
              submitLoading={loading || false}
              buttonText={t('common.confirm')}
              submitFunc={(values: FieldValues) => {
                handleOk(values);
              }}
            />
          </div>
        </DynamicForm.Root>
        <DialogFooter>
          <div className="p-4"></div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default AddDataSourceModal;
