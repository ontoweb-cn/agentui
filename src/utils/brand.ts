/**
 * 品牌开关（构建期）
 *
 * 目的：让同一个 agentui 代码库能产出两个品牌，且**互不影响**。
 * - 缺省 `default`：现有 agentui 的行为与资源路径完全不变
 * - `tgc`：三峡职大 AI 中台（校徽 logo + 中文/英文标题）
 *
 * 为什么是构建期而不是运行时：
 *   logo/favicon 是静态资源路径，被 8 处组件引用；只有构建期替换才能一次覆盖
 *   （运行时 conf.json 只能改文字，改不了图片路径）。
 *
 * 环境变量：
 *   VITE_BRAND            default | tgc（缺省 default）
 *   VITE_BRAND_APP_NAME   覆盖产品名（缺省按品牌内置值）
 *   VITE_BRAND_TITLE_ZH   覆盖中文标题
 *   VITE_BRAND_TITLE_EN   覆盖英文标题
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
  return BRAND === 'tgc' ? 'AI中台' : 'Intellect';
}

/**
 * 顶栏品牌字标（logo 右侧文字）。
 *
 * 与 brandAppName 分开：tgc 品牌的 appName 已是「AI中台」，再拼「AI中台」会重复，
 * 因此这里按品牌直接给出完整字标，并允许构建期覆盖。
 */
export function brandWordmark(): string {
  const override = import.meta.env.VITE_BRAND_WORDMARK;
  if (override) return override;
  return BRAND === 'tgc' ? '三峡职大AI中台' : 'INTELLECT AI中台';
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
    return import.meta.env.VITE_BRAND_TITLE_ZH ?? '三峡职大AI中台';
  }
  return import.meta.env.VITE_BRAND_TITLE_EN ?? 'Sanxia Vocational AI Platform';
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
