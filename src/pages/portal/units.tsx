import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  api,
  errorMessage,
  isApiError,
  type Unit,
  type UnitImpact,
} from '@/services/uid/api';
import { formatCount, hasPermission } from '@/services/uid/format';
import { AppModal } from './components/modal';
import { Field, PageHeader, Panel } from './components/page';
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
} from './components/state';
import { buildTree, UnitTree } from './components/unit-tree';
import { useMe } from './hooks';

// 组织树需要完整层级，单次取上限内的数据；超过时在页头提示。
const UNIT_PAGE_SIZE = 500;

// Radix Select 不允许空字符串作为选项值，用哨兵表示“不变更上级”。
const KEEP_PARENT = '__keep_parent__';

const CATEGORY_OPTIONS = [
  { value: 'SCHOOL', labelKey: 'portal.units.categorySchool' },
  { value: 'COLLEGE', labelKey: 'portal.units.categoryCollege' },
  { value: 'DEPT', labelKey: 'portal.units.categoryDept' },
  { value: 'TEACH', labelKey: 'portal.units.categoryTeach' },
];

type DialogKind = 'create' | 'edit' | 'disable' | 'merge' | 'dissolve';

interface DialogState {
  kind: DialogKind;
  unit: Unit | null;
}

interface CreateForm {
  parent_id: string;
  unit_code: string;
  name: string;
  short_name: string;
  category_code: string;
  idp_projection: boolean;
}

interface EditForm {
  name: string;
  short_name: string;
  parent_id: string;
  idp_projection: boolean;
}

interface LoadError {
  message: string;
  status?: number;
}

const EMPTY_CREATE: CreateForm = {
  parent_id: '',
  unit_code: '',
  name: '',
  short_name: '',
  category_code: 'DEPT',
  idp_projection: false,
};

