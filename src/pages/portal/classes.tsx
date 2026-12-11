import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  api,
  errorMessage,
  isApiError,
  type ClassUnit,
  type Person,
  type Unit,
} from '@/services/uid/api';
import { hasPermission } from '@/services/uid/format';
import { AppModal } from './components/modal';
import { Field, PageHeader, Panel } from './components/page';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
  StatusBadge,
} from './components/state';
import { useMe } from './hooks';

const PAGE_SIZE = 20;
const OPTION_LIMIT = 300;

const SELECT_CLASS =
  'h-8 w-full rounded-md border-0.5 border-border-button bg-bg-input px-2 text-sm text-text-primary outline-hidden transition-colors focus-visible:ring-1 focus-visible:ring-accent-primary disabled:cursor-not-allowed disabled:opacity-50';

// 筛选选项文案走 i18n：labelKey 为 portal.classes.* 词条 key，渲染时翻译。
const CLASS_STATUSES = [
  { value: 'all', labelKey: 'portal.classes.statusOption.all' },
  { value: 'active', labelKey: 'portal.classes.statusOption.active' },
  { value: 'disabled', labelKey: 'portal.classes.statusOption.disabled' },
];

interface FormState {
  class_code: string;
  name: string;
  grade_year: string;
  unit_id: string;
  head_teacher_person_id: string;
  status: string;
}

const EMPTY_FORM: FormState = {
  class_code: '',
  name: '',
  grade_year: '',
  unit_id: '',
  head_teacher_person_id: '',
  status: 'active',
};

