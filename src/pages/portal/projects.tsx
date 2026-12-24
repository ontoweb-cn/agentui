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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  api,
  canWriteProject,
  errorMessage,
  type Invitation,
  type Person,
  type Project,
  type Unit,
} from '@/services/uid/api';
import { formatDateTime, hasPermission } from '@/services/uid/format';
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

const PROJECT_STATUSES = [
  { value: 'all', labelKey: 'portal.projects.allStatuses' },
  { value: 'draft', labelKey: 'portal.projects.statusDraft' },
  { value: 'active', labelKey: 'portal.projects.statusActive' },
  { value: 'closed', labelKey: 'portal.projects.statusClosed' },
  { value: 'cancelled', labelKey: 'portal.projects.statusCancelled' },
];

const CATEGORY_OPTIONS = [
  { value: 'TEACHING', labelKey: 'portal.projects.categoryTeaching' },
  { value: 'RESEARCH', labelKey: 'portal.projects.categoryResearch' },
];

interface CreateForm {
  project_code: string;
  name: string;
  category_code: string;
  owner_person_id: string;
  unit_id: string;
  course_code: string;
  start_date: string;
  end_date: string;
  max_members: string;
}

const EMPTY_CREATE: CreateForm = {
  project_code: '',
  name: '',
  category_code: 'TEACHING',
  owner_person_id: '',
  unit_id: '',
  course_code: '',
  start_date: '',
  end_date: '',
  max_members: '',
};

interface InviteForm {
  project_id: string;
  inviter_person_id: string;
  invitee_person_id: string;
  max_uses: string;
}

const EMPTY_INVITE: InviteForm = {
  project_id: '',
  inviter_person_id: '',
  invitee_person_id: '',
  max_uses: '',
};

type Translate = (key: string, options?: Record<string, unknown>) => string;

function personLabel(person: Person, t: Translate): string {
  return t('portal.projects.nameWithCode', {
    name: person.name,
    code: person.person_no,
  });
}