export default function UnitsPage() {
  const { t } = useTranslation();
  const me = useMe();
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [includeInactive, setIncludeInactive] = useState(false);
  const [units, setUnits] = useState<Unit[]>([]);
  const [tree, setTree] = useState<ReturnType<typeof buildTree>>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<LoadError | null>(null);

  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [impact, setImpact] = useState<UnitImpact | null>(null);
  const [impactLoading, setImpactLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [createForm, setCreateForm] = useState<CreateForm>(EMPTY_CREATE);
  const [editForm, setEditForm] = useState<EditForm>({
    name: '',
    short_name: '',
    parent_id: '',
    idp_projection: false,
  });
  const [editEtag, setEditEtag] = useState<string | null>(null);
  const [mergeTarget, setMergeTarget] = useState('');

  // 仅校级范围可见“显示停用”开关与“学校根”父级选项（后端也会按范围二次校验）。
  const isOrgScope = me.scopes.some((scope) => scope.all);
  const canRead = hasPermission(me.permissions, 'unit:read');
  const canWrite = canRead && hasPermission(me.permissions, 'unit:write');

  // 快速切换筛选时，过期响应不得覆盖新数据（评审 R-race）
  const loadSeqRef = useRef(0);
  const load = useCallback(async () => {
    if (!canRead) return;
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const result = await api.units({
        include_inactive: includeInactive ? 'true' : 'false',
        q: q || undefined,
        page: 1,
        page_size: UNIT_PAGE_SIZE,
      });
      if (seq !== loadSeqRef.current) return;
      const list = Array.isArray(result.data) ? result.data : [];
      setUnits(list);
      const nextTree = buildTree(list);
      setTree(nextTree);
      setTotal(result.total);
      setExpanded(new Set(nextTree.map((node) => node.id)));
    } catch (err) {
      if (seq !== loadSeqRef.current) return;
      setError({
        message: errorMessage(err),
        status: isApiError(err) ? err.status : undefined,
      });
      setUnits([]);
      setTree([]);
      setTotal(null);
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  }, [canRead, includeInactive, q]);

  useEffect(() => {
    void load();
  }, [load]);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = qInput.trim();
    if (next === q) {
      void load();
      return;
    }
    setQ(next);
  }

  const toggle = useCallback((id: number) => {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  function closeDialog() {
    if (busy) return;
    setDialog(null);
    setImpact(null);
    setImpactLoading(false);
    setFormError(null);
    setMergeTarget('');
  }

  function openCreate() {
    setCreateForm(EMPTY_CREATE);
    setFormError(null);
    setDialog({ kind: 'create', unit: null });
  }

  async function openEdit(unit: Unit) {
    setDialog({ kind: 'edit', unit });
    setFormError(null);
    setBusy(true);
    try {
      const result = await api.unit(unit.id);
      setEditForm({
        name: result.data.name,
        short_name: result.data.short_name ?? '',
        parent_id: result.data.parent_id ? String(result.data.parent_id) : '',
        idp_projection: result.data.idp_projection,
      });
      setEditEtag(result.etag);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function openLifecycle(
    kind: 'disable' | 'merge' | 'dissolve',
    unit: Unit,
  ) {
    setDialog({ kind, unit });
    setFormError(null);
    setImpact(null);
    setMergeTarget('');
    setImpactLoading(true);
    try {
      const result = await api.unitImpact(unit.id);
      setImpact(result.data);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setImpactLoading(false);
    }
  }

  async function submitCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const name = createForm.name.trim();
    const code = createForm.unit_code.trim();
    if (!name || !code) {
      setFormError(t('portal.units.nameAndCodeRequired'));
      return;
    }
    setBusy(true);
    try {
      await api.createUnit({
        parent_id: createForm.parent_id
          ? Number(createForm.parent_id)
          : undefined,
        unit_code: code,
        name,
        short_name: createForm.short_name.trim() || undefined,
        category_code: createForm.category_code,
        idp_projection: createForm.idp_projection,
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
    if (!dialog?.unit) return;
    setFormError(null);
    const name = editForm.name.trim();
    if (!name) {
      setFormError(t('portal.units.nameRequired'));
      return;
    }
    setBusy(true);
    try {
      // 透传编辑前 GET 拿到的 ETag 作为 If-Match，由后端做并发校验。
      await api.updateUnit(
        dialog.unit.id,
        {
          name,
          short_name: editForm.short_name.trim(),
          idp_projection: editForm.idp_projection,
          parent_id:
            editForm.parent_id === '' ? undefined : Number(editForm.parent_id),
        },
        editEtag ?? undefined,
      );
      closeDialog();
      await load();
    } catch (err) {
      // 409 表示数据已被他人修改；只在对话框内提示，不做自动重试。
      setFormError(
        isApiError(err) && err.status === 409
          ? t('portal.units.conflict409')
          : errorMessage(err),
      );
    } finally {
      setBusy(false);
    }
  }

  async function submitLifecycle() {
    if (!dialog?.unit) return;
    setFormError(null);
    if (dialog.kind === 'merge' && !mergeTarget) {
      setFormError(t('portal.units.mergeTargetRequired'));
      return;
    }
    setBusy(true);
    try {
      if (dialog.kind === 'disable') {
        await api.disableUnit(dialog.unit.id);
      } else if (dialog.kind === 'dissolve') {
        await api.dissolveUnit(dialog.unit.id);
      } else if (dialog.kind === 'merge') {
        await api.mergeUnit(dialog.unit.id, Number(mergeTarget));
      }
      closeDialog();
      await load();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  // 撤并目标：同组织、启用、非自身且不在自身子树内。
  const mergeTargets = units.filter((unit) => {
    if (!dialog?.unit) return false;
    if (unit.status !== 'active' || unit.id === dialog.unit.id) return false;
    return !unit.path.startsWith(`${dialog.unit.path}/`);
  });

  const activeUnits = units.filter((unit) => unit.status === 'active');

  if (!canRead) {
    return (
      <ForbiddenState
        message={t('portal.units.forbiddenMessage')}
        detail={t('portal.units.forbiddenDetail')}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('portal.nav.units')}
        description={
          total !== null
            ? total > units.length
              ? t('portal.units.headerTotalPaged', {
                  total,
                  shown: units.length,
                })
              : t('portal.units.headerTotal', { total })
            : t('portal.units.headerLoaded', { count: units.length })
        }
        actions={
          canWrite ? (
            <Button size="sm" onClick={openCreate}>
              {t('portal.units.createUnit')}
            </Button>
          ) : null
        }
      />

      <form className="flex flex-wrap items-end gap-2" onSubmit={handleSearch}>
        <Field label={t('common.search')} className="min-w-[16rem] flex-1">
          <Input
            type="search"
            value={qInput}
            onChange={(event) => setQInput(event.target.value)}
            placeholder={t('portal.units.searchPlaceholder')}
          />
        </Field>
        <Button type="submit" size="sm">
          {t('common.search')}
        </Button>
        {isOrgScope ? (
          <div className="flex h-8 items-center gap-2">
            <Switch
              id="units-include-inactive"
              checked={includeInactive}
              onCheckedChange={(checked) =>
                setIncludeInactive(checked === true)
              }
            />
            <label
              htmlFor="units-include-inactive"
              className="text-sm text-text-secondary"
            >
              {t('portal.units.includeInactive')}
            </label>
          </div>
        ) : null}
      </form>

      {loading ? <LoadingState label={t('portal.units.loadingTree')} /> : null}
      {!loading && error ? (
        error.status === 403 ? (
          <ForbiddenState
            message={t('portal.units.forbiddenMessage')}
            detail={error.message}
          />
        ) : (
          <ErrorState message={error.message} onRetry={() => void load()} />
        )
      ) : null}

      {!loading && !error ? (
        <Panel>
          {tree.length > 0 ? (
            <UnitTree
              nodes={tree}
              expanded={expanded}
              onToggle={toggle}
              actions={
                canWrite
                  ? (node) => (
                      <>
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => void openEdit(node)}
                        >
                          {t('common.edit')}
                        </Button>
                        {node.status === 'active' ? (
                          <>
                            <Button
                              variant="ghost"
                              size="xs"
                              onClick={() =>
                                void openLifecycle('disable', node)
                              }
                            >
                              {t('portal.units.disable')}
                            </Button>
                            <Button
                              variant="ghost"
                              size="xs"
                              onClick={() => void openLifecycle('merge', node)}
                            >
                              {t('portal.units.merge')}
                            </Button>
                            <Button
                              variant="ghost"
                              size="xs"
                              className="text-state-error hover:text-state-error"
                              onClick={() =>
                                void openLifecycle('dissolve', node)
                              }
                            >
                              {t('portal.units.dissolve')}
                            </Button>
                          </>
                        ) : null}
                      </>
                    )
                  : undefined
              }
            />
          ) : (
            <EmptyState
              title={t('portal.units.notFound')}
              description={
                q
                  ? t('portal.units.notFoundSearchDesc')
                  : t('portal.units.notFoundEmptyDesc')
              }
            />
          )}
        </Panel>
      ) : null}

      {dialog?.kind === 'create' ? (
        <AppModal
          title={t('portal.units.createUnit')}
          onClose={closeDialog}
          footer={
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={closeDialog}
                disabled={busy}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="submit"
                form="unit-create-form"
                size="sm"
                disabled={busy}
              >
                {busy ? t('portal.units.submitting') : t('common.create')}
              </Button>
            </>
          }
        >
          <form
            id="unit-create-form"
            className="flex flex-col gap-3"
            onSubmit={(event) => void submitCreate(event)}
          >
            <Field label={t('portal.units.parentUnit')}>
              <Select
                value={createForm.parent_id || undefined}
                onValueChange={(value) =>
                  setCreateForm({ ...createForm, parent_id: value })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder={t('common.pleaseSelect')} />
                </SelectTrigger>
                <SelectContent>
                  {isOrgScope ? (
                    <SelectItem value="0">
                      {t('portal.units.schoolRoot')}
                    </SelectItem>
                  ) : null}
                  {activeUnits.map((unit) => (
                    <SelectItem key={unit.id} value={String(unit.id)}>
                      {'　'.repeat(Math.max(0, unit.level - 1))}
                      {unit.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label={t('portal.units.unitCodeRequired')}>
              <Input
                value={createForm.unit_code}
                onChange={(event) =>
                  setCreateForm({
                    ...createForm,
                    unit_code: event.target.value,
                  })
                }
                placeholder={t('portal.units.codePlaceholder')}
                required
              />
            </Field>
            <Field label={t('portal.units.nameRequiredField')}>
              <Input
                value={createForm.name}
                onChange={(event) =>
                  setCreateForm({ ...createForm, name: event.target.value })
                }
                required
              />
            </Field>
            <Field label={t('portal.units.shortName')}>
              <Input
                value={createForm.short_name}
                onChange={(event) =>
                  setCreateForm({
                    ...createForm,
                    short_name: event.target.value,
                  })
                }
              />
            </Field>
            <Field label={t('portal.units.category')}>
              <Select
                value={createForm.category_code}
                onValueChange={(value) =>
                  setCreateForm({ ...createForm, category_code: value })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORY_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {t(option.labelKey)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <div className="flex items-center gap-2">
              <Switch
                id="unit-create-idp"
                checked={createForm.idp_projection}
                onCheckedChange={(checked) =>
                  setCreateForm({
                    ...createForm,
                    idp_projection: checked === true,
                  })
                }
              />
              <label
                htmlFor="unit-create-idp"
                className="text-sm text-text-secondary"
              >
                {t('portal.units.idpProjection')}
              </label>
            </div>
            {formError ? (
              <p className="text-xs text-state-error">{formError}</p>
            ) : null}
          </form>
        </AppModal>
      ) : null}

      {dialog?.kind === 'edit' && dialog.unit ? (
        <AppModal
          title={t('portal.units.editUnitTitle', { name: dialog.unit.name })}
          onClose={closeDialog}
          footer={
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={closeDialog}
                disabled={busy}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="submit"
                form="unit-edit-form"
                size="sm"
                disabled={busy}
              >
                {busy ? t('portal.units.saving') : t('common.save')}
              </Button>
            </>
          }
        >
          <form
            id="unit-edit-form"
            className="flex flex-col gap-3"
            onSubmit={(event) => void submitEdit(event)}
          >
            <Field label={t('portal.units.nameRequiredField')}>
              <Input
                value={editForm.name}
                onChange={(event) =>
                  setEditForm({ ...editForm, name: event.target.value })
                }
                required
              />
            </Field>
            <Field label={t('portal.units.shortName')}>
              <Input
                value={editForm.short_name}
                onChange={(event) =>
                  setEditForm({ ...editForm, short_name: event.target.value })
                }
              />
            </Field>
            <Field label={t('portal.units.parentUnit')}>
              <Select
                value={
                  editForm.parent_id === '' ? KEEP_PARENT : editForm.parent_id
                }
                onValueChange={(value) =>
                  setEditForm({
                    ...editForm,
                    parent_id: value === KEEP_PARENT ? '' : value,
                  })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={KEEP_PARENT}>
                    {t('portal.units.keepParent')}
                  </SelectItem>
                  {isOrgScope ? (
                    <SelectItem value="0">
                      {t('portal.units.schoolRoot')}
                    </SelectItem>
                  ) : null}
                  {activeUnits
                    .filter((unit) => {
                      const editingPath = dialog.unit?.path;
                      if (unit.id === dialog.unit?.id) return false;
                      // 排除自身子树，避免提出会被后端拒绝的成环请求。
                      return (
                        !editingPath || !unit.path.startsWith(editingPath + '/')
                      );
                    })
                    .map((unit) => (
                      <SelectItem key={unit.id} value={String(unit.id)}>
                        {unit.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </Field>
            <div className="flex items-center gap-2">
              <Switch
                id="unit-edit-idp"
                checked={editForm.idp_projection}
                onCheckedChange={(checked) =>
                  setEditForm({
                    ...editForm,
                    idp_projection: checked === true,
                  })
                }
              />
              <label
                htmlFor="unit-edit-idp"
                className="text-sm text-text-secondary"
              >
                {t('portal.units.idpProjection')}
              </label>
            </div>
            <p className="text-xs text-text-secondary">
              {t('portal.units.editHint')}
            </p>
            {formError ? (
              <p className="text-xs text-state-error">{formError}</p>
            ) : null}
          </form>
        </AppModal>
      ) : null}

      {dialog &&
      (dialog.kind === 'disable' ||
        dialog.kind === 'merge' ||
        dialog.kind === 'dissolve') ? (
        <AppModal
          title={
            dialog.kind === 'disable'
              ? t('portal.units.disableUnitTitle', {
                  name: dialog.unit?.name ?? '',
                })
              : dialog.kind === 'merge'
                ? t('portal.units.mergeUnitTitle', {
                    name: dialog.unit?.name ?? '',
                  })
                : t('portal.units.dissolveUnitTitle', {
                    name: dialog.unit?.name ?? '',
                  })
          }
          onClose={closeDialog}
          footer={
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={closeDialog}
                disabled={busy}
              >
                {t('common.cancel')}
              </Button>
              <Button
                size="sm"
                onClick={() => void submitLifecycle()}
                disabled={
                  busy ||
                  impactLoading ||
                  (dialog.kind === 'merge' && !mergeTarget)
                }
              >
                {busy
                  ? t('portal.units.processing')
                  : t('portal.units.confirmExecute')}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3">
            {impactLoading ? (
              <LoadingState label={t('portal.units.loadingImpact')} />
            ) : null}
            {!impactLoading && impact ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <span className="block text-xs text-text-secondary">
                    {t('portal.units.personsDirect')}
                  </span>
                  <strong className="mt-1 block text-sm text-text-primary">
                    {formatCount(impact.persons_direct)}
                  </strong>
                </div>
                <div>
                  <span className="block text-xs text-text-secondary">
                    {t('portal.units.personsTotal')}
                  </span>
                  <strong className="mt-1 block text-sm text-text-primary">
                    {formatCount(impact.persons_total)}
                  </strong>
                </div>
                <div>
                  <span className="block text-xs text-text-secondary">
                    {t('portal.units.projects')}
                  </span>
                  <strong className="mt-1 block text-sm text-text-primary">
                    {formatCount(impact.projects)}
                  </strong>
                </div>
                <div>
                  <span className="block text-xs text-text-secondary">
                    {t('portal.units.classes')}
                  </span>
                  <strong className="mt-1 block text-sm text-text-primary">
                    {formatCount(impact.classes)}
                  </strong>
                </div>
              </div>
            ) : null}
            {impact && impact.groups.length > 0 ? (
              <p className="text-xs text-text-secondary">
                {t('portal.units.affectedGroups', {
                  groups: impact.groups.join('、'),
                })}
              </p>
            ) : null}
            {dialog.kind === 'merge' ? (
              <Field label={t('portal.units.targetDeptRequired')}>
                <Select
                  value={mergeTarget || undefined}
                  onValueChange={(value) => setMergeTarget(value)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder={t('common.pleaseSelect')} />
                  </SelectTrigger>
                  <SelectContent>
                    {mergeTargets.map((unit) => (
                      <SelectItem key={unit.id} value={String(unit.id)}>
                        {unit.name}（{unit.unit_code}）
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            ) : null}
            <p className="text-xs text-state-warning">
              {dialog.kind === 'disable'
                ? t('portal.units.disableWarning')
                : dialog.kind === 'merge'
                  ? t('portal.units.mergeWarning')
                  : t('portal.units.dissolveWarning')}
            </p>
            {formError ? (
              <p className="text-xs text-state-error">{formError}</p>
            ) : null}
          </div>
        </AppModal>
      ) : null}
    </div>
  );
}
