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
import { IModalProps } from '@/interfaces/common';
import { IFile } from '@/interfaces/database/file-manager';
import { listShareMembers } from '@/services/file-manager-service';
import { t } from 'i18next';
import { useCallback, useEffect, useMemo, useState } from 'react';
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

interface ShareMember {
  member_id: string;
  nickname?: string;
  email?: string;
  role?: string;
  is_active?: string | boolean;
}

interface IProps extends IModalProps<{
  visibility: ShareScope;
  members?: string[];
}> {
  record?: IFile;
  shareLoading?: boolean;
}

/**
 * 共享设置弹窗（知识「文件」共享范围切片 2/3 + 4）。
 *
 * members 选择器（切片 4，R6-FS-08 关闭）：打开时拉取本租户成员列表
 * （GET /files/share-members），按昵称/邮箱/id 过滤后勾选；请求失败降级为
 * id 手输文本框（后端仍是存在性校验的最终防线）。
 */
export function ShareDialog({ hideModal, onOk, loading, record }: IProps) {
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
  const [selected, setSelected] = useState<string[]>([]);
  const [keyword, setKeyword] = useState('');
  const [members, setMembers] = useState<ShareMember[]>();
  const [membersFailed, setMembersFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listShareMembers()
      .then((res) => {
        if (cancelled) return;
        const list = (res?.data?.data ?? []) as ShareMember[];
        if (Array.isArray(list)) {
          setMembers(list);
        } else {
          setMembersFailed(true);
        }
      })
      .catch(() => {
        if (!cancelled) setMembersFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredMembers = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    if (!kw) return members ?? [];
    return (members ?? []).filter(
      (m) =>
        m.member_id.toLowerCase().includes(kw) ||
        (m.nickname ?? '').toLowerCase().includes(kw) ||
        (m.email ?? '').toLowerCase().includes(kw),
    );
  }, [members, keyword]);

  const toggleMember = useCallback((id: string, checked: boolean) => {
    setSelected((prev) =>
      checked ? [...prev, id] : prev.filter((x) => x !== id),
    );
  }, []);

  const handleOk = useCallback(() => {
    if (!onOk) {
      return;
    }
    if (scope === 'members') {
      if (membersFailed) {
        const members = parseMembers(membersText);
        if (members.length === 0) {
          return; // 按钮禁用兜底，防手滑提交
        }
        onOk({ visibility: scope, members });
        return;
      }
      if (selected.length === 0) {
        return;
      }
      onOk({ visibility: scope, members: selected });
      return;
    }
    onOk({ visibility: scope });
  }, [scope, membersText, membersFailed, selected, parseMembers, onOk]);

  const membersInvalid =
    scope === 'members' &&
    (membersFailed
      ? parseMembers(membersText).length === 0
      : selected.length === 0);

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
                <p className="text-xs text-text-secondary font-normal">
                  {hint}
                </p>
              </div>
            </div>
          ))}
        </RadioGroup>
        {scope === 'members' && (
          <div className="grid gap-2">
            <Label htmlFor="share-members">
              {t('fileManager.shareMembersList')}
            </Label>
            {membersFailed ? (
              <Textarea
                id="share-members"
                value={membersText}
                onChange={(event) => setMembersText(event.target.value)}
                placeholder={t('fileManager.shareMembersPlaceholder')}
                rows={3}
              />
            ) : (
              <div className="grid gap-2">
                <input
                  className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm"
                  placeholder={t('fileManager.shareMembersSearch')}
                  value={keyword}
                  onChange={(event) => setKeyword(event.target.value)}
                />
                <div className="max-h-56 overflow-y-auto rounded-md border border-input divide-y">
                  {filteredMembers.length === 0 && (
                    <div className="px-3 py-2 text-sm text-text-secondary">
                      {t('fileManager.shareMembersEmpty')}
                    </div>
                  )}
                  {filteredMembers.map((m) => {
                    const checked = selected.includes(m.member_id);
                    const inactive =
                      m.is_active === '0' || m.is_active === false;
                    return (
                      <label
                        key={m.member_id}
                        className="flex items-center gap-3 px-3 py-2 text-sm cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(event) =>
                            toggleMember(m.member_id, event.target.checked)
                          }
                        />
                        <span className="flex-1">
                          {m.nickname || m.email || m.member_id}
                          {inactive && (
                            <span className="ml-2 text-xs text-text-secondary">
                              ({t('fileManager.shareMembersInactive')})
                            </span>
                          )}
                        </span>
                        <span className="text-xs text-text-secondary">
                          {m.role}
                        </span>
                      </label>
                    );
                  })}
                </div>
                <div className="text-xs text-text-secondary">
                  {t('fileManager.shareMembersSelected', {
                    count: selected.length,
                  })}
                </div>
              </div>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => hideModal?.()}>
            {t('common.cancel')}
          </Button>
          <Button
            type="submit"
            disabled={membersInvalid}
            loading={loading}
            onClick={handleOk}
          >
            {t('common.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function parseMembers(text: string): string[] {
  return Array.from(
    new Set(
      text
        .split(/[\s,;，；]+/)
        .map((id) => id.trim())
        .filter((id) => id !== ''),
    ),
  );
}
