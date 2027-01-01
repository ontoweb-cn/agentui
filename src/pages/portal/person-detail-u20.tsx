/**
 * 人员详情 U20 区块（从 person-detail.tsx 拆出，评审 QA-P4-08）：
 * - 外部身份绑定面板（列表/解绑/打开绑定弹窗）；
 * - 变更状态弹窗（left/suspended）；
 * - 认领 IdP 账号弹窗；
 * - 绑定外部身份弹窗。
 *
 * 纯展示组件：状态与 API 调用仍由 person-detail.tsx 持有，行为与拆分前一致。
 */

import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import type { ExternalIdentity } from '@/services/uid/api';

import { AppModal } from './components/modal';
import { Panel } from './components/page';
import { StatusBadge } from './components/state';

export interface ClaimIdpForm {
  idp_name: string;
  write_cas: boolean;
  confirm_merge: boolean;
}

export interface ExternalBindForm {
  provider: string;
  external_id: string;
}

export function ExternalIdentityPanel({
  rows,
  busy,
  onBind,
  onUnbind,
}: {
  rows: ExternalIdentity[];
  busy: boolean;
  onBind: () => void;
  onUnbind: (row: ExternalIdentity) => void;
}) {
  const { t } = useTranslation();
  return (
    <Panel
      title={t('portal.personDetail.externalIdentity.title')}
      extra={
        <Button variant="outline" size="sm" onClick={onBind}>
          {t('portal.personDetail.externalIdentity.bind')}
        </Button>
      }
    >
      {rows.length === 0 ? (
        <p className="text-sm text-text-secondary">
          {t('portal.personDetail.externalIdentity.empty')}
        </p>
      ) : (
        <Table rootClassName="rounded-none bg-transparent">
          <TableHeader>
            <TableRow>
              <TableHead>
                {t('portal.personDetail.externalIdentity.provider')}
              </TableHead>
              <TableHead>
                {t('portal.personDetail.externalIdentity.externalId')}
              </TableHead>
              <TableHead>{t('portal.personDetail.field.status')}</TableHead>
              <TableHead>{t('common.action')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell>{row.provider}</TableCell>
                <TableCell>
                  <code className="text-xs">{row.external_id}</code>
                </TableCell>
                <TableCell>
                  <StatusBadge status={row.status} />
                </TableCell>
                <TableCell>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => onUnbind(row)}
                  >
                    {t('portal.personDetail.externalIdentity.unbind')}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Panel>
  );
}

export function PersonStatusDialog({
  name,
  personStatus,
  target,
  busy,
  error,
  onTargetChange,
  onClose,
  onSubmit,
}: {
  name: string;
  personStatus: string;
  target: 'left' | 'suspended';
  busy: boolean;
  error: string | null;
  onTargetChange: (target: 'left' | 'suspended') => void;
  onClose: () => void;
  onSubmit: () => void;
}) {
  const { t } = useTranslation();
  return (
    <AppModal
      title={t('portal.personDetail.status.title', { name })}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            {t('common.cancel')}
          </Button>
          <Button
            onClick={onSubmit}
            disabled={busy}
            className="bg-state-error text-white hover:bg-state-error hover:text-white"
          >
            {busy
              ? t('portal.personDetail.status.busy')
              : t('portal.personDetail.status.confirm')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-text-secondary">
          {t('portal.personDetail.status.hint')}
        </p>
        <div className="flex flex-col gap-2">
          <label className="flex items-center gap-2 text-sm text-text-primary">
            <input
              type="radio"
              name="person-status-target"
              checked={target === 'left'}
              onChange={() => onTargetChange('left')}
            />
            {t('portal.personDetail.status.left')}
          </label>
          {personStatus === 'active' ? (
            <label className="flex items-center gap-2 text-sm text-text-primary">
              <input
                type="radio"
                name="person-status-target"
                checked={target === 'suspended'}
                onChange={() => onTargetChange('suspended')}
              />
              {t('portal.personDetail.status.suspended')}
            </label>
          ) : null}
        </div>
        {error ? <p className="text-sm text-state-error">{error}</p> : null}
      </div>
    </AppModal>
  );
}

export function ClaimIdpDialog({
  name,
  form,
  busy,
  error,
  onFormChange,
  onClose,
  onSubmit,
}: {
  name: string;
  form: ClaimIdpForm;
  busy: boolean;
  error: string | null;
  onFormChange: (next: ClaimIdpForm) => void;
  onClose: () => void;
  onSubmit: () => void;
}) {
  const { t } = useTranslation();
  return (
    <AppModal
      title={t('portal.personDetail.claimIdp.title', { name })}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            {t('common.cancel')}
          </Button>
          <Button onClick={onSubmit} disabled={busy}>
            {busy
              ? t('portal.personDetail.claimIdp.busy')
              : t('portal.personDetail.claimIdp.confirm')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-text-secondary">
          {t('portal.personDetail.claimIdp.hint')}
        </p>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-text-secondary">
            {t('portal.personDetail.claimIdp.idpName')}
          </span>
          <Input
            value={form.idp_name}
            onChange={(event) =>
              onFormChange({ ...form, idp_name: event.target.value })
            }
            placeholder="intellect"
          />
        </label>
        <div className="flex items-center gap-2">
          <Checkbox
            id="claim-write-cas"
            checked={form.write_cas}
            onCheckedChange={(checked) =>
              onFormChange({ ...form, write_cas: checked === true })
            }
          />
          <Label htmlFor="claim-write-cas">
            {t('portal.personDetail.claimIdp.writeCas')}
          </Label>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox
            id="claim-confirm-merge"
            checked={form.confirm_merge}
            onCheckedChange={(checked) =>
              onFormChange({ ...form, confirm_merge: checked === true })
            }
          />
          <Label htmlFor="claim-confirm-merge">
            {t('portal.personDetail.claimIdp.confirmMerge')}
          </Label>
        </div>
        {error ? <p className="text-sm text-state-error">{error}</p> : null}
      </div>
    </AppModal>
  );
}

export function ExternalBindDialog({
  form,
  busy,
  error,
  onFormChange,
  onClose,
  onSubmit,
}: {
  form: ExternalBindForm;
  busy: boolean;
  error: string | null;
  onFormChange: (next: ExternalBindForm) => void;
  onClose: () => void;
  onSubmit: () => void;
}) {
  const { t } = useTranslation();
  return (
    <AppModal
      title={t('portal.personDetail.externalIdentity.bindTitle')}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            {t('common.cancel')}
          </Button>
          <Button onClick={onSubmit} disabled={busy}>
            {busy
              ? t('portal.personDetail.externalIdentity.busy')
              : t('portal.personDetail.externalIdentity.bind')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-text-secondary">
            {t('portal.personDetail.externalIdentity.provider')}
          </span>
          <Input
            value={form.provider}
            onChange={(event) =>
              onFormChange({ ...form, provider: event.target.value })
            }
            placeholder="intellect"
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-text-secondary">
            {t('portal.personDetail.externalIdentity.externalId')}
          </span>
          <Input
            value={form.external_id}
            onChange={(event) =>
              onFormChange({ ...form, external_id: event.target.value })
            }
          />
        </label>
        {error ? <p className="text-sm text-state-error">{error}</p> : null}
      </div>
    </AppModal>
  );
}
