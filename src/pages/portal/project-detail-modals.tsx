/**
 * 项目详情 U20 弹窗（从 project-detail.tsx 拆出，评审 QA-P4-08）：
 * 关闭项目 / 删除项目 / 转移负责人 / 加入黑名单 / 移出黑名单。
 * 纯展示组件：状态与 API 调用仍由 project-detail.tsx 持有。
 */

import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { Person } from '@/services/uid/api';

import { AppModal } from './components/modal';
import { Field } from './components/page';

// 与 project-detail.tsx 同款原生 select 样式（受控 value + 逐行禁用）。
const SELECT_CLASS =
  'h-8 w-full rounded-md border-0.5 border-border-button bg-bg-input px-2 text-sm text-text-primary outline-hidden transition-colors focus-visible:ring-1 focus-visible:ring-accent-primary disabled:cursor-not-allowed disabled:opacity-50';

function PersonOptions({ persons }: { persons: Person[] }) {
  const { t } = useTranslation();
  return (
    <>
      <option value="">
        {t('portal.projectDetail.selectPersonPlaceholder')}
      </option>
      {persons.map((person) => (
        <option key={person.id} value={person.id}>
          {t('portal.projects.nameWithCode', {
            name: person.name,
            code: person.person_no,
          })}
        </option>
      ))}
    </>
  );
}

export function CloseProjectDialog({
  busy,
  onClose,
  onConfirm,
}: {
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  return (
    <AppModal
      title={t('portal.projectDetail.closeProject')}
      onClose={onClose}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={busy}
          >
            {t('common.cancel')}
          </Button>
          <Button
            type="button"
            size="sm"
            loading={busy}
            className="bg-state-error text-white hover:bg-state-error hover:text-white"
            onClick={onConfirm}
          >
            {t('portal.projectDetail.closeProjectConfirm')}
          </Button>
        </>
      }
    >
      <p className="text-sm text-text-secondary">
        {t('portal.projectDetail.closeProjectHint')}
      </p>
    </AppModal>
  );
}

export function DeleteProjectDialog({
  busy,
  projectCode,
  confirmCode,
  error,
  onConfirmCodeChange,
  onClose,
  onConfirm,
}: {
  busy: boolean;
  projectCode: string;
  confirmCode: string;
  error: string;
  onConfirmCodeChange: (value: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  const matched = confirmCode.trim() === projectCode;
  return (
    <AppModal
      title={t('portal.projectDetail.deleteProject')}
      onClose={onClose}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={busy}
          >
            {t('common.cancel')}
          </Button>
          <Button
            type="button"
            size="sm"
            loading={busy}
            disabled={!matched}
            className="bg-state-error text-white hover:bg-state-error hover:text-white"
            onClick={onConfirm}
          >
            {t('portal.projectDetail.deleteProjectConfirm')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p
          role="alert"
          className="rounded-md bg-bg-secondary px-3 py-2 text-sm text-text-secondary"
        >
          {t('portal.projectDetail.deleteProjectHint')}
        </p>
        <Field
          label={t('portal.projectDetail.deleteProjectCodeLabel', {
            code: projectCode,
          })}
        >
          <Input
            value={confirmCode}
            onChange={(event) => onConfirmCodeChange(event.target.value)}
            disabled={busy}
            autoComplete="off"
            placeholder={projectCode}
          />
        </Field>
        {error ? <p className="text-sm text-state-error">{error}</p> : null}
      </div>
    </AppModal>
  );
}

export function TransferOwnerDialog({
  busy,
  persons,
  ownerId,
  error,
  onOwnerChange,
  onClose,
  onConfirm,
}: {
  busy: boolean;
  persons: Person[];
  ownerId: string;
  error: string;
  onOwnerChange: (value: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  return (
    <AppModal
      title={t('portal.projectDetail.transferOwner')}
      onClose={onClose}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={busy}
          >
            {t('common.cancel')}
          </Button>
          <Button type="button" size="sm" loading={busy} onClick={onConfirm}>
            {t('portal.projectDetail.transferOwnerConfirm')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('portal.projectDetail.transferOwnerLabel')}>
          <select
            className={SELECT_CLASS}
            value={ownerId}
            onChange={(event) => onOwnerChange(event.target.value)}
            disabled={busy}
          >
            <PersonOptions persons={persons} />
          </select>
        </Field>
        {error ? <p className="text-sm text-state-error">{error}</p> : null}
        <p className="text-xs text-text-secondary">
          {t('portal.projectDetail.transferOwnerHint')}
        </p>
      </div>
    </AppModal>
  );
}

export function BlacklistAddDialog({
  busy,
  persons,
  personId,
  reason,
  error,
  onPersonChange,
  onReasonChange,
  onClose,
  onConfirm,
}: {
  busy: boolean;
  persons: Person[];
  personId: string;
  reason: string;
  error: string;
  onPersonChange: (value: string) => void;
  onReasonChange: (value: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  return (
    <AppModal
      title={t('portal.projectDetail.blacklistAdd')}
      onClose={onClose}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={busy}
          >
            {t('common.cancel')}
          </Button>
          <Button type="button" size="sm" loading={busy} onClick={onConfirm}>
            {t('common.add')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('portal.projectDetail.fieldPerson')}>
          <select
            className={SELECT_CLASS}
            value={personId}
            onChange={(event) => onPersonChange(event.target.value)}
            disabled={busy}
          >
            <PersonOptions persons={persons} />
          </select>
        </Field>
        <Field label={t('portal.projectDetail.blacklistReason')}>
          <Input
            value={reason}
            onChange={(event) => onReasonChange(event.target.value)}
            disabled={busy}
          />
        </Field>
        {error ? <p className="text-sm text-state-error">{error}</p> : null}
        <p className="text-xs text-text-secondary">
          {t('portal.projectDetail.blacklistHint')}
        </p>
      </div>
    </AppModal>
  );
}

export function BlacklistRemoveDialog({
  busy,
  persons,
  personId,
  error,
  onPersonChange,
  onClose,
  onConfirm,
}: {
  busy: boolean;
  persons: Person[];
  personId: string;
  error: string;
  onPersonChange: (value: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  return (
    <AppModal
      title={t('portal.projectDetail.blacklistRemove')}
      onClose={onClose}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={busy}
          >
            {t('common.cancel')}
          </Button>
          <Button type="button" size="sm" loading={busy} onClick={onConfirm}>
            {t('portal.projectDetail.blacklistRemoveConfirm')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label={t('portal.projectDetail.fieldPerson')}>
          <select
            className={SELECT_CLASS}
            value={personId}
            onChange={(event) => onPersonChange(event.target.value)}
            disabled={busy}
          >
            <PersonOptions persons={persons} />
          </select>
        </Field>
        {error ? <p className="text-sm text-state-error">{error}</p> : null}
        <p className="text-xs text-text-secondary">
          {t('portal.projectDetail.blacklistHint')}
        </p>
      </div>
    </AppModal>
  );
}
