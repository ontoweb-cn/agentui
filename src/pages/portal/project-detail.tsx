/**
 * 项目详情：成员列表维护 + 按已映射应用按成员分配项目档应用角色。
 *
 * 移植自 intellect-uid/web/src/pages/ProjectDetail.tsx：
 * - 分层加载（评审 #1）：成员/已映射应用各按其权限点独立拉取，403 时降级隐藏而非整页报错；
 * - 过滤/刷新并发用 loadSeqRef 防陈旧响应覆盖新数据（评审 #6）；
 * - 直授变更先撤销再重授、非原子（评审 #3）：失败时明确告知原直授已撤销。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';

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
import { Routes } from '@/constants/routes';
import {
  api,
  errorMessage,
  type AppGrant,
  type AppPermission,
  type AppRegistry,
  type Person,
  type Project,
  type ProjectAppLink,
  type ProjectMember,
} from '@/services/uid/api';
import { canWriteProject, hasPermission } from '@/services/uid/format';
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

const PROJECTS_BASE = Routes.DevProjects;

// 与 projects.tsx 同款原生 select 样式（下拉需带受控 value 与逐行禁用）。
const SELECT_CLASS =
  'h-8 w-full rounded-md border-0.5 border-border-button bg-bg-input px-2 text-sm text-text-primary outline-hidden transition-colors focus-visible:ring-1 focus-visible:ring-accent-primary disabled:cursor-not-allowed disabled:opacity-50';

/** 单个已 link 应用的项目档直授视图：成员 × 应用角色选择器（方案 §4.4）。 */
interface LinkedApp {
  registry: AppRegistry;
  link: ProjectAppLink;
  roles: AppPermission[]; // kind=project 且 active 且 assignable
  grants: AppGrant[]; // 该应用本项目的 active 直授（按 person_id 索引）
}

