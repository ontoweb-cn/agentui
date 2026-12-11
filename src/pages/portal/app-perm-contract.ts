/**
 * 应用权限目录「新增权限点」的契约选择逻辑。
 *
 * 与 uid-portal（intellect-uid/web/src/pages/AppDetail.tsx，方案 B）同口径：登记了契约的
 * 应用，权限编码只能从契约里选，显示名称 / 档位 / 负责人限定 / 说明随编码带出。已登记的
 * (perm_code, kind) 仍列出并标注状态——选中保存即整行覆盖，revoked 行则恢复为 active。
 * 抽成纯函数便于单测。
 */

import i18next from 'i18next';

import type {
  AppContract,
  AppContractPermission,
  AppPermission,
} from '@/services/uid/api';

/** 新增权限点表单（AppPermInput 去掉 status：新增恒为 active）。 */
export interface PermForm {
  perm_code: string;
  display_name: string;
  kind: string;
  assignable: boolean;
  owner_only: boolean;
  sort: number;
  description: string;
}

/** 手填权限编码的格式（与后端 normalizeAppPermInput 同口径）。 */
export const PERM_CODE_PATTERN = /^[a-z0-9][a-z0-9-]{1,30}$/;

export function pairKey(code: string, kind: string): string {
  return `${code}/${kind}`;
}

/** 契约权限行按 (perm_code, kind) 去重后的候选，保持契约顺序；同码跨档位各算一项。 */
export function contractCandidates(
  contract: AppContract | undefined,
): AppContractPermission[] {
  if (!contract) return [];
  const seen = new Set<string>();
  return contract.permissions.filter((permission) => {
    const key = pairKey(permission.perm_code, permission.kind);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** 已登记目录行的状态（键为 `perm_code/kind`），供下拉标注"已登记 / 已停用"。 */
export function registeredStatuses(
  perms: AppPermission[],
): Map<string, string> {
  const statuses = new Map<string, string>();
  for (const permission of perms) {
    statuses.set(
      pairKey(permission.perm_code, permission.kind),
      permission.status,
    );
  }
  return statuses;
}

/**
 * 选中契约行后带出的表单。已登记行是整行覆盖：sort 没有 UI 字段，保留目录里的原值，
 * 避免静默重置排序。平台档不可直授。
 */
export function formFromContract(
  picked: AppContractPermission,
  perms: AppPermission[],
): PermForm {
  const existing = perms.find(
    (permission) =>
      permission.perm_code === picked.perm_code &&
      permission.kind === picked.kind,
  );
  return {
    perm_code: picked.perm_code,
    display_name: picked.display_name,
    kind: picked.kind,
    assignable: picked.kind === 'platform' ? false : picked.assignable,
    owner_only: picked.owner_only,
    sort: existing?.sort ?? picked.sort,
    description: picked.description,
  };
}

/**
 * 提交前校验，返回错误文案；空串表示通过。
 *
 * 有契约候选（或契约加载失败）时，权限编码必须是候选之一：选回占位项、契约外编码都拒绝。
 * 只有确认未登记契约时才按格式校验手填编码。
 */
export function validatePermForm(
  form: PermForm,
  options: { candidates: AppContractPermission[]; contractFailed: boolean },
): string {
  // 非组件纯函数：走 i18next 单例取词条（I1，ui-audit 2026-12-11；同 syncModeLabel 模式）
  const t = i18next.t.bind(i18next);
  if (options.candidates.length > 0 || options.contractFailed) {
    const picked = options.candidates.find(
      (permission) =>
        permission.perm_code === form.perm_code &&
        permission.kind === form.kind,
    );
    if (!picked) {
      return options.contractFailed
        ? t('portal.appDetail.perms.contractLoadRetry')
        : t('portal.appDetail.perms.selectCode');
    }
  } else if (!PERM_CODE_PATTERN.test(form.perm_code.trim())) {
    return t('portal.apps.appCodeInvalid');
  }
  if (!form.display_name.trim()) return t('portal.apps.displayNameRequired');
  return '';
}
