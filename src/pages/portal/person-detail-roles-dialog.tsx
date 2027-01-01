/**
 * 人员详情「分配角色」弹窗（从 person-detail.tsx 拆出，评审 QA-P4-08）。
 * 纯展示组件：选项数据与提交逻辑由 person-detail.tsx 持有。
 */

import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { RoleSummary, Unit } from '@/services/uid/api';

import { AppModal } from './components/modal';

export interface RoleFormState {
  role_code: string;
  unit_id: string;
  include_descendants: boolean;
}

export function RolesDialog({
  name,
  form,
  roleOptions,
  units,
  busy,
  error,
  onFormChange,
  onClose,
  onSubmit,
}: {
  name: string;
  form: RoleFormState;
  roleOptions: RoleSummary[];
  units: Unit[];
  busy: boolean;
  error: string | null;
  onFormChange: (next: RoleFormState) => void;
  onClose: () => void;
  onSubmit: () => void;
}) {
  const { t } = useTranslation();
  const selectedRole = roleOptions.find((role) => role.code === form.role_code);
  return (
    <AppModal
      title={t('portal.personDetail.roles.addTitle', { name })}
      className="sm:max-w-lg"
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
          <Button size="sm" loading={busy} onClick={onSubmit}>
            {busy
              ? t('portal.personDetail.roles.assigning')
              : t('portal.personDetail.roles.confirmAssign')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-text-secondary">
            {t('portal.personDetail.roles.role')} *
          </span>
          <Select
            value={form.role_code}
            onValueChange={(value) =>
              onFormChange({
                role_code: value,
                unit_id: '',
                include_descendants: true,
              })
            }
          >
            <SelectTrigger>
              <SelectValue
                placeholder={t('portal.personDetail.roles.selectRole')}
              />
            </SelectTrigger>
            <SelectContent>
              {roleOptions.map((role) => (
                <SelectItem key={role.code} value={role.code}>
                  {t('portal.personDetail.roles.roleOption', {
                    name: role.name,
                    code: role.code,
                  })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        {selectedRole && !selectedRole.scope_all ? (
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-text-secondary">
              {t('portal.personDetail.field.unit')} *
            </span>
            <Select
              value={form.unit_id}
              onValueChange={(value) =>
                onFormChange({ ...form, unit_id: value })
              }
            >
              <SelectTrigger>
                <SelectValue
                  placeholder={t('portal.personDetail.roles.selectUnit')}
                />
              </SelectTrigger>
              <SelectContent>
                {units.map((unit) => (
                  <SelectItem key={unit.id} value={String(unit.id)}>
                    {t('portal.personDetail.unitOption', {
                      name: unit.name,
                      code: unit.unit_code,
                    })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
        ) : null}
        {selectedRole && !selectedRole.scope_all ? (
          <div className="flex items-center gap-2">
            <Checkbox
              id="role-include-descendants"
              checked={form.include_descendants}
              onCheckedChange={(checked) =>
                onFormChange({ ...form, include_descendants: checked === true })
              }
            />
            <Label htmlFor="role-include-descendants">
              {t('portal.personDetail.roles.includeDescendants')}
            </Label>
          </div>
        ) : null}
        <p className="text-xs text-text-secondary">
          {t('portal.personDetail.roles.scopeHint')}
        </p>
        {error ? (
          <p role="alert" className="text-sm text-state-error">
            {error}
          </p>
        ) : null}
      </div>
    </AppModal>
  );
}
