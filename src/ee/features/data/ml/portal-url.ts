/**
 * aidevops 门户地址（外链与「在 aidevops 中打开」兜底共用）。
 *
 * 缺省同源 `/devops/frontend`；子路径/独立域名部署可用 VITE_AIDEVOPS_PORTAL_BASE 覆盖。
 */

export const PORTAL_FINETUNE_PATH =
  '/train/model_finetune_group/portal_finetune';
export const PORTAL_EVALUATION_PATH =
  '/train/model_finetune_group/portal_evaluation';

export function aidevopsPortalBase(): string {
  const base = import.meta.env.VITE_AIDEVOPS_PORTAL_BASE || '/devops/frontend';
  return base.replace(/\/+$/, '');
}

export function aidevopsPortalUrl(path: string): string {
  return `${aidevopsPortalBase()}${path.startsWith('/') ? path : `/${path}`}`;
}
