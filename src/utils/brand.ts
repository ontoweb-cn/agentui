/**
 * 品牌开关（构建期）
 *
 * 目的：让同一个 agentui 代码库能产出两个品牌，且**互不影响**。
 * - 缺省 `default`：现有 agentui 的行为与资源路径完全不变
 * - `tgc`：品牌化实例。**品牌标识（校徽/logo 资产、产品名、标题、校训、校名）
 *   不在本仓**——由部署方的品牌包（tgc-aihub-web 仓 brand/tgc/）在 CI 构建期
 *   注入：assets 拷入 public/brand/tgc/，字符串经下方 VITE_BRAND_* env 进 vite。
 *   本仓只保留机制与中性兜底（开源边界，见品牌包设计文档）。
 *
 * 为什么是构建期而不是运行时：
 *   logo/favicon 是静态资源路径，被 8 处组件引用；只有构建期替换才能一次覆盖
 *   （运行时 conf.json 只能改文字，改不了图片路径）。
 *
 * 环境变量（tgc 构建由品牌包 brand.env 提供，缺省品牌无需任何一项）：
 *   VITE_BRAND            default | tgc（缺省 default）
 *   VITE_BRAND_APP_NAME   产品名（兜底 'AI Platform' 中性占位）
 *   VITE_BRAND_TITLE_ZH   中文标题（登录页大标题）
 *   VITE_BRAND_TITLE_EN   英文标题（登录页大标题）
 *   VITE_BRAND_EYEBROW    顶栏校训 eyebrow（缺省空串→不渲染）
 *   VITE_BRAND_UNIVERSITY 学校名称（顶栏 aria/docTitle 用；缺省空串）
 */

export type BrandId = 'default' | 'tgc';

export const BRAND: BrandId =
  (import.meta.env.VITE_BRAND as BrandId | undefined) === 'tgc'
    ? 'tgc'
    : 'default';

/** 是否启用了非缺省品牌（组件据此决定是否走品牌化分支）。 */
export const isBranded = BRAND !== 'default';

/** 品牌产品名（用于登录页 logo 旁的文字、conf.json 覆盖）。 */
export function brandAppName(): string {
  const override = import.meta.env.VITE_BRAND_APP_NAME;
  if (override) return override;
  // 中性兜底：正式产品名由品牌包 env 提供（tgc 构建缺包时 Jenkins 第四道防呆拦截）
  return BRAND === 'tgc' ? 'AI Platform' : 'Intellect';
}

/**
 * 品牌标题（登录页大标题）。
 *
 * 语言规则：中文用中文标题，其余语言用英文标题。
 * 缺省品牌返回原值，保证 agentui 完全不变。
 */
export function brandTitle(language?: string): string {
  if (!isBranded) return 'INTELLECT AGENT HARNESS';

  const lng = (language ?? '').toLowerCase();
  if (lng.startsWith('zh')) {
    return import.meta.env.VITE_BRAND_TITLE_ZH ?? 'AI Platform';
  }
  return import.meta.env.VITE_BRAND_TITLE_EN ?? 'AI Platform';
}

/** 品牌校训 eyebrow（顶栏 mono 小标签；品牌包 env 提供，缺省空串→组件不渲染）。 */
export function brandEyebrow(): string {
  return import.meta.env.VITE_BRAND_EYEBROW ?? '';
}

/** 学校名称（顶栏 alt/docTitle 用；品牌包 env 提供，缺省空串）。 */
export function brandUniversity(): string {
  return import.meta.env.VITE_BRAND_UNIVERSITY ?? '';
}

/**
 * logo 路径（相对 BASE_URL）。
 *
 * 缺省返回 `logo-96.png`（与改动前完全一致）；品牌化时返回
 * `brand/<brand>/logo.png`。子路径部署（VITE_BASE_URL）由 BASE_URL 自动处理。
 */
export function brandLogo(): string {
  const file = isBranded ? `brand/${BRAND}/logo.png` : 'logo-96.png';
  return `${import.meta.env.BASE_URL}${file}`;
}

/** favicon 路径（相对 BASE_URL），按尺寸返回。 */
export function brandFavicon(size: 32 | 64 | 180 | 512): string {
  const file = isBranded
    ? `brand/${BRAND}/favicon-${size}.png`
    : `favicon-${size}.png`;
  return `${import.meta.env.BASE_URL}${file}`;
}
