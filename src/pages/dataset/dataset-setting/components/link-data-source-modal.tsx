import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { SearchInput } from '@/components/ui/input';
import { IConnector } from '@/interfaces/database/dataset';
import { useListDataSource } from '@/pages/user-setting/data-source/hooks';
import { IDataSourceBase } from '@/pages/user-setting/data-source/interface';
import { t } from 'i18next';
import { useEffect, useState } from 'react';
import { AddedSourceCard } from './added-source-card';

const LinkDataSourceModal = ({
  selectedList,
  open,
  setOpen,
  onSubmit,
}: {
  selectedList: IConnector[];
  open: boolean;
  setOpen: (open: boolean) => void;
  onSubmit?: (list: IDataSourceBase[] | undefined) => void;
}) => {
  const [list, setList] = useState<IDataSourceBase[]>();
  const [fileterString, setFileterString] = useState('');

  useEffect(() => {
    setList(selectedList);
  }, [selectedList]);

  const { categorizedList } = useListDataSource();
  const handleFormSubmit = (values: any) => {
    console.log(values, selectedList);
    onSubmit?.(list);
  };
  // 旧 Modal 的 onCancel（重置选中列表）与 onOpenChange 收敛为一个回调，防止双触发。
  const closeWithCancel = (open: boolean) => {
    setOpen(open);
    if (!open) {
      setList(selectedList);
    }
  };
  return (
    <Dialog open={open} onOpenChange={closeWithCancel}>
      <DialogContent className="!w-[560px]">
        <DialogHeader>
          <DialogTitle>
            {t('knowledgeConfiguration.linkDataSource')}
          </DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4 ">
          {/* {JSON.stringify(selectedList)} */}
          <SearchInput
            value={fileterString}
            onChange={(e) => setFileterString(e.target.value)}
          />
          <div className="flex flex-col gap-3">
            {categorizedList.map((item, index) => (
              <AddedSourceCard
                key={index}
                selectedList={list as IDataSourceBase[]}
                setSelectedList={(list) => setList(list)}
                filterString={fileterString}
                {...item}
              />
            ))}
          </div>
          <div className="flex justify-end gap-1">
            <Button
              type="button"
              variant={'outline'}
              className="btn-primary"
              onClick={() => {
                setOpen(false);
              }}
            >
              {t('modal.cancelText')}
            </Button>
            <Button
              type="button"
              variant={'default'}
              className="btn-primary"
              onClick={handleFormSubmit}
            >
              {t('modal.okText')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
export default LinkDataSourceModal;
