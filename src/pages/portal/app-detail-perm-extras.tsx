/**
 * 应用详情 → 权限目录的扩展能力（对齐 uid-portal）：
 * - 默认角色映射 seed（GET/PUT /api/apps/{code}/role-map，全量替换语义）；
 * - 批量导入权限目录（POST /api/apps/{code}/permissions/import，整批单事务）。
 */

import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  api,
  errorMessage,
  type AppContract,
  type AppPermImportResult,
  type AppPermInput,
  type AppRoleMap,
  type AppRoleMapInput,
} from '@/services/uid/api';
import { PERM_CODE_PATTERN } from './app-perm-contract';
import { AppModal } from './components/modal';
import { Field } from './components/page';
import { LoadingState } from './components/state';

const SELECT_CLASS =
  'h-8 w-full rounded-md border-0.5 border-border-button bg-bg-input px-2 text-sm text-text-primary outline-hidden transition-colors focus-visible:ring-1 focus-visible:ring-accent-primary disabled:cursor-not-allowed disabled:opacity-50';

/** 校验并解析批量导入 JSON；返回目录行或抛错（错误文案已本地化）。 */
export function parseImportRows(
  text: string,
  t: (key: string, options?: Record<string, unknown>) => string,
): AppPermInput[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(t('portal.appDetail.perms.importErrJson'));
  }
  if (!Array.isArray(parsed)) {
    throw new Error(t('portal.appDetail.perms.importErrNotArray'));
  }
  if (parsed.length === 0) {
    throw new Error(t('portal.appDetail.perms.importErrEmpty'));
  }
  const rows: AppPermInput[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < parsed.length; index += 1) {
    const item = parsed[index];
    const raw =
      item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
    const row = index + 1;
    const permCode =
      typeof raw.perm_code === 'string' ? raw.perm_code.trim() : '';
    if (!PERM_CODE_PATTERN.test(permCode)) {
      throw new Error(t('portal.appDetail.perms.importErrCode', { row }));
    }
    const kind =
      typeof raw.kind === 'string' && raw.kind ? raw.kind : 'platform';
    if (kind !== 'platform' && kind !== 'project' && kind !== 'team') {
      throw new Error(t('portal.appDetail.perms.importErrKind', { row }));
    }
    const key = `${permCode}/${kind}`;
    if (seen.has(key)) {
      throw new Error(
        t('portal.appDetail.perms.importErrDuplicate', { row, key }),
      );
    }
    seen.add(key);
    const displayName =
      typeof raw.display_name === 'string' ? raw.display_name.trim() : '';
    if (!displayName) {
      throw new Error(
        t('portal.appDetail.perms.importErrDisplayName', { row }),
      );
    }
    const description =
      typeof raw.description === 'string' ? raw.description : '';
    if (Array.from(description).length > 200) {
      throw new Error(
        t('portal.appDetail.perms.importErrDescription', { row }),
      );
    }
    const sort = typeof raw.sort === 'number' ? raw.sort : 0;
    if (!Number.isInteger(sort) || sort < -9999 || sort > 9999) {
      throw new Error(t('portal.appDetail.perms.importErrSort', { row }));
    }
    rows.push({
      perm_code: permCode,
      display_name: displayName,
      kind,
      assignable: kind === 'platform' ? false : raw.assignable !== false,
      owner_only: raw.owner_only === true,
      sort,
      description,
    });
  }
  return rows;
}