export default function ClassesPage() {
  const { t } = useTranslation();
  const me = useMe();
  const canRead = hasPermission(me.permissions, 'class:read');
  const canWrite = hasPermission(me.permissions, 'class:write');
  const isOrgScope = me.scopes.some((scope) => scope.all);

  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [gradeYear, setGradeYear] = useState('');
  const [page, setPage] = useState(1);
  const [classes, setClasses] = useState<ClassUnit[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [units, setUnits] = useState<Unit[]>([]);
  const [staff, setStaff] = useState<Person[]>([]);

  const [createForm, setCreateForm] = useState<FormState>(EMPTY_FORM);
  const [editing, setEditing] = useState<ClassUnit | null>(null);
  const [editForm, setEditForm] = useState<FormState>(EMPTY_FORM);
  const [editEtag, setEditEtag] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'create' | 'edit' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!canRead) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await api.classes({
        q: q || undefined,
        status: status === 'all' ? undefined : status,
        grade_year: gradeYear ? Number(gradeYear) : undefined,
        page,
        page_size: PAGE_SIZE,
      });
      setClasses(Array.isArray(result.data) ? result.data : []);
      setTotal(result.total);
    } catch (err) {
      setError(errorMessage(err));
      setClasses([]);
      setTotal(null);
    } finally {
      setLoading(false);
    }
  }, [canRead, gradeYear, page, q, status]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!canRead) return;
    api
      .units({ include_inactive: 'false', page: 1, page_size: 500 })
      .then((result) =>
        setUnits(
          Array.isArray(result.data)
            ? result.data.filter((unit) => unit.status === 'active')
            : [],
        ),
      )
      .catch(() => setUnits([]));
    api
      .persons({
        page: 1,
        page_size: OPTION_LIMIT,
        status: 'active',
        type: 'STAFF',
      })
      .then((result) => setStaff(Array.isArray(result.data) ? result.data : []))
      .catch(() => setStaff([]));
  }, [canRead]);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setQ(qInput.trim());
  }

  function openCreate() {
    setCreateForm(EMPTY_FORM);
    setFormError(null);
    setDialog('create');
  }

  async function openEdit(item: ClassUnit) {
    setEditing(item);
    setFormError(null);
    setEditEtag(null);
    setDialog('edit');
    setBusy(true);
    try {
      const result = await api.class(item.id);
      setEditForm({
        class_code: result.data.class_code,
        name: result.data.name,
        grade_year: result.data.grade_year
          ? String(result.data.grade_year)
          : '',
        unit_id: result.data.unit_id ? String(result.data.unit_id) : '',
        head_teacher_person_id: result.data.head_teacher_person_id
          ? String(result.data.head_teacher_person_id)
          : '',
        status: result.data.status || 'active',
      });
      setEditEtag(result.etag);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function closeDialog() {
    if (busy) return;
    setDialog(null);
    setEditing(null);
    setEditEtag(null);
    setFormError(null);
  }

  async function submitCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const code = createForm.class_code.trim();
    const name = createForm.name.trim();
    if (!code || !name) {
      setFormError(t('portal.classes.validation.codeNameRequired'));
      return;
    }
    if (!createForm.unit_id && !isOrgScope) {
      setFormError(t('portal.classes.validation.unitRequired'));
      return;
    }
    setBusy(true);
    try {
      await api.createClass({
        class_code: code,
        name,
        grade_year: createForm.grade_year
          ? Number(createForm.grade_year)
          : undefined,
        unit_id: createForm.unit_id ? Number(createForm.unit_id) : undefined,
        head_teacher_person_id: createForm.head_teacher_person_id
          ? Number(createForm.head_teacher_person_id)
          : undefined,
        status: createForm.status,
      });
      closeDialog();
      await load();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function submitEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    setFormError(null);
    const name = editForm.name.trim();
    if (!name) {
      setFormError(t('portal.classes.validation.nameRequired'));
      return;
    }
    setBusy(true);
    try {
      // ETag 原样透传；版本冲突由后端返回 409，不自动重试。
      await api.updateClass(
        editing.id,
        {
          name,
          // 编辑框预填原值；留空即视为清空，显式传 0 才能生效（后端指针字段语义）。
          grade_year: editForm.grade_year ? Number(editForm.grade_year) : 0,
          unit_id: editForm.unit_id ? Number(editForm.unit_id) : 0,
          head_teacher_person_id: editForm.head_teacher_person_id
            ? Number(editForm.head_teacher_person_id)
            : 0,
          status: editForm.status,
        },
        editEtag ?? undefined,
      );
      closeDialog();
      await load();
    } catch (err) {
      if (isApiError(err) && err.status === 409) {
        setFormError(t('portal.classes.conflictMessage'));
      } else {
        setFormError(errorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  }

  if (!canRead) {
    return (
      <ForbiddenState
        message={t('portal.classes.forbidden.message')}
        detail={t('portal.classes.forbidden.detail')}
      />
    );
  }

  const hasMore =
    total !== null ? page * PAGE_SIZE < total : classes.length >= PAGE_SIZE;
  const unitName = (id?: number) =>
    units.find((unit) => unit.id === id)?.name || (id ? `#${id}` : '—');
  const teacherName = (id?: number) =>
    staff.find((person) => person.id === id)?.name || (id ? `#${id}` : '—');

  function formFields(
    form: FormState,
    setForm: (next: FormState) => void,
    isEdit: boolean,
  ): ReactNode {
    return (
      <>
        <Field label={`${t('portal.classes.field.code')} *`}>
          <Input
            value={form.class_code}
            onChange={(event) =>
              setForm({ ...form, class_code: event.target.value })
            }
            disabled={isEdit}
            required={!isEdit}
          />
        </Field>
        <Field label={`${t('portal.classes.field.name')} *`}>
          <Input
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
            required
          />
        </Field>
        <Field label={t('portal.classes.grade')}>
          <Input
            type="number"
            min={1}
            value={form.grade_year}
            onChange={(event) =>
              setForm({ ...form, grade_year: event.target.value })
            }
            placeholder={t('portal.classes.gradePlaceholder')}
          />
        </Field>
        <Field
          label={`${t('portal.classes.field.department')} ${isOrgScope ? '' : '*'}`}
        >
          <select
            className={SELECT_CLASS}
            value={form.unit_id}
            onChange={(event) =>
              setForm({ ...form, unit_id: event.target.value })
            }
          >
            <option value="">{t('portal.classes.field.unassigned')}</option>
            {units.map((unit) => (
              <option key={unit.id} value={unit.id}>
                {t('portal.classes.unitOption', {
                  name: unit.name,
                  code: unit.unit_code,
                })}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('portal.classes.field.headTeacher')}>
          <select
            className={SELECT_CLASS}
            value={form.head_teacher_person_id}
            onChange={(event) =>
              setForm({ ...form, head_teacher_person_id: event.target.value })
            }
          >
            <option value="">{t('portal.classes.field.unassigned')}</option>
            {staff.map((person) => (
              <option key={person.id} value={person.id}>
                {t('portal.classes.teacherOption', {
                  name: person.name,
                  no: person.person_no,
                })}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('portal.classes.status')}>
          <select
            className={SELECT_CLASS}
            value={form.status}
            onChange={(event) =>
              setForm({ ...form, status: event.target.value })
            }
          >
            <option value="active">
              {t('portal.classes.statusOption.active')}
            </option>
            <option value="disabled">
              {t('portal.classes.statusOption.disabled')}
            </option>
          </select>
        </Field>
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('portal.nav.classes')}
        description={t('portal.classes.description')}
        actions={
          canWrite ? (
            <Button size="sm" onClick={openCreate}>
              {t('portal.classes.create')}
            </Button>
          ) : null
        }
      />

      <form
        className="flex flex-wrap items-end gap-3 rounded-lg border border-border-button bg-bg-card p-3"
        onSubmit={handleSearch}
      >
        <Field label={t('common.search')} className="min-w-48 flex-1">
          <Input
            type="search"
            value={qInput}
            onChange={(event) => setQInput(event.target.value)}
            placeholder={t('portal.classes.searchPlaceholder')}
          />
        </Field>
        <Field label={t('portal.classes.status')} className="w-36">
          <select
            className={SELECT_CLASS}
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            {CLASS_STATUSES.map((option) => (
              <option key={option.value} value={option.value}>
                {t(option.labelKey)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('portal.classes.grade')} className="w-32">
          <Input
            type="number"
            min={1}
            value={gradeYear}
            onChange={(event) => {
              setGradeYear(event.target.value);
              setPage(1);
            }}
            placeholder={t('portal.classes.gradePlaceholder')}
          />
        </Field>
        <Button type="submit" size="sm">
          {t('portal.classes.searchSubmit')}
        </Button>
      </form>

      {loading ? <LoadingState label={t('portal.classes.loading')} /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : null}

      {!loading && !error ? (
        <Panel className="overflow-hidden" bodyClassName="p-0">
          {classes.length > 0 ? (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('portal.classes.header.name')}</TableHead>
                    <TableHead>{t('portal.classes.header.code')}</TableHead>
                    <TableHead>{t('portal.classes.grade')}</TableHead>
                    <TableHead>
                      {t('portal.classes.header.department')}
                    </TableHead>
                    <TableHead>
                      {t('portal.classes.header.headTeacher')}
                    </TableHead>
                    <TableHead>{t('portal.classes.status')}</TableHead>
                    <TableHead>{t('common.action')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {classes.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="font-medium">{item.name}</TableCell>
                      <TableCell>
                        <code className="rounded-md bg-bg-secondary px-1 text-xs text-text-secondary">
                          {item.class_code}
                        </code>
                      </TableCell>
                      <TableCell>{item.grade_year || '—'}</TableCell>
                      <TableCell>{unitName(item.unit_id)}</TableCell>
                      <TableCell>
                        {teacherName(item.head_teacher_person_id)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={item.status} />
                      </TableCell>
                      <TableCell>
                        {canWrite ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => void openEdit(item)}
                          >
                            {t('common.edit')}
                          </Button>
                        ) : (
                          <span className="text-text-secondary">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border-button px-4 py-3">
                <span className="text-xs text-text-secondary">
                  {t('portal.classes.pageInfo', {
                    page,
                    total: total === null ? '—' : total,
                  })}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setPage((current) => Math.max(1, current - 1))
                    }
                    disabled={page <= 1 || loading}
                  >
                    {t('common.previousPage')}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage((current) => current + 1)}
                    disabled={!hasMore || loading}
                  >
                    {t('common.nextPage')}
                  </Button>
                </div>
              </div>
            </>
          ) : (
            <div className="p-4">
              <EmptyState
                title={t('portal.classes.emptyTitle')}
                description={t('portal.classes.emptyHint')}
              />
            </div>
          )}
        </Panel>
      ) : null}

      {dialog === 'create' ? (
        <AppModal
          title={t('portal.classes.create')}
          className="sm:max-w-xl"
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
                type="submit"
                form="class-create-form"
                size="sm"
                loading={busy}
              >
                {busy ? t('portal.classes.state.creating') : t('common.create')}
              </Button>
            </>
          }
        >
          <form
            id="class-create-form"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2"
            onSubmit={(event) => void submitCreate(event)}
          >
            {formFields(createForm, setCreateForm, false)}
            {formError ? (
              <p className="text-sm text-state-error sm:col-span-2">
                {formError}
              </p>
            ) : null}
          </form>
        </AppModal>
      ) : null}

      {dialog === 'edit' && editing ? (
        <AppModal
          title={t('portal.classes.editTitle', { name: editing.name })}
          className="sm:max-w-xl"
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
                type="submit"
                form="class-edit-form"
                size="sm"
                loading={busy}
              >
                {busy ? t('portal.classes.state.saving') : t('common.save')}
              </Button>
            </>
          }
        >
          <form
            id="class-edit-form"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2"
            onSubmit={(event) => void submitEdit(event)}
          >
            {formFields(editForm, setEditForm, true)}
            {formError ? (
              <p className="text-sm text-state-error sm:col-span-2">
                {formError}
              </p>
            ) : null}
          </form>
        </AppModal>
      ) : null}
    </div>
  );
}
