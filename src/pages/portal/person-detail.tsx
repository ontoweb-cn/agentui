/**
 * 人员详情：基本信息、任职关系、字段变更历史，以及编辑/调岗/结束任职。
 *
 * 移植自 intellect-uid/web/src/pages/PersonDetail.tsx：
 * - 更新人员沿用 ETag/If-Match，409 冲突只在表单内提示，不自动重试；
 * - 历史邮箱按后端掩码展示，明文仅经 PersonPIIField 调 PII 接口。
 */

import { TFunction } from 'i18next';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { confirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Routes } from '@/constants/routes';
import {
  api,
  errorMessage,
  isApiError,
  type ExternalIdentity,
  type PasswordResetResult,
  type Person,
  type PersonChange,
  type PersonRelation,
  type RoleAssignment,
  type RoleSummary,
  type Unit,
} from '@/services/uid/api';
import {
  formatDateTime,
  hasPermission,
  maskEmail,
  personTypeLabel,
} from '@/services/uid/format';
import { AppModal } from './components/modal';
import { PageHeader, Panel } from './components/page';
import { PersonPIIField } from './components/person-pii';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  StatusBadge,
} from './components/state';
import { useMe } from './hooks';

// 字段中文名走 i18n：值为 portal.personDetail.field.* 词条 key，缺省回退原始字段名。
const FIELD_LABELS: Record<string, string> = {
  name: 'portal.personDetail.field.name',
  email: 'portal.personDetail.field.email',
  title_code: 'portal.personDetail.field.titleCode',
  status: 'portal.personDetail.field.status',
  person_no: 'portal.personDetail.field.personNo',
  staff_no: 'portal.personDetail.field.staffNo',
  student_no: 'portal.personDetail.field.studentNo',
  account_name: 'portal.personDetail.field.accountName',
  person_type: 'portal.personDetail.field.personType',
  unit_id: 'portal.personDetail.field.unit',
  position_code: 'portal.personDetail.field.position',
  relation_status: 'portal.personDetail.field.relationStatus',
};

function fieldLabel(field: string, t: TFunction): string {
  const key = FIELD_LABELS[field];
  return key ? t(key) : field;
}

// 历史记录中的邮箱继续脱敏，其他字段原样展示。
function fieldValue(field: string, value: string): string {
  if (!value) return '—';
  if (field === 'email' || field.includes('email')) return maskEmail(value);
  return value;
}

type DialogState =
  | { kind: 'edit' }
  | { kind: 'transfer' }
  | { kind: 'roles' }
  | { kind: 'reset' }
  | { kind: 'end'; relation: PersonRelation }
  | { kind: 'status' }
  | { kind: 'claimIdp' }
  | { kind: 'extBind' };

interface EditForm {
  name: string;
  title_code: string;
  email: string;
}

interface TransferForm {
  old_relation: string;
  new_unit_id: string;
  position_code: string;
  end_date: string;
}

interface DetailError {
  message: string;
  status?: number;
}

const NONE_VALUE = 'none';
// 回列表落点：人员管理已并入「机构与人员」TAB（门户 D5 后续）。
const PERSONS_BASE = `${Routes.PortalOrgPeople}?tab=persons`;
const today = () => new Date().toISOString().slice(0, 10);

/** 写操作失败提示：409 冲突需引导重新加载，不自动重试。 */
function writeErrorMessage(error: unknown, t: TFunction): string {
  if (isApiError(error) && error.status === 409) {
    return t('portal.personDetail.conflictError', {
      message: errorMessage(error),
    });
  }
  return errorMessage(error);
}

function InfoItem({
  label,
  children,
  wide = false,
}: {
  label: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className={wide ? 'sm:col-span-2 lg:col-span-3' : undefined}>
      <dt className="text-xs text-text-secondary">{label}</dt>
      <dd className="mt-1 text-sm text-text-primary">{children}</dd>
    </div>
  );
}