export default function ProjectDetailPage() {
  const { t } = useTranslation();
  const me = useMe();
  const params = useParams<{ id: string }>();
  const projectId = Number(params.id ?? '');
  // 页内权限门控:anyOf(project:read | project:read:own | project:write:own),对齐源仓路由门。
  const canReadAny =
    hasPermission(me.permissions, 'project:read') ||
    hasPermission(me.permissions, 'project:read:own') ||
    hasPermission(me.permissions, 'project:write:own');
  // 写权限门：project:write 按数据范围；project:write:own 只对本人负责的项目生效
  //（uid-app-perm-tier 功能②）。应用映射与成员应用角色直授仍只认 project:write（canWrite）。
  const canWrite = hasPermission(me.permissions, 'project:write');
  const ownWrite = hasPermission(me.permissions, 'project:write:own');
  // 成员名册不随数据范围放开（与服务层 checkProjectRosterVisible 一致）：project:read 按范围可读；
  // 只持「本人负责」读/写权限点的人只对本人负责的项目取成员，对他人项目不发请求（会被 403 并写审计）。
  const scopeReadMembers = hasPermission(me.permissions, 'project:read');
  const ownReadMembers =
    ownWrite || hasPermission(me.permissions, 'project:read:own');
  const canReadPersons = hasPermission(me.permissions, 'person:read');
  // U20：转移负责人（专用权限点 project:transfer_owner）。
  const canTransferOwner = hasPermission(
    me.permissions,
    'project:transfer_owner',
  );
  const myId = me.person.id;

  const [project, setProject] = useState<Project | null>(null);
  // null = 成员区块整体隐藏（无读取权限，且不是本人负责的项目）。
  const [members, setMembers] = useState<ProjectMember[] | null>(null);
  const [persons, setPersons] = useState<Person[]>([]);
  const [personsWarning, setPersonsWarning] = useState('');
  const [linkedApps, setLinkedApps] = useState<LinkedApp[] | null>(null);
  // 应用侧加载失败的应用名聚合展示（评审 #5：禁止静默吞错）。
  const [degradeNotice, setDegradeNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // U20：项目关闭 / 转移负责人 / 黑名单（原先仅 API-only）。
  const [closeOpen, setCloseOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferOwnerId, setTransferOwnerId] = useState('');
  const [transferError, setTransferError] = useState('');
  const [blacklistOpen, setBlacklistOpen] = useState(false);
  const [blacklistPersonId, setBlacklistPersonId] = useState('');
  const [blacklistReason, setBlacklistReason] = useState('');
  const [blacklistError, setBlacklistError] = useState('');
  const [unblacklistOpen, setUnblacklistOpen] = useState(false);
  const [unblacklistPersonId, setUnblacklistPersonId] = useState('');
  const [unblacklistError, setUnblacklistError] = useState('');

  const [addOpen, setAddOpen] = useState(false);
  const [addPerson, setAddPerson] = useState('');
  const [addRole, setAddRole] = useState('MEMBER');
  const [addError, setAddError] = useState('');

  // 过滤/刷新并发时陈旧响应不得覆盖新数据（评审 #6，对齐 Persons/Jobs 模式）。
  const loadSeqRef = useRef(0);
  const load = useCallback(async () => {
    if (!projectId) {
      setError(t('portal.projectDetail.invalidProjectId'));
      setLoading(false);
      return;
    }
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setError(null);
    // 降级提示每次加载重算（评审修正：成员失败与应用面板失败并存时都要显示，不能互相覆盖）。
    setDegradeNotice('');
    let membersNotice = '';
    try {
      const projectResult = await api.project(projectId);
      if (seq !== loadSeqRef.current) return;
      setProject(projectResult.data);
      const ownProject =
        ownWrite && projectResult.data.owner_person_id === myId;

      // 分层加载（评审 #1）：各区块按其权限点独立拉取，403 时降级隐藏而非整页报错。
      // 成员列表：project:read；或持「本人负责」读/写权限点且是本人负责的项目（自动具备读取）。
      if (
        scopeReadMembers ||
        (ownReadMembers && projectResult.data.owner_person_id === myId)
      ) {
        try {
          const memberResult = await api.projectMembers(projectId);
          if (seq !== loadSeqRef.current) return;
          setMembers(Array.isArray(memberResult.data) ? memberResult.data : []);
        } catch (err) {
          if (seq !== loadSeqRef.current) return;
          setMembers(null);
          membersNotice = t('portal.projectDetail.loadMembersFailed', {
            detail: errorMessage(err),
          });
        }
      } else {
        setMembers(null);
      }

      if (canWrite || ownProject || canTransferOwner) {
        // 直授选择器需要：已映射应用 + 目录 + 直授；转移负责人（QA-P4-02）也需要人员下拉。persons 失败单独降级。
        // 没有「人员读取」就不发请求：路由门拦下的 403 会写一条 api.reject 审计。
        if (!canReadPersons) {
          setPersons([]);
          setPersonsWarning(t('portal.projectDetail.personsNoReadPermission'));
        } else {
          try {
            const personResult = await api.persons({
              status: 'active',
              page: 1,
              page_size: 500,
            });
            if (seq !== loadSeqRef.current) return;
            setPersons(
              Array.isArray(personResult.data) ? personResult.data : [],
            );
            setPersonsWarning('');
          } catch (err) {
            if (seq !== loadSeqRef.current) return;
            setPersons([]);
            setPersonsWarning(
              t('portal.projectDetail.personsWarning', {
                detail: errorMessage(err),
              }),
            );
          }
        }
      }

      if (canWrite) {
        const failures: string[] = [];
        const linked: LinkedApp[] = [];
        try {
          const appsResult = await api.apps();
          const registries = (
            Array.isArray(appsResult.data) ? appsResult.data : []
          ).filter((app) => app.status === 'active');
          for (const registry of registries) {
            try {
              const [linkResult, permResult, grantResult] = await Promise.all([
                api.appProjectLinks(registry.app_code),
                api.appPermissions(registry.app_code),
                api.appGrants(registry.app_code, {
                  project_id: String(projectId),
                }),
              ]);
              if (seq !== loadSeqRef.current) return;
              const link = (
                Array.isArray(linkResult.data) ? linkResult.data : []
              ).find(
                (item) =>
                  item.project_id === projectId && item.status === 'active',
              );
              if (!link) continue;
              linked.push({
                registry,
                link,
                roles: (Array.isArray(permResult.data)
                  ? permResult.data
                  : []
                ).filter(
                  (p) =>
                    p.kind === 'project' &&
                    p.status === 'active' &&
                    p.assignable,
                ),
                grants: Array.isArray(grantResult.data) ? grantResult.data : [],
              });
            } catch {
              failures.push(registry.display_name || registry.app_code);
            }
          }
        } catch (err) {
          failures.push(
            t('portal.projectDetail.appListFailed', {
              detail: errorMessage(err),
            }),
          );
        }
        if (seq !== loadSeqRef.current) return;
        setLinkedApps(linked);
        // 成员失败与应用面板失败并存时两段都要显示（评审修正：不能互相覆盖）。
        const appsNotice =
          failures.length > 0
            ? t('portal.projectDetail.degradeNotice', {
                list: failures.join(t('portal.projectDetail.listSeparator')),
              })
            : '';
        setDegradeNotice([membersNotice, appsNotice].filter(Boolean).join(' '));
      } else {
        setLinkedApps(null);
        setDegradeNotice(membersNotice);
      }
    } catch (err) {
      if (seq !== loadSeqRef.current) return;
      setError(errorMessage(err));
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  }, [
    scopeReadMembers,
    ownReadMembers,
    canReadPersons,
    canWrite,
    ownWrite,
    canTransferOwner,
    myId,
    projectId,
    t,
  ]);

  useEffect(() => {
    // 未授权不发业务请求(避免噪音 403)。
    if (!canReadAny) return;
    void load();
  }, [load, canReadAny]);

  const personById = useMemo(() => {
    const map = new Map<number, Person>();
    for (const person of persons) map.set(person.id, person);
    return map;
  }, [persons]);

  async function addMember() {
    setAddError('');
    if (!addPerson) {
      setAddError(t('portal.projectDetail.errorSelectPerson'));
      return;
    }
    setBusy(true);
    try {
      await api.addProjectMember(projectId, {
        person_id: Number(addPerson),
        role_code: addRole,
      });
      setAddOpen(false);
      setAddPerson('');
      setAddRole('MEMBER');
      await load();
    } catch (err) {
      setAddError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function removeMember(personId: number) {
    setBusy(true);
    setActionError(null);
    try {
      await api.removeProjectMember(projectId, personId);
      await load();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  /** 变更某成员在某应用的直授：选空=撤销直授（回落默认 seed），选档=授予/换档。
   * 撤销与重授非原子（评审 #3）：失败时明确告知原直授已撤销。 */
  async function changeGrant(app: LinkedApp, personId: number, role: string) {
    const current = app.grants.find((grant) => grant.person_id === personId);
    if ((current?.app_role ?? '') === role) {
      return; // 选值未变化，避免无谓的撤销-重授（评审 #3）。
    }
    setBusy(true);
    setActionError(null);
    let revoked = false;
    try {
      if (current) {
        await api.revokeAppGrant(app.registry.app_code, current.id);
        revoked = true;
      }
      if (role) {
        await api.grantAppRole(app.registry.app_code, {
          person_id: personId,
          scope_kind: 'project',
          project_id: projectId,
          app_role: role,
        });
      }
      await load();
    } catch (err) {
      const detail = errorMessage(err);
      setActionError(
        revoked
          ? t('portal.projectDetail.grantRevokedError', { detail })
          : detail,
      );
      await load();
    } finally {
      setBusy(false);
    }
  }

  // U20：关闭项目（仅 active；不可重开）。
  async function closeProject() {
    setBusy(true);
    setActionError(null);
    try {
      await api.closeProject(projectId);
      setCloseOpen(false);
      await load();
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  // U20：转移项目负责人（新负责人须为同组织在职教职工）。
  async function transferOwner() {
    setTransferError('');
    if (!transferOwnerId) {
      setTransferError(t('portal.projectDetail.selectPersonPlaceholder'));
      return;
    }
    setBusy(true);
    try {
      await api.transferProjectOwner(projectId, Number(transferOwnerId));
      setTransferOpen(false);
      setTransferOwnerId('');
      await load();
    } catch (err) {
      setTransferError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  // U20：黑名单（后端仅有增/删 API，无列表查询接口）。
  async function addBlacklist() {
    setBlacklistError('');
    if (!blacklistPersonId) {
      setBlacklistError(t('portal.projectDetail.selectPersonPlaceholder'));
      return;
    }
    setBusy(true);
    try {
      await api.addProjectBlacklist(projectId, {
        person_id: Number(blacklistPersonId),
        reason: blacklistReason.trim() || undefined,
      });
      setBlacklistOpen(false);
      setBlacklistPersonId('');
      setBlacklistReason('');
    } catch (err) {
      setBlacklistError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function removeBlacklist() {
    setUnblacklistError('');
    if (!unblacklistPersonId) {
      setUnblacklistError(t('portal.projectDetail.selectPersonPlaceholder'));
      return;
    }
    setBusy(true);
    try {
      await api.removeProjectBlacklist(projectId, Number(unblacklistPersonId));
      setUnblacklistOpen(false);
      setUnblacklistPersonId('');
    } catch (err) {
      setUnblacklistError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (!canReadAny) {
    return (
      <ForbiddenState
        message={t('portal.projectDetail.forbiddenMessage')}
        detail={t('portal.projectDetail.forbiddenDetail')}
      />
    );
  }

  if (loading) {
    return (
      <div className="flex flex-col gap-4">
        <LoadingState label={t('portal.projectDetail.loadingProject')} />
      </div>
    );
  }
  if (error || !project) {
    return (
      <div className="flex flex-col gap-4">
        <ErrorState
          message={error ?? t('portal.projectDetail.notFound')}
          onRetry={() => void load()}
        />
      </div>
    );
  }

  const activeMembers = (members ?? []).filter(
    (member) => member.Status === 'active',
  );
  // 本项目可写：按范围，或是本人负责的项目。
  const canManage = canWriteProject(
    me.permissions,
    myId,
    project.owner_person_id,
  );

  return (
    <div className="flex flex-col gap-4">
      <p className="flex items-center gap-1 text-sm text-text-secondary">
        <Link
          className="text-accent-primary hover:underline"
          to={PROJECTS_BASE}
        >
          {t('portal.projects.title')}
        </Link>
        <span>/</span>
        <code className="rounded-md bg-bg-secondary px-1 text-xs">
          {project.project_code}
        </code>
      </p>
      <PageHeader
        title={project.name}
        description={`${
          project.category_code === 'TEACHING'
            ? t('portal.projects.categoryTeaching')
            : t('portal.projects.categoryResearch')
        }${project.course_code ? ` · ${project.course_code}` : ''}${
          project.start_date
            ? ` · ${project.start_date} ~ ${project.end_date || '—'}`
            : ''
        }`}
        actions={
          <>
            <StatusBadge status={project.status} />
            {canManage && project.status === 'active' ? (
              <Button
                size="sm"
                onClick={() => {
                  setAddError('');
                  setAddOpen(true);
                }}
              >
                {t('portal.projectDetail.addMember')}
              </Button>
            ) : null}
            {canManage && project.status === 'active' ? (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setBlacklistError('');
                    setBlacklistOpen(true);
                  }}
                >
                  {t('portal.projectDetail.blacklistAdd')}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setUnblacklistError('');
                    setUnblacklistOpen(true);
                  }}
                >
                  {t('portal.projectDetail.blacklistRemove')}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setCloseOpen(true)}
                >
                  {t('portal.projectDetail.closeProject')}
                </Button>
              </>
            ) : null}
            {canTransferOwner && project.status === 'active' ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setTransferError('');
                  setTransferOwnerId('');
                  setTransferOpen(true);
                }}
              >
                {t('portal.projectDetail.transferOwner')}
              </Button>
            ) : null}
          </>
        }
      />

      {actionError ? <ErrorState message={actionError} /> : null}
      {degradeNotice ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-button bg-bg-card px-3 py-2 text-sm text-text-secondary"
        >
          <span>{degradeNotice}</span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setDegradeNotice('')}
          >
            {t('portal.projectDetail.dismiss')}
          </Button>
        </div>
      ) : null}

      {members !== null ? (
        <Panel
          title={t('portal.projectDetail.membersTitle', {
            count: activeMembers.length,
          })}
          className="overflow-hidden"
          bodyClassName="p-0"
        >
          {activeMembers.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('portal.projectDetail.colMember')}</TableHead>
                  <TableHead>{t('portal.projectDetail.colNo')}</TableHead>
                  <TableHead>{t('portal.projectDetail.colRole')}</TableHead>
                  <TableHead>{t('portal.projectDetail.colStatus')}</TableHead>
                  <TableHead>{t('common.action')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {activeMembers.map((member) => {
                  const person = personById.get(member.PersonID);
                  return (
                    <TableRow key={member.ID}>
                      <TableCell className="font-medium">
                        {person?.name ?? `#${member.PersonID}`}
                      </TableCell>
                      <TableCell>
                        <code className="rounded-md bg-bg-secondary px-1 text-xs text-text-secondary">
                          {person?.person_no ?? '—'}
                        </code>
                      </TableCell>
                      <TableCell className="text-text-secondary">
                        {member.RoleCode}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={member.Status} />
                      </TableCell>
                      <TableCell>
                        {canManage ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-state-error"
                            disabled={busy}
                            onClick={() => void removeMember(member.PersonID)}
                          >
                            {t('common.remove')}
                          </Button>
                        ) : (
                          <span className="text-text-secondary">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          ) : (
            <div className="p-4">
              <EmptyState
                title={t('portal.projectDetail.emptyMembersTitle')}
                description={t('portal.projectDetail.emptyMembersDescription')}
              />
            </div>
          )}
        </Panel>
      ) : null}

      {linkedApps !== null ? (
        <Panel title={t('portal.projectDetail.appsTitle')}>
          <p className="text-sm text-text-secondary">
            {t('portal.projectDetail.appsPriorityNote')}
          </p>
          {personsWarning ? (
            <p className="mt-2 rounded-md bg-bg-secondary px-3 py-2 text-sm text-text-secondary">
              {personsWarning}
            </p>
          ) : null}
          {linkedApps.length === 0 ? (
            <div className="mt-3">
              <EmptyState
                title={t('portal.projectDetail.noLinkedAppsTitle')}
                description={t('portal.projectDetail.noLinkedAppsDescription')}
              />
            </div>
          ) : (
            linkedApps.map((app) => (
              <div key={app.registry.app_code} className="mt-4">
                <h3 className="text-sm font-medium text-text-primary">
                  {app.registry.display_name}{' '}
                  <span className="text-xs text-text-secondary">
                    （<code>{app.link.app_project_name}</code>
                    {app.roles.length === 0
                      ? ` · ${t('portal.projectDetail.emptyProjectCatalog')}`
                      : ''}
                    ）
                  </span>
                </h3>
                {activeMembers.length === 0 ? (
                  <p className="mt-2 text-sm text-text-secondary">
                    {t('portal.projectDetail.noMembersBrief')}
                  </p>
                ) : (
                  <div className="mt-2">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>
                            {t('portal.projectDetail.colMember')}
                          </TableHead>
                          <TableHead>
                            {t('portal.projectDetail.colAppRole')}
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {activeMembers.map((member) => {
                          const grant = app.grants.find(
                            (g) => g.person_id === member.PersonID,
                          );
                          return (
                            <TableRow key={member.ID}>
                              <TableCell>
                                {personById.get(member.PersonID)?.name ??
                                  `#${member.PersonID}`}
                              </TableCell>
                              <TableCell>
                                <select
                                  className={`${SELECT_CLASS} max-w-72`}
                                  value={grant?.app_role ?? ''}
                                  disabled={!canWrite || busy}
                                  onChange={(event) =>
                                    void changeGrant(
                                      app,
                                      member.PersonID,
                                      event.target.value,
                                    )
                                  }
                                >
                                  <option value="">
                                    {t(
                                      'portal.projectDetail.optionDefaultGrant',
                                    )}
                                  </option>
                                  {app.roles.map((role) => (
                                    <option
                                      key={role.perm_code}
                                      value={role.perm_code}
                                    >
                                      {t('portal.projects.nameWithCode', {
                                        name: role.display_name,
                                        code: role.perm_code,
                                      })}
                                      {role.owner_only
                                        ? ` · ${t('portal.projectDetail.ownerOnly')}`
                                        : ''}
                                    </option>
                                  ))}
                                  {grant &&
                                  !app.roles.some(
                                    (r) => r.perm_code === grant.app_role,
                                  ) ? (
                                    <option value={grant.app_role}>
                                      {grant.app_role}
                                    </option>
                                  ) : null}
                                </select>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </div>
            ))
          )}
        </Panel>
      ) : null}

      {addOpen ? (
        <AppModal
          title={t('portal.projectDetail.addMember')}
          className="sm:max-w-lg"
          onClose={() => {
            if (!busy) setAddOpen(false);
          }}
          footer={
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setAddOpen(false)}
                disabled={busy}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                size="sm"
                loading={busy}
                onClick={() => void addMember()}
              >
                {busy ? t('portal.projectDetail.adding') : t('common.add')}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3">
            {personsWarning ? (
              <p className="rounded-md bg-bg-secondary px-3 py-2 text-sm text-text-secondary">
                {personsWarning}
              </p>
            ) : null}
            <Field label={t('portal.projectDetail.fieldPerson')}>
              <select
                className={SELECT_CLASS}
                value={addPerson}
                onChange={(event) => setAddPerson(event.target.value)}
                disabled={busy}
              >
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
              </select>
            </Field>
            <Field label={t('portal.projectDetail.fieldProjectRole')}>
              <select
                className={SELECT_CLASS}
                value={addRole}
                onChange={(event) => setAddRole(event.target.value)}
                disabled={busy}
              >
                <option value="MEMBER">
                  {t('portal.projectDetail.optionMember')}
                </option>
              </select>
            </Field>
            {addError ? (
              <p className="text-sm text-state-error">{addError}</p>
            ) : null}
            <p className="text-xs text-text-secondary">
              {t('portal.projectDetail.addMemberNote')}
            </p>
          </div>
        </AppModal>
      ) : null}

      {closeOpen ? (
        <AppModal
          title={t('portal.projectDetail.closeProject')}
          onClose={() => {
            if (!busy) setCloseOpen(false);
          }}
          footer={
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCloseOpen(false)}
                disabled={busy}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                size="sm"
                loading={busy}
                className="bg-state-error text-white hover:bg-state-error hover:text-white"
                onClick={() => void closeProject()}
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
      ) : null}

      {transferOpen ? (
        <AppModal
          title={t('portal.projectDetail.transferOwner')}
          onClose={() => {
            if (!busy) setTransferOpen(false);
          }}
          footer={
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setTransferOpen(false)}
                disabled={busy}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                size="sm"
                loading={busy}
                onClick={() => void transferOwner()}
              >
                {t('portal.projectDetail.transferOwnerConfirm')}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3">
            <Field label={t('portal.projectDetail.transferOwnerLabel')}>
              <select
                className={SELECT_CLASS}
                value={transferOwnerId}
                onChange={(event) => setTransferOwnerId(event.target.value)}
                disabled={busy}
              >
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
              </select>
            </Field>
            {transferError ? (
              <p className="text-sm text-state-error">{transferError}</p>
            ) : null}
            <p className="text-xs text-text-secondary">
              {t('portal.projectDetail.transferOwnerHint')}
            </p>
          </div>
        </AppModal>
      ) : null}

      {blacklistOpen ? (
        <AppModal
          title={t('portal.projectDetail.blacklistAdd')}
          onClose={() => {
            if (!busy) setBlacklistOpen(false);
          }}
          footer={
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setBlacklistOpen(false)}
                disabled={busy}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                size="sm"
                loading={busy}
                onClick={() => void addBlacklist()}
              >
                {t('common.add')}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3">
            <Field label={t('portal.projectDetail.fieldPerson')}>
              <select
                className={SELECT_CLASS}
                value={blacklistPersonId}
                onChange={(event) => setBlacklistPersonId(event.target.value)}
                disabled={busy}
              >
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
              </select>
            </Field>
            <Field label={t('portal.projectDetail.blacklistReason')}>
              <Input
                value={blacklistReason}
                onChange={(event) => setBlacklistReason(event.target.value)}
                disabled={busy}
              />
            </Field>
            {blacklistError ? (
              <p className="text-sm text-state-error">{blacklistError}</p>
            ) : null}
            <p className="text-xs text-text-secondary">
              {t('portal.projectDetail.blacklistHint')}
            </p>
          </div>
        </AppModal>
      ) : null}

      {unblacklistOpen ? (
        <AppModal
          title={t('portal.projectDetail.blacklistRemove')}
          onClose={() => {
            if (!busy) setUnblacklistOpen(false);
          }}
          footer={
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setUnblacklistOpen(false)}
                disabled={busy}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                size="sm"
                loading={busy}
                onClick={() => void removeBlacklist()}
              >
                {t('portal.projectDetail.blacklistRemoveConfirm')}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3">
            <Field label={t('portal.projectDetail.fieldPerson')}>
              <select
                className={SELECT_CLASS}
                value={unblacklistPersonId}
                onChange={(event) => setUnblacklistPersonId(event.target.value)}
                disabled={busy}
              >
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
              </select>
            </Field>
            {unblacklistError ? (
              <p className="text-sm text-state-error">{unblacklistError}</p>
            ) : null}
            <p className="text-xs text-text-secondary">
              {t('portal.projectDetail.blacklistHint')}
            </p>
          </div>
        </AppModal>
      ) : null}
    </div>
  );
}