/** 批量导入权限目录对话框。 */
export function PermImportDialog({
  appCode,
  contract,
  onClose,
  onImported,
}: {
  appCode: string;
  contract: AppContract | undefined;
  onClose: () => void;
  onImported: (result: AppPermImportResult) => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState(
    contract ? JSON.stringify(contract.permissions, null, 2) : '',
  );
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError('');
    let rows: AppPermInput[];
    try {
      rows = parseImportRows(text, t);
    } catch (err) {
      setError(errorMessage(err));
      return;
    }
    setBusy(true);
    try {
      const result = await api.importAppPermissions(appCode, rows);
      onImported(
        result.data ?? {
          total: rows.length,
          imported: rows.length,
          revoked: 0,
        },
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppModal
      title={t('portal.appDetail.perms.importTitle')}
      className="sm:max-w-2xl"
      onClose={() => {
        if (!busy) onClose();
      }}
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
            onClick={() => void submit()}
          >
            {busy
              ? t('portal.appDetail.perms.importBusy')
              : t('portal.appDetail.perms.importSubmit')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-xs text-text-secondary">
          {t('portal.appDetail.perms.importIntro')}
        </p>
        {contract ? (
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setText(JSON.stringify(contract.permissions, null, 2));
                setError('');
              }}
              disabled={busy}
            >
              {t('portal.appDetail.perms.importFillTemplate', {
                count: contract.permissions.length,
              })}
            </Button>
          </div>
        ) : null}
        <Field label={t('portal.appDetail.perms.importJsonLabel')}>
          <Textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={12}
            disabled={busy}
            spellCheck={false}
          />
        </Field>
        {error ? <p className="text-sm text-state-error">{error}</p> : null}
      </div>
    </AppModal>
  );
}

/** 默认角色映射 seed 区块（P10 兜底默认档；D1 全量替换语义）。 */
export function RoleMapSeedsSection({
  appCode,
  active,
  canAdmin,
  activePermCodes,
}: {
  appCode: string;
  active: boolean;
  canAdmin: boolean;
  activePermCodes: string[];
}) {
  const { t } = useTranslation();
  const [seeds, setSeeds] = useState<AppRoleMap[]>([]);
  const [draft, setDraft] = useState<AppRoleMapInput[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState('');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!canAdmin) return;
    setLoading(true);
    try {
      const result = await api.appRoleMap(appCode);
      setSeeds(Array.isArray(result.data) ? result.data : []);
    } catch {
      // 读失败降级为空表，不阻塞目录加载；保存时后端仍有权威校验。
      setSeeds([]);
    } finally {
      setLoading(false);
    }
  }, [appCode, canAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!canAdmin) return null;

  function startEdit() {
    setDraft(
      seeds.map((seed) => ({
        entity: seed.entity,
        local_role: seed.local_role,
        app_role: seed.app_role,
      })),
    );
    setError('');
    setSaved('');
  }

  function update(index: number, patch: Partial<AppRoleMapInput>) {
    setDraft((current) =>
      (current ?? []).map((seed, idx) =>
        idx === index ? { ...seed, ...patch } : seed,
      ),
    );
  }

  async function save() {
    if (!draft) return;
    const codes = new Set(activePermCodes);
    const seen = new Set<string>();
    for (let index = 0; index < draft.length; index += 1) {
      const seed = draft[index];
      const role = seed.local_role.trim();
      const row = index + 1;
      if (seed.entity !== 'project' && seed.entity !== 'team') {
        setError(t('portal.appDetail.perms.seedErrEntity', { row }));
        return;
      }
      if (seed.entity === 'project' && role !== 'owner' && role !== 'member') {
        setError(t('portal.appDetail.perms.seedErrProjectRole', { row }));
        return;
      }
      if (
        seed.entity === 'team' &&
        !/^[A-Za-z][A-Za-z0-9_-]{0,31}$/.test(role)
      ) {
        setError(t('portal.appDetail.perms.seedErrTeamRole', { row }));
        return;
      }
      if (!codes.has(seed.app_role)) {
        setError(
          t('portal.appDetail.perms.seedErrAppRole', {
            row,
            role: seed.app_role || t('portal.appDetail.perms.seedEmptyRole'),
          }),
        );
        return;
      }
      const key = `${seed.entity}/${role.toLowerCase()}`;
      if (seen.has(key)) {
        setError(t('portal.appDetail.perms.seedErrDuplicate', { row }));
        return;
      }
      seen.add(key);
    }
    setBusy(true);
    setError('');
    try {
      const result = await api.upsertAppRoleMap(
        appCode,
        draft.map((seed) => ({ ...seed, local_role: seed.local_role.trim() })),
      );
      setSeeds(Array.isArray(result.data) ? result.data : []);
      setDraft(null);
      setSaved(t('portal.appDetail.perms.seedSaved'));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const entityLabel = (entity: string) =>
    entity === 'project'
      ? t('portal.appDetail.kind.project')
      : t('portal.appDetail.kind.team');

  return (
    <div className="border-t border-border-button px-4 py-3">
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
        <p className="max-w-2xl text-xs text-text-secondary">
          {t('portal.appDetail.perms.seedsIntro')}
        </p>
        {active ? (
          <div className="flex flex-wrap items-center gap-2">
            {draft ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setDraft((current) => [
                      ...(current ?? []),
                      {
                        entity: 'project',
                        local_role: 'member',
                        app_role: activePermCodes[0] ?? '',
                      },
                    ])
                  }
                  disabled={busy}
                >
                  {t('portal.appDetail.perms.seedAddRow')}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setDraft(null);
                    setError('');
                  }}
                  disabled={busy}
                >
                  {t('common.cancel')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  loading={busy}
                  onClick={() => void save()}
                >
                  {busy
                    ? t('portal.appDetail.saving')
                    : t('portal.appDetail.perms.seedSave')}
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={startEdit}
              >
                {t('portal.appDetail.perms.seedEdit')}
              </Button>
            )}
          </div>
        ) : null}
      </div>
      {saved ? (
        <p className="mb-2 text-xs text-state-success">{saved}</p>
      ) : null}
      {error ? <p className="mb-2 text-sm text-state-error">{error}</p> : null}
      {loading && !draft ? (
        <LoadingState label={t('portal.appDetail.perms.seedLoading')} />
      ) : draft ? (
        <div className="overflow-x-auto rounded-md border border-border-button">
          <table className="w-full text-left text-xs">
            <thead className="bg-bg-secondary text-text-secondary">
              <tr>
                <th className="px-2 py-1.5 font-medium">
                  {t('portal.appDetail.perms.seedColEntity')}
                </th>
                <th className="px-2 py-1.5 font-medium">
                  {t('portal.appDetail.perms.seedColLocalRole')}
                </th>
                <th className="px-2 py-1.5 font-medium">
                  {t('portal.appDetail.perms.seedColAppRole')}
                </th>
                <th className="px-2 py-1.5 font-medium">
                  {t('common.action')}
                </th>
              </tr>
            </thead>
            <tbody>
              {draft.map((seed, index) => (
                <tr
                  key={index}
                  className="border-t border-border-button align-top"
                >
                  <td className="px-2 py-1.5">
                    <select
                      className={SELECT_CLASS}
                      value={seed.entity}
                      onChange={(event) =>
                        update(index, { entity: event.target.value })
                      }
                      disabled={busy}
                    >
                      <option value="project">
                        {t('portal.appDetail.kind.project')}
                      </option>
                      <option value="team">
                        {t('portal.appDetail.kind.team')}
                      </option>
                    </select>
                  </td>
                  <td className="px-2 py-1.5">
                    <Input
                      value={seed.local_role}
                      onChange={(event) =>
                        update(index, { local_role: event.target.value })
                      }
                      disabled={busy}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <select
                      className={SELECT_CLASS}
                      value={seed.app_role}
                      onChange={(event) =>
                        update(index, { app_role: event.target.value })
                      }
                      disabled={busy}
                    >
                      <option value="">
                        {t('portal.appDetail.perms.seedSelectAppRole')}
                      </option>
                      {activePermCodes.map((code) => (
                        <option key={code} value={code}>
                          {code}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-2 py-1.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-state-error"
                      onClick={() =>
                        setDraft((current) =>
                          (current ?? []).filter((_, idx) => idx !== index),
                        )
                      }
                      disabled={busy}
                    >
                      {t('portal.appDetail.perms.seedRemove')}
                    </Button>
                  </td>
                </tr>
              ))}
              {draft.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-2 py-2 text-text-secondary">
                    {t('portal.appDetail.perms.seedEmptyDraft')}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      ) : seeds.length > 0 ? (
        <div className="overflow-x-auto rounded-md border border-border-button">
          <table className="w-full text-left text-xs">
            <thead className="bg-bg-secondary text-text-secondary">
              <tr>
                <th className="px-2 py-1.5 font-medium">
                  {t('portal.appDetail.perms.seedColEntity')}
                </th>
                <th className="px-2 py-1.5 font-medium">
                  {t('portal.appDetail.perms.seedColLocalRole')}
                </th>
                <th className="px-2 py-1.5 font-medium">
                  {t('portal.appDetail.perms.seedColAppRole')}
                </th>
              </tr>
            </thead>
            <tbody>
              {seeds.map((seed) => (
                <tr key={seed.id} className="border-t border-border-button">
                  <td className="px-2 py-1.5 text-text-primary">
                    {entityLabel(seed.entity)}
                  </td>
                  <td className="px-2 py-1.5">
                    <code className="rounded-md bg-bg-secondary px-1">
                      {seed.local_role}
                    </code>
                  </td>
                  <td className="px-2 py-1.5">
                    <code className="rounded-md bg-bg-secondary px-1">
                      {seed.app_role}
                    </code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-xs text-text-secondary">
          {t('portal.appDetail.perms.seedEmpty')}
        </p>
      )}
    </div>
  );
}
