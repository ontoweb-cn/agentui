import message from '@/components/ui/message';
import { useSetModalState } from '@/hooks/common-hooks';
import { FileApiAction } from '@/hooks/use-file-request';
import { IFile } from '@/interfaces/database/file-manager';
import { updateFileShare } from '@/services/file-manager-service';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

export type ShareScope = 'private' | 'team' | 'members' | 'tenant';

/**
 * 知识「文件」共享范围（切片 2/3）：行内「共享」入口的状态与提交。
 * members 名单是 id 文本框的产物；租户内成员校验由后端负责（切片 3），
 * 后端拒绝时全局错误提示会透出 Unknown members 文案。
 */
export const useShareFile = ({
  clearRowSelection,
}: {
  clearRowSelection?: () => void;
}) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const {
    visible: shareVisible,
    hideModal: hideShareModal,
    showModal: showShareModal,
  } = useSetModalState();
  const [record, setRecord] = useState<IFile>();

  const showFor = useCallback(
    (file: IFile) => {
      setRecord(file);
      showShareModal();
    },
    [showShareModal],
  );

  const mutation = useMutation({
    mutationKey: [FileApiAction.ShareFile],
    mutationFn: async (payload: {
      visibility: ShareScope;
      members?: string[];
    }) => {
      const ret = await updateFileShare({
        fileId: record?.id as string,
        visibility: payload.visibility,
        members: payload.members,
      });
      return ret?.data?.code;
    },
    onSuccess: (code) => {
      if (code === 0) {
        message.success(t('fileManager.shareSaved'));
        queryClient.invalidateQueries({
          queryKey: [FileApiAction.FetchFileList],
        });
        clearRowSelection?.();
        hideShareModal();
      }
    },
  });

  const onShareOk = useCallback(
    async (payload: { visibility: ShareScope; members?: string[] }) => {
      await mutation.mutateAsync(payload);
    },
    [mutation],
  );

  return {
    shareVisible,
    showShareFileModal: showFor,
    hideShareModal,
    onShareOk,
    shareLoading: mutation.isPending,
    record,
  };
};