export default function PersonDetailPage() {
  const { t } = useTranslation();
  const me = useMe();
  const params = useParams<{ id: string }>();
  const personId = Number(params.id);
  const validId = Number.isInteger(personId) && personId > 0;
  const requestSeq = useRef(0);

  const canRead = hasPermission(me.permissions, 'person:read');
  const canWrite = hasPermission(me.permissions, 'person:write');
  const canWritePII =
    hasPermission(me.permissions, 'person:pii:write') && me.pii.write;
  const isOrgScope = me.scopes.some((scope) => scope.all);
  // 部门级 role:admin 可在人员详情只读查看范围内分配；写操作要求校级。
  const canViewRoles = hasPermission(me.permissions, 'role:admin');
  const canManageRoles = canViewRoles && isOrgScope;
  // U20：外部身份绑定管理（后端 role:admin + 校级范围）。
  const canManageExternal = canViewRoles && isOrgScope;
  const canReadUnits = hasPermission(me.permissions, 'unit:read');
  // 管理员重置成员密码（uid 后端 POST /api/persons/{id}/password-reset；F-UPR-01）。
  // 三条件与后端校验同构：权限点 person:password:reset + 仅 active + 自重置拒绝（S3）。
  const canResetPassword = hasPermission(
    me.permissions,
    'person:password:reset',
  );

  const [person, setPerson] = useState<Person | null>(null);
  const [history, setHistory] = useState<PersonChange[]>([]);
  const [relations, setRelations] = useState<PersonRelation[]>([]);
  const [personEtag, setPersonEtag] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<DetailError | null>(null);

  const [units, setUnits] = useState<Unit[]>([]);
  const [roleRows, setRoleRows] = useState<RoleAssignment[]>([]);
  const [roleOptions, setRoleOptions] = useState<RoleSummary[]>([]);
  const [roleForm, setRoleForm] = useState({
    role_code: '',
    unit_id: '',
    include_descendants: true,
  });
  const [dialog, setDialog] = useState<DialogState | null>(null);
  // 密码重置结果（仅内存）：notify != 'done' 时含一次性展示密码（F-UPR-01）。
  const [resetResult, setResetResult] = useState<PasswordResetResult | null>(
    null,
  );
  const [resetBusy, setResetBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editForm, setEditForm] = useState<EditForm>({
    name: '',
    title_code: '',
    email: '',
  });
  const [transferForm, setTransferForm] = useState<TransferForm>({
    old_relation: '',
    new_unit_id: '',
    position_code: '',
    end_date: today(),
  });
  const [endDate, setEndDate] = useState(today());
  // U20：人员状态 / claim-idp / 外部身份绑定（原先仅 API-only）。
  const [statusTarget, setStatusTarget] = useState<'left' | 'suspended'>(
    'left',
  );
  const [claimForm, setClaimForm] = useState({
    idp_name: '',
    write_cas: false,
    confirm_merge: false,
  });
  const [externalRows, setExternalRows] = useState<ExternalIdentity[]>([]);
  const [extForm, setExtForm] = useState({
    provider: 'intellect',
    external_id: '',
  });

  const load = useCallback(async () => {
    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    if (!canRead) return;
    if (!validId) {
      setPerson(null);
      setHistory([]);
      setRelations([]);
      setRoleRows([]);
      setLoading(false);
      setError({ message: t('portal.personDetail.invalidId') });
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [personResult, historyResult, relationResult] = await Promise.all([
        api.person(personId),
        api.personHistory(personId),
        api.personRelations(personId),
      ]);
      if (requestSeq.current !== seq) return;
      setPerson(personResult.data);
      setPersonEtag(personResult.etag);
      setHistory(historyResult.data);
      setRelations(
        Array.isArray(relationResult.data) ? relationResult.data : [],
      );
      if (canViewRoles) {
        // 分配记录与“可选角色”分开加载：后者失败时仍能展示已有分配。
        try {
          const assignResult = await api.roleAssignments(personId);
          if (requestSeq.current !== seq) return;
          setRoleRows(
            Array.isArray(assignResult.data) ? assignResult.data : [],
          );
        } catch {
          setRoleRows([]);
        }
        if (canManageRoles) {
          try {
            const roleResult = await api.roles();
            if (requestSeq.current !== seq) return;
            setRoleOptions(
              (roleResult.data ?? []).filter(
                (role) => role.status === 'active',
              ),
            );
          } catch {
            // 角色下拉不可用时保留已有分配列表。
            setRoleOptions([]);
          }
        } else {
          setRoleOptions([]);
        }
      } else {
        setRoleRows([]);
      }
      // U20：外部身份绑定（role:admin + 校级；按当前人员过滤）。
      if (canManageExternal) {
        try {
          const extResult = await api.externalIdentities();
          if (requestSeq.current !== seq) return;
          setExternalRows(
            (extResult.data ?? []).filter(
              (item) => item.person_id === personId,
            ),
          );
        } catch {
          setExternalRows([]);
        }
      } else {
        setExternalRows([]);
      }
    } catch (err) {
      if (requestSeq.current !== seq) return;
      setError({
        message: errorMessage(err),
        status: isApiError(err) ? err.status : undefined,
      });
      setPerson(null);
      setHistory([]);
      setRelations([]);
      setRoleRows([]);
    } finally {
      if (requestSeq.current === seq) setLoading(false);
    }
  }, [
    canRead,
    personId,
    validId,
    canViewRoles,
    canManageRoles,
    canManageExternal,
    t,
  ]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadUnits = useCallback(async () => {
    try {
      const result = await api.units({
        include_inactive: 'false',
        page: 1,
        page_size: 500,
      });
      setUnits(
        Array.isArray(result.data)
          ? result.data.filter((unit) => unit.status === 'active')
          : [],
      );
    } catch {
      setUnits([]);
    }
  }, []);

  function closeDialog() {
    if (busy) return;
    setDialog(null);
    setFormError(null);
  }

  async function openRoleDialog() {
    await loadUnits();
    setRoleForm({ role_code: '', unit_id: '', include_descendants: true });
    setFormError(null);
    setDialog({ kind: 'roles' });
  }

  async function submitRole() {
    if (!person) return;
    const role = roleOptions.find((item) => item.code === roleForm.role_code);
    if (!role) {
      setFormError(t('portal.personDetail.roles.selectRole'));
      return;
    }
    if (!role.scope_all && !roleForm.unit_id) {
      setFormError(t('portal.personDetail.roles.unitRequired'));
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      await api.assignRole({
        person_id: person.id,
        role_code: role.code,
        unit_id: role.scope_all ? undefined : Number(roleForm.unit_id),
        include_descendants: role.scope_all
          ? false
          : roleForm.include_descendants,
      });
      setDialog(null);
      await load();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function revokeRole(row: RoleAssignment) {
    if (!person) return;
    const name =
      roleOptions.find((role) => role.code === row.role_code)?.name ??
      row.role_code;
    const ok = await confirmDialog({
      title: t('portal.personDetail.roles.revokeConfirm', {
        name: person.name,
        role: name,
      }),
      okClassName:
        'bg-state-error text-white hover:bg-state-error hover:text-white',
    });
    if (!ok) return;
    setBusy(true);
    setFormError(null);
    try {
      await api.revokeRoleAssignment(person.id, row.role_code, row.unit_id);
      await load();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function openEdit() {
    if (!person) return;
    setEditForm({
      name: person.name,
      title_code: person.title_code ?? '',
      email: '',
    });
    setFormError(null);
    setDialog({ kind: 'edit' });
  }

  async function openTransfer() {
    await loadUnits();
    setTransferForm({
      old_relation: '',
      new_unit_id: '',
      position_code: '',
      end_date: today(),
    });
    setFormError(null);
    setDialog({ kind: 'transfer' });
  }

  function openEnd(relation: PersonRelation) {
    setEndDate(today());
    setFormError(null);
    setDialog({ kind: 'end', relation });
  }

  async function submitEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!person) return;
    const name = editForm.name.trim();
    if (!name) {
      setFormError(t('portal.personDetail.validation.nameRequired'));
      return;
    }
    const body: { name?: string; title_code?: string; email?: string } = {};
    if (name !== person.name) body.name = name;
    const title = editForm.title_code.trim();
    // 职称预填原值：留空即清空（后端允许空 code）。
    if (title !== (person.title_code ?? '')) body.title_code = title;
    if (canWritePII) {
      const email = editForm.email.trim();
      if (email) body.email = email;
    }
    if (Object.keys(body).length === 0) {
      setFormError(t('portal.personDetail.validation.noChanges'));
      return;
    }
    setBusy(true);
    try {
      await api.updatePerson(person.id, body, personEtag ?? undefined);
      closeDialog();
      await load();
    } catch (err) {
      setFormError(writeErrorMessage(err, t));
    } finally {
      setBusy(false);
    }
  }

  function openResetPassword() {
    setResetResult(null);
    setCopied(false);
    setFormError(null);
    setDialog({ kind: 'reset' });
  }

  function closeResetPassword() {
    setDialog(null);
    setResetResult(null);
    setCopied(false);
  }

  // 管理员重置成员密码（F-UPR-01）：免旧密生成一次性初始密码；邮件送达则不在
  // 响应携带，未送达（notify != 'done'）才单次展示。S1（force_change_pending）=
  // 密码已生效但强改标记未落——对话框保持可重试态，重试出新密码并作废旧密码。
  async function submitResetPassword() {
    if (!person) return;
    setResetBusy(true);
    setFormError(null);
    try {
      const result = await api.resetPersonPassword(person.id);
      setResetResult(result.data);
    } catch (err) {
      if (isApiError(err) && err.code === 'force_change_pending') {
        setFormError(t('portal.personDetail.reset.forceChangePending'));
      } else {
        setFormError(writeErrorMessage(err, t));
      }
    } finally {
      setResetBusy(false);
    }
  }

  async function submitTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!person) return;
    if (!transferForm.old_relation && !transferForm.new_unit_id) {
      setFormError(t('portal.personDetail.validation.transferRequired'));
      return;
    }
    setBusy(true);
    try {
      await api.transferPerson(person.id, {
        old_relation: transferForm.old_relation
          ? Number(transferForm.old_relation)
          : undefined,
        new_unit_id: transferForm.new_unit_id
          ? Number(transferForm.new_unit_id)
          : undefined,
        position_code: transferForm.position_code.trim() || undefined,
        end_date: transferForm.end_date || undefined,
      });
      closeDialog();
      await load();
    } catch (err) {
      setFormError(writeErrorMessage(err, t));
    } finally {
      setBusy(false);
    }
  }

  async function submitEnd() {
    if (!person || dialog?.kind !== 'end') return;
    setBusy(true);
    try {
      await api.updatePersonRelation(person.id, dialog.relation.id, {
        status: 'ended',
        end_date: endDate || undefined,
      });
      closeDialog();
      await load();
    } catch (err) {
      setFormError(writeErrorMessage(err, t));
    } finally {
      setBusy(false);
    }
  }

  // U20：人员状态变更（left 离职 / suspended 暂停；API 无恢复 active）。
  function openStatusDialog() {
    if (!person) return;
    setStatusTarget('left');
    setFormError(null);
    setDialog({ kind: 'status' });
  }

  async function submitStatus() {
    if (!person) return;
    setBusy(true);
    setFormError(null);
    try {
      await api.setPersonStatus(person.id, { status: statusTarget });
      closeDialog();
      await load();
    } catch (err) {
      setFormError(writeErrorMessage(err, t));
    } finally {
      setBusy(false);
    }
  }

  // U20：认领 IdP 账号（待开通 + 未绑定 IdP）。
  function openClaimIdpDialog() {
    setClaimForm({ idp_name: '', write_cas: false, confirm_merge: false });
    setFormError(null);
    setDialog({ kind: 'claimIdp' });
  }

  async function submitClaimIdp() {
    if (!person) return;
    const idpName = claimForm.idp_name.trim();
    if (!idpName) {
      setFormError(t('portal.personDetail.claimIdp.nameRequired'));
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      await api.claimPersonIDP(person.id, {
        idp_name: idpName,
        write_cas: claimForm.write_cas,
        confirm_merge: claimForm.confirm_merge,
      });
      closeDialog();
      await load();
    } catch (err) {
      setFormError(writeErrorMessage(err, t));
    } finally {
      setBusy(false);
    }
  }

  // U20：外部身份绑定/解绑（role:admin + 校级）。
  function openExtBindDialog() {
    setExtForm({ provider: 'intellect', external_id: '' });
    setFormError(null);
    setDialog({ kind: 'extBind' });
  }

  async function submitExtBind() {
    if (!person) return;
    const externalId = extForm.external_id.trim();
    if (!externalId) {
      setFormError(
        t('portal.personDetail.externalIdentity.externalIdRequired'),
      );
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      await api.bindExternalIdentity({
        person_id: person.id,
        provider: extForm.provider.trim() || 'intellect',
        external_id: externalId,
      });
      closeDialog();
      await load();
    } catch (err) {
      setFormError(writeErrorMessage(err, t));
    } finally {
      setBusy(false);
    }
  }

  async function unbindExternal(row: ExternalIdentity) {
    if (!person) return;
    const ok = await confirmDialog({
      title: t('portal.personDetail.externalIdentity.unbindConfirm', {
        externalId: row.external_id,
      }),
      okClassName:
        'bg-state-error text-white hover:bg-state-error hover:text-white',
    });
    if (!ok) return;
    setBusy(true);
    setFormError(null);
    try {
      await api.unbindExternalIdentity(row.id);
      await load();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (!canRead) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title={t('portal.personDetail.title')} />
        <ForbiddenState
          message={t('portal.personDetail.forbidden.message')}
          detail={t('portal.personDetail.forbidden.detail')}
        />
      </div>
    );
  }

  const activeRelations = relations.filter(
    (relation) => relation.status === 'active',
  );
  // U20：状态变更（active 可暂停/离职；suspended 可离职）与 claim-idp /
  // 外部身份绑定（后端 role:admin + 校级范围，见 uid SetPersonStatus / claimIDP）。
  const canChangeStatus =
    canWrite &&
    !!person &&
    (person.status === 'active' || person.status === 'suspended');
  const canClaimIdp =
    canViewRoles &&
    isOrgScope &&
    !!person &&
    person.status === 'pending_account' &&
    !person.idp_user_uuid;

  const roleNameByCode = new Map(
    roleOptions.map((role) => [role.code, role.name]),
  );
  const unitNameByID = new Map(units.map((unit) => [unit.id, unit.name]));
  const selectedRole = roleOptions.find(
    (role) => role.code === roleForm.role_code,
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={person?.name ?? t('portal.personDetail.title')}
        description={
          person
            ? `${person.person_no || '—'} · ${personTypeLabel(person.person_type)}`
            : t('portal.personDetail.description')
        }
        actions={
          <>
            <Button asLink variant="ghost" to={PERSONS_BASE}>
              {t('portal.personDetail.backToList')}
            </Button>
            {person ? <StatusBadge status={person.status} /> : null}
            {person && canWrite ? (
              <>
                <Button variant="outline" onClick={openEdit}>
                  {t('common.edit')}
                </Button>
                <Button variant="outline" onClick={() => void openTransfer()}>
                  {t('portal.personDetail.transfer.action')}
                </Button>
              </>
            ) : null}
            {person && canChangeStatus ? (
              <Button variant="outline" onClick={openStatusDialog}>
                {t('portal.personDetail.status.action')}
              </Button>
            ) : null}
            {person && canClaimIdp ? (
              <Button variant="outline" onClick={openClaimIdpDialog}>
                {t('portal.personDetail.claimIdp.action')}
              </Button>
            ) : null}
            {person &&
            canResetPassword &&
            person.status === 'active' &&
            me.person.id !== person.id ? (
              <Button variant="outline" onClick={openResetPassword}>
                {t('portal.personDetail.reset.action')}
              </Button>
            ) : null}
          </>
        }
      />

      {loading ? (
        <LoadingState label={t('portal.personDetail.loading')} />
      ) : null}

      {!loading && error ? (
        error.status === 403 ? (
          <ForbiddenState
            message={t('portal.personDetail.forbidden.thisPerson')}
            detail={error.message}
          />
        ) : (
          <ErrorState message={error.message} onRetry={() => void load()} />
        )
      ) : null}

      {!loading && !error && person ? (
        <>
          <Panel title={t('portal.personDetail.sections.basic')}>
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <InfoItem label={t('portal.personDetail.field.name')}>
                {person.name}
              </InfoItem>
              <InfoItem label={t('portal.personDetail.field.personNo')}>
                <code className="text-xs text-text-secondary">
                  {person.person_no || '—'}
                </code>
              </InfoItem>
              <InfoItem label={t('portal.personDetail.field.personType')}>
                {personTypeLabel(person.person_type)}
              </InfoItem>
              <InfoItem label={t('portal.personDetail.field.status')}>
                <StatusBadge status={person.status} />
              </InfoItem>
              <InfoItem label={t('portal.personDetail.field.staffNo')}>
                {person.staff_no || '—'}
              </InfoItem>
              <InfoItem label={t('portal.personDetail.field.studentNo')}>
                {person.student_no || '—'}
              </InfoItem>
              <InfoItem label={t('portal.personDetail.field.accountName')}>
                {person.account_name || '—'}
              </InfoItem>
              <InfoItem label={t('portal.personDetail.field.titleCode')}>
                {person.title_code || '—'}
              </InfoItem>
              <InfoItem label={t('portal.personDetail.orgUnit')}>
                {person.org_code || '—'}
              </InfoItem>
              <InfoItem label={t('portal.personDetail.idpId')}>
                <code className="text-xs text-text-secondary">
                  {person.idp_unified_id || '—'}
                </code>
              </InfoItem>
              <InfoItem label={t('portal.personDetail.field.email')} wide>
                <PersonPIIField
                  personId={person.id}
                  email={person.email}
                  canRead={me.pii.read}
                />
              </InfoItem>
            </dl>
          </Panel>

          {canManageExternal ? (
            <Panel
              title={t('portal.personDetail.externalIdentity.title')}
              extra={
                <Button variant="outline" size="sm" onClick={openExtBindDialog}>
                  {t('portal.personDetail.externalIdentity.bind')}
                </Button>
              }
            >
              {externalRows.length === 0 ? (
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
                      <TableHead>
                        {t('portal.personDetail.field.status')}
                      </TableHead>
                      <TableHead>{t('common.action')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {externalRows.map((row) => (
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
                            onClick={() => void unbindExternal(row)}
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
          ) : null}

          <Panel
            title={t('portal.personDetail.sections.relations')}
            extra={
              <span className="text-xs text-text-secondary">
                {t('portal.personDetail.relations.activeCount', {
                  count: activeRelations.length,
                })}
              </span>
            }
          >
            {relations.length > 0 ? (
              <Table rootClassName="rounded-none bg-transparent">
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('portal.personDetail.field.unit')}</TableHead>
                    <TableHead>
                      {t('portal.personDetail.field.position')}
                    </TableHead>
                    <TableHead>
                      {t('portal.personDetail.relations.primary')}
                    </TableHead>
                    <TableHead>
                      {t('portal.personDetail.field.status')}
                    </TableHead>
                    <TableHead>
                      {t('portal.personDetail.relations.start')}
                    </TableHead>
                    <TableHead>
                      {t('portal.personDetail.relations.end')}
                    </TableHead>
                    <TableHead>{t('common.action')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {relations.map((relation) => (
                    <TableRow key={relation.id}>
                      <TableCell className="font-medium">
                        {relation.unit_name || '—'}
                        <div className="text-xs text-text-secondary">
                          <code>#{relation.id}</code>
                        </div>
                      </TableCell>
                      <TableCell>{relation.position_code || '—'}</TableCell>
                      <TableCell>
                        {relation.is_primary ? t('common.yes') : t('common.no')}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={relation.status} />
                      </TableCell>
                      <TableCell className="text-text-secondary">
                        {relation.start_date || '—'}
                      </TableCell>
                      <TableCell className="text-text-secondary">
                        {relation.end_date || '—'}
                      </TableCell>
                      <TableCell>
                        {canWrite && relation.status === 'active' ? (
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={() => openEnd(relation)}
                          >
                            {t('portal.personDetail.relations.endAssignment')}
                          </Button>
                        ) : (
                          '—'
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <EmptyState
                title={t('portal.personDetail.relations.emptyTitle')}
                description={t('portal.personDetail.relations.emptyDesc')}
              />
            )}
          </Panel>

          {canViewRoles ? (
            <Panel
              title={t('portal.personDetail.sections.roles')}
              extra={
                canManageRoles ? (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => void openRoleDialog()}
                  >
                    {t('portal.personDetail.roles.addAssignment')}
                  </Button>
                ) : (
                  <span className="text-xs text-text-secondary">
                    {t('portal.personDetail.roles.readonly')}
                  </span>
                )
              }
            >
              {canManageRoles ? null : (
                <p className="mb-3 text-xs text-text-secondary">
                  {t('portal.personDetail.roles.readonlyHint')}
                  {canReadUnits
                    ? ''
                    : t('portal.personDetail.roles.readonlyNoUnitReadHint')}
                </p>
              )}
              {formError && dialog?.kind !== 'roles' ? (
                <p className="mb-3 text-sm text-state-error">{formError}</p>
              ) : null}
              {roleRows.length > 0 ? (
                <Table rootClassName="rounded-none bg-transparent">
                  <TableHeader>
                    <TableRow>
                      <TableHead>
                        {t('portal.personDetail.roles.role')}
                      </TableHead>
                      <TableHead>
                        {t('portal.personDetail.field.unit')}
                      </TableHead>
                      <TableHead>
                        {t('portal.personDetail.roles.scope')}
                      </TableHead>
                      <TableHead>{t('common.action')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {roleRows.map((row) => (
                      <TableRow key={`${row.role_code}-${row.unit_id ?? 0}`}>
                        <TableCell className="font-medium">
                          {roleNameByCode.get(row.role_code) ?? row.role_code}
                          <div className="text-xs text-text-tertiary">
                            <code>{row.role_code}</code>
                          </div>
                        </TableCell>
                        <TableCell>
                          {row.unit_id
                            ? (unitNameByID.get(row.unit_id) ??
                              t('portal.personDetail.unitFallback', {
                                id: row.unit_id,
                              }))
                            : t('portal.personDetail.roles.schoolWide')}
                        </TableCell>
                        <TableCell className="text-text-secondary">
                          {row.unit_id
                            ? row.include_descendants
                              ? t(
                                  'portal.personDetail.roles.includeDescendants',
                                )
                              : t('portal.personDetail.roles.onlyThisUnit')
                            : '—'}
                        </TableCell>
                        <TableCell>
                          {canManageRoles ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-state-error"
                              disabled={busy}
                              onClick={() => void revokeRole(row)}
                            >
                              {t('portal.personDetail.roles.revoke')}
                            </Button>
                          ) : (
                            <span className="text-text-tertiary">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <EmptyState
                  title={t('portal.personDetail.roles.emptyTitle')}
                  description={t('portal.personDetail.roles.emptyDesc')}
                />
              )}
            </Panel>
          ) : null}

          <Panel
            title={t('portal.personDetail.sections.history')}
            extra={
              <span className="text-xs text-text-secondary">
                {t('portal.personDetail.history.recordCount', {
                  count: history.length,
                })}
              </span>
            }
          >
            {history.length > 0 ? (
              <Table rootClassName="rounded-none bg-transparent">
                <TableHeader>
                  <TableRow>
                    <TableHead>
                      {t('portal.personDetail.history.field')}
                    </TableHead>
                    <TableHead>
                      {t('portal.personDetail.history.oldValue')}
                    </TableHead>
                    <TableHead>
                      {t('portal.personDetail.history.newValue')}
                    </TableHead>
                    <TableHead>
                      {t('portal.personDetail.history.actor')}
                    </TableHead>
                    <TableHead>
                      {t('portal.personDetail.history.time')}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.map((change) => (
                    <TableRow key={change.id}>
                      <TableCell className="font-medium">
                        {fieldLabel(change.field, t)}
                      </TableCell>
                      <TableCell className="text-text-secondary">
                        {fieldValue(change.field, change.old_value)}
                      </TableCell>
                      <TableCell>
                        {fieldValue(change.field, change.new_value)}
                      </TableCell>
                      <TableCell>{change.actor || '—'}</TableCell>
                      <TableCell className="text-text-secondary">
                        {formatDateTime(change.created_at)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <EmptyState
                title={t('portal.personDetail.history.emptyTitle')}
                description={t('portal.personDetail.history.emptyDesc')}
              />
            )}
          </Panel>
        </>
      ) : null}

      {dialog?.kind === 'status' && person ? (
        <AppModal
          title={t('portal.personDetail.status.title', { name: person.name })}
          onClose={closeDialog}
          footer={
            <>
              <Button variant="outline" onClick={closeDialog} disabled={busy}>
                {t('common.cancel')}
              </Button>
              <Button
                onClick={() => void submitStatus()}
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
                  checked={statusTarget === 'left'}
                  onChange={() => setStatusTarget('left')}
                />
                {t('portal.personDetail.status.left')}
              </label>
              {person.status === 'active' ? (
                <label className="flex items-center gap-2 text-sm text-text-primary">
                  <input
                    type="radio"
                    name="person-status-target"
                    checked={statusTarget === 'suspended'}
                    onChange={() => setStatusTarget('suspended')}
                  />
                  {t('portal.personDetail.status.suspended')}
                </label>
              ) : null}
            </div>
            {formError ? (
              <p className="text-sm text-state-error">{formError}</p>
            ) : null}
          </div>
        </AppModal>
      ) : null}

      {dialog?.kind === 'claimIdp' && person ? (
        <AppModal
          title={t('portal.personDetail.claimIdp.title', { name: person.name })}
          onClose={closeDialog}
          footer={
            <>
              <Button variant="outline" onClick={closeDialog} disabled={busy}>
                {t('common.cancel')}
              </Button>
              <Button onClick={() => void submitClaimIdp()} disabled={busy}>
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
                value={claimForm.idp_name}
                onChange={(event) =>
                  setClaimForm({ ...claimForm, idp_name: event.target.value })
                }
                placeholder="intellect"
              />
            </label>
            <div className="flex items-center gap-2">
              <Checkbox
                id="claim-write-cas"
                checked={claimForm.write_cas}
                onCheckedChange={(checked) =>
                  setClaimForm({
                    ...claimForm,
                    write_cas: checked === true,
                  })
                }
              />
              <Label htmlFor="claim-write-cas">
                {t('portal.personDetail.claimIdp.writeCas')}
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="claim-confirm-merge"
                checked={claimForm.confirm_merge}
                onCheckedChange={(checked) =>
                  setClaimForm({
                    ...claimForm,
                    confirm_merge: checked === true,
                  })
                }
              />
              <Label htmlFor="claim-confirm-merge">
                {t('portal.personDetail.claimIdp.confirmMerge')}
              </Label>
            </div>
            {formError ? (
              <p className="text-sm text-state-error">{formError}</p>
            ) : null}
          </div>
        </AppModal>
      ) : null}

      {dialog?.kind === 'extBind' && person ? (
        <AppModal
          title={t('portal.personDetail.externalIdentity.bindTitle')}
          onClose={closeDialog}
          footer={
            <>
              <Button variant="outline" onClick={closeDialog} disabled={busy}>
                {t('common.cancel')}
              </Button>
              <Button onClick={() => void submitExtBind()} disabled={busy}>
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
                value={extForm.provider}
                onChange={(event) =>
                  setExtForm({ ...extForm, provider: event.target.value })
                }
                placeholder="intellect"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-text-secondary">
                {t('portal.personDetail.externalIdentity.externalId')}
              </span>
              <Input
                value={extForm.external_id}
                onChange={(event) =>
                  setExtForm({ ...extForm, external_id: event.target.value })
                }
              />
            </label>
            {formError ? (
              <p className="text-sm text-state-error">{formError}</p>
            ) : null}
          </div>
        </AppModal>
      ) : null}

      {dialog?.kind === 'edit' ? (
        <AppModal
          title={t('portal.personDetail.edit.title')}
          onClose={closeDialog}
          footer={
            <>
              <Button variant="outline" onClick={closeDialog} disabled={busy}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" form="person-edit-form" disabled={busy}>
                {busy
                  ? t('portal.personDetail.state.saving')
                  : t('common.save')}
              </Button>
            </>
          }
        >
          <form
            id="person-edit-form"
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={(event) => void submitEdit(event)}
          >
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-text-secondary">
                {t('portal.personDetail.field.name')} *
              </span>
              <Input
                value={editForm.name}
                onChange={(event) =>
                  setEditForm({ ...editForm, name: event.target.value })
                }
                required
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-text-secondary">
                {t('portal.personDetail.edit.titleCodeLabel')}
              </span>
              <Input
                value={editForm.title_code}
                onChange={(event) =>
                  setEditForm({ ...editForm, title_code: event.target.value })
                }
                placeholder={t('portal.personDetail.edit.titleCodePlaceholder')}
              />
            </label>
            {canWritePII ? (
              <label className="flex flex-col gap-1.5 sm:col-span-2">
                <span className="text-xs font-medium text-text-secondary">
                  {t('portal.personDetail.edit.newEmailLabel')}
                </span>
                <Input
                  type="email"
                  value={editForm.email}
                  onChange={(event) =>
                    setEditForm({ ...editForm, email: event.target.value })
                  }
                  placeholder={t('portal.personDetail.edit.emailPlaceholder')}
                />
              </label>
            ) : null}
            <p className="text-xs text-text-secondary sm:col-span-2">
              {t('portal.personDetail.edit.etagHint')}
            </p>
            {formError ? (
              <p
                role="alert"
                className="text-sm text-state-error sm:col-span-2"
              >
                {formError}
              </p>
            ) : null}
          </form>
        </AppModal>
      ) : null}

      {dialog?.kind === 'transfer' ? (
        <AppModal
          title={t('portal.personDetail.transfer.title', {
            name: person?.name ?? '',
          })}
          onClose={closeDialog}
          footer={
            <>
              <Button variant="outline" onClick={closeDialog} disabled={busy}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" form="person-transfer-form" disabled={busy}>
                {busy
                  ? t('portal.personDetail.state.submitting')
                  : t('portal.personDetail.transfer.confirm')}
              </Button>
            </>
          }
        >
          <form
            id="person-transfer-form"
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={(event) => void submitTransfer(event)}
          >
            <label className="flex flex-col gap-1.5 sm:col-span-2">
              <span className="text-xs font-medium text-text-secondary">
                {t('portal.personDetail.transfer.endOldRelation')}
              </span>
              <Select
                value={transferForm.old_relation || NONE_VALUE}
                onValueChange={(value) =>
                  setTransferForm({
                    ...transferForm,
                    old_relation: value === NONE_VALUE ? '' : value,
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_VALUE}>
                    {t('portal.personDetail.transfer.noEndOption')}
                  </SelectItem>
                  {activeRelations.map((relation) => (
                    <SelectItem key={relation.id} value={String(relation.id)}>
                      {t('portal.personDetail.transfer.relationOption', {
                        unit:
                          relation.unit_name ||
                          t('portal.personDetail.unitFallback', {
                            id: relation.unit_id,
                          }),
                        id: relation.id,
                      })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-text-secondary">
                {t('portal.personDetail.transfer.targetUnit')}
              </span>
              <Select
                value={transferForm.new_unit_id || NONE_VALUE}
                onValueChange={(value) =>
                  setTransferForm({
                    ...transferForm,
                    new_unit_id: value === NONE_VALUE ? '' : value,
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_VALUE}>
                    {t('portal.personDetail.transfer.noAddOption')}
                  </SelectItem>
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
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-text-secondary">
                {t('portal.personDetail.transfer.positionLabel')}
              </span>
              <Input
                value={transferForm.position_code}
                onChange={(event) =>
                  setTransferForm({
                    ...transferForm,
                    position_code: event.target.value,
                  })
                }
                placeholder={t(
                  'portal.personDetail.transfer.positionPlaceholder',
                )}
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-text-secondary">
                {t('portal.personDetail.transfer.oldEndDate')}
              </span>
              <Input
                type="date"
                value={transferForm.end_date}
                onChange={(event) =>
                  setTransferForm({
                    ...transferForm,
                    end_date: event.target.value,
                  })
                }
              />
            </label>
            {!isOrgScope ? (
              <p className="text-xs text-text-secondary sm:col-span-2">
                {t('portal.personDetail.transfer.scopeHint')}
              </p>
            ) : null}
            {formError ? (
              <p
                role="alert"
                className="text-sm text-state-error sm:col-span-2"
              >
                {formError}
              </p>
            ) : null}
          </form>
        </AppModal>
      ) : null}

      {dialog?.kind === 'reset' && person ? (
        <AppModal
          title={t('portal.personDetail.reset.title', { name: person.name })}
          onClose={closeResetPassword}
          footer={
            resetResult ? (
              <Button variant="outline" onClick={closeResetPassword}>
                {t('portal.personDetail.reset.close')}
              </Button>
            ) : (
              <>
                <Button
                  variant="outline"
                  onClick={closeResetPassword}
                  disabled={resetBusy}
                >
                  {t('portal.personDetail.reset.cancel')}
                </Button>
                <Button
                  onClick={() => void submitResetPassword()}
                  disabled={resetBusy}
                  className="bg-state-error text-white hover:bg-state-error hover:text-white"
                >
                  {resetBusy
                    ? t('portal.personDetail.reset.busy')
                    : t('portal.personDetail.reset.confirm')}
                </Button>
              </>
            )
          }
        >
          {resetResult ? (
            <div className="space-y-3">
              {resetResult.notify === 'done' ? (
                <p className="text-sm text-text-primary">
                  {t('portal.personDetail.reset.mailDone', {
                    email:
                      resetResult.email_masked ??
                      t('portal.personDetail.reset.mailBox'),
                  })}
                </p>
              ) : (
                <div className="space-y-2">
                  <p className="text-sm text-state-error">
                    {t('portal.personDetail.reset.mailSkipped', {
                      reason:
                        resetResult.notify_detail ??
                        resetResult.notify ??
                        'failed',
                    })}
                  </p>
                  <p className="text-xs text-text-secondary">
                    {t('portal.personDetail.reset.oneTimeWarning')}
                  </p>
                  <div className="flex items-center gap-2">
                    <code className="rounded bg-bg-secondary px-3 py-1.5 font-mono text-base tracking-wide">
                      {resetResult.password}
                    </code>
                    <Button
                      variant="outline"
                      onClick={() => {
                        void navigator.clipboard
                          ?.writeText(resetResult.password ?? '')
                          .then(() => {
                            setCopied(true);
                            window.setTimeout(() => setCopied(false), 2000);
                          })
                          .catch(() => undefined);
                      }}
                    >
                      {copied
                        ? t('portal.personDetail.reset.copied')
                        : t('portal.personDetail.reset.copy')}
                    </Button>
                  </div>
                </div>
              )}
              {resetResult.notify_detail && resetResult.notify === 'done' ? (
                <p className="text-xs text-text-secondary">
                  {resetResult.notify_detail}
                </p>
              ) : null}
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-text-primary">
                {t('portal.personDetail.reset.confirmWarning', {
                  name: person.name,
                })}
              </p>
              <p className="text-xs text-text-secondary">
                {t('portal.personDetail.reset.deliveryNote')}
              </p>
              {formError ? (
                <p role="alert" className="text-sm text-state-error">
                  {formError}
                </p>
              ) : null}
            </div>
          )}
        </AppModal>
      ) : null}

      {dialog?.kind === 'end' ? (
        <AppModal
          title={t('portal.personDetail.end.title', {
            unit:
              dialog.relation.unit_name ||
              t('portal.personDetail.unitFallback', {
                id: dialog.relation.unit_id,
              }),
          })}
          onClose={closeDialog}
          footer={
            <>
              <Button variant="outline" onClick={closeDialog} disabled={busy}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="destructive"
                onClick={() => void submitEnd()}
                disabled={busy}
              >
                {busy
                  ? t('portal.personDetail.state.processing')
                  : t('portal.personDetail.end.confirm')}
              </Button>
            </>
          }
        >
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-text-secondary">
              {t('portal.personDetail.end.endDate')}
            </span>
            <Input
              type="date"
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
            />
          </label>
          <p className="mt-3 text-xs text-state-warning">
            {t('portal.personDetail.end.warning')}
          </p>
          {formError ? (
            <p role="alert" className="mt-2 text-sm text-state-error">
              {formError}
            </p>
          ) : null}
        </AppModal>
      ) : null}

      {dialog?.kind === 'roles' ? (
        <AppModal
          title={t('portal.personDetail.roles.addTitle', {
            name: person?.name ?? '',
          })}
          className="sm:max-w-lg"
          onClose={closeDialog}
          footer={
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={closeDialog}
                disabled={busy}
              >
                {t('common.cancel')}
              </Button>
              <Button
                size="sm"
                loading={busy}
                onClick={() => void submitRole()}
              >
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
                value={roleForm.role_code}
                onValueChange={(value) =>
                  setRoleForm({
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
                  value={roleForm.unit_id}
                  onValueChange={(value) =>
                    setRoleForm({ ...roleForm, unit_id: value })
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
                  checked={roleForm.include_descendants}
                  onCheckedChange={(checked) =>
                    setRoleForm({
                      ...roleForm,
                      include_descendants: checked === true,
                    })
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
            {formError ? (
              <p role="alert" className="text-sm text-state-error">
                {formError}
              </p>
            ) : null}
          </div>
        </AppModal>
      ) : null}
    </div>
  );
}