export default function ProjectsPage() {
  const { t } = useTranslation();
  const me = useMe();
  // 写权限门：project:write 按数据范围；project:write:own 只对本人负责的项目生效
  //（uid-app-perm-tier 功能②）。canWrite = 持有任一写权限点（入口按钮）；逐项目的操作按 canManage。
  const scopeWrite = hasPermission(me.permissions, 'project:write');
  const ownWrite = hasPermission(me.permissions, 'project:write:own');
  const canWrite = scopeWrite || ownWrite;
  const myId = me.person.id;
  const canManage = (project?: Project) =>
    canWriteProject(me.permissions, myId, project?.owner_person_id);
  const canRead =
    hasPermission(me.permissions, 'project:read') ||
    hasPermission(me.permissions, 'project:read:own') ||
    // project:write:own 自动具备本人项目的读取（与后端路由门一致）。
    ownWrite;

  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [category, setCategory] = useState('all');
  const [page, setPage] = useState(1);
  const [projects, setProjects] = useState<Project[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [units, setUnits] = useState<Unit[]>([]);
  const [persons, setPersons] = useState<Person[]>([]);
  // 仅本人持有者建项目时，所属部门默认本人任职部门（须在下拉可选范围内）。
  const [myUnitId, setMyUnitId] = useState<number | null>(null);

  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [invLoading, setInvLoading] = useState(false);
  const [invError, setInvError] = useState<string | null>(null);
  const [invProjectFilter, setInvProjectFilter] = useState('');

  const [dialog, setDialog] = useState<'create' | 'invite' | null>(null);
  const [createForm, setCreateForm] = useState<CreateForm>(EMPTY_CREATE);
  const [inviteForm, setInviteForm] = useState<InviteForm>(EMPTY_INVITE);
  const [issuedToken, setIssuedToken] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // 快速切换筛选/页码时，过期响应不得覆盖新数据。
  const loadSeqRef = useRef(0);
  const load = useCallback(async () => {
    if (!canRead) {
      setLoading(false);
      return;
    }
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const result = await api.projects({
        q: q || undefined,
        status: status === 'all' ? undefined : status,
        category: category === 'all' ? undefined : category,
        page,
        page_size: PAGE_SIZE,
      });
      if (seq !== loadSeqRef.current) return;
      setProjects(Array.isArray(result.data) ? result.data : []);
      setTotal(result.total);
    } catch (err) {
      if (seq !== loadSeqRef.current) return;
      setError(errorMessage(err));
      setProjects([]);
      setTotal(null);
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  }, [canRead, category, page, q, status]);

  useEffect(() => {
    void load();
  }, [load]);

  // 按权限点取数：没有对应权限点就不发请求——路由门拦下的每个 403 都会写一条 api.reject 审计。
  const canReadUnits = hasPermission(me.permissions, 'unit:read');
  const canReadPersons = hasPermission(me.permissions, 'person:read');
  useEffect(() => {
    if (!canRead) return;
    if (canReadUnits) {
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
    }
    if (canReadPersons) {
      api
        .persons({ page: 1, page_size: OPTION_LIMIT, status: 'active' })
        .then((result) =>
          setPersons(Array.isArray(result.data) ? result.data : []),
        )
        .catch(() => setPersons([]));
    }
    if (ownWrite) {
      api
        .meMemberships()
        .then((result) => {
          const mine = (Array.isArray(result.data) ? result.data : []).find(
            (item) => item.kind === 'unit' && item.status === 'active',
          );
          setMyUnitId(mine ? mine.scope_id : null);
        })
        .catch(() => setMyUnitId(null));
    }
  }, [canRead, canReadUnits, canReadPersons, ownWrite]);

  useEffect(() => {
    // 对话框打开且下拉已加载后回填默认部门；部门不在可选范围内时保持为空，由用户自选。
    if (
      dialog !== 'create' ||
      !ownWrite ||
      createForm.unit_id ||
      myUnitId === null
    )
      return;
    if (units.some((unit) => unit.id === myUnitId)) {
      setCreateForm((current) => ({ ...current, unit_id: String(myUnitId) }));
    }
  }, [dialog, ownWrite, createForm.unit_id, myUnitId, units]);

  const loadInvitations = useCallback(async () => {
    if (!canRead) {
      setInvLoading(false);
      return;
    }
    setInvLoading(true);
    setInvError(null);
    try {
      const result = await api.invitations({
        project_id: invProjectFilter ? Number(invProjectFilter) : undefined,
        page: 1,
        page_size: 100,
      });
      setInvitations(Array.isArray(result.data) ? result.data : []);
    } catch (err) {
      setInvError(errorMessage(err));
      setInvitations([]);
    } finally {
      setInvLoading(false);
    }
  }, [canRead, invProjectFilter]);

  useEffect(() => {
    void loadInvitations();
  }, [loadInvitations]);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setQ(qInput.trim());
  }

  function openCreate() {
    setCreateForm(EMPTY_CREATE);
    setFormError(null);
    setDialog('create');
  }

  function openInvite() {
    const active = projects.find(
      (project) => project.status === 'active' && canManage(project),
    );
    setInviteForm({
      ...EMPTY_INVITE,
      project_id: active ? String(active.id) : '',
    });
    setIssuedToken(null);
    setFormError(null);
    setDialog('invite');
  }

  function closeDialog() {
    if (busy) return;
    setDialog(null);
    setFormError(null);
  }

  async function submitCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const code = createForm.project_code.trim();
    const name = createForm.name.trim();
    if (!code || !name) {
      setFormError(t('portal.projects.errorProjectCodeNameRequired'));
      return;
    }
    // 仅本人负责的写权限：负责人固定为本人（下拉即如此显示）。
    const ownerId =
      ownWrite && !scopeWrite ? myId : Number(createForm.owner_person_id);
    if (!ownerId || !createForm.unit_id) {
      setFormError(t('portal.projects.errorOwnerUnitRequired'));
      return;
    }
    if (
      createForm.category_code === 'TEACHING' &&
      !createForm.course_code.trim()
    ) {
      setFormError(t('portal.projects.errorCourseCodeRequired'));
      return;
    }
    setBusy(true);
    try {
      await api.createProject({
        project_code: code,
        name,
        category_code: createForm.category_code,
        owner_person_id: ownerId,
        unit_id: Number(createForm.unit_id),
        course_code: createForm.course_code.trim() || undefined,
        start_date: createForm.start_date || undefined,
        end_date: createForm.end_date || undefined,
        max_members: createForm.max_members
          ? Number(createForm.max_members)
          : undefined,
      });
      closeDialog();
      await load();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function publish(project: Project) {
    setBusy(true);
    setError(null);
    try {
      await api.publishProject(project.id);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  // 仅本人负责的写权限：邀请人固定为本人（接口侧同样只认本人）。
  const selfInvite = ownWrite && !scopeWrite;

  async function submitInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    if (!inviteForm.project_id) {
      setFormError(t('portal.projects.errorSelectProject'));
      return;
    }
    setBusy(true);
    try {
      const result = await api.createInvitation({
        project_id: Number(inviteForm.project_id),
        inviter_person_id: selfInvite
          ? myId
          : inviteForm.inviter_person_id
            ? Number(inviteForm.inviter_person_id)
            : undefined,
        invitee_person_id: inviteForm.invitee_person_id
          ? Number(inviteForm.invitee_person_id)
          : undefined,
        max_uses: inviteForm.max_uses ? Number(inviteForm.max_uses) : undefined,
      });
      setIssuedToken(result.data.token);
      await loadInvitations();
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function revoke(invitation: Invitation) {
    setBusy(true);
    try {
      await api.revokeInvitation(invitation.id);
      await loadInvitations();
    } catch (err) {
      setInvError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (!canRead) {
    return (
      <ForbiddenState
        message={t('portal.projects.forbiddenMessage')}
        detail={t('portal.projects.forbiddenDetail')}
      />
    );
  }

  const hasMore =
    total !== null ? page * PAGE_SIZE < total : projects.length >= PAGE_SIZE;
  // 新建邀请只能选自己可写的进行中项目。
  const activeProjects = projects.filter(
    (project) => project.status === 'active' && canManage(project),
  );
  const staffOptions = persons.filter(
    (person) => person.person_type === 'STAFF',
  );
  const selfLabel = t('portal.projects.nameWithCode', {
    name: me.person.name,
    code: me.person.person_no ?? '—',
  });
  // 撤销按钮按服务端判定（can_manage，与撤销接口同一判定）。此前从当前页的项目列表反推，
  // 邀请所属项目不在当前页时会被误判成无权。
  const canInvite = (invitation: Invitation) => !!invitation.can_manage;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('portal.projects.title')}
        description={t('portal.projects.description')}
        actions={
          canWrite ? (
            <>
              <Button variant="outline" size="sm" onClick={openInvite}>
                {t('portal.projects.newInvitation')}
              </Button>
              <Button size="sm" onClick={openCreate}>
                {t('portal.projects.newProject')}
              </Button>
            </>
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
            placeholder={t('portal.projects.searchPlaceholder')}
          />
        </Field>
        <Field label={t('portal.projects.status')} className="w-36">
          <select
            className={SELECT_CLASS}
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            {PROJECT_STATUSES.map((option) => (
              <option key={option.value} value={option.value}>
                {t(option.labelKey)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('portal.projects.category')} className="w-36">
          <select
            className={SELECT_CLASS}
            value={category}
            onChange={(event) => {
              setCategory(event.target.value);
              setPage(1);
            }}
          >
            <option value="all">{t('portal.projects.allCategories')}</option>
            {CATEGORY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {t(option.labelKey)}
              </option>
            ))}
          </select>
        </Field>
        <Button type="submit" size="sm">
          {t('portal.projects.submitQuery')}
        </Button>
      </form>

      {loading ? (
        <LoadingState label={t('portal.projects.loadingProjects')} />
      ) : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : null}

      {!loading && !error ? (
        <Panel className="overflow-hidden" bodyClassName="p-0">
          {projects.length > 0 ? (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('portal.projects.colProject')}</TableHead>
                    <TableHead>{t('portal.projects.colCode')}</TableHead>
                    <TableHead>{t('portal.projects.category')}</TableHead>
                    <TableHead>{t('portal.projects.colCourse')}</TableHead>
                    <TableHead>{t('portal.projects.colPeriod')}</TableHead>
                    <TableHead>{t('portal.projects.status')}</TableHead>
                    <TableHead>{t('common.action')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {projects.map((project) => (
                    <TableRow key={project.id}>
                      <TableCell className="font-medium">
                        {project.name}
                      </TableCell>
                      <TableCell>
                        <code className="rounded-md bg-bg-secondary px-1 text-xs text-text-secondary">
                          {project.project_code}
                        </code>
                      </TableCell>
                      <TableCell>
                        {project.category_code === 'TEACHING'
                          ? t('portal.projects.categoryTeaching')
                          : t('portal.projects.categoryResearch')}
                      </TableCell>
                      <TableCell>{project.course_code || '—'}</TableCell>
                      <TableCell className="text-text-secondary">
                        {project.start_date || '—'} ~ {project.end_date || '—'}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={project.status} />
                      </TableCell>
                      <TableCell>
                        {canManage(project) && project.status === 'draft' ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            onClick={() => void publish(project)}
                          >
                            {t('portal.projects.publish')}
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
                  {t('portal.projects.pagination', {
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
                title={t('portal.projects.emptyTitle')}
                description={t('portal.projects.emptyDescription')}
              />
            </div>
          )}
        </Panel>
      ) : null}

      <Panel
        title={t('portal.projects.invitationsTitle')}
        className="overflow-hidden"
        bodyClassName={invitations.length > 0 ? 'p-0' : undefined}
        extra={
          <Field label={t('portal.projects.filterByProject')} className="w-52">
            <select
              className={SELECT_CLASS}
              value={invProjectFilter}
              onChange={(event) => setInvProjectFilter(event.target.value)}
            >
              <option value="">
                {t('portal.projects.allVisibleProjects')}
              </option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          </Field>
        }
      >
        {invLoading ? (
          <LoadingState label={t('portal.projects.loadingInvitations')} />
        ) : null}
        {!invLoading && invError ? (
          <ErrorState
            message={invError}
            onRetry={() => void loadInvitations()}
          />
        ) : null}
        {!invLoading && !invError ? (
          invitations.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('portal.projects.colProject')}</TableHead>
                  <TableHead>{t('portal.projects.inviter')}</TableHead>
                  <TableHead>{t('portal.projects.invitee')}</TableHead>
                  <TableHead>{t('portal.projects.colUsage')}</TableHead>
                  <TableHead>{t('portal.projects.status')}</TableHead>
                  <TableHead>{t('portal.projects.colExpiresAt')}</TableHead>
                  <TableHead>{t('common.action')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invitations.map((invitation) => (
                  <TableRow key={invitation.id}>
                    <TableCell>
                      <code className="rounded-md bg-bg-secondary px-1 text-xs text-text-secondary">
                        {projects.find((p) => p.id === invitation.project_id)
                          ?.name ?? `#${invitation.project_id}`}
                      </code>
                    </TableCell>
                    <TableCell>{invitation.inviter_person_id || '—'}</TableCell>
                    <TableCell>
                      {invitation.invitee_person_id ||
                        t('portal.projects.inviteePublic')}
                    </TableCell>
                    <TableCell>
                      {invitation.used_count} / {invitation.max_uses}
                    </TableCell>
                    <TableCell>
                      <StatusBadge
                        status={invitation.status}
                        // 操作叫「撤销」，状态文案随操作名（通用映射里 revoked 是「已吊销」）。
                        label={
                          invitation.status === 'revoked'
                            ? t('portal.projects.revokedLabel')
                            : undefined
                        }
                      />
                    </TableCell>
                    <TableCell className="text-text-secondary">
                      {formatDateTime(invitation.expires_at)}
                    </TableCell>
                    <TableCell>
                      {canInvite(invitation) && invitation.status === 'open' ? (
                        <Button
                          variant="danger"
                          size="sm"
                          disabled={busy}
                          onClick={() => void revoke(invitation)}
                        >
                          {t('portal.projects.revoke')}
                        </Button>
                      ) : (
                        <span className="text-text-secondary">—</span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <EmptyState
              title={t('portal.projects.invitationsEmptyTitle')}
              description={t('portal.projects.invitationsEmptyDescription')}
            />
          )
        ) : null}
      </Panel>

      {dialog === 'create' ? (
        <AppModal
          title={t('portal.projects.newProject')}
          className="sm:max-w-2xl"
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
                form="project-create-form"
                size="sm"
                loading={busy}
              >
                {busy ? t('portal.projects.creating') : t('common.create')}
              </Button>
            </>
          }
        >
          <form
            id="project-create-form"
            className="grid grid-cols-1 gap-3 sm:grid-cols-2"
            onSubmit={(event) => void submitCreate(event)}
          >
            <Field label={t('portal.projects.fieldProjectCode')}>
              <Input
                value={createForm.project_code}
                onChange={(event) =>
                  setCreateForm({
                    ...createForm,
                    project_code: event.target.value,
                  })
                }
                placeholder={t('portal.projects.projectCodePlaceholder')}
                required
              />
            </Field>
            <Field label={t('portal.projects.fieldProjectName')}>
              <Input
                value={createForm.name}
                onChange={(event) =>
                  setCreateForm({ ...createForm, name: event.target.value })
                }
                required
              />
            </Field>
            <Field label={t('portal.projects.fieldCategory')}>
              <select
                className={SELECT_CLASS}
                value={createForm.category_code}
                onChange={(event) =>
                  setCreateForm({
                    ...createForm,
                    category_code: event.target.value,
                  })
                }
              >
                {CATEGORY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {t(option.labelKey)}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label={t('portal.projects.fieldCourseCode', {
                required: createForm.category_code === 'TEACHING' ? '*' : '',
              })}
            >
              <Input
                value={createForm.course_code}
                onChange={(event) =>
                  setCreateForm({
                    ...createForm,
                    course_code: event.target.value,
                  })
                }
              />
            </Field>
            <Field label={t('portal.projects.fieldOwner')}>
              {ownWrite && !scopeWrite ? (
                // 仅本人负责的写权限：负责人固定为本人（接口侧同样只认本人）。
                <select className={SELECT_CLASS} value={String(myId)} disabled>
                  <option value={myId}>{selfLabel}</option>
                </select>
              ) : (
                <select
                  className={SELECT_CLASS}
                  value={createForm.owner_person_id}
                  onChange={(event) =>
                    setCreateForm({
                      ...createForm,
                      owner_person_id: event.target.value,
                    })
                  }
                >
                  <option value="">
                    {t('portal.projects.selectStaffPlaceholder')}
                  </option>
                  {staffOptions.map((person) => (
                    <option key={person.id} value={person.id}>
                      {personLabel(person, t)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label={t('portal.projects.fieldUnit')}>
              <select
                className={SELECT_CLASS}
                value={createForm.unit_id}
                onChange={(event) =>
                  setCreateForm({ ...createForm, unit_id: event.target.value })
                }
              >
                <option value="">{t('common.pleaseSelect')}</option>
                {units.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {t('portal.projects.nameWithCode', {
                      name: unit.name,
                      code: unit.unit_code,
                    })}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('portal.projects.fieldStartDate')}>
              <Input
                type="date"
                value={createForm.start_date}
                onChange={(event) =>
                  setCreateForm({
                    ...createForm,
                    start_date: event.target.value,
                  })
                }
              />
            </Field>
            <Field label={t('portal.projects.fieldEndDate')}>
              <Input
                type="date"
                value={createForm.end_date}
                onChange={(event) =>
                  setCreateForm({ ...createForm, end_date: event.target.value })
                }
              />
            </Field>
            <Field label={t('portal.projects.fieldMaxMembers')}>
              <Input
                type="number"
                min={1}
                max={1000}
                value={createForm.max_members}
                onChange={(event) =>
                  setCreateForm({
                    ...createForm,
                    max_members: event.target.value,
                  })
                }
                placeholder={t('portal.projects.maxMembersPlaceholder')}
              />
            </Field>
            <p className="text-xs text-text-secondary sm:col-span-2">
              {t('portal.projects.createDraftNote')}
              {ownWrite && !scopeWrite
                ? ` ${t('portal.projects.selfOnlyOwnerNote')}`
                : ''}
            </p>
            {formError ? (
              <p className="text-sm text-state-error sm:col-span-2">
                {formError}
              </p>
            ) : null}
          </form>
        </AppModal>
      ) : null}

      {dialog === 'invite' ? (
        <AppModal
          title={t('portal.projects.newInvitation')}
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
                {issuedToken ? t('common.close') : t('common.cancel')}
              </Button>
              {issuedToken ? null : (
                <Button
                  type="submit"
                  form="invite-create-form"
                  size="sm"
                  loading={busy}
                >
                  {busy
                    ? t('portal.projects.creating')
                    : t('portal.projects.createInvitation')}
                </Button>
              )}
            </>
          }
        >
          {issuedToken ? (
            <div className="flex flex-col gap-3">
              <p className="rounded-md bg-state-warning/5 px-3 py-2 text-sm text-state-warning">
                {t('portal.projects.tokenOnceWarning')}
              </p>
              <Field label={t('portal.projects.fieldToken')}>
                <Input
                  value={issuedToken}
                  readOnly
                  onFocus={(event) => event.currentTarget.select()}
                />
              </Field>
            </div>
          ) : (
            <form
              id="invite-create-form"
              className="grid grid-cols-1 gap-3 sm:grid-cols-2"
              onSubmit={(event) => void submitInvite(event)}
            >
              <Field
                label={t('portal.projects.fieldProject')}
                className="sm:col-span-2"
              >
                <select
                  className={SELECT_CLASS}
                  value={inviteForm.project_id}
                  onChange={(event) =>
                    setInviteForm({
                      ...inviteForm,
                      project_id: event.target.value,
                    })
                  }
                >
                  <option value="">
                    {t('portal.projects.selectActiveProjectPlaceholder')}
                  </option>
                  {activeProjects.map((project) => (
                    <option key={project.id} value={project.id}>
                      {t('portal.projects.nameWithCode', {
                        name: project.name,
                        code: project.project_code,
                      })}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('portal.projects.inviter')}>
                {selfInvite ? (
                  <select
                    className={SELECT_CLASS}
                    value={String(myId)}
                    disabled
                  >
                    <option value={myId}>{selfLabel}</option>
                  </select>
                ) : (
                  <select
                    className={SELECT_CLASS}
                    value={inviteForm.inviter_person_id}
                    onChange={(event) =>
                      setInviteForm({
                        ...inviteForm,
                        inviter_person_id: event.target.value,
                      })
                    }
                  >
                    <option value="">
                      {t('portal.projects.optionNoInviter')}
                    </option>
                    {staffOptions.map((person) => (
                      <option key={person.id} value={person.id}>
                        {personLabel(person, t)}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <Field label={t('portal.projects.invitee')}>
                <select
                  className={SELECT_CLASS}
                  value={inviteForm.invitee_person_id}
                  onChange={(event) =>
                    setInviteForm({
                      ...inviteForm,
                      invitee_person_id: event.target.value,
                    })
                  }
                >
                  <option value="">
                    {t('portal.projects.optionPublicInvitation')}
                  </option>
                  {persons.map((person) => (
                    <option key={person.id} value={person.id}>
                      {personLabel(person, t)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('portal.projects.fieldMaxUses')}>
                <Input
                  type="number"
                  min={1}
                  max={100}
                  value={inviteForm.max_uses}
                  onChange={(event) =>
                    setInviteForm({
                      ...inviteForm,
                      max_uses: event.target.value,
                    })
                  }
                  placeholder={t('portal.projects.maxUsesPlaceholder')}
                />
              </Field>
              {activeProjects.length === 0 ? (
                <p className="text-xs text-text-secondary sm:col-span-2">
                  {t('portal.projects.noActiveProjectsNote')}
                </p>
              ) : null}
              {selfInvite ? (
                <p className="text-xs text-text-secondary sm:col-span-2">
                  {t('portal.projects.selfOnlyInviterNote')}
                </p>
              ) : null}
              {formError ? (
                <p className="text-sm text-state-error sm:col-span-2">
                  {formError}
                </p>
              ) : null}
            </form>
          )}
        </AppModal>
      ) : null}
    </div>
  );
}
