/**
 * 跨应用标识契约（cross-app ID contract）的 TypeScript 校验。
 *
 * 权威定义：intellect-uid/docs/contracts/cross-app-id-contract.md
 * 规则必须与文档 §1 逐字一致；任何变更先改契约文档，再改这里。
 */

/** 组织代码：小写开头，允许小写字母/数字/下划线/连字符，2–32 位。 */
export const ORG_CODE_RE = /^[a-z][a-z0-9_-]{1,31}$/;

/** 团队/项目代码：大写字母/数字开头，允许大写字母/数字/下划线/连字符，1–32 位。 */
export const CROSS_APP_CODE_RE = /^[A-Z0-9][A-Z0-9_-]{0,31}$/;

/** uid 人员主体：UUID（存量 v4 / 新建 v7 均满足）。 */
export const PRINCIPAL_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface CrossAppIds {
  /** 组织代码，例如 wust。 */
  orgCode: string;
  /** 团队代码，例如 AI-LAB；可为空（对象不隶属团队时）。 */
  unitId?: string;
  /** 项目代码，例如 PROJ-X；可为空。 */
  projectId?: string;
  /** 人员主体，uid 断言 sub。 */
  principalUuid: string;
  /** 过渡期本地主键，仅本应用内有效。 */
  localId?: string;
}

export function isOrgCode(value: string): boolean {
  return ORG_CODE_RE.test(value);
}

export function isCrossAppCode(value: string): boolean {
  return CROSS_APP_CODE_RE.test(value);
}

export function isPrincipalUuid(value: string): boolean {
  return PRINCIPAL_UUID_RE.test(value);
}

/**
 * 校验一组跨应用标识；返回错误列表，空数组表示通过。
 * 不 trim、不 lowercase：契约要求精确匹配、区分大小写。
 */
export function validateCrossAppIds(ids: CrossAppIds): string[] {
  const errors: string[] = [];
  if (!isOrgCode(ids.orgCode)) {
    errors.push('orgCode 必须匹配 ^[a-z][a-z0-9_-]{1,31}$');
  }
  if (ids.unitId !== undefined && !isCrossAppCode(ids.unitId)) {
    errors.push('unitId 必须匹配 ^[A-Z0-9][A-Z0-9_-]{0,31}$');
  }
  if (ids.projectId !== undefined && !isCrossAppCode(ids.projectId)) {
    errors.push('projectId 必须匹配 ^[A-Z0-9][A-Z0-9_-]{0,31}$');
  }
  if (!isPrincipalUuid(ids.principalUuid)) {
    errors.push('principalUuid 必须是 UUID');
  }
  return errors;
}
