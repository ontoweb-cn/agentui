import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Textarea } from '@/components/ui/textarea';
import { IFile } from '@/interfaces/database/file-manager';
import { IModalProps } from '@/interfaces/common';
import { t } from 'i18next';
import { useCallback, useMemo, useState } from 'react';
import { ShareScope } from './use-share-file';

const SCOPES: { value: ShareScope; label: string; hint: string }[] = [
  {
    value: 'private',
    label: t('fileManager.sharePrivate'),
    hint: t('fileManager.sharePrivateHint'),
  },
  {
    value: 'team',
    label: t('fileManager.shareTeam'),
    hint: t('fileManager.shareTeamHint'),
  },
  {
    value: 'members',
    label: t('fileManager.shareMembers'),
    hint: t('fileManager.shareMembersHint'),
  },
  {
    value: 'tenant',
    label: t('fileManager.shareTenant'),
    hint: t('fileManager.shareTenantHint'),
  },
];

interface IProps extends IModalProps<{ visibility: ShareScope; members?: string[] }> {
  record?: IFile;
  shareLoading?: boolean;
}

/**
 * 共享设置弹窗（知识「文件」共享范围切片 2/3）。
 * members 名单以 id 文本框收集（逗号/空格分隔）；成员存在性校验在
 * 后端（切片 3），失败时全局错误提示会透出 Unknown members。
 */
export function ShareDialog({
  hideModal,
  onOk,
  loading,
  record,
}: IProps) {
  const initialScope = useMemo<ShareScope>(() => {
    const visibility = record?.visibility;
    if (
      visibility === 'private' ||
      visibility === 'team' ||
      visibility === 'members'
    ) {
      return visibility;
    }
    return 'private';
  }, [record]);

  const [scope, setScope] = useState<ShareScope>(initialScope);
  const [membersText, setMembersText] = useState('');

  const parseMembers = useCallback((text: string) => {
    return Array.from(
      new Set(
        text
          .split(/[\s,;，；]+/)
          .map((id) => id.trim())
          .filter((id) => id !== ''),
      ),
    );
  }, []);

  const handleOk = useCallback(() => {
    if (!onOk) {
      return;
    }
    if (scope === 'members') {
      const members = parseMembers(membersText);
      if (members.length === 0) {
        return; // 按钮禁用兜底，防手滑提交
      }
      onOk({ visibility: scope, members });
      return;
    }
    onOk({ visibility: scope });
  }, [scope, membersText, parseMembers, onOk]);

  const membersInvalid = scope === 'members' && parseMembers(membersText).length === 0;

  return (
    <Dialog open onOpenChange={(open) => open === false && hideModal?.()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('fileManager.shareTitle')}</DialogTitle>
        </DialogHeader>
        <div className="text-xs text-text-secondary">{record?.name}</div>
        <RadioGroup
          value={scope}
          onValueChange={(value) => setScope(value as ShareScope)}
          className="gap-3"
        >
          {SCOPES.map(({ value, label, hint }) => (
            <div key={value} className="flex items-start gap-3">
              <RadioGroupItem value={value} id={`share-${value}`} />
              <div className="grid gap-1">
                <Label htmlFor={`share-${value}`}>{label}</Label>
                <p className="text-xs text-text-secondary font-normal">{hint}</p>
              </div>
            </div>
          ))}
        </RadioGroup>
        {scope === 'members' && (
          <div className="grid gap-2">
            <Label htmlFor="share-members">{t('fileManager.shareMembersList')}</Label>
            <Textarea
              id="share-members"
              value={membersText}
              onChange={(event) => setMembersText(event.target.value)}
              placeholder={t('fileManager.shareMembersPlaceholder')}
              rows={3}
            />
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => hideModal?.()}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" disabled={membersInvalid} loading={loading} onClick={handleOk}>
            {t('common.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
